import {json,normEmail,digest,randomToken,passwordHash} from './_utils.js';

function sameOrigin(request){const origin=request.headers.get('Origin');return !origin||origin===new URL(request.url).origin}
function equalConstantTime(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0}

export async function onRequestPost({request,env}){
  if(!sameOrigin(request))return json(403,{error:'Origem não autorizada.'});
  if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Sistema de contas ainda não configurado.'});
  if(!env.RESEND_API_KEY)return json(503,{error:'Serviço de e-mail ainda não configurado no Preview.'});
  let body;try{body=await request.json()}catch{return json(400,{error:'Dados inválidos.'})}
  const email=normEmail(body.email),code=typeof body.code==='string'?body.code.trim():'',password=typeof body.password==='string'?body.password:'';
  if(!/^\\S+@\\S+\\.\\S+$/.test(email)||email.length>190||!/^\\d{6}$/.test(code))return json(400,{error:'E-mail ou código inválido.'});
  if(password.length<10||password.length>200)return json(400,{error:'A nova senha precisa ter entre 10 e 200 caracteres.'});

  try{
    const emailHash=await digest(email+'|bbr-password-reset');
    const reset=await env.BBR_ACCOUNTS_DB.prepare('SELECT account_id,code_hash,expires_at,attempts FROM account_password_resets WHERE email_hash=? LIMIT 1').bind(emailHash).first();
    if(!reset||!reset.account_id)return json(400,{error:'Código inválido ou expirado. Solicite um novo código.'});
    if(Date.parse(reset.expires_at)<=Date.now()){
      await env.BBR_ACCOUNTS_DB.prepare('DELETE FROM account_password_resets WHERE email_hash=?').bind(emailHash).run();
      return json(400,{error:'Código expirado. Solicite um novo código.'});
    }
    if(Number(reset.attempts)>=5)return json(429,{error:'Limite de tentativas atingido. Solicite um novo código.'});
    await env.BBR_ACCOUNTS_DB.prepare('UPDATE account_password_resets SET attempts=attempts+1 WHERE email_hash=?').bind(emailHash).run();
    const submittedHash=await digest(emailHash+':'+code+':'+env.RESEND_API_KEY);
    if(!equalConstantTime(submittedHash,reset.code_hash))return json(400,{error:'Código incorreto. Confira o e-mail e tente novamente.'});

    const salt=randomToken(16),hash=await passwordHash(password,salt);
    const results=await env.BBR_ACCOUNTS_DB.batch([
      env.BBR_ACCOUNTS_DB.prepare("UPDATE accounts SET password_salt=?,password_hash=? WHERE id=? AND status='active'").bind(salt,hash,reset.account_id),
      env.BBR_ACCOUNTS_DB.prepare('DELETE FROM account_sessions WHERE account_id=?').bind(reset.account_id),
      env.BBR_ACCOUNTS_DB.prepare('DELETE FROM account_password_resets WHERE email_hash=?').bind(emailHash)
    ]);
    if(!results[0]?.meta?.changes)return json(400,{error:'Não foi possível redefinir esta conta. Entre em contato com a administração.'});
    return json(200,{ok:true});
  }catch(error){
    console.error('[BBR password reset] Confirmação falhou:',error);
    return json(503,{error:'Não foi possível redefinir a senha agora. Tente novamente.'});
  }
}