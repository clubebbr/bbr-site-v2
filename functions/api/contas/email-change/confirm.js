import {json,currentUser,clean,normEmail,digest,cookieToken,equalConstantTime} from '../_utils.js';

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
  if(!env.RESEND_API_KEY)return json(503,{error:'Serviço de e-mail ainda não configurado no Preview.'});
  const user=await currentUser(request,env);
  if(!user)return json(401,{error:'Sua sessão expirou. Entre novamente.'});
  let body;try{body=await request.json()}catch{return json(400,{error:'Dados inválidos.'})}
  const code=typeof body.code==='string'?body.code.trim():'';
  if(!/^\d{6}$/.test(code))return json(400,{error:'Informe o código de 6 dígitos.'});
  try{
    await ensureTable(env.BBR_ACCOUNTS_DB);
    const pending=await env.BBR_ACCOUNTS_DB.prepare('SELECT new_email,code_hash,expires_at,attempts FROM account_email_changes WHERE account_id=? LIMIT 1').bind(user.id).first();
    if(!pending)return json(400,{error:'Não há uma alteração de e-mail pendente. Solicite um novo código.'});
    if(Date.parse(pending.expires_at)<=Date.now()){await env.BBR_ACCOUNTS_DB.prepare('DELETE FROM account_email_changes WHERE account_id=?').bind(user.id).run();return json(400,{error:'Código expirado. Solicite um novo.'});}
    if(Number(pending.attempts)>=5)return json(429,{error:'Limite de tentativas atingido. Solicite um novo código.'});
    await env.BBR_ACCOUNTS_DB.prepare('UPDATE account_email_changes SET attempts=attempts+1 WHERE account_id=?').bind(user.id).run();
    const submitted=await digest(user.id+':'+normEmail(pending.new_email)+':'+code+':'+env.RESEND_API_KEY);
    if(!equalConstantTime(submitted,pending.code_hash))return json(400,{error:'Código incorreto. Confira o e-mail e tente novamente.'});
    const oldEmail=normEmail(user.email),newEmail=normEmail(pending.new_email);
    const result=await env.BBR_ACCOUNTS_DB.prepare("UPDATE accounts SET email=? WHERE id=? AND status='active'").bind(newEmail,user.id).run();
    if(!result?.meta?.changes)return json(409,{error:'Não foi possível atualizar o e-mail desta conta.'});
    await env.BBR_ACCOUNTS_DB.prepare('DELETE FROM account_email_changes WHERE account_id=?').bind(user.id).run();
    // Derruba as outras sessões, mantendo a atual.
    try{
      const token=cookieToken(request);
      if(token)await env.BBR_ACCOUNTS_DB.prepare('DELETE FROM account_sessions WHERE account_id=? AND token_hash<>?').bind(user.id,await digest(token)).run();
    }catch(error){console.error('[BBR email change] Derrubar outras sessões:',error)}
    // Avisa o endereço antigo (melhor esforço; falha não desfaz a troca).
    try{
      const notice=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({
        from:'BBR <nao-responda@mail.clubebbr.com>',to:[oldEmail],subject:'O e-mail da sua conta BBR foi alterado',
        text:'O e-mail da sua conta BBR foi alterado para '+newEmail+'. Se não foi você, entre em contato com a administração da BBR o quanto antes.',
        html:'<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;padding:28px;color:#241333"><h2 style="color:#7130a8">E-mail da conta BBR alterado</h2><p>O e-mail da sua conta BBR foi alterado para <strong>'+newEmail+'</strong>.</p><p style="color:#75677f;font-size:13px">Se não foi você, entre em contato com a administração da BBR o quanto antes.</p></div>'
      })});
      if(!notice.ok)console.error('[BBR email change] Aviso ao e-mail antigo recusado:',notice.status);
    }catch(error){console.error('[BBR email change] Aviso ao e-mail antigo falhou:',error)}
    return json(200,{ok:true,email:newEmail});
  }catch(error){
    const detail=String(error?.message||error);
    console.error('[BBR email change] Confirmação:',error);
    if(/UNIQUE constraint failed: accounts\.email/i.test(detail))return json(409,{error:'Esse e-mail já está vinculado a outra conta BBR.'});
    return json(503,{error:'Não foi possível confirmar a alteração agora.'});
  }
}