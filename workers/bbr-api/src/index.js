const TAG_PATTERN = /^[0289PYLQGRJCUV]{3,15}$/;
const ALLOWED_ORIGIN = "https://clubebbr.com";
const DEFAULT_PROXY_BASE = "https://bsproxy.royaleapi.dev";
const BBR_CLUB_TAGS = [
  "882UJP9GR",
  "CQYU8RQP",
  "882GLYJ8C",
  "2GLJJJQU9",
  "2GP2RLLVL",
  "2UCVYQGGP",
  "2GLJJVJ9V"
];
// A fama roda numa invocação separada do ranqueado, deslocada em 7 minutos.
// No plano gratuito são 50 subrequisições externas por invocação: um clube
// (1 consulta) + todos os membros dele (no máximo 30) fica bem abaixo disso,
// enquanto ranqueado + fama juntos passavam do limite e cortavam membros.
const FAME_CRON = "7,22,37,52 * * * *";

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
  let allowed = origin === ALLOWED_ORIGIN;

  // Permite previews HTTPS do Cloudflare Pages sem abrir CORS para outros sites.
  if (!allowed && origin) {
    try {
      const parsed = new URL(origin);
      allowed = parsed.protocol === "https:" && parsed.hostname.endsWith(".pages.dev");
    } catch (_) {
      allowed = false;
    }
  }

  return allowed
    ? { "Access-Control-Allow-Origin": origin, "Vary": "Origin" }
    : {};
}

