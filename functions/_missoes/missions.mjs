// Missões diárias BBR — fase de teste restrita a presidentes e
// vice-presidentes dos clubes (decisão do Fábio em 29/12/2026).
//
// Este módulo é compartilhado entre as Pages Functions
// (functions/api/missoes/*: sessão, cargo, ativação, resgate, ranking e
// verificação ao abrir a home) e o Worker bbr-api (lote de verificação a
// cada 15 min só de quem ativou, lendo as mesmas tabelas no D1 das contas).
// Sem KV e sem R2: ativações, partidas contadas e pontos vivem no
// BBR_ACCOUNTS_DB já existente, então nenhum binding novo é necessário.

export const BBR_API_BASE = 'https://bbr-api.clubebrawlersbrasil.workers.dev/v1';
export const BBR_CLUB_TAGS = ['882UJP9GR', 'CQYU8RQP', '882GLYJ8C', '2GLJJJQU9', '2GP2RLLVL', '2UCVYQGGP', '2GLJJVJ9V'];
export const CLAIM_WINDOW_MS = 24 * 60 * 60 * 1000;
export const VERIFY_THROTTLE_MS = 2 * 60 * 1000;

export function normalizeTag(value) {
  return String(value || '').replace(/^#/, '').toUpperCase().replace(/O/g, '0').replace(/[^A-Z0-9]/g, '');
}

// ---------------------------------------------------------------------------
// Dia da missão: 05:00 às 04:59 do dia seguinte, America/Sao_Paulo,
// alinhado ao reset diário do Brawl Stars (08:00 UTC = 05:00 em Brasília).
// ---------------------------------------------------------------------------

const SP_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

function spParts(date) {
  const parts = {};
  for (const part of SP_FORMAT.formatToParts(date)) parts[part.type] = part.value;
  return {
    year: Number(parts.year), month: Number(parts.month), day: Number(parts.day),
    hour: Number(parts.hour), minute: Number(parts.minute), second: Number(parts.second),
  };
}

// Converte um horário de parede em São Paulo para o instante UTC.
function spWallToUtc(year, month, day, hour) {
  let guess = Date.UTC(year, month - 1, day, hour, 0, 0);
  for (let i = 0; i < 2; i += 1) {
    const p = spParts(new Date(guess));
    const seen = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    guess += Date.UTC(year, month - 1, day, hour, 0, 0) - seen;
  }
  return guess;
}

function dateKey(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function shiftDateKey(key, days) {
  const [y, m, d] = key.split('-').map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + days));
  return dateKey(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
}

// Janela [start, end) do dia da missão identificado pela data (YYYY-MM-DD)
// em que ele começa às 05:00 de São Paulo.
export function missionWindow(missionDate) {
  const [y, m, d] = missionDate.split('-').map(Number);
  const start = spWallToUtc(y, m, d, 5);
  return { missionDate, start, end: start + 24 * 60 * 60 * 1000 };
}

// Dia da missão vigente num instante: antes das 05:00 ainda é o dia anterior.
export function currentMissionDay(now = Date.now()) {
  const p = spParts(new Date(now));
  const today = dateKey(p.year, p.month, p.day);
  const missionDate = p.hour < 5 ? shiftDateKey(today, -1) : today;
  return missionWindow(missionDate);
}

// ---------------------------------------------------------------------------
// Catálogo v1 (teste): 3 missões/dia, tudo verificável no histórico oficial.
// A média gira entre os modos 3x3 principais e a difícil alterna entre
// destaque e trio com outro membro da BBR. Sem exigir Ranqueado.
// ---------------------------------------------------------------------------

const MEDIUM_MODES = [
  { mode: 'gemGrab', label: 'Pique-Gema' },
  { mode: 'brawlBall', label: 'Fute-Brawl' },
  { mode: 'heist', label: 'Roubo' },
  { mode: 'bounty', label: 'Caça-Estrelas' },
  { mode: 'hotZone', label: 'Zona Estratégica' },
  { mode: 'knockout', label: 'Nocaute' },
];

export const MODES_3V3 = new Set([
  'gemGrab', 'brawlBall', 'heist', 'bounty', 'hotZone', 'knockout',
  'wipeout', 'basketBrawl', 'volleyBrawl', 'paintBrawl', 'trophyEscape',
]);

function dayNumber(missionDate) {
  const [y, m, d] = missionDate.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export function missionsForDay(missionDate) {
  const n = dayNumber(missionDate);
  const medium = MEDIUM_MODES[((n % MEDIUM_MODES.length) + MEDIUM_MODES.length) % MEDIUM_MODES.length];
  const hardIsStar = ((n % 2) + 2) % 2 === 0;
  return [
    {
      id: 'facil', level: 'Fácil', kind: 'win3v3', points: 10, target: 2,
      title: 'Vença 2 partidas 3x3',
      description: 'Qualquer modo 3x3 vale.',
    },
    {
      id: 'media', level: 'Média', kind: 'winMode', mode: medium.mode, points: 20, target: 3,
      title: `Vença 3 partidas em ${medium.label}`,
      description: 'O modo da missão média muda todo dia.',
    },
    hardIsStar
      ? {
          id: 'dificil', level: 'Difícil', kind: 'star', points: 30, target: 2,
          title: 'Seja o CRAQUE 2 vezes',
          description: 'Só conta em vitória.',
        }
      : {
          id: 'dificil', level: 'Difícil', kind: 'trio', points: 30, target: 2,
          title: 'Vença 2 partidas em trio com a BBR',
          description: 'Com pelo menos outro membro de um clube BBR no seu time.',
        },
  ];
}

// ---------------------------------------------------------------------------
// Cargo: só presidente/vice-presidente entra no teste. A fonte é a lista de
// membros dos 7 clubes (mesma que monta a bio padrão do perfil), buscada no
// Worker bbr-api, que mantém cache de 5 min por clube.
// ---------------------------------------------------------------------------

export function findEligibleRole(clubs, playerTag) {
  const tag = normalizeTag(playerTag);
  for (const club of clubs || []) {
    const members = Array.isArray(club?.members) ? club.members : [];
    const member = members.find(m => normalizeTag(m.tag) === tag);
    if (!member) continue;
    const role = String(member.role || '').toLowerCase().replace(/[^a-z]/g, '');
    if (role === 'president' || role === 'vicepresident') {
      return {
        role: role === 'president' ? 'Presidente' : 'Vice-presidente',
        clubName: club.name || 'Clube BBR',
        clubTag: normalizeTag(club.tag),
        memberName: member.name || '',
      };
    }
    return null; // Está num clube BBR, mas sem cargo de liderança.
  }
  return null;
}

export function bbrMemberTags(clubs) {
  const tags = new Set();
  for (const club of clubs || []) {
    for (const member of club?.members || []) tags.add(normalizeTag(member.tag));
  }
  return tags;
}

// Busca os 7 clubes. Se algum falhar e o jogador não for encontrado nos
// demais, lança erro (fail closed): melhor esconder o bloco por instantes
// do que liberar ou barrar alguém pelo clube que não respondeu.
export async function fetchClubs(fetchFn = fetch) {
  const results = await Promise.allSettled(BBR_CLUB_TAGS.map(async tag => {
    const response = await fetchFn(`${BBR_API_BASE}/clubs/${tag}`);
    if (!response.ok) throw new Error(`clube ${tag}: HTTP ${response.status}`);
    return response.json();
  }));
  const clubs = results.filter(r => r.status === 'fulfilled').map(r => r.value);
  return { clubs, failures: results.length - clubs.length };
}

let clubsCache = { at: 0, promise: null };
export function fetchClubsCached(fetchFn = fetch, now = Date.now()) {
  if (clubsCache.promise && now - clubsCache.at < 5 * 60 * 1000) return clubsCache.promise;
  clubsCache = {
    at: now,
    promise: fetchClubs(fetchFn).catch(error => {
      clubsCache = { at: 0, promise: null };
      throw error;
    }),
  };
  return clubsCache.promise;
}

export async function eligibilityFor(playerTag, fetchFn = fetch) {
  const { clubs, failures } = await fetchClubsCached(fetchFn);
  const eligible = findEligibleRole(clubs, playerTag);
  if (!eligible && failures > 0) {
    const error = new Error('Não foi possível confirmar o cargo agora.');
    error.code = 'role-unavailable';
    throw error;
  }
  return { eligible, clubs };
}

// ---------------------------------------------------------------------------
// Histórico de batalhas: avaliação anti-farm.
// Só conta vitória depois da ativação, dentro do dia da missão, fora de
// amistosa/personalizada. Cada partida entra uma vez por missão (PK no D1).
// ---------------------------------------------------------------------------

export function parseBattleTime(value) {
  const match = String(value || '').match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/);
  if (!match) return NaN;
  const [, y, mo, d, h, mi, s] = match.map(Number);
  return Date.UTC(y, mo - 1, d, h, mi, s);
}

export function battleKey(item) {
  const battle = item?.battle || {};
  const teams = Array.isArray(battle.teams)
    ? battle.teams.flat().map(p => normalizeTag(p.tag)).sort().join(',')
    : '';
  return [
    item?.battleTime || '', item?.event?.mode || '', battle.type || '',
    battle.result || '', normalizeTag(battle.starPlayer?.tag), teams,
  ].join('|');
}

function teammatesOf(item, playerTag) {
  const teams = item?.battle?.teams;
  if (!Array.isArray(teams)) return [];
  const tag = normalizeTag(playerTag);
  const team = teams.find(t => Array.isArray(t) && t.some(p => normalizeTag(p.tag) === tag));
  return team ? team.map(p => normalizeTag(p.tag)).filter(t => t !== tag) : [];
}

// mission: definição do catálogo (kind/mode/target). activation: linha do D1
// com activated_at e mission_date. bbrTags: Set de tags dos membros BBR.
export function battleCounts(mission, activation, item, playerTag, bbrTags) {
  const battle = item?.battle || {};
  if (battle.type === 'friendly') return false;
  if (battle.result !== 'victory') return false;
  const at = parseBattleTime(item?.battleTime);
  if (!Number.isFinite(at)) return false;
  const { start, end } = missionWindow(activation.mission_date);
  if (at < start || at >= end) return false;
  if (at <= Date.parse(activation.activated_at)) return false;
  const mode = item?.event?.mode || '';
  switch (mission.kind) {
    case 'win3v3':
      return MODES_3V3.has(mode);
    case 'winMode':
      return mode === mission.mode;
    case 'star':
      return normalizeTag(battle.starPlayer?.tag) === normalizeTag(playerTag);
    case 'trio':
      return teammatesOf(item, playerTag).some(tag => bbrTags && bbrTags.has(tag));
    default:
      return false;
  }
}

// ---------------------------------------------------------------------------
// D1: tabelas, ativação, progresso, resgate e ranking mensal.
// ---------------------------------------------------------------------------

export async function ensureMissionTables(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS mission_activations (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL,
      player_tag TEXT NOT NULL,
      mission_date TEXT NOT NULL,
      mission_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      points INTEGER NOT NULL,
      target INTEGER NOT NULL,
      activated_at TEXT NOT NULL,
      completed_at TEXT,
      claim_deadline TEXT,
      claimed_at TEXT,
      last_checked_at TEXT,
      UNIQUE (account_id, mission_date, mission_id)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS mission_battles (
      activation_id TEXT NOT NULL,
      battle_key TEXT NOT NULL,
      battle_time TEXT NOT NULL,
      counted_at TEXT NOT NULL,
      PRIMARY KEY (activation_id, battle_key)
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_mission_activations_account ON mission_activations (account_id, mission_date)'),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_mission_activations_open ON mission_activations (claimed_at, completed_at, last_checked_at)'),
  ]);
}

