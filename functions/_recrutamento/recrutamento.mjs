import { verifyTurnstile } from '../_awards/turnstile.mjs';
import { normalizeWhatsapp } from '../_mega/mega.mjs';

// ===== Recrutamento BBR =====
// Formulário público em /recrutamento: o jogador informa tag + WhatsApp,
// o servidor valida a tag na API oficial (via Worker bbr-api, que guarda a
// chave da Supercell — ela nunca chega ao Pages nem ao navegador), indica
// o clube da BBR compatível com vaga e grava no D1 (RECRUTAMENTO_DB).
// O WhatsApp só aparece no painel /recrutamento/painel (mesma chave do
// painel do Awards/Mega). Zero KV, zero R2: só linhas de texto no D1.
//
// Prévia (21/12/2026): RECRUTAMENTO_DB está ligado SÓ no ambiente preview
// (banco bbr-recrutamento-preview). Produção não tem esse binding, então
// mesmo que este código fosse publicado sem o binding de produção, o
// formulário responderia "indisponível" em vez de gravar em outro banco.

const BBR_API_BASE = 'https://bbr-api.clubebrawlersbrasil.workers.dev/v1';
const TAG_PATTERN = /^[0289PYLQGRJCUV]{3,15}$/;
const MAX_ENTRIES_PER_IP = 5;
export const STATUSES = ['novo', 'contatado', 'entrou', 'lista de espera', 'recusado'];

// Clubes da BBR em ordem de "nível" para a indicação. O requisito de
// troféus vem do próprio clube na API (requiredTrophies), igual ao que a
// home mostra; os valores abaixo são só fallback se a API não trouxer.
// - ESPORTS fica fora da indicação automática: o requisito dele no site é
//   "Lendária 1+" (ranqueado), que não dá para conferir só pelos troféus.
//   Quem já está no ESPORTS é reconhecido como membro atual.
// - BBR⁵ é "sem requisitos mínimos" no site, então entra com mínimo 0
//   (a API do clube marca 10 mil, mas quem decide é o adm no contato).
const BBR_CLUBS = [
  { tag: 'CQYU8RQP', fallbackMin: 100000 }, // BBR | Elite — 100 mil+
  { tag: '882GLYJ8C', fallbackMin: 20000 }, // BBR¹
  { tag: '2GLJJJQU9', fallbackMin: 20000 }, // BBR²
  { tag: '2GP2RLLVL', fallbackMin: 20000 }, // BBR³
  { tag: '2UCVYQGGP', fallbackMin: 20000 }, // BBR⁴
  { tag: '2GLJJVJ9V', fallbackMin: 0 },     // BBR⁵ — sem requisitos
];
const ESPORTS_TAG = '882UJP9GR';
const ALL_BBR_TAGS = new Set([...BBR_CLUBS.map(c => c.tag), ESPORTS_TAG]);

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

