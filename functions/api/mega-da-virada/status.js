import { megaStatus } from '../../_mega/mega.mjs';
export async function onRequestGet({ request, env }) { return megaStatus(request, env); }
