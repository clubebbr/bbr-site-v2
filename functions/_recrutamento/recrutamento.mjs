import { verifyTurnstile } from '../_awards/turnstile.mjs';
import { normalizeWhatsapp } from '../_mega/mega.mjs';

// ===== Recrutamento BBR =====
// Formulário público em /recrutamento: o jogador informa tag + WhatsApp e
// pode indicar preferência por um clube (ou sem preferência); o servidor
// valida a tag na API oficial (via Worker bbr-api, que guarda a chave da
// Supercell — ela nunca chega ao Pages nem ao navegador) e grava no D1
// (RECRUTAMENTO_DB). Não há indicação automática de clube.
// O WhatsApp só aparece no painel /recrutamento/painel (mesma chave do
// painel do Awards/Mega). Zero KV, zero R2: só linhas de texto no D1.
//
// RECRUTAMENTO_DB: produção usa bbr-recrutamento e a prévia usa
// bbr-recrutamento-preview (bindings separados por ambiente).

const BBR_API_BASE = 'https://bbr-api.clubebrawlersbrasil.workers.dev/v1';
const TAG_PATTERN = /^[0289PYLQGRJCUV]{3,15}$/;
const MAX_ENTRIES_PER_IP = 5;
export const STATUSES = ['novo', 'contatado', 'entrou', 'lista de espera', 'recusado'];

// Clubes da BBR na ordem do site (script.js), com os requisitos que a
// home mostra nos cards. A preferência do jogador é validada contra esta
// lista; o nome gravado vem daqui, nunca do navegador.
export const BBR_CLUBS = [
  { tag: '882UJP9GR', name: 'BBR | ESPORTS', requirement: 'Lendária 1+' },
  { tag: 'CQYU8RQP', name: 'BBR | Elite', requirement: '100 mil+ troféus' },
  { tag: '882GLYJ8C', name: 'BBR¹', requirement: '20 mil+ troféus' },
  { tag: '2GLJJJQU9', name: 'BBR²', requirement: '20 mil+ troféus' },
  { tag: '2GP2RLLVL', name: 'BBR³', requirement: '20 mil+ troféus' },
  { tag: '2UCVYQGGP', name: 'BBR⁴', requirement: '20 mil+ troféus' },
  { tag: '2GLJJVJ9V', name: 'BBR⁵', requirement: 'Sem requisitos mínimos' },
];
const CLUBS_BY_TAG = new Map(BBR_CLUBS.map(c => [c.tag, c]));