// Indica o clube: o de maior nível que o jogador alcança pelos troféus E
// que tem vaga agora. Se todos os que ele alcança estão cheios, indica o
// de maior nível alcançado com vacancies=0 (lista de espera). clubs é um
// mapa tag -> {name, members, requiredTrophies} vindo da API; clube que
// falhou na consulta entra como desconhecido (vaga null) e não é indicado
// como "com vaga".
export function suggestClub(player, clubs) {
  const currentTag = String(player?.club?.tag || '').replace(/^#/, '').toUpperCase();
  if (ALL_BBR_TAGS.has(currentTag)) {
    const known = clubs?.[currentTag];
    return {
      alreadyMember: true,
      tag: currentTag,
      name: player.club.name || known?.name || 'BBR',
      vacancies: known ? Math.max(0, 30 - known.members) : null,
    };
  }
  const trophies = Number(player?.trophies) || 0;
  const eligible = [];
  for (const club of BBR_CLUBS) {
    const known = clubs?.[club.tag];
    if (!known) continue;
    const min = club.tag === '2GLJJVJ9V'
      ? 0
      : (Number.isFinite(known.requiredTrophies) ? known.requiredTrophies : club.fallbackMin);
    if (trophies >= min) {
      eligible.push({ tag: club.tag, name: known.name, vacancies: Math.max(0, 30 - known.members) });
    }
  }
  if (!eligible.length) return { alreadyMember: false, tag: null, name: null, vacancies: null };
  const withVacancy = eligible.find(c => c.vacancies > 0);
  const chosen = withVacancy || eligible[0];
  return { alreadyMember: false, tag: chosen.tag, name: chosen.name, vacancies: chosen.vacancies };
}

async function fetchJson(url, fetcher) {
  const res = await fetcher(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) {
    const err = new Error('upstream ' + res.status);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

// Busca jogador + os 7 clubes no Worker bbr-api (cache de 5 min lá).
// fetcher injetável para teste.
export async function fetchPlayerAndClubs(tag, fetcher = fetch) {
  const player = await fetchJson(`${BBR_API_BASE}/players/${encodeURIComponent(tag)}`, fetcher);
  const tags = [...BBR_CLUBS.map(c => c.tag), ESPORTS_TAG];
  const results = await Promise.allSettled(
    tags.map(t => fetchJson(`${BBR_API_BASE}/clubs/${t}`, fetcher))
  );
  const clubs = {};
  results.forEach((r, i) => {
    if (r.status === 'fulfilled' && r.value) {
      clubs[tags[i]] = {
        name: r.value.name || tags[i],
        members: Array.isArray(r.value.members) ? r.value.members.length : 30,
        requiredTrophies: Number(r.value.requiredTrophies),
      };
    }
  });
  return { player, clubs };
}

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS recrutamento_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tag TEXT NOT NULL UNIQUE,
    nick TEXT NOT NULL,
    whatsapp TEXT NOT NULL,
    trophies INTEGER NOT NULL DEFAULT 0,
    current_club TEXT,
    current_club_tag TEXT,
    suggested_club TEXT,
    suggested_club_tag TEXT,
    vacancies INTEGER,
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
  // Turnstile anti-robô. Na prévia o widget pode não carregar fora do
  // domínio oficial; lá o token é opcional (banco de prévia separado).
  const secret = env.TURNSTILE_SECRET || env.TURNSTILE_SECRET_KEY;
  if (!isPreview || body.turnstileToken) {
    if (typeof secret !== 'string' || !secret.trim()) return reply(503, { error: 'Verificação de segurança indisponível.' });
    const ok = await verifyTurnstile(body.turnstileToken, secret, request, { action: 'recrutamento', allowPreview: isPreview });
    if (!ok && !isPreview) return reply(403, { error: 'Não foi possível verificar o acesso. Atualize a página e tente novamente.' });
  }

  let player, clubs;
  try {
    ({ player, clubs } = await fetchPlayerAndClubs(tag, fetcher));
  } catch (err) {
    if (err?.status === 404) return reply(400, { error: 'Tag não encontrada no Brawl Stars. Confira e tente de novo.' });
    return reply(502, { error: 'Não foi possível conferir sua tag agora. Tente novamente em instantes.' });
  }
  const nick = String(player?.name || '').trim();
  if (!nick) return reply(502, { error: 'Não foi possível conferir sua tag agora. Tente novamente em instantes.' });
  const trophies = Number(player?.trophies) || 0;
  const currentClub = player?.club?.name ? String(player.club.name) : null;
  const currentClubTag = player?.club?.tag ? String(player.club.tag).replace(/^#/, '').toUpperCase() : null;
  const suggestion = suggestClub(player, clubs);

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
    // clube indicado) sem duplicar e sem apagar observação do adm. Se já
    // tinha sido recusado ou já entrou e se cadastrou de novo, volta para
    // "novo" para o adm ver; os outros status são mantidos.
    await db.prepare(`INSERT INTO recrutamento_entries
        (tag, nick, whatsapp, trophies, current_club, current_club_tag,
         suggested_club, suggested_club_tag, vacancies, ip_hash)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(tag) DO UPDATE SET
        nick = excluded.nick,
        whatsapp = excluded.whatsapp,
        trophies = excluded.trophies,
        current_club = excluded.current_club,
        current_club_tag = excluded.current_club_tag,
        suggested_club = excluded.suggested_club,
        suggested_club_tag = excluded.suggested_club_tag,
        vacancies = excluded.vacancies,
        ip_hash = excluded.ip_hash,
        status = CASE WHEN recrutamento_entries.status IN ('recusado', 'entrou')
                      THEN 'novo' ELSE recrutamento_entries.status END,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`)
      .bind(tag, nick, whatsapp, trophies, currentClub, currentClubTag,
        suggestion.name, suggestion.tag, suggestion.vacancies, ipHash).run();
    return reply(existing ? 200 : 201, {
      ok: true,
      updated: Boolean(existing),
      nick,
      trophies,
      alreadyMember: suggestion.alreadyMember,
      suggestedClub: suggestion.name,
      vacancies: suggestion.vacancies,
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
      `SELECT id, tag, nick, whatsapp, trophies, current_club, suggested_club,
              vacancies, status, admin_note, created_at, updated_at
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
