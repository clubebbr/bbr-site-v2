(()=>{'use strict';const $=s=>document.querySelector(s),notice=$('#notice'),card=$('#auth-card'),account=$('#account-card');function message(text,type=''){notice.textContent=text;notice.className='notice '+type;notice.hidden=false}function view(name){document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.view===name));$('#login-form').hidden=name!=='login';$('#register-form').hidden=name!=='register';notice.hidden=true}async function api(path,body){const r=await fetch('/api/contas/'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store'});const d=await r.json().catch(()=>({error:'Resposta inválida do servidor.'}));if(!r.ok)throw new Error(d.error||'Não foi possível concluir.');return d}function showAccount(user){card.hidden=true;account.hidden=false;$('#account-email').textContent=user.email;$('#account-player').textContent=user.player_name||'Membro BBR';$('#account-tag').textContent=user.player_tag||'';const permission=$('#account-permission');permission.textContent=user.can_customize_profile?'Permissão para personalização do perfil: LIBERADA.':'Permissão para personalização do perfil: ainda não liberada pela administração.';$('#cover-editor').hidden=!user.can_customize_profile;$('#music-editor').hidden=!user.can_customize_profile;if(user.can_customize_profile)loadSavedMusic();}const coverFile=$('#cover-file'),coverPreview=$('#cover-preview'),coverSave=$('#cover-save'),coverMessage=$('#cover-message');let selectedCover=null,previewUrl=null;
coverFile.addEventListener('change',()=>{selectedCover=coverFile.files?.[0]||null;coverSave.disabled=true;coverMessage.textContent='';if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;if(!selectedCover){coverPreview.hidden=true;return}if(!['image/jpeg','image/png','image/webp'].includes(selectedCover.type)||selectedCover.size>5*1024*1024){selectedCover=null;coverFile.value='';coverPreview.hidden=true;coverMessage.textContent='Escolha JPG, PNG ou WebP com no máximo 5 MB.';return}previewUrl=URL.createObjectURL(selectedCover);coverPreview.src=previewUrl;coverPreview.hidden=false;coverSave.disabled=false;});
coverSave.addEventListener('click',async()=>{if(!selectedCover)return;coverSave.disabled=true;coverMessage.textContent='Enviando capa...';try{const data=new FormData();data.append('cover',selectedCover);const r=await fetch('/api/contas/cover',{method:'POST',body:data,credentials:'same-origin',cache:'no-store'});const d=await r.json().catch(()=>({error:'Resposta inválida do servidor.'}));if(!r.ok)throw new Error(d.error||'Não foi possível salvar a capa.');coverMessage.textContent='Capa salva! Ela já está disponível no perfil público.';coverFile.value='';selectedCover=null;coverSave.disabled=true;}catch(err){coverMessage.textContent=err.message;coverSave.disabled=false;}});
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>view(b.dataset.view)));$('#login-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const btn=e.currentTarget.querySelector('button');btn.disabled=true;try{const d=await api('login',{email:f.get('email'),password:f.get('password')});showAccount(d.user)}catch(err){message(err.message,'error')}finally{btn.disabled=false}});$('#register-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(f.get('password')!==f.get('confirm'))return message('As senhas não coincidem.','error');const btn=e.currentTarget.querySelector('button');btn.disabled=true;try{const d=await api('register',{invite:f.get('invite').trim(),email:f.get('email'),password:f.get('password')});e.currentTarget.reset();showAccount(d.user)}catch(err){message(err.message,'error')}finally{btn.disabled=false}});$('#logout').addEventListener('click',async()=>{try{await api('logout',{})}catch{}account.hidden=true;card.hidden=false;$('#login-form').reset();view('login')});const inviteCode=new URLSearchParams(location.search).get('convite');if(inviteCode){$('#register-form [name=invite]').value=inviteCode;view('register');history.replaceState({},'', '/conta/')}api('session').then(d=>{if(d.user)showAccount(d.user)}).catch(()=>{});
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
})();