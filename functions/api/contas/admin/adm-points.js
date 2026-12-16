import { json, adminOK, sameOrigin, clean } from '../../contas/_utils.js';
import {
  ensureAdmPointsTable, seedPreviewDemoIfEmpty, activeParticipants,
  currentAdmPeriod, closeAdmPeriod, periodLabel, isValidPeriodKey,
  rankingForPeriod, enrichRanking, participantsWithProfiles, displayNameFor,
} from '../../../_adm/points.mjs';

// Pontos Adm: mesma chave administrativa do painel de contas.
// GET    ?period=AAAA-MM  -> participantes com total do período,
//                            lançamentos recentes e períodos com dados
// POST   {member, points, reason?, period?} -> lança pontos
// POST   {action:'close-period'} -> encerra o período vigente,
//        arquiva os lançamentos e zera o ranking (manual, sem prazo)
// DELETE ?id=N            -> exclui um lançamento (correção)
async function guard(request, env) {
  if (!await adminOK(request, env)) return json(401, { error: 'Chave administrativa inválida.' });
  if (!env.BBR_ACCOUNTS_DB) return json(503, { error: 'Banco de contas não configurado.' });
  return null;
}

export async function onRequestGet({ request, env }) {
  const blocked = await guard(request, env);
  if (blocked) return blocked;
  try {
    const db = env.BBR_ACCOUNTS_DB;
    await ensureAdmPointsTable(db);
    await seedPreviewDemoIfEmpty(request, db);
    const url = new URL(request.url);
    const currentInfo = await currentAdmPeriod(db);
    const current = currentInfo.key;
    const period = url.searchParams.get('period') || current;
    if (!isValidPeriodKey(period)) return json(400, { error: 'Período inválido.' });
    const roster = await activeParticipants(db);
    const ranking = await enrichRanking(await rankingForPeriod(db, period, roster), roster);
    const participants = await participantsWithProfiles(roster);
    const { results: entries } = await db.prepare(
      'SELECT id, member_name, points, reason, period_key, created_at FROM adm_points_entries WHERE period_key = ? ORDER BY id DESC LIMIT 100'
    ).bind(period).all();
    const { results: periodRows } = await db.prepare(
      'SELECT DISTINCT period_key FROM adm_points_entries ORDER BY period_key DESC'
    ).all();
    const periods = [...new Set([current, ...(periodRows || []).map(r => r.period_key)])]
      .sort().reverse()
      .map(key => ({ key, label: periodLabel(key), current: key === current }));
    return json(200, {
      period,
      periodLabel: periodLabel(period),
      currentPeriod: current,
      currentPeriodInfo: currentInfo,
      participants,
      ranking,
      entries: (entries || []).map(e => ({ ...e, displayName: displayNameFor(e.member_name) })),
      periods,
    });
  } catch (e) {
    console.error('[BBR Pontos Adm] Consulta falhou:', e);
    return json(503, { error: 'Não foi possível consultar os pontos.' });
  }
}

export async function onRequestPost({ request, env }) {
  const blocked = await guard(request, env);
  if (blocked) return blocked;
  if (!sameOrigin(request)) return json(403, { error: 'Origem inválida.' });
  let b;
  try { b = await request.json(); } catch { return json(400, { error: 'Dados inválidos.' }); }
  if (b?.action === 'close-period') {
    try {
      const db = env.BBR_ACCOUNTS_DB;
      await ensureAdmPointsTable(db);
      const result = await closeAdmPeriod(db);
      return json(200, { ok: true, closed: result.closed, currentPeriodInfo: result.current });
    } catch (e) {
      console.error('[BBR Pontos Adm] Encerramento falhou:', e);
      return json(503, { error: 'Não foi possível encerrar o período.' });
    }
  }
  const member = clean(b?.member);
  const points = Number(b?.points);
  const reason = clean(b?.reason).slice(0, 120);
  const period = clean(b?.period);
  if (!member) return json(400, { error: 'Selecione um participante válido.' });
  if (!Number.isInteger(points) || points < 1 || points > 100000) {
    return json(400, { error: 'Informe uma quantidade de pontos válida (inteiro maior que zero).' });
  }
  if (period && !isValidPeriodKey(period)) return json(400, { error: 'Período inválido.' });
  try {
    const db = env.BBR_ACCOUNTS_DB;
    await ensureAdmPointsTable(db);
    const currentInfo = await currentAdmPeriod(db);
    const targetPeriod = period || currentInfo.key;
    if (targetPeriod !== currentInfo.key) {
      const known = await db.prepare(
        'SELECT 1 AS ok FROM adm_points_entries WHERE period_key = ? LIMIT 1'
      ).bind(targetPeriod).first();
      if (!known) return json(400, { error: 'Período inválido.' });
    }
    const roster = await activeParticipants(db);
    if (!roster.some(p => p.name === member)) {
      return json(400, { error: 'Selecione um participante válido.' });
    }
    const r = await db.prepare(
      'INSERT INTO adm_points_entries (member_name, points, reason, period_key) VALUES (?, ?, ?, ?)'
    ).bind(member, points, reason, targetPeriod).run();
    return json(201, { ok: true, id: r.meta?.last_row_id || null, period: targetPeriod });
  } catch (e) {
    console.error('[BBR Pontos Adm] Lançamento falhou:', e);
    return json(503, { error: 'Não foi possível lançar os pontos.' });
  }
}

export async function onRequestDelete({ request, env }) {
  const blocked = await guard(request, env);
  if (blocked) return blocked;
  if (!sameOrigin(request)) return json(403, { error: 'Origem inválida.' });
  const id = Number(new URL(request.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id < 1) return json(400, { error: 'Lançamento inválido.' });
  try {
    const db = env.BBR_ACCOUNTS_DB;
    await ensureAdmPointsTable(db);
    const r = await db.prepare('DELETE FROM adm_points_entries WHERE id = ?').bind(id).run();
    return r.meta?.changes
      ? json(200, { ok: true })
      : json(404, { error: 'Lançamento não encontrado.' });
  } catch (e) {
    console.error('[BBR Pontos Adm] Exclusão falhou:', e);
    return json(503, { error: 'Não foi possível excluir o lançamento.' });
  }
}
