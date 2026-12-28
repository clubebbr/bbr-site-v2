import {json,normEmail,digest,clientIp,rateHit,rateBucketKey} from '../_utils.js';

const genericMessage='Se esse e-mail estiver cadastrado, enviaremos um código de recuperação.';
function sameOrigin(request){const origin=request.headers.get('Origin');return !origin||origin===new URL(request.url).origin}

export async function onRequestPost({request,env}){
  if(!sameOrigin(request))return json(403,{error:'Origem não autorizada.'});
  if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Sistema de contas ainda não configurado.'});
  let body;try{body=await request.json()}catch{return json(400,{error:'Dados inválidos.'})}
  const email=normEmail(body.email);
  if(!/^\S+@\S+\.\S+$/.test(email)||email.length>190)return json(400,{error:'Informe um e-mail válido.'});

  try{
    const emailHash=await digest(email+'|bbr-password-reset');
    const previous=await env.BBR_ACCOUNTS_DB.prepare('SELECT last_sent_at FROM account_password_resets WHERE email_hash=? LIMIT 1').bind(emailHash).first();
    if(previous?.last_sent_at&&Date.now()-Date.parse(previous.last_sent_at)<60000)return json(200,{ok:true,message:genericMessage});
    // Tetos por e-mail e por IP: acima deles, responde igual (genérico) e
    // NÃO gera código novo, para não invalidar o código válido do membro.
    const withinEmail=await rateHit(env,rateBucketKey('reset-email:'+emailHash,60),5);
    const withinIp=await rateHit(env,rateBucketKey('reset-ip:'+clientIp(request),60),10);
    if(!withinEmail||!withinIp)return json(200,{ok:true,message:genericMessage});

    const user=await env.BBR_ACCOUNTS_DB.prepare("SELECT id,email FROM accounts WHERE email=? AND status='active' LIMIT 1").bind(email).first();
    const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0');
    const codeHash=await digest(emailHash+':'+code+':'+(env.RESEND_API_KEY||'sem-resend'));
    const now=new Date().toISOString();
    const expires=new Date(Date.now()+10*60*1000).toISOString();
    await env.BBR_ACCOUNTS_DB.prepare(`INSERT INTO account_password_resets (email_hash,account_id,code_hash,expires_at,attempts,last_sent_at,created_at)
      VALUES (?,?,?,?,0,?,?)
      ON CONFLICT(email_hash) DO UPDATE SET account_id=excluded.account_id,code_hash=excluded.code_hash,expires_at=excluded.expires_at,attempts=0,last_sent_at=excluded.last_sent_at,created_at=excluded.created_at`).bind(emailHash,user?.id||null,codeHash,expires,now,now).run();

    if(user&&!env.RESEND_API_KEY){
      await env.BBR_ACCOUNTS_DB.prepare('DELETE FROM account_password_resets WHERE email_hash=? AND code_hash=?').bind(emailHash,codeHash).run();
      return json(503,{error:'Serviço de e-mail ainda não configurado no Preview.'});
    }
    if(user){
      const emailResponse=await fetch('https://api.resend.com/emails',{
        method:'POST',
        headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},
        body:JSON.stringify({
          from:'BBR <nao-responda@mail.clubebbr.com>',
          to:[email],
          subject:'Seu código para redefinir a senha da BBR',
          text:`Seu código de recuperação da conta BBR é: ${code}\n\nEle expira em 10 minutos. Se você não solicitou a redefinição, ignore este e-mail.`,
          html:`<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px;color:#241333"><h2 style="color:#7130a8">Recuperação de senha BBR</h2><p>Use o código abaixo para criar uma nova senha para sua conta:</p><div style="font-size:32px;font-weight:700;letter-spacing:8px;padding:18px;background:#f4eafa;border-radius:12px;text-align:center;color:#54218a">${code}</div><p>O código expira em <strong>10 minutos</strong>.</p><p style="color:#75677f;font-size:13px">Se você não solicitou esta recuperação, ignore este e-mail. Sua senha atual continuará funcionando.</p></div>`
        })
      });
      if(!emailResponse.ok){
        const details=await emailResponse.text().catch(()=> '');
        console.error('[BBR password reset] Resend recusou o envio:',emailResponse.status,details.slice(0,500));
        await env.BBR_ACCOUNTS_DB.prepare('DELETE FROM account_password_resets WHERE email_hash=? AND code_hash=?').bind(emailHash,codeHash).run();
      }
    }
    return json(200,{ok:true,message:genericMessage});
  }catch(error){
    console.error('[BBR password reset] Solicitação falhou:',error);
    return json(503,{error:'Não foi possível processar a solicitação agora. Tente novamente.'});
  }
}