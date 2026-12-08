import {json,normEmail,digest,passwordHash,randomToken,sessionCookie,sameOrigin,clientIp,rateLocked,rateFail,rateClear} from './_utils.js';
export async function onRequestPost({request,env}){
  if(!sameOrigin(request))return json(403,{error:'Origem não autorizada.'});
  if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Sistema de contas ainda não configurado.'});
  let b;try{b=await request.json()}catch{return json(400,{error:'Dados inválidos.'})}
  const email=normEmail(b.email),password=typeof b.password==='string'?b.password:'';
  if(!email||password.length<10||password.length>200)return json(400,{error:'E-mail ou senha inválidos.'});
  const key='login:'+await digest(email+'|'+clientIp(request));
  if(await rateLocked(env,key))return json(429,{error:'Muitas tentativas. Aguarde 15 minutos e tente novamente.'});
  try{
    const user=await env.BBR_ACCOUNTS_DB.prepare('SELECT id,email,player_name,player_tag,password_salt,password_hash,status,can_customize_profile FROM accounts WHERE email=? LIMIT 1').bind(email).first();
    if(!user||user.status!=='active'||await passwordHash(password,user.password_salt)!==user.password_hash){await rateFail(env,key);return json(401,{error:'E-mail ou senha incorretos.'})}
    await rateClear(env,key);
    const token=randomToken(),expires=new Date(Date.now()+30*86400000).toISOString();
    await env.BBR_ACCOUNTS_DB.prepare('INSERT INTO account_sessions (account_id,token_hash,expires_at) VALUES (?,?,?)').bind(user.id,await digest(token),expires).run();
    return json(200,{ok:true,user:{email:user.email,player_name:user.player_name,player_tag:'#'+user.player_tag,status:user.status,can_customize_profile:!!user.can_customize_profile}},{'set-cookie':sessionCookie(token)});
  }catch(e){console.error('[BBR accounts login] Falha:',e);return json(503,{error:'Não foi possível entrar. Tente novamente.'})}
}
