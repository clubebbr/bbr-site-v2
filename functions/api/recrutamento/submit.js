import { submit } from '../../_recrutamento/recrutamento.mjs';
export async function onRequestPost({ request, env }) { return submit(request, env); }
