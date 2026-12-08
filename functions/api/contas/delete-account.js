import {json,currentUser,clearCookie,sameOrigin} from './_utils.js';
export async function onRequestPost({request,env}){
  if(!sameOrigin(request))return json(403,{error:'Origem não autorizada.'});
  if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Banco de contas não configurado.'});
  const user=await currentUser(request,env);
  if(!user)return json(401,{error:'Sessão expirada. Entre novamente.'});
  try{
    if(user.cover_key&&env.BBR_PROFILE_COVERS){try{await env.BBR_PROFILE_COVERS.delete(user.cover_key)}catch{}}
    for(const table of ['account_profile_customization','account_profile_music','account_email_changes','account_sessions']){
      try{await env.BBR_ACCOUNTS_DB.prepare(`DELETE FROM ${table} WHERE account_id=?`).bind(user.id).run()}catch{}
    }
    await env.BBR_ACCOUNTS_DB.prepare('DELETE FROM accounts WHERE id=?').bind(user.id).run();
    return json(200,{ok:true},{'set-cookie':clearCookie});
  }catch(error){console.error('[BBR delete account]',error);return json(503,{error:'Não foi possível apagar a conta. Tente novamente.'})}
}
