(()=>{'use strict';const $=s=>document.querySelector(s),notice=$('#notice'),card=$('#auth-card'),account=$('#account-card');function message(text,type=''){notice.textContent=text;notice.className='notice '+type;notice.hidden=false}function view(name){const tabs=$('.tabs');if(tabs)tabs.hidden=name.startsWith('reset-');
document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.view===name));$('#login-form').hidden=name!=='login';$('#register-form').hidden=name!=='register';$('#reset-request-form').hidden=name!=='reset-request';$('#reset-confirm-form').hidden=name!=='reset-confirm';notice.hidden=true}async function api(path,body){const r=await fetch('/api/contas/'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store'});const raw=await r.text();let d;try{d=JSON.parse(raw)}catch{const detail=raw.replace(/<[^>]*>/g,' ').replace(/\\s+/g,' ').trim().slice(0,180);throw new Error('Servidor respondeu '+r.status+' sem JSON'+(detail?': '+detail:''))}if(!r.ok)throw new Error(d.error||'Não foi possível concluir.');return d}function loadAccountIcon(user){const img=$('#account-avatar-icon'),txt=$('#account-avatar-text');if(!img||!user.player_tag)return;const tag=String(user.player_tag).replace(/^#/,'');fetch('https://bbr-api.clubebrawlersbrasil.workers.dev/v1/players/'+encodeURIComponent(tag),{headers:{Accept:'application/json'}}).then(r=>r.ok?r.json():null).then(player=>{const id=player&&player.icon&&player.icon.id;if(!id)return;img.onload=()=>{img.hidden=false;if(txt)txt.hidden=true};img.onerror=()=>{img.hidden=true;if(txt)txt.hidden=false};img.src='https://cdn.brawlify.com/profile-icons/regular/'+id+'.png';}).catch(()=>{});}
function showAccount(user){card.hidden=true;account.hidden=false;$('#account-email').textContent=user.email;$('#current-account-email').textContent=user.email;$('#account-player').textContent=user.player_name||'Membro BBR';$('#account-tag').textContent=user.player_tag||'';loadAccountIcon(user);$('#cover-editor').hidden=!user.can_customize_profile;$('#music-editor').hidden=!user.can_customize_profile;$('#profile-editor').hidden=!user.can_customize_profile;if(user.can_customize_profile){loadSavedMusic();loadSavedProfile();api('session').then(data=>{if(data.user)loadSavedCover(data.user)}).catch(()=>{});} }const coverFile=$('#cover-file'),coverPreview=$('#cover-preview'),coverFrame=$('#cover-preview-frame'),coverSave=$('#cover-save'),coverMessage=$('#cover-message'),coverPosition=$('#cover-position'),coverPositionValue=$('#cover-position-value'),coverDelete=$('#cover-delete');let selectedCover=null,previewUrl=null,hasSavedCover=false,dragStart=null;
coverDelete.addEventListener('click',async()=>{
  if(!hasSavedCover)return;
  if(!confirm('Tem certeza de que deseja excluir sua capa? Essa ação não pode ser desfeita.'))return;
  coverDelete.disabled=true;coverMessage.textContent='Excluindo capa...';
  try{
    const response=await fetch('/api/contas/cover',{method:'DELETE',credentials:'same-origin',cache:'no-store'});
    const data=await response.json().catch(()=>({error:'Resposta inválida do servidor.'}));
    if(!response.ok)throw new Error(data.error||'Não foi possível excluir a capa.');
    hasSavedCover=false;coverDelete.hidden=true;coverPreview.hidden=true;coverPreview.removeAttribute('src');selectedCover=null;coverFile.value='';coverSave.disabled=true;
    coverMessage.textContent='Capa excluída do perfil.';coverPosition.value='50';coverPositionValue.textContent='50%';coverSave.textContent='Salvar capa';coverPosition.value='50';coverPositionValue.textContent='50%';coverSave.textContent='Salvar capa';
  }catch(error){coverMessage.textContent=error.message;}
  finally{coverDelete.disabled=false;}
});
function setCoverPosition(value){const position=Math.max(0,Math.min(100,Math.round(Number(value)||0)));coverPosition.value=String(position);coverPositionValue.textContent=position+'%';coverPreview.style.objectPosition='center '+position+'%';coverSave.disabled=!(selectedCover||hasSavedCover);coverSave.textContent=selectedCover?'Salvar capa':'Salvar posição';}
coverFrame.addEventListener('pointerdown',event=>{if(coverPreview.hidden)return;event.preventDefault();coverFrame.setPointerCapture(event.pointerId);dragStart={y:event.clientY,position:Number(coverPosition.value)};coverFrame.classList.add('dragging');});
coverFrame.addEventListener('pointermove',event=>{if(!dragStart)return;const rect=coverFrame.getBoundingClientRect();const scale=Math.max(rect.width/coverPreview.naturalWidth,rect.height/coverPreview.naturalHeight);const overflow=Math.max(1,coverPreview.naturalHeight*scale-rect.height);setCoverPosition(dragStart.position-(event.clientY-dragStart.y)/overflow*100);});
function endCoverDrag(){dragStart=null;coverFrame.classList.remove('dragging')}
coverFrame.addEventListener('pointerup',endCoverDrag);coverFrame.addEventListener('pointercancel',endCoverDrag);coverFrame.addEventListener('lostpointercapture',endCoverDrag);
async function loadSavedCover(user){
  if(!user.has_cover)return;
  hasSavedCover=true;coverDelete.hidden=false;
  coverPreview.src='/api/contas/cover?tag='+encodeURIComponent(user.player_tag||'')+'&v='+Date.now();
  coverPreview.style.objectPosition='center '+(Number(user.cover_position??50))+'%';
  coverPosition.value=String(Number(user.cover_position??50));coverPositionValue.textContent=coverPosition.value+'%';
  coverPreview.hidden=false;
}
coverPosition.addEventListener('input',()=>{
  const value=Number(coverPosition.value);coverPositionValue.textContent=value+'%';
  coverPreview.style.objectPosition='center '+value+'%';
  coverSave.disabled=!(selectedCover||hasSavedCover);
  coverSave.textContent=selectedCover?'Salvar capa':'Salvar posição';
});
async function optimizeCover(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Escolha uma imagem JPG, PNG ou WebP.');
  if(file.size>20*1024*1024)throw new Error('A imagem original deve ter no máximo 20 MB.');
  const bitmap=await createImageBitmap(file);
  try{
    let scale=Math.min(1,1920/bitmap.width,1080/bitmap.height);
    const maxBytes=2*1024*1024;
    for(let attempt=0;attempt<9;attempt++){
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const context=canvas.getContext('2d');
      if(!context)throw new Error('Seu navegador não conseguiu processar esta imagem.');
      context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      for(const type of ['image/webp','image/jpeg']){
        for(let quality=.88;quality>=.42;quality-=.08){
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,type,quality));
          if(blob&&blob.type===type&&blob.size>0&&blob.size<=maxBytes){
            const extension=type==='image/webp'?'webp':'jpg';
            return new File([blob],'capa-bbr.'+extension,{type});
          }
        }
      }
      scale*=.82;
    }
    throw new Error('Não foi possível reduzir esta imagem para menos de 2 MB. Tente uma imagem com menor resolução.');
  }finally{bitmap.close?.();}
}
coverFile.addEventListener('change',async()=>{
  const original=coverFile.files?.[0]||null;selectedCover=null;coverSave.disabled=true;coverMessage.textContent='';
  if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;
  if(!original){coverPreview.hidden=!hasSavedCover;coverSave.disabled=!hasSavedCover;coverSave.textContent='Salvar posição';return}
  coverPreview.hidden=true;coverMessage.textContent='Otimizando imagem...';
  try{
    selectedCover=await optimizeCover(original);previewUrl=URL.createObjectURL(selectedCover);coverPreview.src=previewUrl;setCoverPosition(coverPosition.value);coverPreview.hidden=false;
    coverMessage.textContent='Imagem otimizada para '+(selectedCover.size/1024/1024).toFixed(2)+' MB.';coverSave.disabled=false;
  }catch(error){coverFile.value='';coverMessage.textContent=error.message;}
});
coverSave.addEventListener('click',async()=>{if(!selectedCover&&!hasSavedCover)return;coverSave.disabled=true;coverMessage.textContent=selectedCover?'Enviando capa...':'Salvando posição...';coverMessage.className='help cover-feedback';try{const data=new FormData();if(selectedCover)data.append('cover',selectedCover);data.append('position',coverPosition.value);const r=await fetch('/api/contas/cover',{method:'POST',body:data,credentials:'same-origin',cache:'no-store'});const d=await r.json().catch(()=>({error:'Resposta inválida do servidor.'}));if(!r.ok)throw new Error(d.error||'Não foi possível salvar a capa.');coverMessage.textContent=selectedCover?'Capa salva! A imagem continua na prévia para ajustar o enquadramento.':'Posição da capa atualizada!';coverMessage.className='help cover-feedback success';hasSavedCover=true;coverDelete.hidden=false;selectedCover=null;coverSave.disabled=true;coverSave.textContent='Salvar posição';}catch(err){coverMessage.textContent=err.message;coverMessage.className='help cover-feedback error';coverSave.disabled=false;}});
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>view(b.dataset.view)));$('#login-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const btn=e.currentTarget.querySelector('button');btn.disabled=true;try{const d=await api('login',{email:f.get('email'),password:f.get('password')});showAccount(d.user)}catch(err){message(err.message,'error')}finally{btn.disabled=false}});$('#register-form').addEventListener('submit',async e=>{e.preventDefault();const form=e.currentTarget;const f=new FormData(form);if(f.get('password')!==f.get('confirm'))return message('As senhas não coincidem.','error');const btn=e.currentTarget.querySelector('button');btn.disabled=true;try{const d=await api('register',{invite:f.get('invite').trim(),email:f.get('email'),password:f.get('password')});form.reset();showAccount(d.user)}catch(err){message(err.message,'error')}finally{btn.disabled=false}});$('#logout').addEventListener('click',async()=>{try{await api('logout',{})}catch{}account.hidden=true;card.hidden=false;$('#login-form').reset();view('login')});const inviteCode=new URLSearchParams(location.search).get('convite');if(inviteCode){$('#register-form [name=invite]').value=inviteCode;view('register');history.replaceState({},'', '/conta/')}api('session').then(d=>{if(d.user)showAccount(d.user)}).catch(()=>{});
const emailChangeRequest=$('#email-change-request-form');
const emailChangeConfirm=$('#email-change-confirm-form');
const emailChangeMessage=$('#email-change-message');
const emailChangeCurrent=$('#current-account-email');
const emailToggle=$('#email-toggle'),emailContent=$('#email-change-content');
emailToggle.addEventListener('click',()=>{const open=emailContent.hidden;emailContent.hidden=!open;emailToggle.setAttribute('aria-expanded',String(open));emailToggle.querySelector('span').textContent=open?'−':'＋';});
let pendingNewEmail='';
function emailChangeNotice(text,type=''){emailChangeMessage.textContent=text;emailChangeMessage.className='help '+type;}
emailChangeRequest.addEventListener('submit',async event=>{
  event.preventDefault();
  const formData=new FormData(emailChangeRequest);const email=formData.get('email').trim();const currentPassword=formData.get('currentPassword');
  const button=emailChangeRequest.querySelector('button[type=submit]');
  button.disabled=true;button.textContent='Enviando...';emailChangeNotice('');
  try{
    const data=await api('email-change/request',{email,currentPassword});emailChangeRequest.querySelector('[name=currentPassword]').value='';
    pendingNewEmail=email;$('#email-change-destination').textContent='Enviamos um código para '+email+'. Confira também a caixa de spam. O código vale por 10 minutos.';
    emailChangeConfirm.hidden=false;emailChangeRequest.hidden=true;emailChangeConfirm.querySelector('[name=code]').value='';
    emailChangeNotice(data.message||'Código enviado.'); 
  }catch(error){emailChangeNotice(error.message,'error');}
  finally{button.disabled=false;button.textContent='Enviar código de confirmação';}
});
emailChangeConfirm.addEventListener('submit',async event=>{
  event.preventDefault();
  const code=new FormData(emailChangeConfirm).get('code').trim();
  const button=emailChangeConfirm.querySelector('button[type=submit]');
  button.disabled=true;button.textContent='Confirmando...';
  try{
    const data=await api('email-change/confirm',{code});
    $('#account-email').textContent=data.email;emailChangeCurrent.textContent=data.email;
    emailChangeRequest.reset();emailChangeConfirm.reset();emailChangeConfirm.hidden=true;emailChangeRequest.hidden=false;pendingNewEmail='';
    emailChangeNotice('E-mail alterado com sucesso! Sua sessão continua ativa.','success');
  }catch(error){emailChangeNotice(error.message,'error');}
  finally{button.disabled=false;button.textContent='Confirmar novo e-mail';}
});
$('#email-change-cancel').addEventListener('click',()=>{emailChangeConfirm.reset();emailChangeConfirm.hidden=true;emailChangeRequest.hidden=false;pendingNewEmail='';emailChangeNotice('Alteração cancelada.');});

const musicSearchForm=$('#music-search-form');
const musicQuery=$('#music-search-query');
const musicSearchButton=$('#music-search-button');
const musicMessage=$('#music-message');
const musicResults=$('#music-results');
const musicCurrent=$('#music-current');
const musicRemove=$('#music-remove');
const previewAudio=new Audio();
let activePreviewButton=null;
function musicNotice(text,show=true){musicMessage.textContent=text;musicMessage.hidden=!show;}
function renderCurrentMusic(music){
  musicCurrent.hidden=!music;
  if(!music)return;
  $('#music-current-title').textContent=music.title||'Música selecionada';
  $('#music-current-artist').textContent=music.artist||'';
  const art=$('#music-current-art');
  art.hidden=!music.artworkUrl;
  if(music.artworkUrl)art.src=music.artworkUrl;
  else art.removeAttribute('src');
}
async function loadSavedMusic(){
  try{
    const data=await api('music?mine=1');
    renderCurrentMusic(data.music||null);
  }catch(error){
    musicNotice(error.message);
  }
}
musicSearchForm.addEventListener('submit',async event=>{
  event.preventDefault();
  const query=musicQuery.value.trim();
  if(query.length<2){musicNotice('Digite pelo menos 2 caracteres.');return;}
  previewAudio.pause();
  activePreviewButton=null;
  musicResults.replaceChildren();
  musicSearchButton.disabled=true;
  musicSearchButton.textContent='Pesquisando...';
  musicNotice('Buscando músicas...');
  try{
    const data=await api('music-search?q='+encodeURIComponent(query));
    const tracks=Array.isArray(data.results)?data.results:[];
    if(!tracks.length){musicNotice('Nenhuma música com prévia disponível foi encontrada.');return;}
    musicNotice(tracks.length+' músicas encontradas. Ouça uma prévia e escolha sua favorita.');
    tracks.forEach(track=>{
      const item=document.createElement('article');
      item.className='music-result';
      const art=document.createElement('img');
      art.alt='';
      art.loading='lazy';
      if(track.artworkUrl)art.src=track.artworkUrl;
      const info=document.createElement('div');
      info.className='music-result-info';
      const title=document.createElement('strong');
      title.textContent=track.title;
      const artist=document.createElement('span');
      artist.textContent=track.artist+(track.explicit?' • Conteúdo explícito':'');
      info.append(title,artist);
      const attribution=document.createElement('small');
      attribution.textContent='Prévia de 30 segundos fornecida pelo Deezer · ';
      const storeLink=document.createElement('a');
      storeLink.href=track.trackUrl;storeLink.target='_blank';storeLink.rel='noopener noreferrer';storeLink.textContent='Ver no Deezer';
      attribution.append(storeLink);info.append(attribution);
      const actions=document.createElement('div');
      actions.className='music-result-actions';
      const listen=document.createElement('button');
      listen.type='button';
      listen.textContent='Ouvir prévia';
      listen.addEventListener('click',async()=>{
        if(activePreviewButton===listen&&!previewAudio.paused){
          previewAudio.pause();
          listen.textContent='Ouvir prévia';
          activePreviewButton=null;
          return;
        }
        previewAudio.pause();
        if(activePreviewButton)activePreviewButton.textContent='Ouvir prévia';
        activePreviewButton=listen;
        previewAudio.src=track.previewUrl;
        try{
          await previewAudio.play();
          listen.textContent='Pausar prévia';
        }catch(_){
          listen.textContent='Tentar novamente';
          musicNotice('Não foi possível reproduzir essa prévia neste navegador.');
        }
      });
      const choose=document.createElement('button');
      choose.type='button';
      choose.className='music-select';
      choose.textContent='Usar no perfil';
      choose.addEventListener('click',async()=>{
        choose.disabled=true;
        choose.textContent='Salvando...';
        try{
          await api('music',{trackId:track.trackId});
          previewAudio.pause();
          activePreviewButton=null;
          await loadSavedMusic();
          musicNotice('Música salva! Ela já aparece no seu perfil público.');
          musicResults.replaceChildren();
        }catch(error){
          musicNotice(error.message);
        }finally{
          choose.disabled=false;
          choose.textContent='Usar no perfil';
        }
      });
      actions.append(listen,choose);
      item.append(art,info,actions);
      musicResults.append(item);
    });
  }catch(error){
    musicNotice(error.message);
  }finally{
    musicSearchButton.disabled=false;
    musicSearchButton.textContent='Pesquisar';
  }
});
previewAudio.addEventListener('timeupdate',()=>{if(previewAudio.currentTime>=30){previewAudio.pause();previewAudio.currentTime=0;if(activePreviewButton){activePreviewButton.textContent='Ouvir prévia';activePreviewButton=null;}}});
previewAudio.addEventListener('ended',()=>{
  if(activePreviewButton)activePreviewButton.textContent='Ouvir prévia';
  activePreviewButton=null;
});
musicRemove.addEventListener('click',async()=>{
  musicRemove.disabled=true;
  try{
    const response=await fetch('/api/contas/music',{method:'DELETE',credentials:'same-origin',cache:'no-store'});
    const data=await response.json().catch(()=>({error:'Resposta inválida do servidor.'}));
    if(!response.ok)throw new Error(data.error||'Não foi possível remover a música.');
    renderCurrentMusic(null);
    musicNotice('Música removida do perfil.');
  }catch(error){
    musicNotice(error.message);
  }finally{
    musicRemove.disabled=false;
  }
});

$('#forgot-password').addEventListener('click',()=>{const email=$('#login-form [name=email]').value.trim();$('#reset-request-form [name=email]').value=email;view('reset-request')});
$('#back-to-login-request').addEventListener('click',()=>view('login'));
$('#back-to-login-confirm').addEventListener('click',()=>view('login'));
$('#reset-request-form').addEventListener('submit',async e=>{
  e.preventDefault();
  const email=new FormData(e.currentTarget).get('email').trim();
  const btn=e.currentTarget.querySelector('button[type=submit]');
  btn.disabled=true;btn.textContent='Enviando...';
  try{
    await api('password-reset/request',{email});
    $('#reset-confirm-form [name=email]').value=email;
    view('reset-confirm');
    message('Se esse e-mail estiver cadastrado, enviaremos um código de recuperação. Confira também a caixa de spam.','success');
  }catch(err){message(err.message,'error')}
  finally{btn.disabled=false;btn.textContent='Enviar código'}
});
$('#reset-confirm-form').addEventListener('submit',async e=>{
  e.preventDefault();
  const form=e.currentTarget;
  const f=new FormData(form);
  const password=f.get('password'),confirm=f.get('confirm');
  if(password!==confirm){message('As senhas não coincidem.','error');return}
  const btn=e.currentTarget.querySelector('button[type=submit]');
  btn.disabled=true;btn.textContent='Salvando...';
  try{
    await api('password-reset/confirm',{email:f.get('email'),code:f.get('code').trim(),password});
    const email=f.get('email');
    form.reset();
    $('#login-form [name=email]').value=email;
    $('#login-form [name=password]').value='';
    view('login');
    message('Senha redefinida com sucesso! Entre com sua nova senha.','success');
  }catch(err){message(err.message,'error')}
  finally{btn.disabled=false;btn.textContent='Redefinir senha'}
});
const profileBioInput=$('#profile-bio-input'),profileMessage=$('#profile-message'),profileSave=$('#profile-save');
const profileBirthdayInput=$('#profile-birthday');
profileBirthdayInput.addEventListener('input',()=>{
  const digits=profileBirthdayInput.value.replace(/\D/g,'').slice(0,4);
  profileBirthdayInput.value=digits.length>2?digits.slice(0,2)+'/'+digits.slice(2):digits;
});
function updateBioCount(){$('#bio-count').textContent=profileBioInput.value.length+'/120';}
profileBioInput.addEventListener('input',updateBioCount);
async function loadSavedProfile(){
  try{
    const data=await api('profile?mine=1');
    const profile=data.profile||{};
    profileBioInput.value=profile.bio||'';
    $('#profile-instagram').value=profile.instagram?'@'+profile.instagram:'';
    $('#profile-youtube').value=profile.youtube?'@'+profile.youtube:'';
    $('#profile-tiktok').value=profile.tiktok?'@'+profile.tiktok:'';
    $('#profile-x').value=profile.x?'@'+profile.x:'';
    $('#profile-birthday').value=profile.birthday?profile.birthday.slice(3)+'/'+profile.birthday.slice(0,2):'';
    updateBioCount();
  }catch(error){profileMessage.textContent=error.message;}
}
profileSave.addEventListener('click',async()=>{
  profileSave.disabled=true;profileMessage.className='help';profileMessage.textContent='Salvando...';
  try{
    const data=await api('profile',{
      bio:profileBioInput.value,
      instagram:$('#profile-instagram').value,
      youtube:$('#profile-youtube').value,
      tiktok:$('#profile-tiktok').value,
      x:$('#profile-x').value,
      birthday:$('#profile-birthday').value
    });
    const profile=data.profile||{};
    profileBioInput.value=profile.bio||'';
    $('#profile-instagram').value=profile.instagram?'@'+profile.instagram:'';
    $('#profile-youtube').value=profile.youtube?'@'+profile.youtube:'';
    $('#profile-tiktok').value=profile.tiktok?'@'+profile.tiktok:'';
    $('#profile-x').value=profile.x?'@'+profile.x:'';
    $('#profile-birthday').value=profile.birthday?profile.birthday.slice(3)+'/'+profile.birthday.slice(0,2):'';
    updateBioCount();
    profileMessage.className='help success';profileMessage.textContent='Salvo com sucesso!';
  }catch(error){profileMessage.className='help';profileMessage.textContent=error.message;}
  finally{profileSave.disabled=false;}
});
})();

