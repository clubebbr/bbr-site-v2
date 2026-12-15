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
