import { verifyTurnstile } from '../_awards/turnstile.mjs';

// ===== Mega da Virada BBR =====
// Decisão do Fábio em 19/12/2026: sem cronômetro e sem modo de teste.
// As apostas já valem de verdade desde já (quando ele divulgar, o membro
// aposta direto) e fecham em 01/01/2027 às 10:00 (America/Sao_Paulo),
// 1h antes do sorteio oficial. Uma aposta por membro (trava WhatsApp).
// Apostas gravadas no breve modo de teste (is_test=1) são convertidas
// para oficiais na migração em ensureTable, sem apagar nada.
export const MEGA_END_ISO = '2027-01-01T10:00:00-03:00';
// Limite por rede: generoso para família/Wi-Fi compartilhado; a trava
// principal de "uma aposta por membro" é o WhatsApp único.
const MAX_ENTRIES_PER_IP = 5;
const COOKIE_NAME = 'bbr_mega_virada_2026';

const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const reply = (status,data,extra={}) => new Response(JSON.stringify(data),{status,headers:{...headers,...extra}});

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2,'0')).join('');
}
function cookieValue(request, name) {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return '';
}
function adminSecret(env) {
  // Mesma chave do painel do Awards (a prévia usa o nome ...SECRET2).
  for (const key of ['MEGA_ADMIN_SECRET','AWARDS_ADMIN_SECRET','AWARDS_ADMIN_SECRET2']) {
    if (typeof env[key] === 'string' && env[key].trim()) return env[key];
  }
  return '';
}
function originOk(request) {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  try { return new URL(origin).host === new URL(request.url).host; }
  catch { return false; }
}

// Normaliza o WhatsApp para só dígitos com DDD (sem o 55 do país).
// Retorna '' se não parecer um número brasileiro válido.
export function normalizeWhatsapp(raw) {
  if (typeof raw !== 'string') return '';
  let digits = raw.replace(/\D/g, '');
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
    digits = digits.slice(2);
  }
  if (digits.length !== 10 && digits.length !== 11) return '';
  const ddd = Number(digits.slice(0, 2));
  if (ddd < 11 || ddd > 99) return '';
  // Celular de 11 dígitos tem o 9 na terceira posição.
  if (digits.length === 11 && digits[2] !== '9') return '';
  return digits;
}

