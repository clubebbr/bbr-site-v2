import { json } from '../contas/_utils.js';
import {
  ensureAdmPointsTable, seedPreviewDemoIfEmpty,
  periodKeyFor, periodLabel, rankingForPeriod,
} from '../../_adm/points.mjs';

// TOP 3 Adm do período atual, para o bloco da home. Leitura pública:
// só nomes e pontos dos 3 primeiros (quem tem pontos > 0).
export async function onRequestGet({ request, env }) {
  if (!env.BBR_ACCOUNTS_DB) return json(503, { error: 'Indisponível.' });
  try {
    const db = env.BBR_ACCOUNTS_DB;
    await ensureAdmPointsTable(db);
    await seedPreviewDemoIfEmpty(request, db);
    const period = periodKeyFor();
    const demoRow = await db.prepare(
      "SELECT COUNT(*) AS total FROM adm_points_entries WHERE period_key = ? AND reason = 'Exemplo da prévia'"
    ).bind(period).first();
    const ranking = await rankingForPeriod(db, period);
    const top = ranking.filter(r => r.points > 0).slice(0, 3);
    return json(200, {
      period,
      periodLabel: periodLabel(period),
      demo: (demoRow?.total || 0) > 0,
      top,
    });
  } catch (e) {
    console.error('[BBR TOP 3 Adm] Consulta falhou:', e);
    return json(503, { error: 'Não foi possível carregar o TOP 3 Adm.' });
  }
}
