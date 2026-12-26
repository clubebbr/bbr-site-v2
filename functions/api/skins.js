async function persistSkinTotal(env, tag, total) {
  if (!env?.AWARDS_DB) return;
  try {
    await env.AWARDS_DB.prepare(`
      CREATE TABLE IF NOT EXISTS bbr_skin_totals (
        tag TEXT PRIMARY KEY,
        total INTEGER NOT NULL,
        updated_at TEXT NOT NULL
      )
    `).run();
    await env.AWARDS_DB.prepare(`
      INSERT INTO bbr_skin_totals (tag, total, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(tag) DO UPDATE SET
        total = excluded.total,
        updated_at = excluded.updated_at
    `).bind('#' + tag, total, new Date().toISOString()).run();
  } catch (error) {
    console.error('Não foi possível salvar o total de skins:', error);
  }
}

async function storedSkinTotal(env, tag) {
  if (!env?.AWARDS_DB) return null;
  try {
    const row = await env.AWARDS_DB.prepare(
      'SELECT total, updated_at AS updatedAt FROM bbr_skin_totals WHERE tag = ?'
    ).bind('#' + tag).first();
    if (row && Number.isInteger(row.total)) return row;
  } catch (error) {
    console.error('Não foi possível ler o total de skins salvo:', error);
  }
  return null;
}

// Fonte nao oficial: Brawl Ace. Se a fonte bloquear/falhar, devolve o ultimo
// total conhecido salvo no D1 (stale) em vez de "Não disponível" no perfil.
const VALID_TAG = /^[0289PYLQGRJCUV]{3,15}$/;
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const tag = String(url.searchParams.get('tag') || '').replace(/^#/, '').toUpperCase().replace(/O/g, '0');
  if (!VALID_TAG.test(tag)) return Response.json({ ok: false, error: 'Tag invalida' }, { status: 400 });
  const cache = caches.default;
  const cacheKey = new Request('https://bbr-skins-cache.invalid/skins/' + tag);
  const cached = await cache.match(cacheKey);
  if (cached) {
    try {
      const data = await cached.clone().json();
      if (data.ok && !data.stale && Number.isInteger(data.total)) await persistSkinTotal(env, tag, data.total);
    } catch {}
    return cached;
  }
  try {
    const upstream = await fetch('https://brawlace.com/players/%23' + encodeURIComponent(tag) + '/skins', {
      headers: { Accept: 'text/html' },
      signal: AbortSignal.timeout(10000)
    });
    if (!upstream.ok) throw new Error('upstream ' + upstream.status);
    const html = await upstream.text();
    if (!/<table\b[^>]*\bid=["']skinsTable["']/i.test(html)) throw new Error('table missing');
    const body = html.match(/<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i);
    if (!body) throw new Error('tbody missing');
    const total = (body[1].match(/<tr\b/gi) || []).length;
    if (total < 1 || total > 5000) throw new Error('unexpected count');
    await persistSkinTotal(env, tag, total);
    const result = Response.json({ ok: true, tag: '#' + tag, total, source: 'Brawl Ace' }, {
      headers: { 'Cache-Control': 'public, max-age=300, s-maxage=21600', 'X-Content-Type-Options': 'nosniff' }
    });
    await cache.put(cacheKey, result.clone());
    return result;
  } catch {
    const stored = await storedSkinTotal(env, tag);
    if (stored) {
      const result = Response.json(
        { ok: true, tag: '#' + tag, total: stored.total, stale: true, updatedAt: stored.updatedAt, source: 'Brawl Ace (último total conhecido)' },
        { headers: { 'Cache-Control': 'public, max-age=300, s-maxage=3600', 'X-Content-Type-Options': 'nosniff' } }
      );
      try { await cache.put(cacheKey, result.clone()); } catch {}
      return result;
    }
    return Response.json({ ok: false, error: 'Total de skins indisponivel' }, {
      status: 502, headers: { 'Cache-Control': 'no-store' }
    });
  }
}
