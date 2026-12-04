const TAG_PATTERN = /^[0289PYLQGRJCUV]{3,15}$/;
const ALLOWED_ORIGIN = "https://clubebbr.com";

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
  return String(value || "")
    .replace(/^#/, "")
    .toUpperCase()
    .replace(/O/g, "0");
}

async function readCached(env, key) {
  if (!env.BBR_API_CACHE) {
    return json({ ok: false, error: "Cache não configurado." }, 503);
  }

  const value = await env.BBR_API_CACHE.get(key, "json");
  if (!value || typeof value !== "object" || !("data" in value)) {
    return json({
      ok: false,
      error: "Dados ainda não disponíveis.",
      cacheKey: key
    }, 503, { "Retry-After": "60" });
  }

  return json(value.data, 200, {
    "Cache-Control": "public, max-age=60, s-maxage=60",
    "X-BBR-Data-Updated": value.updatedAt || "unknown"
  });
}

async function ingest(request, env, key) {
  if (!env.BBR_INGEST_SECRET) {
    return json({ ok: false, error: "Ingestão não configurada." }, 503);
  }

  const supplied = request.headers.get("Authorization") || "";
  if (supplied !== `Bearer ${env.BBR_INGEST_SECRET}`) {
    return json({ ok: false, error: "Não autorizado." }, 401);
  }

  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 1_000_000) {
    return json({ ok: false, error: "Payload muito grande." }, 413);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ ok: false, error: "JSON inválido." }, 400);
  }

  if (!payload || typeof payload !== "object" || !("data" in payload)) {
    return json({ ok: false, error: "Informe o campo data." }, 400);
  }

  const ttl = Math.min(86400, Math.max(60, Number(payload.ttlSeconds) || 900));
  await env.BBR_API_CACHE.put(key, JSON.stringify({
    data: payload.data,
    updatedAt: new Date().toISOString()
  }), { expirationTtl: ttl });

  return json({ ok: true, key, ttlSeconds: ttl });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = corsHeaders(request);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...headers,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Access-Control-Max-Age": "86400"
        }
      });
    }

    const path = url.pathname.replace(/\/+$/, "");

    if (request.method === "GET") {
      let match = path.match(/^\/v1\/clubs\/([^/]+)$/);
      if (match) {
        const tag = normalizeTag(decodeURIComponent(match[1]));
        if (!TAG_PATTERN.test(tag)) return json({ ok: false, error: "Tag inválida." }, 400, headers);
        const response = await readCached(env, `club:${tag}`);
        return withHeaders(response, headers);
      }

      match = path.match(/^\/v1\/players\/([^/]+)$/);
      if (match) {
        const tag = normalizeTag(decodeURIComponent(match[1]));
        if (!TAG_PATTERN.test(tag)) return json({ ok: false, error: "Tag inválida." }, 400, headers);
        const response = await readCached(env, `player:${tag}`);
        return withHeaders(response, headers);
      }

      if (path === "/v1/ranked") {
        const response = await readCached(env, "ranked:esports");
        return withHeaders(response, headers);
      }

      return json({ ok: false, error: "Rota não encontrada." }, 404, headers);
    }

    if (request.method === "POST") {
      const match = path.match(/^\/internal\/cache\/(club|player)\/([^/]+)$/);
      if (match) {
        const tag = normalizeTag(decodeURIComponent(match[2]));
        if (!TAG_PATTERN.test(tag)) return json({ ok: false, error: "Tag inválida." }, 400);
        return ingest(request, env, `${match[1]}:${tag}`);
      }
      if (path === "/internal/cache/ranked/esports") {
        return ingest(request, env, "ranked:esports");
      }
      return json({ ok: false, error: "Rota não encontrada." }, 404);
    }

    return json({ ok: false, error: "Método não permitido." }, 405, {
      Allow: "GET, POST, OPTIONS"
    });
  }
};

function withHeaders(response, extra) {
  const merged = new Headers(response.headers);
  for (const [key, value] of Object.entries(extra)) merged.set(key, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: merged
  });
}
