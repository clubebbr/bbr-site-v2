import {json,currentUser} from './_utils.js';

const MAX_BYTES=2*1024*1024;
const allowed=new Map([['image/jpeg','jpg'],['image/png','png'],['image/webp','webp']]);
function sameOrigin(request){const origin=request.headers.get('Origin');return !origin||origin===new URL(request.url).origin}
async function imageType(bytes){
  if(bytes.length>=3&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff)return 'image/jpeg';
  if(bytes.length>=8&&bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47&&bytes[4]===0x0d&&bytes[5]===0x0a&&bytes[6]===0x1a&&bytes[7]===0x0a)return 'image/png';
  if(bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP')return 'image/webp';
  return '';
}
export async function onRequestGet({request,env}){
  if(!env.BBR_ACCOUNTS_DB||!env.BBR_PROFILE_COVERS)return new Response('Not configured',{status:404});
  const tag=(new URL(request.url).searchParams.get('tag')||'').replace(/^#/,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(!tag)return new Response('Not found',{status:404});
  try{
    const row=await env.BBR_ACCOUNTS_DB.prepare("SELECT cover_key,cover_position FROM accounts WHERE player_tag=? AND status='active' LIMIT 1").bind(tag).first();
    if(!row?.cover_key)return new Response('Not found',{status:404});
    const object=await env.BBR_PROFILE_COVERS.get(row.cover_key);
    if(!object)return new Response('Not found',{status:404});
    return new Response(object.body,{headers:{'Content-Type':object.httpMetadata?.contentType||'application/octet-stream','Cache-Control':'no-store, no-cache, must-revalidate, max-age=0','X-Content-Type-Options':'nosniff','Content-Disposition':'inline','X-BBR-Cover-Position':String(row.cover_position??50),'Access-Control-Expose-Headers':'X-BBR-Cover-Position'}});
  }catch(error){console.error('[BBR cover] GET:',error);return new Response('Unavailable',{status:503})}
}
export async function onRequestPost({request,env}){
  if(!sameOrigin(request))return json(403,{error:'Origem não autorizada.'});
  if(!env.BBR_ACCOUNTS_DB||!env.BBR_PROFILE_COVERS)return json(503,{error:'Armazenamento de capas ainda não configurado.'});
  const user=await currentUser(request,env);
  if(!user)return json(401,{error:'Entre na sua conta para alterar a capa.'});
  if(!user.can_customize_profile)return json(403,{error:'Sua conta ainda não tem permissão para personalizar o perfil.'});
  let form;try{form=await request.formData()}catch{return json(400,{error:'Envio de imagem inválido.'})}
  const file=form.get('cover');
  const position=Math.max(0,Math.min(100,Number(form.get('position')??50)||0));
  if(!(file instanceof File)||!file.size){
    try{
      const existing=await env.BBR_ACCOUNTS_DB.prepare('SELECT cover_key FROM accounts WHERE id=?').bind(user.id).first();
      if(!existing?.cover_key)return json(400,{error:'Selecione uma imagem para criar sua capa.'});
      await env.BBR_ACCOUNTS_DB.prepare('UPDATE accounts SET cover_position=? WHERE id=?').bind(position,user.id).run();
      return json(200,{ok:true,position});
    }catch(error){console.error('[BBR cover] position:',error);return json(503,{error:'Não foi possível salvar a posição da capa.'})}
  }
  if(file.size>MAX_BYTES)return json(413,{error:'A imagem otimizada deve ter no máximo 2 MB.'});
  const bytes=new Uint8Array(await file.arrayBuffer());
  const type=await imageType(bytes);
  if(!type||file.type!==type)return json(415,{error:'Formato inválido. Use uma imagem JPG, PNG ou WebP.'});
  const stableKey='accounts/'+user.id+'/cover';
  let previous=null,previousObject=null,previousBytes=null;
  try{
    previous=await env.BBR_ACCOUNTS_DB.prepare('SELECT cover_key FROM accounts WHERE id=?').bind(user.id).first();
    if(previous?.cover_key){
      previousObject=await env.BBR_PROFILE_COVERS.get(previous.cover_key);
      if(previousObject)previousBytes=new Uint8Array(await previousObject.arrayBuffer());
    }
    await env.BBR_PROFILE_COVERS.put(stableKey,bytes,{httpMetadata:{contentType:type,cacheControl:'public, max-age=300'}});
    if(previous?.cover_key&&previous.cover_key!==stableKey){
      try{
        await env.BBR_PROFILE_COVERS.delete(previous.cover_key);
      }catch(deleteError){
        await env.BBR_PROFILE_COVERS.delete(stableKey);
        throw deleteError;
      }
    }
    try{
      await env.BBR_ACCOUNTS_DB.prepare('UPDATE accounts SET cover_key=?,cover_position=? WHERE id=?').bind(stableKey,position,user.id).run();
    }catch(databaseError){
      if(previous?.cover_key&&previousBytes){
        await env.BBR_PROFILE_COVERS.put(previous.cover_key,previousBytes,{httpMetadata:previousObject?.httpMetadata||{}});
        if(previous.cover_key!==stableKey)await env.BBR_PROFILE_COVERS.delete(stableKey);
      }else{
        await env.BBR_PROFILE_COVERS.delete(stableKey);
      }
      throw databaseError;
    }
    return json(200,{ok:true});
  }catch(error){
    console.error('[BBR cover] POST:',error);
    return json(503,{error:'Não foi possível substituir a capa com segurança. A capa anterior foi preservada; tente novamente.'});
  }
}

export async function onRequestDelete({request,env}){
  if(!sameOrigin(request))return json(403,{error:'Origem não autorizada.'});
  if(!env.BBR_ACCOUNTS_DB||!env.BBR_PROFILE_COVERS)return json(503,{error:'Armazenamento de capas ainda não configurado.'});
  const user=await currentUser(request,env);
  if(!user)return json(401,{error:'Entre na sua conta para excluir a capa.'});
  if(!user.can_customize_profile)return json(403,{error:'Sua conta ainda não tem permissão para personalizar o perfil.'});
  try{
    const row=await env.BBR_ACCOUNTS_DB.prepare('SELECT cover_key FROM accounts WHERE id=?').bind(user.id).first();
    if(!row?.cover_key)return json(404,{error:'Esta conta não possui uma capa salva.'});
    await env.BBR_PROFILE_COVERS.delete(row.cover_key);
    await env.BBR_ACCOUNTS_DB.prepare('UPDATE accounts SET cover_key=NULL,cover_position=50 WHERE id=?').bind(user.id).run();
    return json(200,{ok:true});
  }catch(error){console.error('[BBR cover] DELETE:',error);return json(503,{error:'Não foi possível excluir a capa. Tente novamente.'})}
}
