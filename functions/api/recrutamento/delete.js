import { deleteEntry } from '../../_recrutamento/recrutamento.mjs';
export async function onRequestDelete({ request, env }) { return deleteEntry(request, env); }
