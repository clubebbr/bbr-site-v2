import {
  ensureMissionTables, applyBattlelog, currentMissionDay, findEligibleRole,
} from "../../../functions/_missoes/missions.mjs";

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
// Histórico de entradas/saídas: invocação própria, deslocada dos outros
// crons. Consulta só os 7 clubes (7 subrequisições externas, bem abaixo
// do limite de 50) e compara com o snapshot anterior guardado no D1.
const HISTORY_CRON = "3,18,33,48 * * * *";
// Missões diárias (teste com presidentes/vices): invocação própria, lote
// pequeno em rodízio — no máximo 7 jogadores por execução, 1 consulta de
// histórico cada, bem abaixo dos limites do plano gratuito.
const MISSIONS_CRON = "11,26,41,56 * * * *";
const MISSIONS_BATCH_PLAYERS = 7;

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

async function fetchBattlelog(tag, env) {
  return fetchSupercell(`/v1/players/%23${tag}/battlelog`, env);
}

// Histórico de batalhas só para quem está no teste das missões
// (presidente/vice de clube BBR). Sem isso, a rota viraria um proxy aberto
// do histórico de qualquer jogador usando a chave da BBR.
async function fetchEligibleBattlelog(tag, env) {
  const clubs = [];
  for (const clubTag of BBR_CLUB_TAGS) {
    try {
      const { data } = await fetchCachedClub(clubTag, env, 300);
      clubs.push(data);
    } catch (_) { /* clube que falhar é ignorado; se for o do jogador, ele recebe 403 e tenta depois */ }
  }
  if (!findEligibleRole(clubs, tag)) {
    const error = new Error("Histórico disponível só para presidentes e vice-presidentes em teste.");
    error.status = 403;
    throw error;
  }
  const key = `battlelog:${tag}`;
  const cached = await readTransientCache(key);
  if (cached) return cached;
  const battlelog = await fetchBattlelog(tag, env);
  await writeTransientCache(key, battlelog, 120);
  return battlelog;
}

