const TAG_PATTERN = /^[0289PYLQGRJCUV]{3,15}$/;
const ALLOWED_ORIGIN = "https://clubebbr.com";
const BBR_CLUB_TAGS = [
  "882UJP9GR",
  "CQYU8RQP",
  "882GLYJ8C",
  "2GLJJJQU9",
  "2GP2RLLVL",
  "2UCVYQGGP",
  "2GLJJVJ9V"
];

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders
    }
  });
}

function corsHeaders(request) {
  const origin = request.headers.get("Origin");
  return origin === ALLOWED_ORIGIN
    ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" }
    : {};
}

function normalizeTag(value) {
  return String(value || "").replace(/^#/, "").toUpperCase().replace(/O/g, "0");
}

async function cacheValue(env, key, data, ttlSeconds) {
  await env.BBR_API_CACHE.put(key, JSON.stringify({
    data,
    updatedAt: new Date().toISOString()
  }), { expirationTtl: ttlSeconds });
}

async function readCached(env, key) {
  if (!env.BBR_API_CACHE) return json({ error: "Cache não configurado." }, 503);
  const value = await env.BBR_API_CACHE.get(key, "json");
  if (!value || typeof value !== "object" || !("data" in value)) {
    return json({ error: "Dados ainda não disponíveis." }, 503, { "Retry-After": "60" });
  }
  return json(value.data, 200, {
    "Cache-Control": "public, max-age=60, s-maxage=60",
    "X-BBR-Data-Updated": value.updatedAt || "unknown"
  });
}

async function fetchRender(path, env) {
  const base = String(env.RENDER_API_BASE || "https://bbr-brawl-stars.onrender.com").replace(/\/$/, "");
  const response = await fetch(base + path, {
    headers: { "Accept": "application/json" },
    signal: AbortSignal.timeout(180000)
  });
  if (!response.ok) throw new Error(`Render respondeu HTTP ${response.status} em ${path}`);
  return response.json();
}

async function refreshCache(env) {
  if (!env.BBR_API_CACHE) throw new Error("KV BBR_API_CACHE não está configurado.");

  const jobs = BBR_CLUB_TAGS.map(async tag => {
    const data = await fetchRender(`/api/club/${tag}`, env);
    await cacheValue(env, `club:${tag}`, data, 1200);
    return { type: "club", tag, ok: true };
  });

  jobs.push((async () => {
    const data = await fetchRender("/api/ranked", env);
    await cacheValue(env, "ranked:esports", data, 1800);
    return { type: "ranked", ok: true, complete: data.complete !== false };
  })());

  const results = await Promise.allSettled(jobs);
  const summary = results.map((result, index) => result.status === "fulfilled"
    ? result.value
    : { type: index < BBR_CLUB_TAGS.length ? "club" : "ranked", tag: BBR_CLUB_TAGS[index], ok: false, error: String(result.reason?.message || result.reason) });

  return {
    updatedAt: new Date().toISOString(),
    total: summary.length,
    succeeded: summary.filter(item => item.ok).length,
    failed: summary.filter(item => !item.ok).length,
    results: summary
  };
}

async function ingest(request, env, key) {
  if (!env.BBR_INGEST_SECRET) return json({ error: "Ingestão não configurada." }, 503);
  if ((request.headers.get("Authorization") || "") !== `Bearer ${env.BBR_INGEST_SECRET}`) {
    return json({ error: "Não autorizado." }, 401);
  }
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 1_000_000) return json({ error: "Payload muito grande." }, 413);
  let payload;
  try { payload = await request.json(); }
  catch { return json({ error: "JSON inválido." }, 400); }
  if (!payload || typeof payload !== "object" || !("data" in payload)) {
    return json({ error: "Informe o campo data." }, 400);
  }
  const ttl = Math.min(86400, Math.max(60, Number(payload.ttlSeconds) || 900));
  await cacheValue(env, key, payload.data, ttl);
  return json({ ok: true, key, ttlSeconds: ttl });
}

export default {
  async fetch(request, env) {
    const headers = corsHeaders(request);
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "");

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: {
        ...headers,
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Access-Control-Max-Age": "86400"
      }});
    }

    if (request.method === "GET") {
      let match = path.match(/^\/v1\/clubs\/([^/]+)$/);
      if (match) {
        const tag = normalizeTag(decodeURIComponent(match[1]));
        if (!TAG_PATTERN.test(tag)) return json({ error: "Tag inválida." }, 400, headers);
        return withHeaders(await readCached(env, `club:${tag}`), headers);
      }

      match = path.match(/^\/v1\/players\/([^/]+)$/);
      if (match) {
        const tag = normalizeTag(decodeURIComponent(match[1]));
        if (!TAG_PATTERN.test(tag)) return json({ error: "Tag inválida." }, 400, headers);
        const cached = await env.BBR_API_CACHE?.get(`player:${tag}`, "json");
        if (cached?.data) return json(cached.data, 200, {
          ...headers,
          "Cache-Control": "public, max-age=60, s-maxage=60",
          "X-BBR-Data-Updated": cached.updatedAt || "unknown"
        });
        try {
          const player = await fetchRender(`/api/players/${tag}`, env);
          await cacheValue(env, `player:${tag}`, player, 3600);
          return json(player, 200, headers);
        } catch (error) {
          return json({ error: "Não foi possível carregar o jogador.", detail: String(error.message || error) }, 502, headers);
        }
      }

      if (path === "/v1/ranked") return withHeaders(await readCached(env, "ranked:esports"), headers);
      if (path === "/health") return json({ ok: true, service: "bbr-api", cacheConfigured: Boolean(env.BBR_API_CACHE) }, 200, headers);
      return json({ error: "Rota não encontrada." }, 404, headers);
    }

    if (request.method === "POST") {
      const match = path.match(/^\/internal\/cache\/(club|player)\/([^/]+)$/);
      if (match) {
        const tag = normalizeTag(decodeURIComponent(match[2]));
        if (!TAG_PATTERN.test(tag)) return json({ error: "Tag inválida." }, 400);
        return ingest(request, env, `${match[1]}:${tag}`);
      }
      if (path === "/internal/cache/ranked/esports") return ingest(request, env, "ranked:esports");
      if (path === "/internal/refresh") {
        if (!env.BBR_REFRESH_SECRET || (request.headers.get("Authorization") || "") !== `Bearer ${env.BBR_REFRESH_SECRET}`) {
          return json({ error: "Não autorizado." }, 401);
        }
        try { return json(await refreshCache(env)); }
        catch (error) { return json({ error: "Falha ao atualizar cache.", detail: String(error.message || error) }, 502); }
      }
      return json({ error: "Rota não encontrada." }, 404);
    }

    return json({ error: "Método não permitido." }, 405, { Allow: "GET, POST, OPTIONS" });
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(refreshCache(env));
  }
};

function withHeaders(response, extra) {
  const merged = new Headers(response.headers);
  for (const [key, value] of Object.entries(extra)) merged.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: merged });
}
