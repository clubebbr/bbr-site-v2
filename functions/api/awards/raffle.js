import { raffle } from '../../_awards/voting.mjs';
export async function onRequestPost({ request, env }) { return raffle(request, env); }
