(()=>{'use strict';
const $=s=>document.querySelector(s),auth=$('#admin-auth'),panel=$('#admin-panel'),notice=$('#admin-notice');
let key=sessionStorage.getItem('bbrAccountsAdminKey')||'';
let accounts=[],invites=[];
function msg(t,type=''){notice.textContent=t;notice.className='notice '+type;notice.hidden=false}
async function api(method='GET',body,url='/api/contas/admin/invites'){
  const r=await fetch(url,{method,headers:{'Content-Type':'application/json','X-BBR-Accounts-Admin-Key':key},body:body?JSON.stringify(body):undefined,cache:'no-store'});
  const d=await r.json().catch(()=>({error:'Resposta inválida.'}));
  if(!r.ok)throw new Error(d.error||'Falha na operação.');
  return d;
}
function matches(item){
  const q=($('#admin-search').value||'').trim().toLowerCase().replace(/^#/,'');
  if(!q)return true;
  return [item.email,item.player_name,item.player_tag].some(v=>String(v||'').toLowerCase().replace(/^#/,'').includes(q));
}
function renderInvites(){
  const total=document.querySelector('#invites-total');if(total)total.textContent='('+invites.length+')';
  const list=$('#invite-list');list.replaceChildren();
  const visible=invites.filter(matches);
  if(!visible.length){list.innerHTML='<p class="help">Nenhum convite encontrado.</p>';return}
  visible.forEach(i=>{
    const el=document.createElement('div');el.className='invite-item';
    const strong=document.createElement('strong');strong.textContent=i.email||i.player_name||'Convite sem e-mail';
    const small=document.createElement('small');
    small.textContent=(i.player_name||'')+' • '+(i.player_tag||'')+' • '+(i.used_at?'Utilizado':i.revoked_at?'Revogado':'Expira em '+new Date(i.expires_at).toLocaleString('pt-BR'));
    el.append(strong,small);
    if(!i.used_at&&!i.revoked_at){
      const b=document.createElement('button');b.textContent='Revogar convite';
      b.addEventListener('click',async()=>{if(!confirm('Revogar este convite?'))return;try{await api('DELETE',null,'/api/contas/admin/invites?id='+i.id);await loadInvites();msg('Convite revogado.','success')}catch(e){msg(e.message,'error')}});
      el.append(b);
    }
    list.append(el);
  });
}
let pendingDelete=null;
function renderAccounts(){
  const total=document.querySelector('#accounts-total');if(total)total.textContent='('+accounts.length+')';
  const list=$('#account-list');list.replaceChildren();
  const visible=accounts.filter(matches);
  if(!visible.length){list.innerHTML='<p class="help">Nenhuma conta encontrada.</p>';return}
  visible.forEach(a=>{
    const el=document.createElement('div');el.className='invite-item account-item';
    const strong=document.createElement('strong');strong.textContent=a.email;
    const small=document.createElement('small');
    small.textContent=(a.player_name||'')+' • '+(a.player_tag||'')+' • '+(a.status==='active'?'Conta ativa':'Conta bloqueada');
    const state=document.createElement('p');state.className='permission-state';
    state.textContent='Personalização do perfil: '+(a.can_customize_profile?'LIBERADA':'BLOQUEADA');
    const actions=document.createElement('div');actions.className='account-actions';
    const b=document.createElement('button');
    b.className=a.can_customize_profile?'permission-on':'permission-off';
    b.textContent=a.can_customize_profile?'Retirar permissão':'Liberar personalização';
    b.addEventListener('click',async()=>{b.disabled=true;try{await api('PATCH',{accountId:a.id,canCustomizeProfile:!a.can_customize_profile},'/api/contas/admin/accounts');await loadAccounts();msg('Permissão atualizada.','success')}catch(e){msg(e.message,'error')}finally{b.disabled=false}});
    const del=document.createElement('button');
    del.className='danger';del.textContent='Apagar conta';
    del.addEventListener('click',()=>{
      pendingDelete=a;
      $('#admin-delete-text').textContent='A conta de '+a.email+' ('+(a.player_name||'')+') e todas as personalizações serão apagadas. Essa ação não pode ser desfeita.';
      $('#admin-delete-modal').hidden=false;
      $('#admin-delete-yes').focus();
    });
    actions.append(b,del);
    el.append(strong,small,state,actions);
    list.append(el);
  });
}
async function loadInvites(){const d=await api();invites=d.invites||[];renderInvites()}
async function loadAccounts(){const d=await api('GET',null,'/api/contas/admin/accounts');accounts=d.accounts||[];renderAccounts()}
async function load(){await Promise.all([loadInvites(),loadAccounts()])}
function setupToggle(btnId,contentId){
  const btn=$(btnId),content=$(contentId);
  btn.addEventListener('click',()=>{
    const open=content.hidden;
    content.hidden=!open;
    btn.setAttribute('aria-expanded',String(open));
    btn.querySelector('span[aria-hidden]').textContent=open?'－':'＋';
  });
}
setupToggle('#accounts-toggle','#accounts-content');
setupToggle('#invites-toggle','#invites-content');
$('#admin-search').addEventListener('input',()=>{
  renderAccounts();renderInvites();
  const q=$('#admin-search').value.trim();
  if(q){
    for(const [btnId,contentId] of [['#accounts-toggle','#accounts-content'],['#invites-toggle','#invites-content']]){
      const content=$(contentId);
      if(content.hidden)$(btnId).click();
    }
  }
});
const modal=$('#admin-delete-modal');
modal.querySelectorAll('[data-close-admin-delete]').forEach(el=>el.addEventListener('click',()=>{modal.hidden=true;pendingDelete=null}));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.hidden){modal.hidden=true;pendingDelete=null}});
$('#admin-delete-yes').addEventListener('click',async()=>{
  if(!pendingDelete)return;
  const yes=$('#admin-delete-yes');yes.disabled=true;yes.textContent='Apagando...';
  try{
    await api('DELETE',null,'/api/contas/admin/accounts?id='+encodeURIComponent(pendingDelete.id));
    modal.hidden=true;pendingDelete=null;
    await loadAccounts();msg('Conta apagada.','success');
  }catch(e){modal.hidden=true;msg(e.message,'error')}
  finally{yes.disabled=false;yes.textContent='Sim, apagar'}
});
auth.addEventListener('submit',async e=>{
  e.preventDefault();key=new FormData(auth).get('key');
  try{await load();sessionStorage.setItem('bbrAccountsAdminKey',key);auth.hidden=true;panel.hidden=false;notice.hidden=true}
  catch(e){key='';msg(e.message,'error')}
});
$('#invite-form').addEventListener('submit',async e=>{
  e.preventDefault();const form=e.currentTarget;const f=new FormData(form);
  try{
    const d=await api('POST',{playerName:f.get('playerName'),playerTag:f.get('playerTag'),hours:Number(f.get('hours'))});
    const url=location.origin+'/conta/?convite='+encodeURIComponent(d.invite);
    const box=$('#generated');box.hidden=false;box.replaceChildren();
    const p=document.createElement('p');p.textContent='Convite criado. Copie o link abaixo e envie somente ao membro:';
    const label=document.createElement('strong');label.textContent='Código do convite';
    const code=document.createElement('code');code.textContent=d.invite;
    const linkLabel=document.createElement('strong');linkLabel.textContent='Link para cadastro';
    const link=document.createElement('code');link.textContent=url;
    const copy=document.createElement('button');copy.className='secondary small';copy.textContent='Copiar link';copy.type='button';
    copy.addEventListener('click',()=>navigator.clipboard.writeText(url).then(()=>copy.textContent='Link copiado').catch(()=>msg('Não foi possível copiar automaticamente. Selecione e copie o link.','error')));
    box.append(p,label,code,linkLabel,link,copy);form.reset();
    await loadInvites().catch(err=>msg('Convite criado, mas não foi possível atualizar a lista: '+err.message,'error'));
  }catch(e){msg(e.message,'error')}
});
$('#refresh').addEventListener('click',()=>loadInvites().catch(e=>msg(e.message,'error')));
$('#refresh-accounts').addEventListener('click',()=>loadAccounts().catch(e=>msg(e.message,'error')));
if(key){load().then(()=>{auth.hidden=true;panel.hidden=false}).catch(()=>{sessionStorage.removeItem('bbrAccountsAdminKey');key=''})}
})();