export async function activationProgress(db, activationId) {
  const row = await db.prepare(
    'SELECT COUNT(*) AS total FROM mission_battles WHERE activation_id = ?'
  ).bind(activationId).first();
  return Number(row?.total || 0);
}

// Aplica um histórico de batalhas a uma ativação: grava as partidas que
// contam (uma vez cada), marca conclusão e abre a janela de resgate de 24h
// a partir do momento em que o site detecta a conclusão.
export async function applyBattlelog(db, activation, items, bbrTags, now = Date.now(), options = {}) {
  const mission = missionsForDay(activation.mission_date).find(m => m.id === activation.mission_id);
  let progress = Number.isFinite(options.knownProgress)
    ? options.knownProgress
    : await activationProgress(db, activation.id);
  const touch = async () => {
    if (options.deferTouch) return;
    await db.prepare('UPDATE mission_activations SET last_checked_at = ? WHERE id = ?')
      .bind(new Date(now).toISOString(), activation.id).run();
  };
  if (!mission || activation.completed_at || progress >= activation.target) {
    await touch();
    return progress;
  }
  // Um batch só para todas as partidas novas: no plano gratuito são 50
  // consultas D1 por invocação e batch conta como uma.
  const qualifying = [...(items || [])]
    .sort((a, b) => parseBattleTime(a.battleTime) - parseBattleTime(b.battleTime))
    .filter(item => battleCounts(mission, activation, item, activation.player_tag, bbrTags));
  if (qualifying.length) {
    const results = await db.batch(qualifying.map(item => db.prepare(
      'INSERT OR IGNORE INTO mission_battles (activation_id, battle_key, battle_time, counted_at) VALUES (?, ?, ?, ?)'
    ).bind(activation.id, battleKey(item), String(item.battleTime || ''), new Date(now).toISOString())));
    progress += results.reduce((sum, r) => sum + Number(r?.meta?.changes || 0), 0);
  }
  if (progress >= activation.target) {
    await db.prepare(
      'UPDATE mission_activations SET completed_at = ?, claim_deadline = ?, last_checked_at = ? WHERE id = ? AND completed_at IS NULL'
    ).bind(
      new Date(now).toISOString(),
      new Date(now + CLAIM_WINDOW_MS).toISOString(),
      new Date(now).toISOString(),
      activation.id
    ).run();
  } else {
    await touch();
  }
  return Math.min(progress, activation.target);
}

