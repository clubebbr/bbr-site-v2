export const json=(status,data,extra={})=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin',...extra}});
export const clean=v=>typeof v==='string'?v.trim():'';
export const normEmail=v=>clean(v).toLowerCase();
export const normTag=v=>clean(v).replace(/^#/,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
export async function digest(v){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
export function randomToken(bytes=32){const a=crypto.getRandomValues(new Uint8Array(bytes));return btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
export const PASSWORD_ITERATIONS=600000;
export const LEGACY_PASSWORD_ITERATIONS=100000;
// O runtime do Cloudflare recusa PBKDF2 acima de 100 mil iterações por chamada;
// o total de 600 mil é feito em rodadas encadeadas de até 100 mil, somando o
// mesmo trabalho. Com 100 mil (contas antigas) o resultado é idêntico ao de antes.
export async function passwordHash(password,salt,iterations=PASSWORD_ITERATIONS){
  const total=Math.max(1,Math.min(Number(iterations)||LEGACY_PASSWORD_ITERATIONS,2000000));
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
  let done=0,prev='';
  while(done<total){
    const round=Math.min(100000,total-done);
    const saltText=prev?salt+':'+prev:salt;
    const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(saltText),iterations:round,hash:'SHA-256'},key,256);
    prev=[...new Uint8Array(bits)].map(x=>x.toString(16).padStart(2,'0')).join('');
    done+=round;
  }
  return prev;
}
export function equalConstantTime(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0}
export async function ensurePasswordIterationsColumn(env){
  try{await env.BBR_ACCOUNTS_DB.prepare('ALTER TABLE accounts ADD COLUMN password_iterations INTEGER NOT NULL DEFAULT 100000').run()}
  catch(error){if(!/duplicate column name/i.test(String(error?.message||error)))throw error}
}
// Confere a senha atual de uma conta (reautenticação). Retorna true/false.
export async function verifyCurrentPassword(env,accountId,password){
  if(typeof password!=='string'||!password||password.length>200)return false;
  await ensurePasswordIterationsColumn(env);
  const row=await env.BBR_ACCOUNTS_DB.prepare('SELECT password_salt,password_hash,password_iterations FROM accounts WHERE id=? AND status=? LIMIT 1').bind(accountId,'active').first();
  if(!row){await passwordHash(password,'bbr-dummy-salt');return false}
  const hash=await passwordHash(password,row.password_salt,row.password_iterations||LEGACY_PASSWORD_ITERATIONS);
  return equalConstantTime(hash,row.password_hash);
}
export function cookieToken(request){const c=request.headers.get('Cookie')||'';const m=c.match(/(?:^|;\s*)bbr_account_session=([A-Za-z0-9_-]+)/);return m?.[1]||''}
export const sessionCookie=token=>`bbr_account_session=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`;
export const clearCookie='bbr_account_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
export async function currentUser(request,env){if(!env.BBR_ACCOUNTS_DB)return null;const token=cookieToken(request);if(!token)return null;const row=await env.BBR_ACCOUNTS_DB.prepare('SELECT a.id,a.email,a.player_name,a.player_tag,a.status,a.can_customize_profile,a.cover_key,a.cover_position FROM account_sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>? AND a.status=? LIMIT 1').bind(await digest(token),new Date().toISOString(),'active').first();return row||null}
export async function adminOK(request,env){const expected=env.BBR_ACCOUNTS_ADMIN_KEY||'',got=request.headers.get('X-BBR-Accounts-Admin-Key')||'';const key='admin:'+clientIp(request);if(env.BBR_ACCOUNTS_DB&&await rateLocked(env,key))return false;if(expected.length<24||!got)return false;if(got.length>512){if(env.BBR_ACCOUNTS_DB)await rateFail(env,key);return false}const a=await digest(expected+'|bbr-admin'),b=await digest(got+'|bbr-admin');let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);if(diff!==0){if(env.BBR_ACCOUNTS_DB)await rateFail(env,key);return false}if(env.BBR_ACCOUNTS_DB)await rateClear(env,key);return true}export function sameOrigin(request){const origin=request.headers.get('Origin');return !origin||origin===new URL(request.url).origin}
export function clientIp(request){
  const ip=(request.headers.get('CF-Connecting-IP')||'unknown').trim().toLowerCase();
  if(!ip.includes(':'))return ip;
  // IPv6: usa o bloco /64 (os últimos 64 bits rotacionam por privacidade,
  // o que furaria qualquer trava por IP endereço a endereço).
  const [left,right]=ip.split('::');
  const head=left?left.split(':'):[];
  const tail=right?right.split(':'):[];
  const groups=[...head,...Array(Math.max(0,8-head.length-tail.length)).fill('0'),...tail];
  return groups.slice(0,4).map(g=>g.replace(/^0+(?=.)/,'')).join(':')+'::/64';
}
async function ensureRateTable(env){await env.BBR_ACCOUNTS_DB.prepare('CREATE TABLE IF NOT EXISTS account_rate_limits (key TEXT PRIMARY KEY, attempts INTEGER NOT NULL DEFAULT 0, locked_until TEXT, updated_at TEXT)').run()}
export async function rateLocked(env,key){try{await ensureRateTable(env);const row=await env.BBR_ACCOUNTS_DB.prepare('SELECT locked_until FROM account_rate_limits WHERE key=?').bind(key).first();return !!(row?.locked_until&&Date.parse(row.locked_until)>Date.now())}catch{return false}}
export async function rateFail(env,key,max=5,lockMinutes=15){try{await ensureRateTable(env);const now=new Date().toISOString();await env.BBR_ACCOUNTS_DB.prepare('INSERT INTO account_rate_limits (key,attempts,updated_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN locked_until IS NOT NULL AND locked_until<? THEN 1 ELSE attempts+1 END, locked_until=CASE WHEN locked_until IS NOT NULL AND locked_until<? THEN NULL ELSE locked_until END, updated_at=excluded.updated_at').bind(key,now,now,now).run();const row=await env.BBR_ACCOUNTS_DB.prepare('SELECT attempts FROM account_rate_limits WHERE key=?').bind(key).first();if(Number(row?.attempts)>=max){await env.BBR_ACCOUNTS_DB.prepare('UPDATE account_rate_limits SET locked_until=? WHERE key=?').bind(new Date(Date.now()+lockMinutes*60000).toISOString(),key).run()}}catch{}}
export async function rateClear(env,key){try{await env.BBR_ACCOUNTS_DB.prepare('DELETE FROM account_rate_limits WHERE key=?').bind(key).run()}catch{}}
export function rateBucketKey(prefix,windowMinutes){return prefix+':'+Math.floor(Date.now()/(windowMinutes*60000))}
// Incrementa o contador da janela (chave já inclui a janela) e diz se ainda
// está dentro do teto. Não cria trava: quem chama decide a resposta.
export async function rateHit(env,key,max){
  try{
    await ensureRateTable(env);
    const now=new Date().toISOString();
    const row=await env.BBR_ACCOUNTS_DB.prepare('INSERT INTO account_rate_limits (key,attempts,updated_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=attempts+1,updated_at=excluded.updated_at RETURNING attempts').bind(key,now).first();
    return Number(row?.attempts||1)<=max;
  }catch{return true}
}
export async function rateCount(env,key){
  try{await ensureRateTable(env);const row=await env.BBR_ACCOUNTS_DB.prepare('SELECT attempts FROM account_rate_limits WHERE key=?').bind(key).first();return Number(row?.attempts||0)}catch{return 0}
}
// Limpeza completa ao apagar uma conta (membro ou admin): personalização,
// música, sessões, troca de e-mail pendente, resets, convites usados,
// contadores de trava ligados à conta e a capa no R2. Falha na capa é
// registrada no log, mas não impede a exclusão da conta.
export async function deleteAccountData(env,account){
  const db=env.BBR_ACCOUNTS_DB;
  if(account.cover_key&&env.BBR_PROFILE_COVERS){
    try{await env.BBR_PROFILE_COVERS.delete(account.cover_key)}
    catch(error){console.error('[BBR delete account] Falha ao apagar capa no R2:',account.cover_key,error)}
  }
  for(const table of ['account_profile_customization','account_profile_music','account_email_changes','account_sessions']){
    try{await db.prepare(`DELETE FROM ${table} WHERE account_id=?`).bind(account.id).run()}
    catch(error){console.error('[BBR delete account] Falha ao limpar '+table+':',error)}
  }
  try{await db.prepare('DELETE FROM account_password_resets WHERE account_id=?').bind(account.id).run()}catch(error){console.error('[BBR delete account] Resets:',error)}
  const email=normEmail(account.email||'');
  if(email){
    const resetHash=await digest(email+'|bbr-password-reset');
    try{await db.prepare('DELETE FROM account_password_resets WHERE email_hash=?').bind(resetHash).run()}catch{}
    try{await db.prepare('DELETE FROM account_invites WHERE email=? COLLATE NOCASE').bind(email).run()}catch(error){console.error('[BBR delete account] Convites por e-mail:',error)}
  }
  if(account.player_tag){
    try{await db.prepare('DELETE FROM account_invites WHERE player_tag=?').bind(account.player_tag).run()}catch(error){console.error('[BBR delete account] Convites por tag:',error)}
  }
  try{
    await ensureRateTable(env);
    const emailHash=email?await digest(email):'';
    const patterns=['reauth:'+account.id+':%','email-change-account:'+account.id+':%'];
    if(emailHash)patterns.push('login:'+emailHash+':%','login-email:'+emailHash+':%','reset-email:'+emailHash+':%');
    for(const pattern of patterns)
      await db.prepare('DELETE FROM account_rate_limits WHERE key LIKE ?').bind(pattern).run();
  }catch(error){console.error('[BBR delete account] Rate limits:',error)}
  await db.prepare('DELETE FROM accounts WHERE id=?').bind(account.id).run();
}
