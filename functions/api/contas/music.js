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
    preview_url TEXT,
    provider TEXT NOT NULL DEFAULT 'deezer',
    created_at TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  )`).run();
  for(const [column,definition] of [['preview_url','TEXT'],['provider',"TEXT NOT NULL DEFAULT 'deezer'"],['created_at',"TEXT NOT NULL DEFAULT ''"]]){
    try { await db.prepare('ALTER TABLE account_profile_music ADD COLUMN '+column+' '+definition).run(); }
    catch(error) { if(!/duplicate column name/i.test(String(error?.message||error)))throw error; }
  }
}

async function deezerTrack(trackId) {
  const response=await fetch(DEEZER_TRACK+encodeURIComponent(trackId),{
    headers:{Accept:'application/json'},
    signal:AbortSignal.timeout(10000)
  });
  if(!response.ok)throw new Error('Deezer Track HTTP '+response.status);
  const track=await response.json();
  if(track.error||!track.id||String(track.id)!==String(trackId))throw new Error('Música não encontrada no Deezer.');
  if(typeof track.preview!=='string'||!track.preview.startsWith('https://'))throw new Error('Prévia de 30 segundos indisponível para esta faixa.');
  return {
    trackId:String(track.id),
    title:String(track.title||'Faixa sem título').slice(0,180),
    artist:String(track.artist?.name||'Artista desconhecido').slice(0,140),
    artworkUrl:track.album?.cover_medium||track.album?.cover||'',
    trackUrl:track.link||'https://www.deezer.com/',
    previewUrl:track.preview,
    explicit:!!track.explicit_lyrics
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
      row=await env.BBR_ACCOUNTS_DB.prepare('SELECT account_id,track_id,title,artist,artwork_url,track_url,preview_url,provider,updated_at FROM account_profile_music WHERE account_id=? LIMIT 1').bind(user.id).first();
    } else {
      const tag=(url.searchParams.get('tag')||'').replace(/^#/,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
      if(!tag)return json(400,{error:'Informe a tag do jogador.'});
      row=await env.BBR_ACCOUNTS_DB.prepare("SELECT m.account_id,m.track_id,m.title,m.artist,m.artwork_url,m.track_url,m.preview_url,m.provider,m.updated_at FROM account_profile_music m JOIN accounts a ON a.id=m.account_id WHERE a.player_tag=? AND a.status='active' LIMIT 1").bind(tag).first();
    }
    // Renova os dados do Deezer no máximo 1x/hora por faixa; dentro da
    // hora serve o que já está salvo, sem consultar nem escrever no banco.
    const lastRefresh=Date.parse(row?.updated_at||'');
    if(row&&row.provider==='deezer'&&(!lastRefresh||Date.now()-lastRefresh>=3600000)) {
      try {
        const fresh=await deezerTrack(row.track_id);
        await env.BBR_ACCOUNTS_DB.prepare("UPDATE account_profile_music SET preview_url=?,artwork_url=?,track_url=?,updated_at=? WHERE account_id=? AND provider='deezer'")
          .bind(fresh.previewUrl,fresh.artworkUrl,fresh.trackUrl,new Date().toISOString(),row.account_id).run();
        row={...row,preview_url:fresh.previewUrl,artwork_url:fresh.artworkUrl,track_url:fresh.trackUrl};
      } catch(error) {
        console.error('[BBR music] Deezer preview refresh:',error);
      }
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
  try {
    const user=await currentUser(request,env);
    if(!user)return json(401,{error:'Entre na sua conta para escolher uma música.'});
    if(!user.can_customize_profile)return json(403,{error:'Sua conta ainda não tem permissão para personalizar o perfil.'});
    let body;try{body=await request.json()}catch{return json(400,{error:'Dados inválidos.'})}
    const trackId=clean(String(body.trackId||''));
    if(!/^\d{1,20}$/.test(trackId))return json(400,{error:'Selecione uma música válida.'});
    const track=await deezerTrack(trackId);
    await ensureMusicTable(env.BBR_ACCOUNTS_DB);
    await env.BBR_ACCOUNTS_DB.prepare(`INSERT INTO account_profile_music
      (account_id,track_id,title,artist,artwork_url,track_url,preview_url,provider,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,'deezer',?,?)
      ON CONFLICT(account_id) DO UPDATE SET
      track_id=excluded.track_id,title=excluded.title,artist=excluded.artist,
      artwork_url=excluded.artwork_url,track_url=excluded.track_url,
      preview_url=excluded.preview_url,provider='deezer',updated_at=excluded.updated_at`)
      .bind(user.id,track.trackId,track.title,track.artist,track.artworkUrl,track.trackUrl,track.previewUrl,new Date().toISOString(),new Date().toISOString()).run();
    return json(200,{ok:true,music:track});
  } catch(error) {
    console.error('[BBR music] POST:',error);
    return json(502,{error:'Não foi possível salvar a música agora. Tente novamente.'});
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