export function missionState(activation, progress, now = Date.now()) {
  if (!activation) return 'available';
  if (activation.claimed_at) return 'claimed';
  if (activation.completed_at) {
    return Date.parse(activation.claim_deadline) >= now ? 'completed' : 'expired';
  }
  return progress > 0 ? 'active' : 'active';
}

// Ranking do mês da missão (pontos resgatados). Desempate: mais missões
// difíceis resgatadas, depois quem resgatou primeiro no mês.
// O nick exibido é o atual: player_name_snapshot (atualizado a cada coleta
// dos clubes) tem prioridade sobre accounts.player_name, que é o nick da
// época do convite/cadastro e nunca muda quando o jogador troca de nick.
export async function monthlyRanking(db, monthKey) {
  let rows;
  try {
    const result = await db.prepare(
      `SELECT a.account_id,
              COALESCE(snap.name, acc.player_name) AS name,
              acc.player_tag AS tag,
              SUM(a.points) AS points,
              SUM(CASE WHEN a.mission_id = 'dificil' THEN 1 ELSE 0 END) AS hard,
              MIN(a.claimed_at) AS first_claim
         FROM mission_activations a
         JOIN accounts acc ON acc.id = a.account_id
         LEFT JOIN player_name_snapshot snap ON snap.player_tag = acc.player_tag
        WHERE a.claimed_at IS NOT NULL AND substr(a.mission_date, 1, 7) = ?
        GROUP BY a.account_id`
    ).bind(monthKey).all();
    rows = result.results || [];
  } catch {
    // Banco sem player_name_snapshot (prévia): cai para o nick da conta.
    try {
      const result = await db.prepare(
        `SELECT a.account_id, acc.player_name AS name, acc.player_tag AS tag,
                SUM(a.points) AS points,
                SUM(CASE WHEN a.mission_id = 'dificil' THEN 1 ELSE 0 END) AS hard,
                MIN(a.claimed_at) AS first_claim
           FROM mission_activations a
           JOIN accounts acc ON acc.id = a.account_id
          WHERE a.claimed_at IS NOT NULL AND substr(a.mission_date, 1, 7) = ?
          GROUP BY a.account_id`
      ).bind(monthKey).all();
      rows = result.results || [];
    } catch {
    const result = await db.prepare(
      `SELECT account_id, player_tag AS tag, player_tag AS name,
              SUM(points) AS points,
              SUM(CASE WHEN mission_id = 'dificil' THEN 1 ELSE 0 END) AS hard,
              MIN(claimed_at) AS first_claim
         FROM mission_activations
        WHERE claimed_at IS NOT NULL AND substr(mission_date, 1, 7) = ?
        GROUP BY account_id`
    ).bind(monthKey).all();
    rows = result.results || [];
    }
  }
  return rows
    .map(r => ({
      accountId: r.account_id, name: r.name, tag: r.tag,
      points: Number(r.points || 0), hard: Number(r.hard || 0),
      firstClaim: r.first_claim || '',
    }))
    .sort((a, b) =>
      b.points - a.points || b.hard - a.hard ||
      String(a.firstClaim).localeCompare(String(b.firstClaim)) ||
      String(a.name).localeCompare(String(b.name), 'pt-BR'));
}

