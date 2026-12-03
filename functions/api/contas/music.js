import {json,currentUser,clean} from './_utils.js';

const DEEZER_TRACK='https://api.deezer.com/track/';

function sameOrigin(request) {
  const origin=request.headers.get('Origin');
  return !origin||origin===new URL(request.url).origin;
}

async function ensureMusicTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS account_profile_music (
    account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    track_id TEXT NOT NULL,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    artwork_url TEXT,
    track_url TEXT,
    updated_at TEXT NOT NULL
  )`).run();
}

async function deezerTrack(trackId) {
  const response=await fetch(DEEZER_TRACK+encodeURIComponent(trackId),{
    headers:{Accept:'application/json'},
    signal:AbortSignal.timeout(10000)
  });
  if(!response.ok)throw new Error('Deezer HTTP '+response.status);
  const track=await response.json();
  if(track.error||!track.id)throw new Error('Faixa não encontrada.');
  return {
    trackId:String(track.id),
    title:String(track.title||'Faixa sem título').slice(0,180),
    artist:String(track.artist?.name||'Artista desconhecido').slice(0,140),
    artworkUrl:track.album?.cover_medium||track.album?.cover||'',
    trackUrl:track.link||'',
    previewUrl:typeof track.preview==='string'&&track.preview.startsWith('https://')?track.preview:''
  };
}

function publicMusic(track,previewUrl='') {
  return {
    trackId:track.track_id||track.trackId,
    title:track.title,
    artist:track.artist,
    artworkUrl:track.artwork_url||track.artworkUrl||'',
    trackUrl:track.track_url||track.trackUrl||'',
    previewUrl
  };
}

export async function onRequestGet({request,env}) {
  if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Sistema de contas ainda não configurado.'});
  try {
    await ensureMusicTable(env.BBR_ACCOUNTS_DB);
    const url=new URL(request.url);
    let row;
    if(url.searchParams.get('mine')==='1') {
      const user=await currentUser(request,env);
      if(!user)return json(401,{error:'Entre na sua conta para consultar sua música.'});
      row=await env.BBR_ACCOUNTS_DB.prepare('SELECT track_id,title,artist,artwork_url,track_url FROM account_profile_music WHERE account_id=? LIMIT 1').bind(user.id).first();
    } else {
      const tag=(url.searchParams.get('tag')||'').replace(/^#/,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
      if(!tag)return json(400,{error:'Informe a tag do jogador.'});
      row=await env.BBR_ACCOUNTS_DB.prepare("SELECT m.track_id,m.title,m.artist,m.artwork_url,m.track_url FROM account_profile_music m JOIN accounts a ON a.id=m.account_id WHERE a.player_tag=? AND a.status='active' LIMIT 1").bind(tag).first();
    }
    if(!row)return json(200,{music:null});
    let preview='';
    try { preview=(await deezerTrack(row.track_id)).previewUrl; }
    catch(error) { console.warn('[BBR music] Não foi possível renovar a prévia:',error); }
    return json(200,{music:publicMusic(row,preview)});
  } catch(error) {
    console.error('[BBR music] GET:',error);
    return json(503,{error:'Não foi possível carregar a música do perfil.'});
  }
}

export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json(403,{error:'Origem não autorizada.'});
  if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Sistema de contas ainda não configurado.'});
  const user=await currentUser(request,env);
  if(!user)return json(401,{error:'Entre na sua conta para escolher uma música.'});
  if(!user.can_customize_profile)return json(403,{error:'Sua conta ainda não tem permissão para personalizar o perfil.'});
  let body;try{body=await request.json()}catch{return json(400,{error:'Dados inválidos.'})}
  const trackId=clean(String(body.trackId||''));
  if(!/^\d{1,20}$/.test(trackId))return json(400,{error:'Selecione uma música válida.'});
  try {
    const track=await deezerTrack(trackId);
    if(!track.previewUrl)return json(422,{error:'Essa música não possui prévia disponível.'});
    await ensureMusicTable(env.BBR_ACCOUNTS_DB);
    await env.BBR_ACCOUNTS_DB.prepare(`INSERT INTO account_profile_music
      (account_id,track_id,title,artist,artwork_url,track_url,updated_at)
      VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(account_id) DO UPDATE SET
      track_id=excluded.track_id,title=excluded.title,artist=excluded.artist,
      artwork_url=excluded.artwork_url,track_url=excluded.track_url,updated_at=excluded.updated_at`)
      .bind(user.id,track.trackId,track.title,track.artist,track.artworkUrl,track.trackUrl,new Date().toISOString()).run();
    return json(200,{ok:true,music:track});
  } catch(error) {
    console.error('[BBR music] POST:',error);
    return json(502,{error:'Não foi possível salvar essa música. Tente novamente.'});
  }
}

export async function onRequestDelete({request,env}) {
  if(!sameOrigin(request))return json(403,{error:'Origem não autorizada.'});
  if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Sistema de contas ainda não configurado.'});
  const user=await currentUser(request,env);
  if(!user)return json(401,{error:'Entre na sua conta para remover a música.'});
  if(!user.can_customize_profile)return json(403,{error:'Sua conta ainda não tem permissão para personalizar o perfil.'});
  try {
    await ensureMusicTable(env.BBR_ACCOUNTS_DB);
    await env.BBR_ACCOUNTS_DB.prepare('DELETE FROM account_profile_music WHERE account_id=?').bind(user.id).run();
    return json(200,{ok:true});
  } catch(error) {
    console.error('[BBR music] DELETE:',error);
    return json(503,{error:'Não foi possível remover a música.'});
  }
}
