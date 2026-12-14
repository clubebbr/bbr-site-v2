import { raffleStatus, raffleDismiss } from '../../_awards/voting.mjs';
export async function onRequestGet({ request }) { return raffleStatus(request); }
export async function onRequestPost({ request }) { return raffleDismiss(request); }
