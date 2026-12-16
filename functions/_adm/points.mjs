// TOP 3 Adm — pontos internos lançados manualmente pelo Fábio.
// Participantes iniciais: mesma lista da categoria Adm Mais Legal do
// Awards (functions/_awards/voting.mjs), sem "BBR | Cuscuz 🌽
// (Mistha)" e sem "BBR | Vilani" (Fábio, 15/12/2026). Esta lista só
// semeia a tabela adm_participants na primeira execução; depois o
// roster vive no D1 e o Fábio adiciona/remove pelo painel.
export const ADM_PARTICIPANTS = [
  'BBR | AMBULÂNCIA (Welliton)',
  'BBR | Berg (Bernardo)',
  'BBR | Daniel🇧🇷',
  'BBR | Del Grayy🍒',
  'BBR | Emy',
  'BBR | Felps (Felipe)',
  'BBR | Firmininhoツ (Firmino)',
  'BBR | Helo thv (Heloisa)',
  'BBR | Jeferbr🦎',
  'BBR | JPジ💜 (João Pedro)',
  'BBR | júlia🔆',
  'BBR | LandonXPz',
  'BBR | Leozin',
  'BBR | Ligeiro',
  'BBR | ŁØÐƵin (Robson)',
  'BBR | rafixs (Fael)',
  'BBR | Raposa (Bel)',
  'BBR | Renan 🐉',
  'BBR | Rodboy🫶 (Rodrigo)',
  'BBR | SHADØW (Luan)',
  'BBR | Sírius☀️',
  'BBR | Thiago 🔥',
  'NoSkill (João)',
  'sr. banana',
];

// Tags dos participantes iniciais: 22 casadas em 15/12/2026 com os
// membros atuais dos 7 clubes via Worker bbr-api; AMBULÂNCIA e júlia
// foram passadas pelo Fábio (estão fora dos clubes BBR no momento —
// nick/foto vêm do endpoint de jogador do Worker, sem clube).
export const ADM_TAGS = {
  'BBR | AMBULÂNCIA (Welliton)': 'GRVLCVR8U',
  'BBR | júlia🔆': '88G2CGCYL',
  'BBR | Berg (Bernardo)': '9280UUL8Q',
  'BBR | Daniel🇧🇷': 'LQ8880090',
  'BBR | Del Grayy🍒': '8LU0929P',
  'BBR | Emy': '2VRRLPRYJ',
  'BBR | Felps (Felipe)': '90VVRP2Y0',
  'BBR | Firmininhoツ (Firmino)': 'CRPRU9YY',
  'BBR | Helo thv (Heloisa)': '22Y9PJJC9',
  'BBR | Jeferbr🦎': 'LJLC8G00G',
  'BBR | JPジ💜 (João Pedro)': 'QCQVJC9CG',
  'BBR | LandonXPz': '820C2UG80',
  'BBR | Leozin': '20QJ99GRJC',
  'BBR | Ligeiro': 'PUR8QRYLL',
  'BBR | ŁØÐƵin (Robson)': 'PLY9L9QPR',
  'BBR | rafixs (Fael)': 'JQVGRVC0L',
  'BBR | Raposa (Bel)': '2UPYYGC9VV',
  'BBR | Renan 🐉': '20URGYY9J',
  'BBR | Rodboy🫶 (Rodrigo)': 'Y9LRPVVJC',
  'BBR | SHADØW (Luan)': 'GRR982GV',
  'BBR | Sírius☀️': 'PJULR8LPV',
  'BBR | Thiago 🔥': 'GRLLL8Y9',
  'NoSkill (João)': '9G9Q8R0J9',
  'sr. banana': '2J90VLYLR',
};

// Nome de exibição a partir do nome da lista: sem o nome real entre
// parênteses (a chave interna continua sendo o nome completo).
export function displayNameFor(name) {
  return String(name || '').replace(/\s*\([^)]*\)\s*$/, '').trim();
}

const BBR_API_BASE = 'https://bbr-api.clubebrawlersbrasil.workers.dev/v1';
const BBR_CLUB_TAGS = ['882UJP9GR', 'CQYU8RQP', '882GLYJ8C', '2GLJJJQU9', '2GP2RLLVL', '2UCVYQGGP', '2GLJJVJ9V'];

