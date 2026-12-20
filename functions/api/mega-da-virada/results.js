import { results } from '../../_mega/mega.mjs';
export async function onRequestGet({ request, env }) { return results(request, env); }
