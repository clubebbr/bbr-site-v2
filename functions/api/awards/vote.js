import { vote } from '../../_awards/voting.mjs';
export async function onRequestPost({ request, env }) { return vote(request, env); }
