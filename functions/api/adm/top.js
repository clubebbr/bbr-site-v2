import { json } from '../contas/_utils.js';
import {
  ensureAdmPointsTable, seedPreviewDemoIfEmpty, activeParticipants,
  currentAdmPeriod, rankingForPeriod, enrichRanking,
} from '../../_adm/points.mjs';

// TOP 3 Adm do período atual, para o bloco da home. Leitura pública:
// nick, foto, clube e pontos dos 3 primeiros (quem tem pontos > 0).
export async function onRequestGet({ request, env }) {
  if (!env.BBR_ACCOUNTS_DB) return json(503, { error: 'Indisponível.' });
  try {
    const db = env.BBR_ACCOUNTS_DB;
    await ensureAdmPointsTable(db);
    await seedPreviewDemoIfEmpty(request, db);
    // Período manual: depois do prazo (01/01/2027 23:59) o TOP 3
    // continua aqui até o Fábio encerrar o período no painel.
    const current = await currentAdmPeriod(db);
    const period = current.key;
    const demoRow = await db.prepare(
      "SELECT COUNT(*) AS total FROM adm_points_entries WHERE period_key = ? AND reason = 'Exemplo da prévia'"
    ).bind(period).first();
    const roster = await activeParticipants(db);
    const ranking = await rankingForPeriod(db, period, roster);
    const top = await enrichRanking(ranking.filter(r => r.points > 0).slice(0, 3), roster);
    return json(200, {
      period,
      periodLabel: current.label,
      periodEndsAt: current.endsAt,
      periodEndsLabel: current.endsLabel,
      demo: (demoRow?.total || 0) > 0,
      top,
    });
  } catch (e) {
    console.error('[BBR TOP 3 Adm] Consulta falhou:', e);
    return json(503, { error: 'Não foi possível carregar o TOP 3 Adm.' });
  }
}
