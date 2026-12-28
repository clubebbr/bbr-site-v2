import {json,currentUser,clearCookie,sameOrigin,clientIp,rateLocked,rateFail,rateClear,verifyCurrentPassword,deleteAccountData} from './_utils.js';
export async function onRequestPost({request,env}){
  if(!sameOrigin(request))return json(403,{error:'Origem não autorizada.'});
  if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Banco de contas não configurado.'});
  const user=await currentUser(request,env);
  if(!user)return json(401,{error:'Sessão expirada. Entre novamente.'});
  let body={};try{body=await request.json()}catch{}
  // Reautenticação: apagar a conta exige a senha atual.
  const reauthKey='reauth:'+user.id+':'+clientIp(request);
  if(await rateLocked(env,reauthKey))return json(429,{error:'Muitas tentativas. Aguarde 15 minutos e tente novamente.'});
  if(!await verifyCurrentPassword(env,user.id,body.currentPassword)){await rateFail(env,reauthKey);return json(401,{error:'Senha atual incorreta.'});}
  await rateClear(env,reauthKey);
  try{
    await deleteAccountData(env,user);
    return json(200,{ok:true},{'set-cookie':clearCookie});
  }catch(error){console.error('[BBR delete account]',error);return json(503,{error:'Não foi possível apagar a conta. Tente novamente.'})}
}
