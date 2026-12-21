import { updateEntry } from '../../_recrutamento/recrutamento.mjs';
export async function onRequestPost({ request, env }) { return updateEntry(request, env); }