// Perfil atual (nick do jogo, ícone, clube) de cada participante,
// buscado nos 7 clubes pelo Worker que o site já usa. Cache curto em
// memória do isolate (5 min), zero KV. Se o Worker falhar, devolve o
// básico (tag conhecida + nome da lista sem parênteses) sem quebrar.
let profilesCache = { at: 0, key: '', promise: null };
export function admProfiles(participants) {
  const roster = participants && participants.length
    ? participants
    : ADM_PARTICIPANTS.map(name => ({ name, tag: ADM_TAGS[name] || null }));
  const cacheKey = roster.map(p => p.name + '#' + (p.tag || '')).join('|');
  const now = Date.now();
  if (profilesCache.promise && profilesCache.key === cacheKey && now - profilesCache.at < 5 * 60 * 1000) {
    return profilesCache.promise;
  }
  const promise = (async () => {
    const byTag = new Map();
    try {
      const clubs = await Promise.all(BBR_CLUB_TAGS.map(async tag => {
        const r = await fetch(`${BBR_API_BASE}/clubs/${tag}`, {
          headers: { Origin: 'https://clubebbr.com' },
        });
        if (!r.ok) throw new Error('clube indisponível');
        return r.json();
      }));
      for (const club of clubs) {
        for (const m of club.members || []) {
          byTag.set(String(m.tag || '').replace(/^#/, ''), {
            displayName: m.name,
            iconId: m.icon?.id || null,
            clubName: club.name || null,
          });
        }
      }
    } catch {
      // Sem dados ao vivo dos clubes: tenta o jogador direto abaixo.
    }
    // Quem tem tag mas não está num clube BBR (ex.: AMBULÂNCIA e
    // júlia): nick/foto pelo endpoint de jogador, clube se tiver.
    const missing = roster.filter(p => p.tag && !byTag.has(p.tag));
    await Promise.all(missing.map(async p => {
      try {
        const r = await fetch(`${BBR_API_BASE}/players/${encodeURIComponent(p.tag)}`, {
          headers: { Origin: 'https://clubebbr.com' },
        });
        if (!r.ok) return;
        const player = await r.json();
        if (player && player.name) {
          byTag.set(p.tag, {
            displayName: player.name,
            iconId: player.icon?.id || null,
            clubName: player.club?.name || null,
          });
        }
      } catch { /* fica o básico */ }
    }));
    const profiles = new Map();
    for (const p of roster) {
      const tag = p.tag || null;
      const live = tag ? byTag.get(tag) : null;
      profiles.set(p.name, {
        name: p.name,
        displayName: live?.displayName || displayNameFor(p.name),
        tag,
        iconId: live?.iconId || null,
        clubName: live?.clubName || null,
      });
    }
    return profiles;
  })();
  profilesCache = { at: now, key: cacheKey, promise };
  return promise;
}

// Acrescenta displayName/tag/iconId/clubName às linhas do ranking.
export async function enrichRanking(rows, participants) {
  const profiles = await admProfiles(participants);
  return rows.map(row => ({ ...row, ...(profiles.get(row.name) || { displayName: displayNameFor(row.name), tag: row.tag || null, iconId: null, clubName: null }) }));
}

export async function participantsWithProfiles(participants) {
  const profiles = await admProfiles(participants);
  return (participants || []).map(p => profiles.get(p.name));
}

const MONTHS_PT = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];

// Período mensal: do dia 1º às 07:00 (America/Sao_Paulo) até o dia 1º
// do mês seguinte às 07:00. Antes do dia 1º às 07h, ainda conta o mês
// anterior. A chave do período é o ano-mês do início (ex.: 2026-12 =
// 01/12/2026 07h a 01/01/2027 07h).
export function periodKeyFor(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const get = t => Number(parts.find(p => p.type === t)?.value);
  let year = get('year'), month = get('month');
  const day = get('day'), hour = get('hour');
  if (day === 1 && hour < 7) {
    month -= 1;
    if (month === 0) { month = 12; year -= 1; }
  }
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function periodLabel(periodKey) {
  const [year, month] = periodKey.split('-').map(Number);
  const name = MONTHS_PT[month - 1] || '';
  return `${name.charAt(0).toUpperCase() + name.slice(1)} de ${year}`;
}

export function isValidPeriodKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return false;
  // Aceita o período atual e os anteriores (lançamento retroativo /
  // correção), nunca um período futuro.
  return value <= periodKeyFor();
}

// Ordena por pontos (desc), desempate alfabético pelo nome.
export function sortRanking(rows) {
  return [...rows].sort((a, b) =>
    (b.points - a.points) || a.name.localeCompare(b.name, 'pt-BR'));
}


