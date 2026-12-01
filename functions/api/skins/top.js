export async function onRequestGet({ env }) {
  if (!env?.AWARDS_DB) {
    return Response.json({ ok: false, error: 'Banco de dados indisponível.' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' }
    });
  }
  try {
    await env.AWARDS_DB.prepare(`
      CREATE TABLE IF NOT EXISTS bbr_skin_totals (
        tag TEXT PRIMARY KEY,
        total INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      )
    `).run();
    const result = await env.AWARDS_DB.prepare(
      'SELECT tag, total, updated_at AS updatedAt FROM bbr_skin_totals ORDER BY total DESC, updated_at DESC LIMIT 1000'
    ).all();
    return Response.json({ ok: true, items: result.results || [] }, {
      headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
    });
  } catch (error) {
    console.error('Erro ao consultar ranking de skins:', error);
    return Response.json({ ok: false, error: 'Ranking de skins indisponível.' }, {
      status: 503, headers: { 'Cache-Control': 'no-store' }
    });
  }
}
