import { deleteEntry } from '../../_mega/mega.mjs';
export async function onRequestDelete({ request, env }) { return deleteEntry(request, env); }
