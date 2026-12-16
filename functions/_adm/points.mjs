// TOP 3 Adm — pontos internos lançados manualmente pelo Fábio.
// Participantes: mesma lista da categoria Adm Mais Legal do Awards
// (functions/_awards/voting.mjs), sem "BBR | Cuscuz 🌽 (Mistha)",
// que não está mais ativa (confirmado pelo Fábio em 15/12/2026).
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
  'BBR | Vilani',
  'NoSkill (João)',
  'sr. banana',
];

// Tags dos participantes, casadas em 15/12/2026 com os membros atuais
// dos 7 clubes via Worker bbr-api (nick idêntico ou só diferença de
// espaço no "BBR |"). Faltam 3, que não estão nos clubes com esses
// nicks — o Fábio vai passar as tags: "BBR | AMBULÂNCIA (Welliton)",
// "BBR | júlia🔆" e "BBR | Vilani". Sem tag, a exibição usa o nome da
// lista sem o nome real entre parênteses, sem foto/clube.
export const ADM_TAGS = {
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
let profilesCache = { at: 0, promise: null };
export function admProfiles() {
  const now = Date.now();
  if (profilesCache.promise && now - profilesCache.at < 5 * 60 * 1000) {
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
      // Sem dados ao vivo: cai para o básico abaixo.
    }
    const profiles = new Map();
    for (const name of ADM_PARTICIPANTS) {
      const tag = ADM_TAGS[name] || null;
      const live = tag ? byTag.get(tag) : null;
      profiles.set(name, {
        name,
        displayName: live?.displayName || displayNameFor(name),
        tag,
        iconId: live?.iconId || null,
        clubName: live?.clubName || null,
      });
    }
    return profiles;
  })();
  profilesCache = { at: now, promise };
  return promise;
}

// Acrescenta displayName/tag/iconId/clubName às linhas do ranking.
export async function enrichRanking(rows) {
  const profiles = await admProfiles();
  return rows.map(row => ({ ...row, ...(profiles.get(row.name) || { displayName: displayNameFor(row.name), tag: null, iconId: null, clubName: null }) }));
}

export async function participantsWithProfiles() {
  const profiles = await admProfiles();
  return ADM_PARTICIPANTS.map(name => profiles.get(name));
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

export async function rankingForPeriod(db, periodKey) {
  const { results } = await db.prepare(
    'SELECT member_name AS name, SUM(points) AS points FROM adm_points_entries WHERE period_key = ? GROUP BY member_name'
  ).bind(periodKey).all();
  const totals = new Map((results || []).map(r => [r.name, Number(r.points) || 0]));
  return sortRanking(ADM_PARTICIPANTS.map(name => ({ name, points: totals.get(name) || 0 })));
}
