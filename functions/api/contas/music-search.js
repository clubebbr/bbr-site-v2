import {json,currentUser} from './_utils.js';

const DEEZER_SEARCH='https://api.deezer.com/search';

export async function onRequestGet({request,env}) {
  if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Sistema de contas ainda não configurado.'});
  const user=await currentUser(request,env);
  if(!user)return json(401,{error:'Entre na sua conta para pesquisar músicas.'});
  if(!user.can_customize_profile)return json(403,{error:'Sua conta ainda não tem permissão para personalizar o perfil.'});

  const query=(new URL(request.url).searchParams.get('q')||'').trim();
  if(query.length<2||query.length>100)return json(400,{error:'Digite pelo menos 2 caracteres (máximo de 100).'});
  try {
    const url=DEEZER_SEARCH+'?'+new URLSearchParams({q:query,limit:'20'});
    const response=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw new Error('Deezer Search HTTP '+response.status);
    const payload=await response.json();
    if(payload.error)throw new Error('Deezer API: '+(payload.error.message||'erro desconhecido'));
    const results=(Array.isArray(payload.data)?payload.data:[])
      .filter(track=>track&&track.id&&typeof track.preview==='string'&&track.preview.startsWith('https://'))
      .map(track=>({
        trackId:String(track.id),
        title:String(track.title||'Faixa sem título').slice(0,180),
        artist:String(track.artist?.name||'Artista desconhecido').slice(0,140),
        artworkUrl:track.album?.cover_medium||track.album?.cover||'',
        trackUrl:track.link||'https://www.deezer.com/',
        previewUrl:track.preview,
        explicit:!!track.explicit_lyrics
      }));
    return json(200,{results,provider:'Deezer'});
  } catch(error) {
    console.error('[BBR music search]',error);
    return json(502,{error:'Não foi possível pesquisar músicas no Deezer agora. Tente novamente.'});
  }
}
