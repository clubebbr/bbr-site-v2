import {json,currentUser,clean} from './_utils.js';

const ITUNES_LOOKUP='https://itunes.apple.com/lookup';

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
    preview_url TEXT,
    provider TEXT NOT NULL DEFAULT 'deezer',
    updated_at TEXT NOT NULL
  )`).run();
  for(const [column,definition] of [['preview_url','TEXT'],['provider',"TEXT NOT NULL DEFAULT 'deezer'"]]){
    try { await db.prepare('ALTER TABLE account_profile_music ADD COLUMN '+column+' '+definition).run(); }
    catch(error) { if(!/duplicate column name/i.test(String(error?.message||error)))throw error; }
  }
}

async function itunesTrack(trackId) {
  const url=ITUNES_LOOKUP+'?'+new URLSearchParams({id:trackId,entity:'song',country:'br'});
  const response=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error('iTunes Lookup HTTP '+response.status);
  const payload=await response.json();
  const track=(Array.isArray(payload.results)?payload.results:[]).find(item=>String(item.trackId)===String(trackId));
  if(!track||typeof track.previewUrl!=='string'||!track.previewUrl.startsWith('https://'))throw new Error('Prévia de 30 segundos indisponível para esta faixa.');
  if(typeof track.trackViewUrl!=='string'||!track.trackViewUrl.startsWith('https://'))throw new Error('Link oficial da faixa indisponível.');
  return {
    trackId:String(track.trackId),
    title:String(track.trackName||'Faixa sem título').slice(0,180),
    artist:String(track.artistName||'Artista desconhecido').slice(0,140),
    artworkUrl:track.artworkUrl100||'',
    trackUrl:track.trackViewUrl,
    previewUrl:track.previewUrl,
    explicit:track.trackExplicitness==='explicit'
  };
}

function publicMusic(track) {
  return {
    trackId:track.track_id,
    title:track.title,
    artist:track.artist,
    artworkUrl:track.artwork_url||'',
    trackUrl:track.track_url||'',
    previewUrl:track.preview_url||''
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
      row=await env.BBR_ACCOUNTS_DB.prepare("SELECT track_id,title,artist,artwork_url,track_url,preview_url FROM account_profile_music WHERE account_id=? AND provider='itunes' LIMIT 1").bind(user.id).first();
    } else {
      const tag=(url.searchParams.get('tag')||'').replace(/^#/,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
      if(!tag)return json(400,{error:'Informe a tag do jogador.'});
      row=await env.BBR_ACCOUNTS_DB.prepare("SELECT m.track_id,m.title,m.artist,m.artwork_url,m.track_url,m.preview_url FROM account_profile_music m JOIN accounts a ON a.id=m.account_id WHERE a.player_tag=? AND a.status='active' AND m.provider='itunes' LIMIT 1").bind(tag).first();
    }
    return json(200,{music:row?publicMusic(row):null});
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
    const track=await itunesTrack(trackId);
    await ensureMusicTable(env.BBR_ACCOUNTS_DB);
    await env.BBR_ACCOUNTS_DB.prepare(`INSERT INTO account_profile_music
      (account_id,track_id,title,artist,artwork_url,track_url,preview_url,provider,updated_at)
      VALUES (?,?,?,?,?,?,?,'itunes',?)
      ON CONFLICT(account_id) DO UPDATE SET
      track_id=excluded.track_id,title=excluded.title,artist=excluded.artist,
      artwork_url=excluded.artwork_url,track_url=excluded.track_url,
      preview_url=excluded.preview_url,provider='itunes',updated_at=excluded.updated_at`)
      .bind(user.id,track.trackId,track.title,track.artist,track.artworkUrl,track.trackUrl,track.previewUrl,new Date().toISOString()).run();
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
