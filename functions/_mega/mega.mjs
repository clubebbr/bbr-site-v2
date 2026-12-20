import { verifyTurnstile } from '../_awards/turnstile.mjs';

// ===== Mega da Virada BBR =====
// Janela (America/Sao_Paulo): abre 28/12/2026 às 00:00, fecha
// 01/01/2027 às 10:00 (1h antes do sorteio oficial, às 11:00).
// Antes de abrir, a produção mostra só a contagem regressiva e o
// backend rejeita apostas; depois de fechar, tela de encerrado.
// Na prévia (*.pages.dev) o formulário fica acessível para teste,
// gravando no banco de teste separado (binding MEGA_DB da prévia).
export const MEGA_START_ISO = '2026-12-28T00:00:00-03:00';
export const MEGA_END_ISO = '2027-01-01T10:00:00-03:00';
// Limite por rede: generoso para família/Wi-Fi compartilhado; a trava
// principal de "uma aposta por pessoa" é o WhatsApp único.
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

async function ensureTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS mega_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nick TEXT NOT NULL,
    whatsapp TEXT NOT NULL UNIQUE,
    numbers TEXT NOT NULL,
    ip_hash TEXT NOT NULL,
    cookie_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`).run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_mega_entries_ip ON mega_entries(ip_hash)').run();
}

export function megaStatus(request) {
  return reply(200, { entered: Boolean(cookieValue(request, COOKIE_NAME)) });
}

export async function submit(request, env) {
  const url = new URL(request.url);
  const isPreview = url.hostname.endsWith('.pages.dev');
  const now = Date.now();
  if (!isPreview) {
    if (now < Date.parse(MEGA_START_ISO)) return reply(403, {error:'As apostas ainda não abriram. Elas começam dia 28/12.'});
    if (now >= Date.parse(MEGA_END_ISO)) return reply(403, {error:'As apostas foram encerradas. Boa sorte! 🍀'});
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
  // domínio oficial; lá o token é opcional (banco de teste separado).
  const secret = env.TURNSTILE_SECRET || env.TURNSTILE_SECRET_KEY;
  if (!isPreview || body.turnstileToken) {
    if (typeof secret !== 'string' || !secret.trim()) return reply(503, {error:'Verificação de segurança indisponível.'});
    const ok = await verifyTurnstile(body.turnstileToken, secret, request, {action:'mega_virada', allowPreview:isPreview});
    if (!ok && !isPreview) return reply(403, {error:'Não foi possível verificar o acesso. Atualize a página e tente novamente.'});
  }
  const db = env.MEGA_DB;
  try {
    await ensureTable(db);
    const existing = await db.prepare('SELECT id FROM mega_entries WHERE whatsapp = ?').bind(whatsapp).first();
    if (existing) return reply(409, {error:'Esse WhatsApp já tem uma aposta registrada. É uma aposta por pessoa — boa sorte! 🍀'});
    const salt = adminSecret(env) || 'bbr-mega-virada';
    const ip = request.headers.get('CF-Connecting-IP') || 'sem-ip';
    const ipHash = await sha256(salt + ':mega-ip:' + ip);
    const ipCount = await db.prepare('SELECT COUNT(*) AS total FROM mega_entries WHERE ip_hash = ?').bind(ipHash).first();
    if ((ipCount?.total || 0) >= MAX_ENTRIES_PER_IP) return reply(429, {error:'Limite de apostas desta rede atingido.'});
    let token = cookieValue(request, COOKIE_NAME);
    if (!token) token = crypto.randomUUID();
    const cookieHash = await sha256(salt + ':mega-cookie:' + token);
    const numbersText = numbers.map(n => String(n).padStart(2, '0')).join(' ');
    await db.prepare('INSERT INTO mega_entries (nick, whatsapp, numbers, ip_hash, cookie_hash) VALUES (?, ?, ?, ?, ?)')
      .bind(nick, whatsapp, numbersText, ipHash, cookieHash).run();
    const maxAge = Math.max(3600, Math.floor((Date.parse(MEGA_END_ISO) - now) / 1000) + 7 * 86400);
    return reply(201, {ok:true, numbers:numbersText},
      {'Set-Cookie': `${COOKIE_NAME}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`});
  } catch (err) {
    if (String(err?.message || '').includes('UNIQUE')) {
      return reply(409, {error:'Esse WhatsApp já tem uma aposta registrada. É uma aposta por pessoa — boa sorte! 🍀'});
    }
    return reply(503, {error:'Não foi possível salvar sua aposta. Tente novamente.'});
  }
}

export async function results(request, env) {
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
  try {
    await ensureTable(env.MEGA_DB);
    const data = await env.MEGA_DB.prepare(
      'SELECT nick, whatsapp, numbers, created_at FROM mega_entries ORDER BY id'
    ).all();
    return reply(200, {total: data.results.length, entries: data.results});
  } catch {
    return reply(503, {error:'Resultados indisponíveis.'});
  }
}
