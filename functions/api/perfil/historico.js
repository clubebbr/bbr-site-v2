// Histórico da conta de um jogador: mudanças de nick e trocas de clube.
// A API oficial não fornece nenhum dos dois; os registros são coletados
// pelo Worker bbr-api a cada 15 min nos 7 clubes BBR e gravados no D1
// das contas. Esta Function só lê. No Preview o banco é separado e não
// tem registros, então mostramos exemplos rotulados como prévia.
const CLUB_NAMES = {
  '882UJP9GR': 'BBR | ESPORTS',
  'CQYU8RQP': 'BBR | Elite',
  '882GLYJ8C': 'BBR¹',
  '2GLJJJQU9': 'BBR²',
  '2GP2RLLVL': 'BBR³',
  '2UCVYQGGP': 'BBR⁴',
  '2GLJJVJ9V': 'BBR⁵'
};

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  });
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const tag = String(url.searchParams.get('tag') || '')
    .replace(/^#/, '').toUpperCase().replace(/O/g, '0');
  if (!/^[0289PYLQGRJCUV]{3,15}$/.test(tag)) {
    return json({ ok: false, error: 'Tag inválida.' }, 400);
  }
  if (!env?.BBR_ACCOUNTS_DB) return json({ ok: false, error: 'Banco de dados indisponível.' }, 503);

  try {
    await env.BBR_ACCOUNTS_DB.batch([
      env.BBR_ACCOUNTS_DB.prepare(`CREATE TABLE IF NOT EXISTS club_member_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        club_tag TEXT NOT NULL,
        player_tag TEXT NOT NULL,
        name TEXT NOT NULL,
        event TEXT NOT NULL CHECK (event IN ('joined', 'left')),
        created_at TEXT NOT NULL
      )`),
      env.BBR_ACCOUNTS_DB.prepare(`CREATE TABLE IF NOT EXISTS player_name_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        player_tag TEXT NOT NULL,
        old_name TEXT NOT NULL,
        new_name TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`)
    ]);
    const [nameLogs, clubLogs] = await Promise.all([
      env.BBR_ACCOUNTS_DB.prepare(
        `SELECT old_name AS oldName, new_name AS newName, created_at AS createdAt
         FROM player_name_history WHERE player_tag = ? ORDER BY id DESC LIMIT 10`
      ).bind(tag).all(),
      env.BBR_ACCOUNTS_DB.prepare(
        `SELECT club_tag AS clubTag, name, event, created_at AS createdAt
         FROM club_member_history WHERE player_tag = ? ORDER BY id DESC LIMIT 50`
      ).bind(tag).all()
    ]);
    const nameChanges = nameLogs.results || [];
    const clubEvents = (clubLogs.results || []).map(item => ({
      ...item,
      clubName: CLUB_NAMES[item.clubTag] || item.clubTag
    }));

    // Preview usa banco de teste separado, sem coletas reais: exemplos
    // rotulados só para visualizar o bloco expandido.
    if (nameChanges.length === 0 && clubEvents.length === 0 &&
        url.hostname.endsWith('.pages.dev')) {
      const now = Date.now();
      return json({
        ok: true,
        demo: true,
        nameChanges: [
          { oldName: 'Nick antigo (prévia)', newName: 'Nick atual (prévia)', createdAt: new Date(now - 86400000).toISOString() }
        ],
        clubEvents: [
          { clubTag: '882UJP9GR', clubName: CLUB_NAMES['882UJP9GR'], name: 'Exemplo (prévia)', event: 'joined', createdAt: new Date(now - 3600000).toISOString() },
          { clubTag: '882GLYJ8C', clubName: CLUB_NAMES['882GLYJ8C'], name: 'Exemplo (prévia)', event: 'left', createdAt: new Date(now - 7200000).toISOString() }
        ]
      });
    }

    return json({ ok: true, nameChanges, clubEvents });
  } catch (error) {
    console.error('Erro ao consultar histórico da conta:', error);
    return json({ ok: false, error: 'Histórico indisponível.' }, 503);
  }
}
