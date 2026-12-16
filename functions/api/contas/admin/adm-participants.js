import { json, adminOK, sameOrigin, clean } from '../../contas/_utils.js';
import {
  ensureAdmParticipantsTable, addParticipant, removeParticipant, normalizeTag,
} from '../../../_adm/points.mjs';

// Membros do ranking Pontos Adm: mesma chave administrativa do
// painel de contas (rate limit do adminOK + origin check).
// POST   {name, tag?}  -> adiciona (ou reativa) membro no ranking
// DELETE ?name=...     -> remove do ranking/seletor; o histórico de
//                         pontos lançados é preservado
async function guard(request, env) {
  if (!await adminOK(request, env)) return json(401, { error: 'Chave administrativa inválida.' });
  if (!env.BBR_ACCOUNTS_DB) return json(503, { error: 'Banco de contas não configurado.' });
  if (!sameOrigin(request)) return json(403, { error: 'Origem inválida.' });
  return null;
}

export async function onRequestPost({ request, env }) {
  const blocked = await guard(request, env);
  if (blocked) return blocked;
  let b;
  try { b = await request.json(); } catch { return json(400, { error: 'Dados inválidos.' }); }
  const name = clean(b?.name).slice(0, 80);
  const tag = normalizeTag(b?.tag);
  if (!name) return json(400, { error: 'Informe o nick/nome do membro.' });
  if (tag === null) return json(400, { error: 'Tag inválida. Confira os caracteres da tag do jogador.' });
  try {
    const db = env.BBR_ACCOUNTS_DB;
    await ensureAdmParticipantsTable(db);
    const result = await addParticipant(db, name, tag);
    if (result.error) return json(409, { error: result.error });
    return json(201, { ok: true, reactivated: result.reactivated });
  } catch (e) {
    console.error('[BBR Pontos Adm] Adicionar membro falhou:', e);
    return json(503, { error: 'Não foi possível adicionar o membro.' });
  }
}

export async function onRequestDelete({ request, env }) {
  const blocked = await guard(request, env);
  if (blocked) return blocked;
  const name = clean(new URL(request.url).searchParams.get('name'));
  if (!name) return json(400, { error: 'Membro inválido.' });
  try {
    const db = env.BBR_ACCOUNTS_DB;
    await ensureAdmParticipantsTable(db);
    const removed = await removeParticipant(db, name);
    return removed
      ? json(200, { ok: true })
      : json(404, { error: 'Membro não encontrado no ranking.' });
  } catch (e) {
    console.error('[BBR Pontos Adm] Remover membro falhou:', e);
    return json(503, { error: 'Não foi possível remover o membro.' });
  }
}
