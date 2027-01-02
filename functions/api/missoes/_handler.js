import { json, currentUser, sameOrigin } from '../contas/_utils.js';
import {
  eligibilityFor, missionsStatus, activateMission, activateAllMissions, claimMission,
} from '../../_missoes/missions.mjs';

// Trava da fase de teste no servidor: sem sessão ou sem cargo de
// presidente/vice-presidente, nenhum endpoint de missões entrega dados nem
// aceita ativação/resgate. O bloco na home é só o reflexo disso.
async function requireTester(request, env) {
  if (!env.BBR_ACCOUNTS_DB) return { response: json(503, { error: 'Indisponível.' }) };
  const user = await currentUser(request, env);
  if (!user) return { response: json(200, { eligible: false }) };
  try {
    const { eligible, clubs } = await eligibilityFor(user.player_tag);
    if (!eligible) return { response: json(200, { eligible: false }) };
    return { user, eligible, clubs };
  } catch (error) {
    console.error('[BBR missões] Cargo não confirmado:', error?.message || error);
    return { response: json(503, { error: 'Não foi possível confirmar o cargo agora.' }) };
  }
}

export async function statusHandler({ request, env }) {
  const gate = await requireTester(request, env);
  if (gate.response) return gate.response;
  try {
    const status = await missionsStatus(env.BBR_ACCOUNTS_DB, gate.user, gate.eligible, gate.clubs);
    return json(200, status);
  } catch (error) {
    console.error('[BBR missões] Status falhou:', error);
    return json(503, { error: 'Não foi possível carregar as missões.' });
  }
}

export async function activateHandler({ request, env }) {
  if (!sameOrigin(request)) return json(403, { error: 'Origem não autorizada.' });
  const gate = await requireTester(request, env);
  if (gate.response) return gate.response;
  let body;
  try { body = await request.json(); } catch { return json(400, { error: 'Dados inválidos.' }); }
  const result = body?.all === true
    ? await activateAllMissions(env.BBR_ACCOUNTS_DB, gate.user)
    : await activateMission(env.BBR_ACCOUNTS_DB, gate.user, body?.missionId);
  if (result.error) return json(400, result);
  return statusHandler({ request, env });
}

export async function claimHandler({ request, env }) {
  if (!sameOrigin(request)) return json(403, { error: 'Origem não autorizada.' });
  const gate = await requireTester(request, env);
  if (gate.response) return gate.response;
  let body;
  try { body = await request.json(); } catch { return json(400, { error: 'Dados inválidos.' }); }
  const result = await claimMission(env.BBR_ACCOUNTS_DB, gate.user, body?.activationId);
  if (result.error) return json(400, result);
  return statusHandler({ request, env });
}
