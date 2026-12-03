import {json,currentUser} from './_utils.js';

const ITUNES_SEARCH='https://itunes.apple.com/search';

export async function onRequestGet({request,env}) {
  if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Sistema de contas ainda não configurado.'});
  const user=await currentUser(request,env);
  if(!user)return json(401,{error:'Entre na sua conta para pesquisar músicas.'});
  if(!user.can_customize_profile)return json(403,{error:'Sua conta ainda não tem permissão para personalizar o perfil.'});

  const query=(new URL(request.url).searchParams.get('q')||'').trim();
  if(query.length<2||query.length>100)return json(400,{error:'Digite pelo menos 2 caracteres (máximo de 100).'});
  try {
    const url=ITUNES_SEARCH+'?'+new URLSearchParams({term:query,entity:'song',limit:'20',country:'br'});
    const response=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw new Error('iTunes Search HTTP '+response.status);
    const payload=await response.json();
    const results=(Array.isArray(payload.results)?payload.results:[])
      .filter(track=>track&&track.trackId&&typeof track.previewUrl==='string'&&track.previewUrl.startsWith('https://')&&typeof track.trackViewUrl==='string'&&track.trackViewUrl.startsWith('https://'))
      .map(track=>({
        trackId:String(track.trackId),
        title:String(track.trackName||'Faixa sem título').slice(0,180),
        artist:String(track.artistName||'Artista desconhecido').slice(0,140),
        artworkUrl:track.artworkUrl100||'',
        trackUrl:track.trackViewUrl,
        previewUrl:track.previewUrl,
        explicit:track.trackExplicitness==='explicit'
      }));
    return json(200,{results,provider:'iTunes'});
  } catch(error) {
    console.error('[BBR music search]',error);
    return json(502,{error:'Não foi possível pesquisar músicas agora. Tente novamente.'});
  }
}