// Apagar conta
(()=>{const toggle=document.querySelector('#delete-toggle'),content=document.querySelector('#delete-account-content');if(toggle&&content)toggle.addEventListener('click',()=>{const open=content.hidden;content.hidden=!open;toggle.setAttribute('aria-expanded',String(open));toggle.querySelector('span').textContent=open?'−':'＋';});const btn=document.querySelector('#delete-account');if(!btn)return;const msg=document.querySelector('#delete-account-message');const modal=document.querySelector('#delete-confirm-modal');const yes=document.querySelector('#delete-confirm-yes');const pass=document.querySelector('#delete-current-password');const modalMsg=document.querySelector('#delete-modal-message');const close=()=>{modal.hidden=true;if(pass)pass.value='';if(modalMsg)modalMsg.textContent=''};btn.addEventListener('click',()=>{modal.hidden=false;(pass||yes).focus()});modal.querySelectorAll('[data-close-delete]').forEach(el=>el.addEventListener('click',close));document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!modal.hidden)close()});yes.addEventListener('click',async()=>{const currentPassword=pass?pass.value:'';if(!currentPassword){if(modalMsg){modalMsg.textContent='Informe sua senha atual para confirmar.';modalMsg.className='help error';}if(pass)pass.focus();return}yes.disabled=true;yes.textContent='Apagando...';try{const r=await fetch('/api/contas/delete-account',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({currentPassword}),cache:'no-store'});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'Não foi possível apagar a conta.');location.href='/';}catch(e){if(modalMsg){modalMsg.textContent=e.message;modalMsg.className='help error';}msg.textContent=e.message;yes.disabled=false;yes.textContent='Sim, apagar';}});})();

// Mostrar/esconder senha
document.querySelectorAll('.password-toggle').forEach(btn=>{btn.addEventListener('click',()=>{const input=btn.parentElement.querySelector('input');const show=input.type==='password';input.type=show?'text':'password';btn.textContent=show?'🙈':'👁';btn.setAttribute('aria-label',show?'Esconder senha':'Mostrar senha');input.focus();});});
