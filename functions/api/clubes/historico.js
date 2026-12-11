// Histórico de entradas e saídas de membros de um clube da BBR.
// Os logs são gravados pelo Worker bbr-api (cron a cada 15 min) no D1
// das contas; esta Function só lê. No Preview o banco é separado e não
// tem logs, então mostramos exemplos rotulados como prévia.
const BBR_CLUB_TAGS = new Set([
  '882UJP9GR', 'CQYU8RQP', '882GLYJ8C', '2GLJJJQU9',
  '2GP2RLLVL', '2UCVYQGGP', '2GLJJVJ9V'
]);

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
  if (!BBR_CLUB_TAGS.has(tag)) return json({ ok: false, error: 'Clube inválido.' }, 400);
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
      env.BBR_ACCOUNTS_DB.prepare(`CREATE TABLE IF NOT EXISTS club_history_meta (
        club_tag TEXT PRIMARY KEY,
        started_at TEXT NOT NULL,
        last_checked_at TEXT NOT NULL
      )`)
    ]);
    const [logs, meta] = await Promise.all([
      env.BBR_ACCOUNTS_DB.prepare(
        `SELECT player_tag AS playerTag, name, event, created_at AS createdAt
         FROM club_member_history WHERE club_tag = ? ORDER BY id DESC LIMIT 50`
      ).bind(tag).all(),
      env.BBR_ACCOUNTS_DB.prepare(
        'SELECT started_at AS startedAt, last_checked_at AS lastCheckedAt FROM club_history_meta WHERE club_tag = ?'
      ).bind(tag).first()
    ]);
    const items = logs.results || [];

    // Preview usa banco de teste separado, sem coletas reais: exemplos
    // rotulados só para visualizar o bloco expandido.
    if (items.length === 0 && url.hostname.endsWith('.pages.dev')) {
      const now = Date.now();
      return json({
        ok: true,
        demo: true,
        startedAt: new Date(now - 86400000).toISOString(),
        items: [
          { playerTag: 'EXEMPLO1', name: 'Exemplo de entrada (prévia)', event: 'joined', createdAt: new Date(now - 3600000).toISOString() },
          { playerTag: 'EXEMPLO2', name: 'Exemplo de saída (prévia)', event: 'left', createdAt: new Date(now - 7200000).toISOString() }
        ]
      });
    }

    return json({
      ok: true,
      startedAt: meta?.startedAt || null,
      lastCheckedAt: meta?.lastCheckedAt || null,
      items
    });
  } catch (error) {
    console.error('Erro ao consultar histórico do clube:', error);
    return json({ ok: false, error: 'Histórico indisponível.' }, 503);
  }
}
