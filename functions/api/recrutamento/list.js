import { list } from '../../_recrutamento/recrutamento.mjs';
export async function onRequestGet({ request, env }) { return list(request, env); }