function normalizeTag(value) {
  return String(value || "").replace(/^#/, "").toUpperCase().replace(/O/g, "0");
}

async function cacheValue(env, key, data, ttlSeconds = null) {
  const value = JSON.stringify({
    data,
    updatedAt: new Date().toISOString()
  });

  // Snapshots publicados são persistentes; TTL fica reservado aos caches temporários.
  if (Number.isFinite(ttlSeconds) && ttlSeconds > 0) {
    await env.BBR_API_CACHE.put(key, value, { expirationTtl: ttlSeconds });
  } else {
    await env.BBR_API_CACHE.put(key, value);
  }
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

function transientCacheRequest(key) {
  return new Request(`https://bbr-transient-cache.internal/${encodeURIComponent(key)}`);
}

async function readTransientCache(key) {
  try {
    const response = await caches.default.match(transientCacheRequest(key));
    return response ? await response.json() : null;
  } catch (_) {
    return null;
  }
}

async function writeTransientCache(key, data, ttlSeconds = 300) {
  try {
    await caches.default.put(transientCacheRequest(key), new Response(JSON.stringify(data), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${ttlSeconds}`
      }
    }));
  } catch (error) {
    console.warn("Não foi possível atualizar o cache temporário:", key, error?.message || String(error));
  }
}

async function fetchCachedPlayer(tag, env, ttlSeconds = 300, cacheNamespace = "player") {
  const key = `${cacheNamespace}:${tag}`;
  const cached = await readTransientCache(key);
  if (cached) return cached;
  const player = await fetchPlayer(tag, env);
  await writeTransientCache(key, player, ttlSeconds);
  return player;
}

async function fetchCachedClub(tag, env, ttlSeconds = 300) {
  const key = `club:${tag}`;
  const cached = await readTransientCache(key);
  if (cached?.data && cached.updatedAt) return cached;
  const club = await fetchClub(tag, env);
  const entry = { data: club, updatedAt: new Date().toISOString() };
  await writeTransientCache(key, entry, ttlSeconds);
  return entry;
}

function comparableCacheData(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const { updatedAt, ...rest } = value;
  return rest;
}

function diagnoseRankedChanges(previousData, nextData) {
  const previous = comparableCacheData(previousData);
  const next = comparableCacheData(nextData);
  const topLevelFields = [];
  const rankingFieldChanges = {};
  const sampleTags = [];
  const previousRanking = Array.isArray(previous?.ranking) ? previous.ranking : [];
  const nextRanking = Array.isArray(next?.ranking) ? next.ranking : [];
  const previousByTag = new Map(previousRanking.map(player => [normalizeTag(player.tag), player]));
  const nextByTag = new Map(nextRanking.map(player => [normalizeTag(player.tag), player]));
  const addedTags = [];
  const removedTags = [];

  for (const [field, value] of Object.entries(next || {})) {
    if (field === "ranking") continue;
    if (JSON.stringify(previous?.[field]) !== JSON.stringify(value)) topLevelFields.push(field);
  }
  for (const [field] of Object.entries(previous || {})) {
    if (field === "ranking") continue;
    if (!(field in (next || {})) && !topLevelFields.includes(field)) topLevelFields.push(field);
  }

  for (const [tag, player] of nextByTag) {
    const oldPlayer = previousByTag.get(tag);
    if (!oldPlayer) {
      addedTags.push(tag);
      continue;
    }
    const fields = new Set([...Object.keys(oldPlayer), ...Object.keys(player)]);
    for (const field of fields) {
      if (JSON.stringify(oldPlayer[field]) !== JSON.stringify(player[field])) {
        rankingFieldChanges[field] = (rankingFieldChanges[field] || 0) + 1;
        if (sampleTags.length < 8 && !sampleTags.includes(tag)) sampleTags.push(tag);
      }
    }
  }
  for (const tag of previousByTag.keys()) {
    if (!nextByTag.has(tag)) removedTags.push(tag);
  }

  const previousOrder = previousRanking.map(player => normalizeTag(player.tag));
  const nextOrder = nextRanking.map(player => normalizeTag(player.tag));
  return {
    topLevelFields,
    rankingFieldChanges,
    addedTags,
    removedTags,
    rankingOrderChanged: JSON.stringify(previousOrder) !== JSON.stringify(nextOrder),
    sampleTags
  };
}

async function cacheValueIfChanged(env, key, data, ttlSeconds = null) {
  const previous = await env.BBR_API_CACHE.get(key, "json");
  const changed = !previous || JSON.stringify(comparableCacheData(previous.data)) !==
    JSON.stringify(comparableCacheData(data));
  if (key === "ranked:esports") {
    console.log("BBR_API_KV_DIAGNOSTIC:", JSON.stringify({
      key,
      action: changed ? "write" : "skip",
      reason: !previous ? "snapshot_missing" : changed ? "ranked_data_changed" : "unchanged",
      ...(previous ? { differences: diagnoseRankedChanges(previous.data, data) } : {})
    }));
  }
  if (!changed) return false;
  await cacheValue(env, key, data, ttlSeconds);
  return true;
}

async function fetchSupercell(path, env) {
  if (!env.SUPERCELL_API_KEY) throw new Error("SUPERCELL_API_KEY não configurada.");
  const base = String(env.SUPERCELL_API_BASE || DEFAULT_PROXY_BASE).replace(/\/$/, "");
  const response = await fetch(base + path, {
    headers: {
      "Authorization": `Bearer ${env.SUPERCELL_API_KEY}`,
      "Accept": "application/json"
    },
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) {
    const responseBody = (await response.text()).slice(0, 600);
    const error = new Error(`Proxy da API Brawl Stars respondeu HTTP ${response.status} em ${path}: ${responseBody || "sem corpo de resposta"}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

async function fetchClub(tag, env) {
  return fetchSupercell(`/v1/clubs/%23${tag}`, env);
}

async function fetchPlayer(tag, env) {
  return fetchSupercell(`/v1/players/%23${tag}`, env);
}

function getFamePoints(player) {
  const raw = player?.fame ?? player?.famePoints ?? player?.totalFame ?? null;
  if (raw && typeof raw === "object") {
    const value = raw.points ?? raw.value ?? raw.total ?? raw.progress;
    return value === null || value === undefined || value === "" ? null : Number(value);
  }
  return raw === null || raw === undefined || raw === "" ? null : Number(raw);
}

function getFameTier(points) {
  if (!Number.isFinite(points) || points < 0) return null;
  const thresholds = [
    [449100, "Starr Force III"], [374100, "Starr Force II"], [299100, "Starr Force I"],
    [249100, "Alien III"], [199100, "Alien II"], [149100, "Alien I"],
    [129100, "Meteoric III"], [109100, "Meteoric II"], [89100, "Meteoric I"],
    [77100, "Solar III"], [65100, "Solar II"], [53100, "Solar I"],
    [45100, "Saturnian III"], [37100, "Saturnian II"], [29100, "Saturnian I"],
    [24600, "Martian III"], [20100, "Martian II"], [15600, "Martian I"],
    [12400, "Lunar III"], [9200, "Lunar II"], [6000, "Lunar I"],
    [4000, "Global III"], [2000, "Global II"], [0, "Global I"]
  ];
  return thresholds.find(([minimum]) => points >= minimum)?.[1] || "Global I";
}

async function buildFameClubRanking(club, env) {
  const members = Array.isArray(club?.members) ? club.members : [];
  const ranking = [];
  const failures = [];

  // Mantém lotes pequenos para limitar a concorrência com o provedor externo.
  // A busca é direta, sem o Cache API temporário: match + fetch + put por
  // jogador consome 3 subrequisições e estoura o limite de 50 por invocação
  // do plano gratuito com cerca de 15 jogadores, cortando o resto do clube.
  for (let i = 0; i < members.length; i += 3) {
    const batch = members.slice(i, i + 3);
    const results = await Promise.allSettled(batch.map(async member => {
      const tag = normalizeTag(member.tag);
      const player = await fetchPlayer(tag, env);
      const fame = getFamePoints(player);
      if (!Number.isFinite(fame) || fame < 0) {
        const error = new Error("Pontos de fama ausentes ou inválidos na resposta do jogador.");
        error.code = "FAME_DATA_MISSING";
        throw error;
      }
      return {
        tag: player.tag || member.tag,
        name: player.name || member.name || "Jogador",
        iconId: player.icon?.id || 28000000,
        clubName: club.name || "Clube BBR",
        fame,
        fameTier: getFameTier(fame)
      };
    }));

    results.forEach((result, index) => {
      if (result.status === "fulfilled") {
        ranking.push(result.value);
        return;
      }

      const member = batch[index];
      const error = result.reason;
      const failure = {
        tag: normalizeTag(member?.tag || "unknown"),
        status: Number.isInteger(error?.status) ? error.status : null,
        code: error?.code || (error?.name === "TimeoutError" ? "TIMEOUT" : "PLAYER_FETCH_FAILED"),
        message: String(error?.message || error || "Falha desconhecida").slice(0, 240)
      };
      failures.push(failure);
      console.warn("Falha ao coletar fama de jogador:", JSON.stringify(failure));
    });
  }

  return {
    updatedAt: new Date().toISOString(),
    clubTag: club.tag,
    totalPlayers: members.length,
    loadedPlayers: ranking.length,
    failedPlayers: failures.length,
    failedPlayersDetails: failures,
    complete: failures.length === 0 && ranking.length === members.length,
    ranking
  };
}

async function refreshFameRanking(env, scheduledTime = Date.now()) {
  if (!env.BBR_API_CACHE) throw new Error("KV BBR_API_CACHE não está configurado.");
  if (!env.SUPERCELL_API_KEY) throw new Error("SUPERCELL_API_KEY não está configurada.");

  // A rotação é determinística pelo horário do Cron e não precisa consumir KV.
  // Cada execução consulta um clube inteiro, com todos os membros dele.
  const rotation = Math.floor(Number(scheduledTime) / 900000) % BBR_CLUB_TAGS.length;
  const clubTag = BBR_CLUB_TAGS[rotation];
  let lastClubDiagnostics = null;

  try {
    const club = await fetchClub(clubTag, env);
    await writeTransientCache(`club:${clubTag}`, { data: club, updatedAt: new Date().toISOString() }, 900);
    const fresh = await buildFameClubRanking(club, env);
    lastClubDiagnostics = {
      clubTag,
      totalPlayers: fresh.totalPlayers,
      loadedPlayers: fresh.loadedPlayers,
      failedPlayers: fresh.failedPlayers,
      failures: fresh.failedPlayersDetails
    };
    const cacheKey = `fame:club:${clubTag}`;
    const previous = await env.BBR_API_CACHE.get(cacheKey, "json");
    const currentTags = new Set(
      (Array.isArray(club?.members) ? club.members : []).map(member => normalizeTag(member.tag))
    );
    const merged = new Map();

    // Mantém os dados anteriores apenas para membros que ainda pertencem ao clube.
    for (const player of previous?.data?.ranking || []) {
      const tag = normalizeTag(player.tag);
      if (currentTags.has(tag)) merged.set(tag, player);
    }
    for (const player of fresh.ranking) merged.set(normalizeTag(player.tag), player);

    const ranking = [...merged.values()].sort((a, b) => b.fame - a.fame);
    const { failedPlayersDetails, ...freshSnapshot } = fresh;
    const clubData = {
      ...freshSnapshot,
      loadedPlayers: ranking.length,
      failedPlayers: Math.max(0, fresh.totalPlayers - ranking.length),
      complete: ranking.length === fresh.totalPlayers,
      ranking
    };

    // Grava resultados parciais também: uma falha individual não descarta o clube inteiro.
    if (ranking.length > 0) {
      await cacheValueIfChanged(env, cacheKey, clubData);
    }
    if (fresh.failedPlayers > 0) {
      console.warn("Diagnóstico da coleta de fama:", JSON.stringify({
        clubTag,
        totalPlayers: fresh.totalPlayers,
        loadedPlayers: fresh.loadedPlayers,
        failedPlayers: fresh.failedPlayers,
        failures: fresh.failedPlayersDetails
      }));
    }
  } catch (error) {
    console.error("Falha ao atualizar fama do clube:", clubTag, error?.message || String(error));
  }

  const clubRankings = await Promise.all(
    BBR_CLUB_TAGS.map(tag => env.BBR_API_CACHE.get(`fame:club:${tag}`, "json"))
  );
  const available = clubRankings.filter(value => value && Array.isArray(value.data?.ranking));
  const ranking = available.flatMap(value => value.data.ranking);
  const totalPlayers = clubRankings.reduce(
    (sum, value) => sum + Number(value?.data?.totalPlayers || 0), 0
  );
  const loadedPlayers = ranking.length;
  const oldestUpdate = available
    .map(value => Date.parse(value.updatedAt || value.data.updatedAt))
    .filter(Number.isFinite)
    .sort((a, b) => a - b)[0];

  const result = {
    // updatedAt é quando o ranking foi remontado; o clube mais antigo do
    // conjunto vai separado, para diagnóstico, sem parecer ranking parado.
    updatedAt: new Date().toISOString(),
    oldestClubUpdatedAt: oldestUpdate ? new Date(oldestUpdate).toISOString() : null,
    totalPlayers,
    loadedPlayers,
    complete: available.length === BBR_CLUB_TAGS.length &&
      clubRankings.every(value => value?.data?.complete === true) &&
      loadedPlayers === totalPlayers,
    clubsUpdated: available.length,
    clubsTotal: BBR_CLUB_TAGS.length,
    ranking: ranking.sort((a, b) => b.fame - a.fame)
  };

  // Publica o melhor ranking disponível. A coleta continua clube a clube
  // e substitui o resultado parcial conforme novos dados chegam.
  // É uma gravação KV por execução (96/dia), mesmo sem mudança de fama,
  // para o "Última atualização" do site refletir a coleta mais recente.
  if (loadedPlayers > 0) await cacheValue(env, "fame:ranking", result);
  return { ...result, lastClubDiagnostics };
}

async function buildRankedRanking(club, env) {
  const members = Array.isArray(club?.members) ? club.members : [];
  const ranking = [];
  const errors = [];

  for (let i = 0; i < members.length; i += 3) {
    const batch = members.slice(i, i + 3);
    const results = await Promise.allSettled(batch.map(async member => {
      const tag = normalizeTag(member.tag);
      const player = await fetchPlayer(tag, env);
      return {
        tag: player.tag,
        name: player.name,
        iconId: player.icon?.id || 28000000,
        clubName: club.name,
        rankedElo: Number(player.rankedElo || 0),
        rankedRank: player.rankedRank,
        rankedRankName: player.rankedRankName,
        rankedSeasonId: player.rankedSeasonId ?? null,
        highestSeasonRankedElo: player.highestSeasonRankedElo ?? null
      };
    }));

    results.forEach((result, index) => {
      if (result.status === "fulfilled") ranking.push(result.value);
      else errors.push(batch[index]?.tag || "unknown");
    });
  }

  ranking.sort((a, b) => b.rankedElo - a.rankedElo);
  return {
    updatedAt: new Date().toISOString(),
    totalPlayers: members.length,
    loadedPlayers: ranking.length,
    failedPlayers: errors.length,
    complete: errors.length === 0,
    ranking
  };
}

async function refreshCache(env, updateDailyIndicators = false, scheduledTime = Date.now()) {
  if (!env.BBR_API_CACHE) throw new Error("KV BBR_API_CACHE não está configurado.");
  if (!env.SUPERCELL_API_KEY) throw new Error("SUPERCELL_API_KEY não está configurada.");

  // Esta rotina cuida só do ranqueado do clube ESPORTS. A fama dos sete
  // clubes roda em refreshFameRanking, numa invocação de Cron separada,
  // para nenhuma das duas passar do limite de subrequisições do plano grátis.
  const summary = [];
  let esportsClub;

  try {
    esportsClub = await fetchClub(BBR_CLUB_TAGS[0], env);
    await writeTransientCache(`club:${BBR_CLUB_TAGS[0]}`, { data: esportsClub, updatedAt: new Date().toISOString() }, 900);
  } catch (error) {
    summary.push({
      type: "ranked",
      ok: false,
      error: `Não foi possível obter o clube ESPORTS: ${String(error.message || error)}`
    });
    return {
      updatedAt: new Date().toISOString(),
      total: summary.length,
      succeeded: 0,
      failed: summary.length,
      results: summary
    };
  }

  try {
    const ranked = await buildRankedRanking(esportsClub, env);
    if (!ranked.complete) {
      summary.push({
        type: "ranked",
        ok: false,
        error: "Ranking parcial; snapshot anterior preservado.",
        loadedPlayers: ranked.loadedPlayers,
        totalPlayers: ranked.totalPlayers
      });
    } else {
      const dailyKey = "ranked:esports:daily";
      let dailySnapshot = await env.BBR_API_CACHE.get(dailyKey, "json");

      // Migração inicial: usa a última classificação publicada como referência diária.
      if (!Array.isArray(dailySnapshot?.data?.ranking) || dailySnapshot.data.ranking.length === 0) {
        const previousRanked = await env.BBR_API_CACHE.get("ranked:esports", "json");
        const previousRanking = previousRanked?.data?.ranking;
        if (Array.isArray(previousRanking) && previousRanking.length > 0) {
          const initialSnapshot = {
            seasonId: String(previousRanking[0]?.rankedSeasonId ?? ""),
            ranking: previousRanking.map((player, index) => ({
              tag: normalizeTag(player.tag),
              position: index + 1,
              rankedSeasonId: player.rankedSeasonId ?? null
            })),
            movements: [],
            closedAt: previousRanked.updatedAt || previousRanked.data.updatedAt || null
          };
          console.log("BBR_API_KV_DIAGNOSTIC:", JSON.stringify({
            key: dailyKey,
            action: "write",
            reason: "initial_daily_snapshot"
          }));
          await cacheValue(env, dailyKey, initialSnapshot, 604800);
          dailySnapshot = { data: initialSnapshot };
        }
      }

      const currentSeasonId = String(ranked.ranking[0]?.rankedSeasonId ?? "");
      const previousRanking = dailySnapshot?.data?.ranking;
      const previousSeasonId = String(
        dailySnapshot?.data?.seasonId ?? previousRanking?.[0]?.rankedSeasonId ?? ""
      );
      const hasComparableSnapshot = Array.isArray(previousRanking) &&
        previousRanking.length > 0 &&
        currentSeasonId !== "" &&
        currentSeasonId === previousSeasonId;
      const previousPositions = new Map(
        (hasComparableSnapshot ? previousRanking : []).map((player, index) => [
          normalizeTag(player.tag), Number(player.position) || index + 1
        ])
      );

      // O histórico diário só é gravado no Cron diário, não a cada 15 minutos.
      if (updateDailyIndicators) {
        const movements = ranked.ranking.map((player, index) => {
          const previousPosition = hasComparableSnapshot
            ? previousPositions.get(normalizeTag(player.tag))
            : undefined;
          return {
            tag: normalizeTag(player.tag),
            previousPosition: previousPosition ?? null,
            rankMovement: previousPosition == null ? null : previousPosition - (index + 1),
            isNewToRanking: hasComparableSnapshot && previousPosition == null
          };
        });
        const nextDailySnapshot = {
          seasonId: currentSeasonId,
          ranking: ranked.ranking.map((player, index) => ({
            tag: normalizeTag(player.tag),
            position: index + 1,
            rankedSeasonId: player.rankedSeasonId ?? null
          })),
          movements,
          closedAt: new Date().toISOString()
        };
        console.log("BBR_API_KV_DIAGNOSTIC:", JSON.stringify({
          key: dailyKey,
          action: "write",
          reason: "daily_indicators_cron"
        }));
        await cacheValue(env, dailyKey, nextDailySnapshot, 604800);
        dailySnapshot = { data: nextDailySnapshot };
      }

      const dailyMovements = new Map(
        (hasComparableSnapshot || updateDailyIndicators
          ? (dailySnapshot?.data?.movements || [])
          : []
        ).map(item => [normalizeTag(item.tag), item])
      );
      ranked.ranking.forEach(player => {
        const movement = dailyMovements.get(normalizeTag(player.tag));
        player.previousPosition = movement?.previousPosition ?? null;
        player.rankMovement = movement?.rankMovement ?? null;
        player.isNewToRanking = Boolean(movement?.isNewToRanking);
      });

      // Snapshot público persistente: só grava quando os dados relevantes mudarem.
      await cacheValueIfChanged(env, "ranked:esports", ranked);
      summary.push({
        type: "ranked",
        ok: true,
        totalPlayers: ranked.totalPlayers,
        loadedPlayers: ranked.loadedPlayers,
        dailyIndicatorsUpdated: Boolean(updateDailyIndicators)
      });
    }
  } catch (error) {
    summary.push({ type: "ranked", ok: false, error: String(error.message || error) });
  }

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
        try {
          const { data: club, updatedAt } = await fetchCachedClub(tag, env, 300);
          return json(club, 200, {
            ...headers,
            "Cache-Control": "public, max-age=60, s-maxage=60",
            "X-BBR-Data-Updated": updatedAt,
            "Access-Control-Expose-Headers": "X-BBR-Data-Updated"
          });
        } catch (error) {
          return json({ error: "Não foi possível consultar o clube na API." }, 502, headers);
        }
      }

      match = path.match(/^\/v1\/players\/([^/]+)$/);
      if (match) {
        const tag = normalizeTag(decodeURIComponent(match[1]));
        if (!TAG_PATTERN.test(tag)) return json({ error: "Tag inválida." }, 400, headers);
        try {
          const player = await fetchCachedPlayer(tag, env, 300);
          return json(player, 200, {
            ...headers,
            "Cache-Control": "public, max-age=60, s-maxage=60"
          });
        } catch (error) {
          const status = error.status === 404 ? 404 : 502;
          return json({ error: status === 404 ? "Jogador não encontrado." : "Não foi possível consultar o jogador na API." }, status, headers);
        }
      }

      if (path === "/v1/ranked") return withHeaders(await readCached(env, "ranked:esports"), headers);
      if (path === "/v1/fame") return withHeaders(await readCached(env, "fame:ranking"), headers);
      if (path === "/health") return json({
        ok: true,
        service: "bbr-api",
        cacheConfigured: Boolean(env.BBR_API_CACHE),
        supercellKeyConfigured: Boolean(env.SUPERCELL_API_KEY),
        provider: "RoyaleAPI Brawl Stars proxy"
      }, 200, headers);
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
      if (path === "/internal/refresh" || path === "/internal/refresh/fame") {
        if (!env.BBR_REFRESH_SECRET || (request.headers.get("Authorization") || "") !== `Bearer ${env.BBR_REFRESH_SECRET}`) {
          return json({ error: "Não autorizado." }, 401);
        }
        try {
          // Ranqueado e fama são invocações separadas de propósito: juntos
          // passariam do limite de subrequisições externas do plano grátis.
          return json(path === "/internal/refresh/fame"
            ? await refreshFameRanking(env)
            : await refreshCache(env));
        }
        catch (error) { return json({ error: "Falha ao atualizar cache.", detail: String(error.message || error) }, 502); }
      }
      return json({ error: "Rota não encontrada." }, 404);
    }

    return json({ error: "Método não permitido." }, 405, { Allow: "GET, POST, OPTIONS" });
  },

  async scheduled(controller, env, ctx) {
    const scheduledTime = controller.scheduledTime || Date.now();
    const job = controller.cron === FAME_CRON
      ? refreshFameRanking(env, scheduledTime)
          .then(result => ({ type: "fame", ...result, ranking: undefined }))
      : refreshCache(env, controller.cron === "0 1 * * *", scheduledTime);
    ctx.waitUntil(job.then(result => {
      console.log("BBR_API_CRON_RESULT:", JSON.stringify(result));
    }).catch(async error => {
      console.error("Falha no Cron da BBR API:", error?.stack || error?.message || String(error));
      // O erro fica registrado nos logs; não fazemos uma gravação KV adicional durante a falha.
    }));
  }
};

function withHeaders(response, extra) {
  const merged = new Headers(response.headers);
  for (const [key, value] of Object.entries(extra)) merged.set(key, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: merged });
}
