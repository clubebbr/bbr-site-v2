import {json,adminOK} from '../../contas/_utils.js';
export async function onRequestGet({request,env}){
 if(!await adminOK(request,env))return json(401,{error:'Chave administrativa inválida.'});
 if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Banco de contas não configurado.'});
 try{const {results}=await env.BBR_ACCOUNTS_DB.prepare('SELECT id,email,player_name,player_tag,status,can_customize_profile,created_at FROM accounts ORDER BY created_at DESC LIMIT 200').all();return json(200,{accounts:results})}
 catch(e){console.error('[BBR accounts admin] Consulta de contas falhou:',e);return json(503,{error:'Não foi possível consultar as contas. Verifique se a migração de permissões foi aplicada no D1 Preview.'})}
}
export async function onRequestPatch({request,env}){
 if(!await adminOK(request,env))return json(401,{error:'Chave administrativa inválida.'});
 if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Banco de contas não configurado.'});
 let b;try{b=await request.json()}catch{return json(400,{error:'Dados inválidos.'})}
 const accountId=typeof b.accountId==='string'?b.accountId:'',enabled=b.canCustomizeProfile;
 if(!accountId||accountId.length>80||typeof enabled!=='boolean')return json(400,{error:'Conta ou permissão inválida.'});
 try{const r=await env.BBR_ACCOUNTS_DB.prepare('UPDATE accounts SET can_customize_profile=? WHERE id=?').bind(enabled?1:0,accountId).run();return r.meta.changes?json(200,{ok:true,can_customize_profile:enabled}):json(404,{error:'Conta não encontrada.'})}
 catch(e){console.error('[BBR accounts admin] Atualização de permissão falhou:',e);return json(503,{error:'Não foi possível atualizar a permissão. Verifique se a migração foi aplicada no D1 Preview.'})}
}
export async function onRequestDelete({request,env}){
 if(!await adminOK(request,env))return json(401,{error:'Chave administrativa inválida.'});
 if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Banco de contas não configurado.'});
 const id=new URL(request.url).searchParams.get('id')||'';
 if(!id||id.length>80)return json(400,{error:'Conta inválida.'});
 try{
  const row=await env.BBR_ACCOUNTS_DB.prepare('SELECT cover_key FROM accounts WHERE id=?').bind(id).first();
  if(!row)return json(404,{error:'Conta não encontrada.'});
  if(row.cover_key&&env.BBR_PROFILE_COVERS){try{await env.BBR_PROFILE_COVERS.delete(row.cover_key)}catch{}}
  for(const table of ['account_profile_customization','account_profile_music','account_email_changes','account_sessions']){
   try{await env.BBR_ACCOUNTS_DB.prepare(`DELETE FROM ${table} WHERE account_id=?`).bind(id).run()}catch{}
  }
  await env.BBR_ACCOUNTS_DB.prepare('DELETE FROM accounts WHERE id=?').bind(id).run();
  return json(200,{ok:true});
 }catch(e){console.error('[BBR accounts admin] Apagar conta falhou:',e);return json(503,{error:'Não foi possível apagar a conta.'})}
}
