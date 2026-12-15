import { verifyTurnstile } from './turnstile.mjs';
import { VOTING_CATEGORIES } from './voting.mjs';
// Backend preparado para Cloudflare Pages Functions. Não implantar antes da configuração.
const START = Date.parse('2026-12-01T22:00:00Z');
const END = Date.parse('2026-12-12T03:00:00Z');
const CATEGORIES = new Set(['mais_legal','melhor_membro','perfil','ranqueada']);
const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const reply = (status,data)=>new Response(JSON.stringify(data),{status,headers});
export function isOpen(now=Date.now()) { return now>=START && now<END; }
export async function submit(request,env,now=Date.now(),testMode=false) {
  if(!testMode && !isOpen(now)) return reply(403,{error:'As indicações estão fechadas.'});
  if(!env.AWARDS_DB) return reply(503,{error:'Formulário indisponível.'});
  if(!request.headers.get('content-type')?.toLowerCase().includes('application/json')) return reply(415,{error:'Formato inválido.'});
  let body;try{body=await request.json()}catch{return reply(400,{error:'Dados inválidos.'})}
  if(!body || typeof body!=='object' || Array.isArray(body)) return reply(400,{error:'Dados inválidos.'});
  const { nominations, turnstileToken } = body;
  if (!nominations || typeof nominations !== 'object' || Array.isArray(nominations)) return reply(400,{error:'Confira suas indicações.'});
  const entries=Object.entries(nominations);
  if(!entries.length || entries.length>4 || entries.some(([category,name])=>!CATEGORIES.has(category)||typeof name!=='string'||!name.trim()||name.trim().length>100)) return reply(400,{error:'Confira suas indicações.'});
  const turnstileSecret = env.TURNSTILE_SECRET || env.TURNSTILE_SECRET_KEY;
  if(typeof turnstileSecret!=='string' || !turnstileSecret.trim()) return reply(503,{error:'Verificação de segurança indisponível.'});
  if(!await verifyTurnstile(turnstileToken,turnstileSecret,request)) return reply(403,{error:'Não foi possível verificar o acesso. Atualize a página e tente novamente.'});
  const id=(testMode ? 'test-' : '')+crypto.randomUUID();
  try {
    const statements=entries.map(([category,name])=>env.AWARDS_DB.prepare('INSERT INTO awards_nominations (submission_id, category, nominee) VALUES (?, ?, ?)').bind(id,category,name.trim()));
    await env.AWARDS_DB.batch(statements);
    if(testMode) {
      const check=await env.AWARDS_DB.prepare('SELECT COUNT(*) AS total FROM awards_nominations WHERE submission_id = ?').bind(id).first();
      await env.AWARDS_DB.prepare('DELETE FROM awards_nominations WHERE submission_id = ?').bind(id).run();
      if(check?.total !== entries.length) throw new Error('Teste incompleto');
      return reply(201,{ok:true,test:true,count:check.total});
    }
    return reply(201,{ok:true});
  } catch {return reply(503,{error:'Não foi possível salvar as indicações.'})}
}
// Inclui no painel todas as opções oficiais de cada categoria de votação,
// mesmo as com 0 votos: primeiro quem tem votos (ordem vinda da consulta,
// total decrescente), depois os zerados na ordem da lista oficial.
function withZeroOptions(votes){
  const byCategory=new Map();
  for(const row of votes||[]){
    if(!byCategory.has(row.category)) byCategory.set(row.category,[]);
    byCategory.get(row.category).push(row);
  }
  const out=[];
  for(const cat of VOTING_CATEGORIES){
    const rows=byCategory.get(cat.id)||[];
    out.push(...rows);
    const voted=new Set(rows.map(r=>r.nominee));
    for(const option of cat.options){
      if(!voted.has(option)) out.push({category:cat.id,nominee:option,total:0});
    }
    byCategory.delete(cat.id);
  }
  // Categorias votadas fora da lista oficial (legado) não somem do painel.
  for(const rows of byCategory.values()) out.push(...rows);
  return out;
}
export async function results(request,env){
  const secret=env.AWARDS_ADMIN_SECRET;
  if(typeof secret!=='string'||secret.length<32) return reply(503,{error:'Painel não configurado.'});
  const supplied=request.headers.get('Authorization')||'';
  const encoder=new TextEncoder(); const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  const expected=await crypto.subtle.sign('HMAC',key,encoder.encode('Bearer '+secret));
  if(!await crypto.subtle.verify('HMAC',key,expected,encoder.encode(supplied))) return reply(401,{error:'Acesso não autorizado.'});
  if(!env.AWARDS_DB) return reply(503,{error:'Painel não configurado.'});
  try{const data=await env.AWARDS_DB.prepare("SELECT category, nominee, COUNT(*) AS total FROM awards_nominations WHERE category != '__teste__' AND submission_id NOT LIKE 'test-%' GROUP BY category, nominee ORDER BY category, total DESC, nominee").all();let votes=[];let voteSubmissions=0;try{const v=await env.AWARDS_DB.prepare("SELECT category, choice AS nominee, COUNT(*) AS total FROM awards_votes GROUP BY category, choice ORDER BY category, total DESC, choice").all();votes=v.results;const s=await env.AWARDS_DB.prepare("SELECT COUNT(DISTINCT submission_id) AS total FROM awards_votes").first();voteSubmissions=Number(s?.total)||0}catch{}votes=withZeroOptions(votes);let raffle=[];try{const r=await env.AWARDS_DB.prepare("SELECT nick, tag, created_at FROM awards_raffle ORDER BY id").all();raffle=r.results}catch{}return reply(200,{results:data.results,votes,voteSubmissions,raffle})}catch{return reply(503,{error:'Resultados indisponíveis.'})}
}