// Preferência de clube: vazio/ausente = sem preferência (null). Qualquer
// outro valor precisa ser a tag de um clube da BBR da lista acima.
export function normalizePreference(raw) {
  if (raw === undefined || raw === null || raw === '') return { ok: true, club: null };
  if (typeof raw !== 'string') return { ok: false, club: null };
  const club = CLUBS_BY_TAG.get(raw.trim().replace(/^#/, '').toUpperCase());
  return club ? { ok: true, club } : { ok: false, club: null };
}

const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const reply = (status, data, extra = {}) => new Response(JSON.stringify(data), { status, headers: { ...headers, ...extra } });

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function adminSecret(env) {
  // Mesma chave do painel do Awards/Mega (a prévia usa o nome ...SECRET2).
  for (const key of ['RECRUTAMENTO_ADMIN_SECRET', 'MEGA_ADMIN_SECRET', 'AWARDS_ADMIN_SECRET', 'AWARDS_ADMIN_SECRET2']) {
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
function sameOriginStrict(request) {
  const origin = request.headers.get('Origin');
  try { return Boolean(origin) && new URL(origin).host === new URL(request.url).host; }
  catch { return false; }
}

// Normaliza a tag como o Worker bbr-api: sem #, maiúsculas, O vira 0.
export function normalizeTag(raw) {
  if (typeof raw !== 'string') return '';
  const tag = raw.trim().replace(/^#/, '').replace(/\s+/g, '').toUpperCase().replace(/O/g, '0');
  return TAG_PATTERN.test(tag) ? tag : '';
}

export { normalizeWhatsapp };

async function fetchJson(url, fetcher) {
  const res = await fetcher(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) {
    const err = new Error('upstream ' + res.status);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

// Busca só o jogador no Worker bbr-api (cache de 5 min lá). Sem indicação
// automática de clube, não há consulta de vagas. fetcher injetável p/ teste.
export async function fetchPlayer(tag, fetcher = fetch) {
  return fetchJson(`${BBR_API_BASE}/players/${encodeURIComponent(tag)}`, fetcher);
}

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS recrutamento_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tag TEXT NOT NULL UNIQUE,
    nick TEXT NOT NULL,
    whatsapp TEXT NOT NULL,
    trophies INTEGER NOT NULL DEFAULT 0,
    current_club TEXT,
    current_club_tag TEXT,
    preferred_club TEXT,
    preferred_club_tag TEXT,
    status TEXT NOT NULL DEFAULT 'novo',
    admin_note TEXT NOT NULL DEFAULT '',
    ip_hash TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`;
let tableReady = false;
async function ensureTable(db) {
  if (tableReady) return;
  await db.prepare(CREATE_TABLE).run();
  // Migração: tabelas criadas antes da preferência de clube (21/12/2026)
  // ganham as colunas novas sem perder os cadastros existentes. As colunas
  // antigas de indicação (suggested_club etc.) ficam no banco, sem uso.
  const cols = await db.prepare(
    "SELECT name FROM pragma_table_info('recrutamento_entries')"
  ).all();
  const names = new Set((cols.results || []).map(r => r.name));
  if (!names.has('preferred_club')) {
    await db.prepare('ALTER TABLE recrutamento_entries ADD COLUMN preferred_club TEXT').run();
  }
  if (!names.has('preferred_club_tag')) {
    await db.prepare('ALTER TABLE recrutamento_entries ADD COLUMN preferred_club_tag TEXT').run();
  }
  tableReady = true;
}

export async function submit(request, env, fetcher = fetch) {
  const url = new URL(request.url);
  const isPreview = url.hostname.endsWith('.pages.dev');
  if (!env.RECRUTAMENTO_DB) return reply(503, { error: 'Formulário indisponível no momento.' });
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) return reply(415, { error: 'Formato inválido.' });
  if (!originOk(request)) return reply(403, { error: 'Origem inválida.' });
  let body;
  try { body = await request.json(); } catch { return reply(400, { error: 'Dados inválidos.' }); }
  const tag = normalizeTag(body?.tag);
  if (!tag) return reply(400, { error: 'Confira sua tag: ela fica no seu perfil do Brawl Stars, ex.: #2PP0VGR8Q.' });
  const whatsapp = normalizeWhatsapp(body?.whatsapp);
  if (!whatsapp) return reply(400, { error: 'Confira seu WhatsApp: informe DDD + número, ex.: (11) 98765-4321.' });
  const preference = normalizePreference(body?.preferredClubTag);
  if (!preference.ok) return reply(400, { error: 'Clube de preferência inválido. Escolha um clube da lista ou deixe sem preferência.' });
  // Turnstile anti-robô. Na prévia o widget pode não carregar fora do
  // domínio oficial; lá o token é opcional (banco de prévia separado).
  const secret = env.TURNSTILE_SECRET || env.TURNSTILE_SECRET_KEY;
  if (!isPreview || body.turnstileToken) {
    if (typeof secret !== 'string' || !secret.trim()) return reply(503, { error: 'Verificação de segurança indisponível.' });
    const ok = await verifyTurnstile(body.turnstileToken, secret, request, { action: 'recrutamento', allowPreview: isPreview });
    if (!ok && !isPreview) return reply(403, { error: 'Não foi possível verificar o acesso. Atualize a página e tente novamente.' });
  }

  let player;
  try {
    player = await fetchPlayer(tag, fetcher);
  } catch (err) {
    if (err?.status === 404) return reply(400, { error: 'Tag não encontrada no Brawl Stars. Confira e tente de novo.' });
    return reply(502, { error: 'Não foi possível conferir sua tag agora. Tente novamente em instantes.' });
  }
  const nick = String(player?.name || '').trim();
  if (!nick) return reply(502, { error: 'Não foi possível conferir sua tag agora. Tente novamente em instantes.' });
  const trophies = Number(player?.trophies) || 0;
  const currentClub = player?.club?.name ? String(player.club.name) : null;
  const currentClubTag = player?.club?.tag ? String(player.club.tag).replace(/^#/, '').toUpperCase() : null;

  const db = env.RECRUTAMENTO_DB;
  try {
    await ensureTable(db);
    const salt = adminSecret(env) || 'bbr-recrutamento';
    const ip = request.headers.get('CF-Connecting-IP') || 'sem-ip';
    const ipHash = await sha256(salt + ':recrutamento-ip:' + ip);
    const existing = await db.prepare(
      'SELECT id, status FROM recrutamento_entries WHERE tag = ?'
    ).bind(tag).first();
    if (!existing) {
      const ipCount = await db.prepare(
        'SELECT COUNT(*) AS total FROM recrutamento_entries WHERE ip_hash = ?'
      ).bind(ipHash).first();
      if ((ipCount?.total || 0) >= MAX_ENTRIES_PER_IP) {
        return reply(429, { error: 'Limite de cadastros desta rede atingido.' });
      }
    }
    // Uma linha por tag: reenviar atualiza os dados (número novo, troféus,
    // preferência) sem duplicar e sem apagar observação do adm. Se já
    // tinha sido recusado ou já entrou e se cadastrou de novo, volta para
    // "novo" para o adm ver; os outros status são mantidos.
    await db.prepare(`INSERT INTO recrutamento_entries
        (tag, nick, whatsapp, trophies, current_club, current_club_tag,
         preferred_club, preferred_club_tag, ip_hash)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(tag) DO UPDATE SET
        nick = excluded.nick,
        whatsapp = excluded.whatsapp,
        trophies = excluded.trophies,
        current_club = excluded.current_club,
        current_club_tag = excluded.current_club_tag,
        preferred_club = excluded.preferred_club,
        preferred_club_tag = excluded.preferred_club_tag,
        ip_hash = excluded.ip_hash,
        status = CASE WHEN recrutamento_entries.status IN ('recusado', 'entrou')
                      THEN 'novo' ELSE recrutamento_entries.status END,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`)
      .bind(tag, nick, whatsapp, trophies, currentClub, currentClubTag,
        preference.club?.name ?? null, preference.club?.tag ?? null, ipHash).run();
    return reply(existing ? 200 : 201, {
      ok: true,
      updated: Boolean(existing),
      nick,
      trophies,
      preferredClub: preference.club?.name ?? null,
      preferredClubTag: preference.club?.tag ?? null,
    });
  } catch {
    return reply(503, { error: 'Não foi possível salvar seu cadastro. Tente novamente.' });
  }
}

// Autenticação do painel: mesma chave do painel do Awards/Mega.
// Retorna uma Response de erro ou null se estiver autorizado.
async function adminAuthError(request, env) {
  const secret = adminSecret(env);
  if (secret.length < 32) return reply(503, { error: 'Painel não configurado.' });
  const supplied = request.headers.get('Authorization') || '';
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  const expected = await crypto.subtle.sign('HMAC', key, encoder.encode('Bearer ' + secret));
  if (!await crypto.subtle.verify('HMAC', key, expected, encoder.encode(supplied))) {
    return reply(401, { error: 'Acesso não autorizado.' });
  }
  if (!env.RECRUTAMENTO_DB) return reply(503, { error: 'Painel não configurado.' });
  return null;
}

export async function list(request, env) {
  const authError = await adminAuthError(request, env);
  if (authError) return authError;
  try {
    await ensureTable(env.RECRUTAMENTO_DB);
    const data = await env.RECRUTAMENTO_DB.prepare(
      `SELECT id, tag, nick, whatsapp, trophies, current_club,
              preferred_club, preferred_club_tag,
              status, admin_note, created_at, updated_at
       FROM recrutamento_entries
       ORDER BY updated_at DESC, id DESC
       LIMIT 500`
    ).all();
    const entries = data.results || [];
    return reply(200, { total: entries.length, entries });
  } catch {
    return reply(503, { error: 'Lista indisponível.' });
  }
}

// Atualiza status e/ou observação do adm pelo painel.
export async function updateEntry(request, env) {
  const authError = await adminAuthError(request, env);
  if (authError) return authError;
  if (!sameOriginStrict(request)) return reply(403, { error: 'Origem inválida.' });
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    return reply(415, { error: 'Formato inválido.' });
  }
  let body;
  try { body = await request.json(); } catch { return reply(400, { error: 'Dados inválidos.' }); }
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id <= 0) return reply(400, { error: 'Cadastro inválido.' });
  const hasStatus = typeof body?.status === 'string';
  const hasNote = typeof body?.adminNote === 'string';
  if (!hasStatus && !hasNote) return reply(400, { error: 'Nada para atualizar.' });
  if (hasStatus && !STATUSES.includes(body.status)) return reply(400, { error: 'Status inválido.' });
  const note = hasNote ? body.adminNote.trim().slice(0, 500) : null;
  try {
    await ensureTable(env.RECRUTAMENTO_DB);
    const sets = [];
    const binds = [];
    if (hasStatus) { sets.push('status = ?'); binds.push(body.status); }
    if (hasNote) { sets.push('admin_note = ?'); binds.push(note); }
    // updated_at é o último (re)envio do jogador e ordena a lista; mexer
    // no status/observação não deve jogar o cadastro para o topo.
    const result = await env.RECRUTAMENTO_DB.prepare(
      `UPDATE recrutamento_entries SET ${sets.join(', ')} WHERE id = ?`
    ).bind(...binds, id).run();
    if (!result?.meta?.changes) return reply(404, { error: 'Cadastro não encontrado.' });
    return reply(200, { ok: true, id, status: hasStatus ? body.status : undefined, adminNote: hasNote ? note : undefined });
  } catch {
    return reply(503, { error: 'Não foi possível atualizar. Tente novamente.' });
  }
}

// Apaga um cadastro pelo painel (confirmação mostra nick + tag na tela).
export async function deleteEntry(request, env) {
  const authError = await adminAuthError(request, env);
  if (authError) return authError;
  if (!sameOriginStrict(request)) return reply(403, { error: 'Origem inválida.' });
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    return reply(415, { error: 'Formato inválido.' });
  }
  let body;
  try { body = await request.json(); } catch { return reply(400, { error: 'Dados inválidos.' }); }
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id <= 0) return reply(400, { error: 'Cadastro inválido.' });
  try {
    await ensureTable(env.RECRUTAMENTO_DB);
    const result = await env.RECRUTAMENTO_DB.prepare(
      'DELETE FROM recrutamento_entries WHERE id = ?'
    ).bind(id).run();
    if (!result?.meta?.changes) return reply(404, { error: 'Cadastro não encontrado.' });
    return reply(200, { ok: true, id });
  } catch {
    return reply(503, { error: 'Não foi possível apagar. Tente novamente.' });
  }
}