// Valida os 6 números: inteiros únicos de 1 a 60. Retorna ordenados ou null.
export function normalizeNumbers(raw) {
  if (!Array.isArray(raw) || raw.length !== 6) return null;
  const nums = raw.map(n => Number(n));
  if (nums.some(n => !Number.isInteger(n) || n < 1 || n > 60)) return null;
  if (new Set(nums).size !== 6) return null;
  return nums.sort((a, b) => a - b);
}

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS mega_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nick TEXT NOT NULL,
    whatsapp TEXT NOT NULL,
    numbers TEXT NOT NULL,
    ip_hash TEXT NOT NULL,
    cookie_hash TEXT NOT NULL,
    is_test INTEGER NOT NULL DEFAULT 0,
    superseded INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`;
let tableReady = false;
async function ensureTable(db) {
  if (tableReady) return;
  const info = await db.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'mega_entries'"
  ).first();
  if (!info) {
    await db.prepare(CREATE_TABLE).run();
  } else {
    if (!/is_test/.test(info.sql || '')) {
      await db.prepare('ALTER TABLE mega_entries ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0').run();
    }
    if (!/superseded/.test(info.sql || '')) {
      await db.prepare('ALTER TABLE mega_entries ADD COLUMN superseded INTEGER NOT NULL DEFAULT 0').run();
    }
    // Schema antigo tinha UNIQUE no WhatsApp. Reconstrói sem esse UNIQUE;
    // a unicidade passa a ser o índice parcial abaixo.
    if (/whatsapp\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i.test(info.sql || '')) {
      await db.batch([
        db.prepare(CREATE_TABLE.replace('mega_entries', 'mega_entries_new')),
        db.prepare(`INSERT INTO mega_entries_new
          (id, nick, whatsapp, numbers, ip_hash, cookie_hash, is_test, superseded, created_at)
          SELECT id, nick, whatsapp, numbers, ip_hash, cookie_hash, is_test, superseded, created_at
          FROM mega_entries`),
        db.prepare('DROP TABLE mega_entries'),
        db.prepare('ALTER TABLE mega_entries_new RENAME TO mega_entries'),
      ]);
    }
  }
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_mega_entries_ip ON mega_entries(ip_hash)').run();
  // Conversão do antigo modo de teste (19/12/2026): apostas is_test=1
  // viram oficiais, sem apagar nada. Se o mesmo WhatsApp tiver mais de
  // uma linha (teste + oficial, ou testes repetidos), a mais recente é
  // a oficial vigente e as antigas ficam marcadas superseded=1 —
  // preservadas no banco, fora do painel e da apuração.
  const legacy = await db.prepare(
    'SELECT COUNT(*) AS n FROM mega_entries WHERE is_test = 1'
  ).first();
  if (legacy?.n) {
    await db.batch([
      db.prepare('DROP INDEX IF EXISTS idx_mega_official_whatsapp'),
      db.prepare(`UPDATE mega_entries SET superseded = 1 WHERE id IN (
        SELECT e.id FROM mega_entries e WHERE EXISTS (
          SELECT 1 FROM mega_entries newer
          WHERE newer.whatsapp = e.whatsapp
            AND (newer.created_at > e.created_at
                 OR (newer.created_at = e.created_at AND newer.id > e.id))
        ))`),
      db.prepare('UPDATE mega_entries SET is_test = 0 WHERE is_test = 1'),
    ]);
  }
  // Uma aposta vigente por WhatsApp.
  await db.prepare(`CREATE UNIQUE INDEX IF NOT EXISTS idx_mega_whatsapp_unique
    ON mega_entries(whatsapp) WHERE superseded = 0`).run();
  tableReady = true;
}

export async function megaStatus(request, env) {
  const data = {
    end: MEGA_END_ISO,
    entered: false,
  };
  const token = cookieValue(request, COOKIE_NAME);
  if (token && env?.MEGA_DB) {
    try {
      await ensureTable(env.MEGA_DB);
      const salt = adminSecret(env) || 'bbr-mega-virada';
      const cookieHash = await sha256(salt + ':mega-cookie:' + token);
      const row = await env.MEGA_DB.prepare(
        'SELECT id, numbers FROM mega_entries WHERE cookie_hash = ? AND superseded = 0'
      ).bind(cookieHash).first();
      data.entered = Boolean(row);
      // O cookie é o token da própria aposta: devolve os números dela
      // para o aviso mostrar mesmo para quem apostou antes.
      if (row?.numbers) data.numbers = row.numbers;
    } catch { /* status é só dica de UI; formulário continua acessível */ }
  }
  return reply(200, data);
}

export async function submit(request, env) {
  const url = new URL(request.url);
  const isPreview = url.hostname.endsWith('.pages.dev');
  const now = Date.now();
  // Sem cronômetro: aposta vale desde já, até o fechamento.
  // (Na prévia o fechamento é ignorado para testar os estados.)
  if (!isPreview && now >= Date.parse(MEGA_END_ISO)) {
    return reply(403, {error:'As apostas foram encerradas. Boa sorte! 🍀'});
  }
  if (!env.MEGA_DB) return reply(503, {error:'Formulário indisponível.'});
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) return reply(415, {error:'Formato inválido.'});
  if (!originOk(request)) return reply(403, {error:'Origem inválida.'});
  let body;
  try { body = await request.json(); } catch { return reply(400, {error:'Dados inválidos.'}); }
  const nick = typeof body?.nick === 'string' ? body.nick.trim().replace(/\s+/g, ' ') : '';
  if (nick.length < 2 || nick.length > 60) return reply(400, {error:'Informe seu nick/nome (2 a 60 caracteres).'});
  const whatsapp = normalizeWhatsapp(body?.whatsapp);
  if (!whatsapp) return reply(400, {error:'Confira seu WhatsApp: informe DDD + número, ex.: (11) 98765-4321.'});
  const numbers = normalizeNumbers(body?.numbers);
  if (!numbers) return reply(400, {error:'Escolha exatamente 6 números diferentes, de 01 a 60.'});
  // Turnstile anti-robô. Na prévia o widget pode não carregar fora do
  // domínio oficial; lá o token é opcional (banco de prévia separado).
  const secret = env.TURNSTILE_SECRET || env.TURNSTILE_SECRET_KEY;
  if (!isPreview || body.turnstileToken) {
    if (typeof secret !== 'string' || !secret.trim()) return reply(503, {error:'Verificação de segurança indisponível.'});
    const ok = await verifyTurnstile(body.turnstileToken, secret, request, {action:'mega_virada', allowPreview:isPreview});
    if (!ok && !isPreview) return reply(403, {error:'Não foi possível verificar o acesso. Atualize a página e tente novamente.'});
  }
  const db = env.MEGA_DB;
  try {
    await ensureTable(db);
    const salt = adminSecret(env) || 'bbr-mega-virada';
    const ip = request.headers.get('CF-Connecting-IP') || 'sem-ip';
    const ipHash = await sha256(salt + ':mega-ip:' + ip);
    let token = cookieValue(request, COOKIE_NAME);
    if (!token) token = crypto.randomUUID();
    const cookieHash = await sha256(salt + ':mega-cookie:' + token);
    const numbersText = numbers.map(n => String(n).padStart(2, '0')).join(' ');
    const maxAge = Math.max(3600, Math.floor((Date.parse(MEGA_END_ISO) - now) / 1000) + 7 * 86400);
    const cookieHeader = {'Set-Cookie': `${COOKIE_NAME}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`};
    const existing = await db.prepare(
      'SELECT id FROM mega_entries WHERE whatsapp = ? AND superseded = 0'
    ).bind(whatsapp).first();
    if (existing) {
      return reply(409, {error:'Esse WhatsApp já tem uma aposta registrada. É uma aposta por membro — boa sorte! 🍀'});
    }
    const ipCount = await db.prepare(
      'SELECT COUNT(*) AS total FROM mega_entries WHERE ip_hash = ? AND superseded = 0'
    ).bind(ipHash).first();
    if ((ipCount?.total || 0) >= MAX_ENTRIES_PER_IP) return reply(429, {error:'Limite de apostas desta rede atingido.'});
    await db.prepare('INSERT INTO mega_entries (nick, whatsapp, numbers, ip_hash, cookie_hash) VALUES (?, ?, ?, ?, ?)')
      .bind(nick, whatsapp, numbersText, ipHash, cookieHash).run();
    return reply(201, {ok:true, numbers:numbersText}, cookieHeader);
  } catch (err) {
    if (String(err?.message || '').includes('UNIQUE')) {
      return reply(409, {error:'Esse WhatsApp já tem uma aposta registrada. É uma aposta por membro — boa sorte! 🍀'});
    }
    return reply(503, {error:'Não foi possível salvar sua aposta. Tente novamente.'});
  }
}

// Autenticação do painel: mesma chave do painel do Awards.
// Retorna uma Response de erro ou null se estiver autorizado.
async function adminAuthError(request, env) {
  const secret = adminSecret(env);
  if (secret.length < 32) return reply(503, {error:'Painel não configurado.'});
  const supplied = request.headers.get('Authorization') || '';
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name:'HMAC', hash:'SHA-256'}, false, ['sign','verify']);
  const expected = await crypto.subtle.sign('HMAC', key, encoder.encode('Bearer ' + secret));
  if (!await crypto.subtle.verify('HMAC', key, expected, encoder.encode(supplied))) {
    return reply(401, {error:'Acesso não autorizado.'});
  }
  if (!env.MEGA_DB) return reply(503, {error:'Painel não configurado.'});
  return null;
}

export async function results(request, env) {
  const authError = await adminAuthError(request, env);
  if (authError) return authError;
  try {
    await ensureTable(env.MEGA_DB);
    const data = await env.MEGA_DB.prepare(
      'SELECT id, nick, whatsapp, numbers, created_at FROM mega_entries WHERE superseded = 0 ORDER BY id'
    ).all();
    const entries = data.results || [];
    return reply(200, {total: entries.length, entries});
  } catch {
    return reply(503, {error:'Resultados indisponíveis.'});
  }
}

// Apaga uma aposta pelo X do painel (pedido do Fábio em 20/12/2026).
// Mesma chave do painel + origin check estrito (Origin presente e do
// próprio site). Apagar libera o WhatsApp para apostar de novo, pois a
// linha sai da tabela e o índice único deixa de enxergá-la.
export async function deleteEntry(request, env) {
  const authError = await adminAuthError(request, env);
  if (authError) return authError;
  const origin = request.headers.get('Origin');
  let sameOrigin = false;
  try { sameOrigin = Boolean(origin) && new URL(origin).host === new URL(request.url).host; }
  catch { sameOrigin = false; }
  if (!sameOrigin) return reply(403, {error:'Origem inválida.'});
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    return reply(415, {error:'Formato inválido.'});
  }
  let body;
  try { body = await request.json(); } catch { return reply(400, {error:'Dados inválidos.'}); }
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id <= 0) return reply(400, {error:'Aposta inválida.'});
  try {
    await ensureTable(env.MEGA_DB);
    const result = await env.MEGA_DB.prepare(
      'DELETE FROM mega_entries WHERE id = ? AND superseded = 0'
    ).bind(id).run();
    if (!result?.meta?.changes) return reply(404, {error:'Aposta não encontrada.'});
    return reply(200, {ok:true, id});
  } catch {
    return reply(503, {error:'Não foi possível apagar a aposta. Tente novamente.'});
  }
}