// Roster persistido: quem participa do ranking. Semeado uma única
// vez com os 24 iniciais (INSERT OR IGNORE pelo nome único — remover
// alguém não faz a semeadura trazê-lo de volta, porque a linha fica
// com active = 0). Remover não apaga adm_points_entries: o histórico
// de lançamentos fica, só sai do ranking/seletor. Readicionar o
// mesmo nome reativa a linha (e atualiza a tag, se informada).
export async function ensureAdmParticipantsTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS adm_participants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_name TEXT NOT NULL UNIQUE,
    player_tag TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    removed_at TEXT
  )`).run();
  await db.batch(ADM_PARTICIPANTS.map(name =>
    db.prepare('INSERT OR IGNORE INTO adm_participants (member_name, player_tag) VALUES (?, ?)')
      .bind(name, ADM_TAGS[name] || null)));
}

export async function activeParticipants(db) {
  await ensureAdmParticipantsTable(db);
  const { results } = await db.prepare(
    'SELECT member_name AS name, player_tag AS tag FROM adm_participants WHERE active = 1 ORDER BY id'
  ).all();
  return (results || []).map(r => ({ name: r.name, tag: r.tag || null }));
}

// Normaliza/valida tag do Brawl Stars: # opcional, O vira 0,
// maiúsculas, só o alfabeto oficial das tags.
export function normalizeTag(value) {
  const tag = String(value || '').trim().replace(/^#/, '').toUpperCase().replace(/O/g, '0');
  if (!tag) return '';
  return /^[0289PYLQGRJCUV]{3,15}$/.test(tag) ? tag : null;
}

export async function addParticipant(db, name, tag) {
  await ensureAdmParticipantsTable(db);
  const existing = await db.prepare(
    'SELECT id, active FROM adm_participants WHERE member_name = ?'
  ).bind(name).first();
  if (tag) {
    const tagOwner = await db.prepare(
      'SELECT member_name FROM adm_participants WHERE player_tag = ? AND member_name <> ? AND active = 1'
    ).bind(tag, name).first();
    if (tagOwner) return { error: 'Essa tag já está cadastrada para outro membro.' };
  }
  if (existing?.active) return { error: 'Esse membro já está no ranking.' };
  if (existing) {
    await db.prepare(
      'UPDATE adm_participants SET active = 1, removed_at = NULL, player_tag = COALESCE(?, player_tag) WHERE id = ?'
    ).bind(tag || null, existing.id).run();
    return { ok: true, reactivated: true };
  }
  await db.prepare('INSERT INTO adm_participants (member_name, player_tag) VALUES (?, ?)')
    .bind(name, tag || null).run();
  return { ok: true, reactivated: false };
}

export async function removeParticipant(db, name) {
  await ensureAdmParticipantsTable(db);
  const r = await db.prepare(
    "UPDATE adm_participants SET active = 0, removed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE member_name = ? AND active = 1"
  ).bind(name).run();
  return (r.meta?.changes || 0) > 0;
}

export async function ensureAdmPointsTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS adm_points_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    member_name TEXT NOT NULL,
    points INTEGER NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    period_key TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  )`).run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_adm_points_period ON adm_points_entries(period_key)').run();
}

// Dados de exemplo SOMENTE na prévia (*.pages.dev), onde o banco de
// contas é o de teste separado. Se a tabela estiver vazia, semeia
// lançamentos marcados como exemplo para o Fábio ver o bloco e o
// painel funcionando; ele pode excluir os exemplos pelo painel.
// Em produção (clubebbr.com) isto nunca roda.
const DEMO_ENTRIES = [
  ['BBR | Berg (Bernardo)', 120, 'Exemplo da prévia'],
  ['BBR | Emy', 95, 'Exemplo da prévia'],
  ['BBR | Jeferbr🦎', 80, 'Exemplo da prévia'],
  ['BBR | Raposa (Bel)', 45, 'Exemplo da prévia'],
];
export async function seedPreviewDemoIfEmpty(request, db) {
  const host = new URL(request.url).hostname;
  if (!host.endsWith('.pages.dev')) return false;
  const row = await db.prepare('SELECT COUNT(*) AS total FROM adm_points_entries').first();
  if ((row?.total || 0) > 0) return false;
  const period = periodKeyFor();
  await db.batch(DEMO_ENTRIES.map(([name, points, reason]) =>
    db.prepare('INSERT INTO adm_points_entries (member_name, points, reason, period_key) VALUES (?, ?, ?, ?)')
      .bind(name, points, reason, period)));
  return true;
}

export async function rankingForPeriod(db, periodKey, participants) {
  const roster = participants || await activeParticipants(db);
  const { results } = await db.prepare(
    'SELECT member_name AS name, SUM(points) AS points FROM adm_points_entries WHERE period_key = ? GROUP BY member_name'
  ).bind(periodKey).all();
  const totals = new Map((results || []).map(r => [r.name, Number(r.points) || 0]));
  return sortRanking(roster.map(p => ({ name: p.name, tag: p.tag || null, points: totals.get(p.name) || 0 })));
}
