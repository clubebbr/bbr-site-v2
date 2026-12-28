import {json,currentUser,clean,normEmail,digest,clientIp,rateHit,rateBucketKey,rateLocked,rateFail,rateClear,verifyCurrentPassword} from '../_utils.js';

function sameOrigin(request){const origin=request.headers.get('Origin');return !origin||origin===new URL(request.url).origin}
async function ensureTable(db){
  await db.prepare(`CREATE TABLE IF NOT EXISTS account_email_changes (
    account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    new_email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_sent_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`).run();
}
export async function onRequestPost({request,env}){
  if(!sameOrigin(request))return json(403,{error:'Origem não autorizada.'});
  if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Sistema de contas ainda não configurado.'});
  const user=await currentUser(request,env);
  if(!user)return json(401,{error:'Sua sessão expirou. Entre novamente.'});
  let body;try{body=await request.json()}catch{return json(400,{error:'Dados inválidos.'})}
  const email=normEmail(body.email);
  if(!/^\S+@\S+\.\S+$/.test(email)||email.length>190)return json(400,{error:'Informe um e-mail válido.'});
  if(email===normEmail(user.email))return json(400,{error:'Esse já é o e-mail atual da sua conta.'});
  // Reautenticação: trocar o e-mail exige a senha atual.
  const reauthKey='reauth:'+user.id+':'+clientIp(request);
  if(await rateLocked(env,reauthKey))return json(429,{error:'Muitas tentativas. Aguarde 15 minutos e tente novamente.'});
  if(!await verifyCurrentPassword(env,user.id,body.currentPassword)){await rateFail(env,reauthKey);return json(401,{error:'Senha atual incorreta.'});}
  await rateClear(env,reauthKey);
  try{
    await ensureTable(env.BBR_ACCOUNTS_DB);
    const existing=await env.BBR_ACCOUNTS_DB.prepare('SELECT id FROM accounts WHERE email=? COLLATE NOCASE LIMIT 1').bind(email).first();
    if(existing)return json(409,{error:'Esse e-mail já está vinculado a outra conta BBR.'});
    const pending=await env.BBR_ACCOUNTS_DB.prepare('SELECT last_sent_at,new_email FROM account_email_changes WHERE account_id=? LIMIT 1').bind(user.id).first();
    if(pending?.last_sent_at&&Date.now()-Date.parse(pending.last_sent_at)<60000&&normEmail(pending.new_email)===email)
      return json(429,{error:'Aguarde 1 minuto antes de solicitar outro código.'});
    // Tetos por conta, por IP e por endereço de destino; barrado aqui, o
    // código pendente anterior continua válido.
    const destHash=await digest(email+'|bbr-email-change');
    const withinAccount=await rateHit(env,rateBucketKey('email-change-account:'+user.id,60),5);
    const withinIp=await rateHit(env,rateBucketKey('email-change-ip:'+clientIp(request),60),10);
    const withinDest=await rateHit(env,rateBucketKey('email-change-dest:'+destHash,60),5);
    if(!withinAccount||!withinIp||!withinDest)
      return json(429,{error:'Limite de códigos atingido. Aguarde um pouco e tente novamente.'});
    const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0');
    const codeHash=await digest(user.id+':'+email+':'+code+':'+(env.RESEND_API_KEY||'sem-resend'));
    const now=new Date().toISOString(),expires=new Date(Date.now()+10*60*1000).toISOString();
    await env.BBR_ACCOUNTS_DB.prepare(`INSERT INTO account_email_changes (account_id,new_email,code_hash,expires_at,attempts,last_sent_at,created_at)
      VALUES (?,?,?, ?,0,?,?) ON CONFLICT(account_id) DO UPDATE SET new_email=excluded.new_email,code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0,last_sent_at=excluded.last_sent_at,created_at=excluded.created_at`)
      .bind(user.id,email,codeHash,expires,now,now).run();
    if(!env.RESEND_API_KEY){await env.BBR_ACCOUNTS_DB.prepare('DELETE FROM account_email_changes WHERE account_id=? AND code_hash=?').bind(user.id,codeHash).run();return json(503,{error:'Serviço de e-mail ainda não configurado no Preview.'});}
    const sent=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({
      from:'BBR <nao-responda@mail.clubebbr.com>',to:[email],subject:'Confirme seu novo e-mail da BBR',
      text:`Seu código para alterar o e-mail da conta BBR é: ${code}\n\nEle expira em 10 minutos. Se você não solicitou essa alteração, ignore este e-mail.`,
      html:`<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px;color:#241333"><h2 style="color:#7130a8">Alteração de e-mail BBR</h2><p>Use o código abaixo para confirmar o novo e-mail da sua conta:</p><div style="font-size:32px;font-weight:700;letter-spacing:8px;padding:18px;background:#f4eafa;border-radius:12px;text-align:center;color:#54218a">${code}</div><p>O código expira em <strong>10 minutos</strong>.</p><p style="color:#75677f;font-size:13px">Se você não solicitou essa alteração, ignore este e-mail. Seu endereço atual continuará na conta.</p></div>`
    })});
    if(!sent.ok){const details=await sent.text().catch(()=> '');console.error('[BBR email change] Resend:',sent.status,details.slice(0,500));await env.BBR_ACCOUNTS_DB.prepare('DELETE FROM account_email_changes WHERE account_id=? AND code_hash=?').bind(user.id,codeHash).run();return json(502,{error:'Não foi possível enviar o código. Confira a configuração de e-mail e tente novamente.'});}
    return json(200,{ok:true,message:'Código enviado para o novo e-mail. Ele expira em 10 minutos.'});
  }catch(error){console.error('[BBR email change] Solicitação:',error);return json(503,{error:'Não foi possível iniciar a alteração agora.'});}
}