async function loadActivations(db, accountId, missionDate) {
  const yesterday = shiftDateKey(missionDate, -1);
  const { results } = await db.prepare(
    `SELECT * FROM mission_activations
      WHERE account_id = ? AND mission_date IN (?, ?)
      ORDER BY mission_date, mission_id`
  ).bind(accountId, missionDate, yesterday).all();
  return results || [];
}

export async function fetchBattlelog(playerTag, fetchFn = fetch) {
  const response = await fetchFn(`${BBR_API_BASE}/players/${normalizeTag(playerTag)}/battlelog`);
  if (!response.ok) {
    const error = new Error(`battlelog HTTP ${response.status}`);
    error.code = 'battlelog-unavailable';
    throw error;
  }
  const data = await response.json();
  return Array.isArray(data?.items) ? data.items : [];
}

// Estado completo do bloco para um membro já confirmado elegível.
// Verifica o progresso ao abrir a home (com trava de 2 min entre consultas
// ao histórico; o lote do Worker cobre quem não abre o site).
export async function missionsStatus(db, user, eligible, clubs, { fetchFn = fetch, now = Date.now() } = {}) {
  await ensureMissionTables(db);
  const day = currentMissionDay(now);
  let activations = await loadActivations(db, user.id, day.missionDate);

  const open = activations.filter(a => !a.completed_at && !a.claimed_at);
  const stale = open.some(a =>
    !a.last_checked_at || now - Date.parse(a.last_checked_at) >= VERIFY_THROTTLE_MS);
  let verificationError = false;
  if (open.length && stale) {
    try {
      const items = await fetchBattlelog(user.player_tag, fetchFn);
      const tags = bbrMemberTags(clubs);
      for (const activation of open) {
        await applyBattlelog(db, activation, items, tags, now);
      }
      activations = await loadActivations(db, user.id, day.missionDate);
    } catch (error) {
      console.error('[BBR missões] Verificação na home falhou:', error?.message || error);
      verificationError = true;
    }
  }

  const byId = new Map(activations.map(a => [`${a.mission_date}:${a.mission_id}`, a]));
  const missions = [];
  for (const mission of missionsForDay(day.missionDate)) {
    const activation = byId.get(`${day.missionDate}:${mission.id}`) || null;
    const progress = activation ? await activationProgress(db, activation.id) : 0;
    missions.push({
      ...mission,
      progress: Math.min(progress, mission.target),
      state: missionState(activation, progress, now),
      activationId: activation?.id || null,
      claimDeadline: activation?.claim_deadline || null,
    });
  }

  const pendingClaims = activations
    .filter(a => a.mission_date !== day.missionDate && a.completed_at && !a.claimed_at &&
      Date.parse(a.claim_deadline) >= now)
    .map(a => {
      const mission = missionsForDay(a.mission_date).find(m => m.id === a.mission_id);
      return {
        activationId: a.id, missionDate: a.mission_date,
        title: mission?.title || a.mission_id, points: a.points,
        claimDeadline: a.claim_deadline,
      };
    });

  const ranking = await monthlyRanking(db, day.missionDate.slice(0, 7));
  const myIndex = ranking.findIndex(r => r.accountId === user.id);
  // Ícone de perfil e nick atual de quem está no ranking, a partir dos
  // membros dos clubes (mesma fonte do cargo); quem saiu do clube fica sem
  // ícone (front usa o padrão) e mantém o nick do snapshot/conta.
  const iconByTag = new Map();
  const nameByTag = new Map();
  for (const club of clubs || []) {
    for (const member of club?.members || []) {
      const iconId = Number(member.icon?.id) || null;
      if (iconId) iconByTag.set(normalizeTag(member.tag), iconId);
      if (member.name) nameByTag.set(normalizeTag(member.tag), member.name);
    }
  }

  return {
    eligible: true,
    role: eligible.role,
    clubName: eligible.clubName,
    missionDate: day.missionDate,
    windowEndsAt: new Date(day.end).toISOString(),
    secondsRemaining: Math.max(0, Math.floor((day.end - now) / 1000)),
    missions,
    pendingClaims,
    // Lista completa (grupo de teste ~23, mesma consulta no D1, sem chamada
    // extra à API): o front mostra 5 e expande com "Mostrar todos".
    ranking: ranking.map(({ name, tag, points }) => ({
      name: nameByTag.get(normalizeTag(tag)) || name,
      tag, points, iconId: iconByTag.get(normalizeTag(tag)) || null,
    })),
    myPoints: myIndex >= 0 ? ranking[myIndex].points : 0,
    // Posição individual na ordem do ranking (pontos, difíceis e, dentro
    // do empate, ordem de resgate dos pontos).
    myPosition: myIndex >= 0 ? myIndex + 1 : null,
    myRankIndex: myIndex >= 0 ? myIndex : null,
    verificationError,
  };
}

