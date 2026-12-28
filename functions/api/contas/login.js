import {json,normEmail,digest,passwordHash,randomToken,sessionCookie,sameOrigin,clientIp,rateLocked,rateFail,rateClear,rateHit,rateCount,rateBucketKey,equalConstantTime,ensurePasswordIterationsColumn,PASSWORD_ITERATIONS,LEGACY_PASSWORD_ITERATIONS} from './_utils.js';
export async function onRequestPost({request,env}){
  if(!sameOrigin(request))return json(403,{error:'Origem não autorizada.'});
  if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Sistema de contas ainda não configurado.'});
  let b;try{b=await request.json()}catch{return json(400,{error:'Dados inválidos.'})}
  const email=normEmail(b.email),password=typeof b.password==='string'?b.password:'';
  if(!email||password.length<10||password.length>200)return json(400,{error:'E-mail ou senha inválidos.'});
  const emailHash=await digest(email);
  const ip=clientIp(request);
  // Trava por par e-mail+IP: saber o e-mail de um membro não trava o login
  // dele a partir de outra rede. Teto por IP freia testar muitos e-mails, e
  // um teto alto por e-mail/hora freia ataque concentrado numa conta só.
  const pairKey='login:'+emailHash+':'+ip;
  const ipKey=rateBucketKey('login-ip:'+ip,15);
  const emailKey=rateBucketKey('login-email:'+emailHash,60);
  if(await rateLocked(env,pairKey))return json(429,{error:'Muitas tentativas. Aguarde 15 minutos e tente novamente.'});
  if(await rateCount(env,ipKey)>=20||await rateCount(env,emailKey)>=50)
    return json(429,{error:'Muitas tentativas. Aguarde alguns minutos e tente novamente.'});
  try{
    await ensurePasswordIterationsColumn(env);
    const user=await env.BBR_ACCOUNTS_DB.prepare('SELECT id,email,player_name,player_tag,password_salt,password_hash,password_iterations,status,can_customize_profile FROM accounts WHERE email=? LIMIT 1').bind(email).first();
    let ok=false;
    if(user&&user.status==='active'){
      const hash=await passwordHash(password,user.password_salt,user.password_iterations||LEGACY_PASSWORD_ITERATIONS);
      ok=equalConstantTime(hash,user.password_hash);
    }else{
      // Hash fictício: e-mail inexistente demora o mesmo que senha errada.
      await passwordHash(password,'bbr-dummy-salt');
    }
    if(!ok){
      await rateFail(env,pairKey);
      await rateHit(env,ipKey,20);
      await rateHit(env,emailKey,50);
      return json(401,{error:'E-mail ou senha incorretos.'});
    }
    await rateClear(env,pairKey);
    // Migração transparente do hash para o total atual de iterações.
    if(Number(user.password_iterations||LEGACY_PASSWORD_ITERATIONS)<PASSWORD_ITERATIONS){
      try{
        const salt=randomToken(16),hash=await passwordHash(password,salt,PASSWORD_ITERATIONS);
        await env.BBR_ACCOUNTS_DB.prepare('UPDATE accounts SET password_salt=?,password_hash=?,password_iterations=? WHERE id=?').bind(salt,hash,PASSWORD_ITERATIONS,user.id).run();
      }catch(error){console.error('[BBR accounts login] Migração de hash falhou:',error)}
    }
    const token=randomToken(),expires=new Date(Date.now()+30*86400000).toISOString();
    await env.BBR_ACCOUNTS_DB.prepare('INSERT INTO account_sessions (account_id,token_hash,expires_at) VALUES (?,?,?)').bind(user.id,await digest(token),expires).run();
    return json(200,{ok:true,user:{email:user.email,player_name:user.player_name,player_tag:'#'+user.player_tag,status:user.status,can_customize_profile:!!user.can_customize_profile}},{'set-cookie':sessionCookie(token)});
  }catch(e){console.error('[BBR accounts login] Falha:',e);return json(503,{error:'Não foi possível entrar. Tente novamente.'})}
}