// Lote de verificação das missões: só quem ativou e ainda não concluiu,
// jogadores mais antigos sem conferência primeiro (rodízio). As tabelas
// vivem no mesmo D1 das contas que as Pages Functions usam.
async function refreshMissions(env, now = Date.now()) {
  const db = env.BBR_ACCOUNTS_DB;
  if (!db) throw new Error("D1 BBR_ACCOUNTS_DB não está configurado no Worker.");
  if (!env.SUPERCELL_API_KEY) throw new Error("SUPERCELL_API_KEY não está configurada.");
  await ensureMissionTables(db);
  const today = currentMissionDay(now).missionDate;
  const yesterday = new Date(Date.parse(today + "T12:00:00Z") - 86400000).toISOString().slice(0, 10);
  const { results } = await db.prepare(
    `SELECT a.*, (SELECT COUNT(*) FROM mission_battles b WHERE b.activation_id = a.id) AS progress
       FROM mission_activations a
      WHERE a.completed_at IS NULL AND a.claimed_at IS NULL AND a.mission_date >= ?
      ORDER BY a.last_checked_at IS NOT NULL, a.last_checked_at ASC`
  ).bind(yesterday).all();
  const byPlayer = new Map();
  for (const activation of results || []) {
    if (!byPlayer.has(activation.player_tag)) byPlayer.set(activation.player_tag, []);
    byPlayer.get(activation.player_tag).push(activation);
  }
  const players = [...byPlayer.entries()].slice(0, MISSIONS_BATCH_PLAYERS);
  if (!players.length) return { ok: true, players: 0, activations: 0 };

  // Tags de todos os membros BBR para a missão em trio, do snapshot que a
  // coleta de histórico já mantém — sem gastar subrequisições.
  let bbrTags = new Set();
  try {
    const snapshot = await db.prepare("SELECT player_tag FROM club_member_snapshot").all();
    bbrTags = new Set((snapshot.results || []).map(r => normalizeTag(r.player_tag)));
  } catch (_) { /* sem snapshot, a missão em trio só não avança neste lote */ }

  let checked = 0;
  const errors = [];
  for (const [tag, activations] of players) {
    try {
      const battlelog = await fetchBattlelog(tag, env);
      const items = Array.isArray(battlelog?.items) ? battlelog.items : [];
      for (const activation of activations) {
        await applyBattlelog(db, activation, items, bbrTags, now, {
          knownProgress: Number(activation.progress || 0),
          deferTouch: true,
        });
        checked += 1;
      }
      await db.prepare(
        `UPDATE mission_activations SET last_checked_at = ?
          WHERE player_tag = ? AND completed_at IS NULL AND claimed_at IS NULL AND mission_date >= ?`
      ).bind(new Date(now).toISOString(), tag, yesterday).run();
    } catch (error) {
      errors.push({ tag, error: String(error?.message || error).slice(0, 200) });
    }
  }
  return { ok: errors.length === 0, players: players.length, activations: checked, errors };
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

async function refreshCache(env) {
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
      // Snapshot público persistente: só grava quando os dados relevantes mudarem.
      await cacheValueIfChanged(env, "ranked:esports", ranked);
      summary.push({
        type: "ranked",
        ok: true,
        totalPlayers: ranked.totalPlayers,
        loadedPlayers: ranked.loadedPlayers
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

// --- Histórico de entradas e saídas de membros ---
// A API oficial só retorna os membros atuais; o histórico é construído
// comparando a lista de cada clube com o snapshot da coleta anterior.
// Os dados ficam no D1 das contas (binding BBR_ACCOUNTS_DB): cada log é
// uma linha de texto de ~200 bytes, sem usar KV nem R2.

// diffClubMembers:begin (função pura, testada isoladamente)
function diffClubMembers(previousMembers, currentMembers) {
  const previous = new Map(
    (previousMembers || []).map(member => [normalizeTag(member.tag), member])
  );
  const current = new Map(
    (currentMembers || []).map(member => [normalizeTag(member.tag), member])
  );
  const joined = [];
  const left = [];
  for (const [tag, member] of current) {
    if (!previous.has(tag)) joined.push({ tag, name: member.name || "Jogador" });
  }
  for (const [tag, member] of previous) {
    // Na saída vale o último nick conhecido, o do snapshot anterior.
    if (!current.has(tag)) left.push({ tag, name: member.name || "Jogador" });
  }
  return { joined, left };
}
// diffClubMembers:end

async function ensureHistoryTables(db) {
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS club_member_snapshot (
      club_tag TEXT NOT NULL,
      player_tag TEXT NOT NULL,
      name TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (club_tag, player_tag)
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS club_member_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      club_tag TEXT NOT NULL,
      player_tag TEXT NOT NULL,
      name TEXT NOT NULL,
      event TEXT NOT NULL CHECK (event IN ('joined', 'left')),
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_club_member_history_club
      ON club_member_history (club_tag, id DESC)`),
    db.prepare(`CREATE TABLE IF NOT EXISTS club_history_meta (
      club_tag TEXT PRIMARY KEY,
      started_at TEXT NOT NULL,
      last_checked_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_club_member_history_player
      ON club_member_history (player_tag, id DESC)`),
    // Nick atual conhecido de cada jogador já visto num clube BBR.
    // A API oficial não informa mudança de nick: comparamos a cada coleta.
    db.prepare(`CREATE TABLE IF NOT EXISTS player_name_snapshot (
      player_tag TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS player_name_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_tag TEXT NOT NULL,
      old_name TEXT NOT NULL,
      new_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_player_name_history_player
      ON player_name_history (player_tag, id DESC)`)
  ]);
}

async function refreshClubHistory(env) {
  const db = env.BBR_ACCOUNTS_DB;
  if (!db) throw new Error("D1 BBR_ACCOUNTS_DB não está configurado no Worker.");
  if (!env.SUPERCELL_API_KEY) throw new Error("SUPERCELL_API_KEY não está configurada.");
  await ensureHistoryTables(db);

  const now = new Date().toISOString();
  const summary = [];
  // Nicks observados nesta coleta (só de clubes que responderam bem),
  // para detectar mudança de nick comparando com o snapshot global.
  const observedNames = new Map();
  // Quem saiu de um clube nesta coleta: { tag, name (último nick visto), clubTag }.
  const departedMembers = [];

  // Um clube que falhar na API é pulado sem gerar saídas falsas; os
  // demais seguem normalmente na mesma execução.
  const results = await Promise.allSettled(BBR_CLUB_TAGS.map(tag => fetchClub(tag, env)));
  for (let i = 0; i < BBR_CLUB_TAGS.length; i += 1) {
    const clubTag = BBR_CLUB_TAGS[i];
    const result = results[i];
    if (result.status !== "fulfilled") {
      summary.push({ clubTag, ok: false, error: String(result.reason?.message || result.reason).slice(0, 200) });
      continue;
    }
    const club = result.value;
    const members = Array.isArray(club?.members) ? club.members : null;
    // Resposta sem membros é tratada como falha: registrar todo mundo
    // como "saiu" por um glitch da API poluiria o histórico.
    if (!members || members.length === 0 || normalizeTag(club.tag) !== clubTag) {
      summary.push({ clubTag, ok: false, error: "Resposta do clube sem membros válidos." });
      continue;
    }
    const current = members
      .map(member => ({ tag: normalizeTag(member.tag), name: member.name || "Jogador" }))
      .filter(member => TAG_PATTERN.test(member.tag));
    for (const member of current) observedNames.set(member.tag, member.name);

    try {
      const meta = await db.prepare(
        "SELECT club_tag FROM club_history_meta WHERE club_tag = ?"
      ).bind(clubTag).first();
      const statements = [];
      let joined = 0;
      let left = 0;

      if (meta) {
        const previous = await db.prepare(
          "SELECT player_tag AS tag, name FROM club_member_snapshot WHERE club_tag = ?"
        ).bind(clubTag).all();
        const diff = diffClubMembers(previous.results || [], current);
        joined = diff.joined.length;
        left = diff.left.length;
        for (const member of diff.joined) {
          statements.push(db.prepare(
            "INSERT INTO club_member_history (club_tag, player_tag, name, event, created_at) VALUES (?, ?, ?, 'joined', ?)"
          ).bind(clubTag, member.tag, member.name, now));
        }
        for (const member of diff.left) {
          departedMembers.push({ tag: member.tag, name: member.name, clubTag });
          statements.push(db.prepare(
            "INSERT INTO club_member_history (club_tag, player_tag, name, event, created_at) VALUES (?, ?, ?, 'left', ?)"
          ).bind(clubTag, member.tag, member.name, now));
        }
      }
      // Na primeira coleta do clube só grava o snapshot inicial, sem
      // gerar um log de "entrou" para cada membro que já estava lá.
      statements.push(db.prepare(
        "DELETE FROM club_member_snapshot WHERE club_tag = ?"
      ).bind(clubTag));
      for (const member of current) {
        statements.push(db.prepare(
          "INSERT INTO club_member_snapshot (club_tag, player_tag, name, updated_at) VALUES (?, ?, ?, ?)"
        ).bind(clubTag, member.tag, member.name, now));
      }
      statements.push(db.prepare(
        `INSERT INTO club_history_meta (club_tag, started_at, last_checked_at) VALUES (?, ?, ?)
         ON CONFLICT(club_tag) DO UPDATE SET last_checked_at = excluded.last_checked_at`
      ).bind(clubTag, now, now));
      await db.batch(statements);
      summary.push({ clubTag, ok: true, members: current.length, joined, left, firstRun: !meta });
    } catch (error) {
      summary.push({ clubTag, ok: false, error: String(error?.message || error).slice(0, 200) });
    }
  }

  // Quem trocou de nick e saiu dentro da mesma janela de 15 min nunca
  // seria visto com o nick novo dentro do clube, e a troca se perderia.
  // Para quem saiu e não apareceu em outro clube BBR nesta coleta,
  // consultamos o jogador na API (1 chamada extra por saída, evento raro;
  // teto de 30 para ficar abaixo das 50 subrequisições da invocação) e
  // tratamos o nick atual como observado: a comparação abaixo registra a
  // troca e atualiza o snapshot, e o evento de saída passa a mostrar o
  // nick novo. Se a consulta falhar, o snapshot antigo é mantido e a
  // troca ainda é registrada se o jogador voltar para a BBR.
  const departedToCheck = departedMembers
    .filter(member => !observedNames.has(member.tag))
    .slice(0, 30);
  if (departedToCheck.length > 0) {
    const checks = await Promise.allSettled(
      departedToCheck.map(member => fetchPlayer(member.tag, env))
    );
    const renameStatements = [];
    checks.forEach((check, index) => {
      if (check.status !== "fulfilled") return;
      const member = departedToCheck[index];
      const currentName = check.value?.name;
      if (!currentName || currentName === member.name) return;
      observedNames.set(member.tag, currentName);
      renameStatements.push(db.prepare(
        `UPDATE club_member_history SET name = ?
         WHERE club_tag = ? AND player_tag = ? AND event = 'left' AND created_at = ?`
      ).bind(currentName, member.clubTag, member.tag, now));
    });
    if (renameStatements.length > 0) {
      try { await db.batch(renameStatements); } catch { /* nome antigo fica no evento */ }
    }
  }

  // Mudança de nick: primeira observação só grava o snapshot, sem log.
  // Quem não foi observado nesta coleta (clube falhou ou saiu da BBR)
  // mantém o snapshot antigo; se voltar com outro nick, registra na volta.
  let nameChanges = 0;
  try {
    if (observedNames.size > 0) {
      const known = await db.prepare(
        "SELECT player_tag AS tag, name FROM player_name_snapshot"
      ).all();
      const previousNames = new Map(
        (known.results || []).map(row => [row.tag, row.name])
      );
      const statements = [];
      for (const [tag, name] of observedNames) {
        const previousName = previousNames.get(tag);
        if (previousName !== undefined && previousName !== name) {
          nameChanges += 1;
          statements.push(db.prepare(
            "INSERT INTO player_name_history (player_tag, old_name, new_name, created_at) VALUES (?, ?, ?, ?)"
          ).bind(tag, previousName, name, now));
        }
        if (previousName !== name) {
          statements.push(db.prepare(
            `INSERT INTO player_name_snapshot (player_tag, name, updated_at) VALUES (?, ?, ?)
             ON CONFLICT(player_tag) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at`
          ).bind(tag, name, now));
        }
      }
      if (statements.length > 0) await db.batch(statements);
    }
  } catch (error) {
    summary.push({ clubTag: "player-names", ok: false, error: String(error?.message || error).slice(0, 200) });
  }

  return {
    updatedAt: now,
    nameChanges,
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

      match = path.match(/^\/v1\/players\/([^/]+)\/battlelog$/);
      if (match) {
        const tag = normalizeTag(decodeURIComponent(match[1]));
        if (!TAG_PATTERN.test(tag)) return json({ error: "Tag inválida." }, 400, headers);
        try {
          const battlelog = await fetchEligibleBattlelog(tag, env);
          return json(battlelog, 200, {
            ...headers,
            "Cache-Control": "private, max-age=60"
          });
        } catch (error) {
          const status = error.status === 403 ? 403 : 502;
          return json({ error: status === 403 ? error.message : "Não foi possível consultar o histórico na API." }, status, headers);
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
        historyConfigured: Boolean(env.BBR_ACCOUNTS_DB),
        missionsConfigured: Boolean(env.BBR_ACCOUNTS_DB),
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
      if (path === "/internal/refresh" || path === "/internal/refresh/fame" || path === "/internal/refresh/history" || path === "/internal/refresh/missions") {
        if (!env.BBR_REFRESH_SECRET || (request.headers.get("Authorization") || "") !== `Bearer ${env.BBR_REFRESH_SECRET}`) {
          return json({ error: "Não autorizado." }, 401);
        }
        try {
          // Ranqueado e fama são invocações separadas de propósito: juntos
          // passariam do limite de subrequisições externas do plano grátis.
          return json(path === "/internal/refresh/fame"
            ? await refreshFameRanking(env)
            : path === "/internal/refresh/history"
              ? await refreshClubHistory(env)
              : path === "/internal/refresh/missions"
                ? await refreshMissions(env)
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
      : controller.cron === HISTORY_CRON
        ? refreshClubHistory(env).then(result => ({ type: "history", ...result }))
        : controller.cron === MISSIONS_CRON
          ? refreshMissions(env, scheduledTime).then(result => ({ type: "missions", ...result }))
          : refreshCache(env);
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