export async function activateMission(db, user, missionId, now = Date.now()) {
  await ensureMissionTables(db);
  const day = currentMissionDay(now);
  const mission = missionsForDay(day.missionDate).find(m => m.id === missionId);
  if (!mission) return { error: 'Missão inválida.' };
  const nowIso = new Date(now).toISOString();
  await db.prepare(
    `INSERT OR IGNORE INTO mission_activations
       (id, account_id, player_tag, mission_date, mission_id, kind, points, target, activated_at, last_checked_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    crypto.randomUUID(), user.id, normalizeTag(user.player_tag), day.missionDate,
    mission.id, mission.kind, mission.points, mission.target, nowIso, nowIso
  ).run();
  return { ok: true };
}

export async function claimMission(db, user, activationId, now = Date.now()) {
  await ensureMissionTables(db);
  const result = await db.prepare(
    `UPDATE mission_activations SET claimed_at = ?
      WHERE id = ? AND account_id = ? AND completed_at IS NOT NULL
        AND claimed_at IS NULL AND claim_deadline >= ?`
  ).bind(new Date(now).toISOString(), String(activationId || ''), user.id, new Date(now).toISOString()).run();
  if (!Number(result?.meta?.changes || 0)) {
    return { error: 'Resgate indisponível: missão não concluída, já resgatada ou prazo de 24h encerrado.' };
  }
  return { ok: true };
}
