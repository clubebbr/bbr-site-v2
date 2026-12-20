import { megaStatus } from '../../_mega/mega.mjs';
export async function onRequestGet({ request }) { return megaStatus(request); }
