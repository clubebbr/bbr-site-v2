import {json,currentUser,clean} from './_utils.js';

const BIO_MAX=120;
const NETWORKS={
  instagram:{hosts:['instagram.com','www.instagram.com'],pattern:/^[A-Za-z0-9._]{1,30}$/},
  youtube:{hosts:['youtube.com','www.youtube.com','m.youtube.com'],pattern:/^[A-Za-z0-9._-]{3,30}$/},
  tiktok:{hosts:['tiktok.com','www.tiktok.com'],pattern:/^[A-Za-z0-9._]{2,24}$/},
  x:{hosts:['x.com','www.x.com','twitter.com','www.twitter.com'],pattern:/^[A-Za-z0-9_]{1,15}$/}
};

function sameOrigin(request){
  const origin=request.headers.get('Origin');
  return !origin||origin===new URL(request.url).origin;
}

async function ensureTable(db){
  await db.prepare(`CREATE TABLE IF NOT EXISTS account_profile_customization (
    account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    bio TEXT NOT NULL DEFAULT '',
    instagram TEXT NOT NULL DEFAULT '',
    youtube TEXT NOT NULL DEFAULT '',
    tiktok TEXT NOT NULL DEFAULT '',
    x TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  )`).run();
}

// Aceita @usuario, usuario ou a URL completa do perfil; guarda só o usuário.
function normalizeHandle(network,value){
  const raw=clean(String(value||''));
  if(!raw)return '';
  let handle=raw;
  if(/^https?:\/\//i.test(raw)||raw.includes('/')){
    let url;
    try{url=new URL(/^https?:\/\//i.test(raw)?raw:'https://'+raw)}catch{return null}
    if(!NETWORKS[network].hosts.includes(url.hostname.toLowerCase()))return null;
    handle=url.pathname.split('/').filter(Boolean)[0]||'';
  }
  handle=handle.replace(/^@/,'');
  return NETWORKS[network].pattern.test(handle)?handle:null;
}

function publicProfile(row){
  if(!row)return{bio:'',instagram:'',youtube:'',tiktok:'',x:''};
  return{bio:row.bio||'',instagram:row.instagram||'',youtube:row.youtube||'',tiktok:row.tiktok||'',x:row.x||''};
}

export async function onRequestGet({request,env}){
  if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Sistema de contas ainda não configurado.'});
  try{
    await ensureTable(env.BBR_ACCOUNTS_DB);
    const url=new URL(request.url);
    let row;
    if(url.searchParams.get('mine')==='1'){
      const user=await currentUser(request,env);
      if(!user)return json(401,{error:'Entre na sua conta para consultar seu perfil.'});
      row=await env.BBR_ACCOUNTS_DB.prepare('SELECT bio,instagram,youtube,tiktok,x FROM account_profile_customization WHERE account_id=? LIMIT 1').bind(user.id).first();
    }else{
      const tag=(url.searchParams.get('tag')||'').replace(/^#/,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
      if(!tag)return json(400,{error:'Informe a tag do jogador.'});
      row=await env.BBR_ACCOUNTS_DB.prepare("SELECT c.bio,c.instagram,c.youtube,c.tiktok,c.x FROM account_profile_customization c JOIN accounts a ON a.id=c.account_id WHERE a.player_tag=? AND a.status='active' LIMIT 1").bind(tag).first();
    }
    return json(200,{profile:publicProfile(row)});
  }catch(error){
    console.error('[BBR profile] GET:',error);
    return json(503,{error:'Não foi possível carregar a personalização do perfil.'});
  }
}

export async function onRequestPost({request,env}){
  if(!sameOrigin(request))return json(403,{error:'Origem não autorizada.'});
  if(!env.BBR_ACCOUNTS_DB)return json(503,{error:'Sistema de contas ainda não configurado.'});
  try{
    const user=await currentUser(request,env);
    if(!user)return json(401,{error:'Entre na sua conta para personalizar o perfil.'});
    if(!user.can_customize_profile)return json(403,{error:'Sua conta ainda não tem permissão para personalizar o perfil.'});
    let body;try{body=await request.json()}catch{return json(400,{error:'Dados inválidos.'})}
    const bio=clean(String(body.bio||'')).replace(/\s+/g,' ');
    if(bio.length>BIO_MAX)return json(400,{error:'A bio deve ter no máximo '+BIO_MAX+' caracteres.'});
    const values={bio};
    for(const network of Object.keys(NETWORKS)){
      const handle=normalizeHandle(network,body[network]);
      if(handle===null)return json(400,{error:'Confira o usuário informado para '+network+'.'});
      values[network]=handle;
    }
    await ensureTable(env.BBR_ACCOUNTS_DB);
    await env.BBR_ACCOUNTS_DB.prepare(`INSERT INTO account_profile_customization
      (account_id,bio,instagram,youtube,tiktok,x,updated_at)
      VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(account_id) DO UPDATE SET
      bio=excluded.bio,instagram=excluded.instagram,youtube=excluded.youtube,
      tiktok=excluded.tiktok,x=excluded.x,updated_at=excluded.updated_at`)
      .bind(user.id,values.bio,values.instagram,values.youtube,values.tiktok,values.x,new Date().toISOString()).run();
    return json(200,{ok:true,profile:values});
  }catch(error){
    console.error('[BBR profile] POST:',error);
    return json(503,{error:'Não foi possível salvar a personalização do perfil.'});
  }
}
