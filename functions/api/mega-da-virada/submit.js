import { submit } from '../../_mega/mega.mjs';
export async function onRequestPost({ request, env }) { return submit(request, env); }
