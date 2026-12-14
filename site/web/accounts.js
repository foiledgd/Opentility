// Remembered sign-ins use non-extractable keys; private data still requires a fresh signed request.
const accounts=(()=>{
  const web=typeof GALLERY_ONLY!=='undefined', endpoint='/api/account';
  const site='https://opentility.kamiliscool.com';
  const idle={authenticated:false,handle:'',devices:[],backup:null,version:0,role:'member',communityBanned:false};
  let me=idle, session=null, legacy='', restoring=null, restoreMessage='', epoch=0;
  let channel=null;
  const handle=()=>me.handle||'';
  const isManager=()=>me.authenticated===true&&me.role==='manager';
  const validName=x=>typeof x==='string'&&/^@[a-z0-9_]{3,20}$/i.test(x);
  const time=timestamp=>new Date(timestamp).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const problems={
    offline:'Account service unavailable. Your local settings are still here.',
    login:'Sign in again to continue.', changed:'Your account changed. Reopen Account and try again.',
    signature:'Could not verify this PC. Check the system clock and try again.',
    credentials:'Incorrect username or password.',
    taken:'That username or Community name is unavailable. Try another.',
    name:'Use 3–20 letters, numbers or underscores. Some names are reserved.',
    missing:'That backup or device is no longer available. Refresh your account.',
    conflict:'A newer change was saved on another device. Refresh before replacing it.',
    size:'This backup exceeds 1.5 MB. Use Export all in Settings instead.',
    duplicate:'This preset has already been published.', preset:'Check the preset and try again.',
    limit:'Too many changes. Wait five minutes before trying again.',
    owner:'Only the original author can remove this preset.',
    workspace:'These settings could not be saved. Review the profiles and try again.',
    origin:'Open Opentility directly in your browser to sign in.',
    forbidden:'This account does not have Manager access.', protected:'This manager account is protected.',
    banned:'This account is banned from Community. Local keyboard tools and private backups remain available.',
    invalid:'Check the fields and try again.',
  };
  const person='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="8" r="3.7"/><path d="M4.8 20v-1.4c0-3.2 3.2-5 7.2-5s7.2 1.8 7.2 5V20"/></svg>';
  const cloud='<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 18a4.5 4.5 0 0 1-.5-9A6.6 6.6 0 0 1 18.3 10a4 4 0 0 1-.3 8M12 20V10m-3 3 3-3 3 3"/></svg>';
  const baseBadge=()=>handle()?'<b class="ac-dot">'+esc(handle().slice(1,3).toUpperCase())+'</b>':person;
  function rail(){
    return '<button id="account-open" data-do="account" class="rail-item" title="'+
      esc(handle()||'Opentility account')+'">'+baseBadge()+(handle()?'Account':'Sign in')+'</button>';
  }
  function card(){
    return '<article class="wide ac-settings"><div class="ac-icon">'+baseBadge()+'</div><div><h2>'+
      esc(handle()||'Opentility account')+'</h2><p>'+(handle()?(me.authenticated?('Private backup · '+(me.backup?esc(time(me.backup.updated)):'None yet')):'Saved sign-in'):
        'Take your profiles to another PC and publish presets under your Community name.')+'</p></div>'+
      btn('account',handle()?'Manage account':'Sign in','right')+'</article>';
  }
  function set(value){
    if(!value||typeof value.authenticated!=='boolean'||(value.handle&&!validName(value.handle)))throw Error(problems.offline);
    const old=handle();
    me={...idle,...value,role:value.authenticated&&value.role==='manager'?'manager':'member'};
    if(typeof manager!=='undefined')manager.accountChanged();
    if($('#account-open'))$('#account-open').outerHTML=rail();
    if($('.ac-settings'))$('.ac-settings').outerHTML=card();
    if(old!==handle()&&community.kind()&&!busy)render();
  }
  function clearMemory(){
    epoch++;session=null;restoreMessage='';
    set(idle);
  }
  async function clear(){
    await accountVault.forget();
    clearMemory();
    channel?.postMessage('signed-out');
  }
  async function remember(keys,salt,next){
    epoch++;
    const active=session={keys,salt,expires:Date.now()+30*24*60*60*1000};
    restoreMessage='';
    let warning='';
    try {
      active.expires=await accountVault.remember(keys,next.handle);
      channel?.postMessage('changed');
    } catch(error){
      // Remove any previous account so a failed save cannot restore that user.
      await accountVault.forget().catch(()=>{});
      warning=error.message;
    }
    if(session!==active)throw Error(problems.changed);
    return warning;
  }
  function restore(){
    if(restoring)return restoring;
    const generation=++epoch;
    restoring=(async()=>{
      try {
        const saved=await accountVault.restore();
        if(epoch!==generation)return;
        if(!saved){session=null;set(idle);return;}
        session={keys:saved.keys,salt:saved.salt,expires:saved.expires};
        set({...idle,handle:saved.handle});
        const next=await request('status');
        if(epoch===generation){set(next);restoreMessage='';}
      } catch(error){
        if(epoch===generation)restoreMessage=error.message;
      } finally {
        restoring=null;
        if((epoch===generation||!session)&&$('.ac-body')&&dlg.open&&!$('.ac-body').dataset.pending)home(restoreMessage);
      }
    })();
    return restoring;
  }
  async function send(packet,migrate=false){
    const abort=new AbortController(), timeout=setTimeout(()=>abort.abort(),18000);
    let result,response;
    try{
      response=await fetch((web?'':site)+endpoint,{method:'POST',credentials:migrate&&web?'same-origin':'omit',
        mode:web?'same-origin':'cors',redirect:'error',cache:'no-store',signal:abort.signal,
        headers:{'Content-Type':'application/json','X-Opentility':'1',...(migrate?{'X-Opentility-Legacy':'upgrade'}:{})},body:JSON.stringify(packet)});
      result=await response.json();
    }catch{throw Error(problems.offline);}
    finally{clearTimeout(timeout);}
    if(!response.ok||result.error){
      throw Object.assign(Error(problems[result.error]||'That change could not be confirmed. Refresh and try again.'),{reason:result.error,status:response.status});
    }
    return result;
  }
  async function request(op,fields={}){
    const active=session;
    if(!active)throw Error(problems.login);
    if(active.expires<=Date.now()){await clear();throw Error(problems.login);}
    try{
      const response=await send(await accountVault.sign(active.keys,{op,handle:handle(),...fields}));
      if(session!==active)throw Error(problems.changed);
      return response;
    }catch(e){
      if(session===active&&op==='manager'&&e.reason==='forbidden')set({...me,role:'member'});
      if(session===active&&['login','changed'].includes(e.reason)){
        await clear().catch(()=>{});
        if(session===active)clearMemory();
      }
      throw e;
    }
  }
  const item=(label,id,kind='',glyph='')=>'<button type="button" data-ac="'+id+'" class="btn '+kind+'">'+
      (glyph?icon(glyph,16):'')+esc(label)+'</button>';
  const buttons=content=>'<div class="ac-actions">'+content+'</div>';
  const note=text=>'<p class="ac-note">'+esc(text)+'</p>';
  function profile(title,subtitle){
    return '<div class="ac-profile"><span class="ac-icon">'+baseBadge()+'</span><div><strong>'+esc(title)+
      '</strong><small>'+esc(subtitle)+'</small></div></div>';
  }
  function panel(){
    if(!me.authenticated)return profile(handle(),'Saved sign-in')+
      note(restoreMessage||'Checking your account…')+
      buttons(item('Try again','refresh','primary','refresh')+item('Sign out','logout'));
    const backup=me.backup;
    const count=backup?.count||0;
    return profile(handle(),'Signed in · Opentility')+
      '<div class="ac-section"><div class="ac-title">'+cloud+'<b>Private backup</b><span class="ac-state">'+
      (backup?(backup.legacy?'Previous format':'Encrypted'):'Empty')+'</span></div>'+
      (backup?note(count+' keyboard profile'+(count===1?'':'s')+' · '+time(backup.updated)):
        note('Back up keyboard and mouse profiles, gamepad presets and preferences. Only you can restore them.'))+
      (backup?.legacy?note('Restore your old backup first, then back up again to encrypt it. Saving replaces the previous copy.'):'')+
      buttons(item('Back up now','save','primary','upload')+(backup?item('Restore','load','','download'):'')+
        (backup?item('Delete backup','erase','ac-quiet'):''))
      +'</div>'+
      (isManager()?buttons(item('Open Manager','manager','primary')):'')+
      (me.communityBanned?note('Community access is suspended. Your local tools and private backup remain available.'):'')+
      buttons(item('Change password','change')+item('Refresh','refresh','ac-quiet','refresh'))+
      '<div class="ac-bottom">'+item('Delete account','remove','ac-quiet')+item('Sign out','logout')+'</div>';
  }
  const lock='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"><rect x="4.5" y="10" width="15" height="11" rx="2"/><path d="M7.5 10V7a4.5 4.5 0 0 1 9 0v3M12 14v3"/></svg>';
  const field=(id,title,auto,placeholder='',value='')=>{
    const password=auto.includes('password');
    return '<label class="ac-label" for="ac-'+id+'">'+esc(title)+'</label><div class="ac-field">'+
      (id==='name'?'<span>@</span>':'')+'<input id="ac-'+id+'" name="ac-'+id+'" type="'+(password?'password':'text')+'" '+
      'autocomplete="'+auto+'" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="'+esc(placeholder)+
      '" value="'+esc(value)+'" maxlength="'+(password?1024:id==='name'?20:32)+'">'+
      (password?'<button class="ac-reveal" type="button" data-ac="reveal" aria-pressed="false" aria-label="Show '+esc(title.toLowerCase())+'">Show</button>':'')+'</div>';
  };
  const current=()=>field('current','Current password','current-password');
  const fresh=title=>field('password',title,'new-password','15–128 characters')+
      field('repeat','Confirm password','new-password','Repeat your password');
  const warning=()=>note('Save your login in a password manager. Lost passwords and encrypted backups can’t be recovered.');
  function welcome(view='login'){
    if(restoring)return profile('Opentility account','Restoring your sign-in…');
    if(handle())return panel();
    if(!web&&!desktopPad())return profile('Opentility account','Web and Windows')+
      note('Open the web app or launch Opentility.exe to sign in. Offline profiles stay on this device.');
    const create=view==='signup', upgrade=view==='upgrade';
    const suggestion=()=> 'Player_'+crypto.getRandomValues(new Uint8Array(4)).reduce((s,n)=>s+n.toString(16).padStart(2,'0'),'');
    return (upgrade?profile(legacy,'Keep your Community posts and private backup'):
      '<div class="ac-tabs">'+item('Sign in','login',create?'':'ac-active')+item('Create account','signup',create?'ac-active':'')+'</div>')+
      (create||upgrade?'':'<div class="ac-intro">'+lock+'<span>Access your encrypted backup on web and Windows.</span></div>')+
      field('login','Private username','username',create||upgrade?'3–32 letters, numbers or underscores':'Enter your username')+
      (create||upgrade?fresh('Password')+(create?field('name','Public Community name','off','Shown on your posts',suggestion()):'')+
       warning():field('password','Password','current-password','Enter your password'))+
      '<div class="ac-login">'+(create?item('Create account','register','primary'):upgrade?
        item('Upgrade existing account','upgrade-ok','primary'):item('Sign in','signin','primary'))+
      (upgrade?item('Cancel','back','ac-quiet'):item('Continue as guest','close','ac-quiet'))+'</div>'+
      (!upgrade&&web?'<div class="ac-legacy">'+(legacy?item('Upgrade existing account','upgrade','ac-quiet'):'')+'</div>':'');
  }
  function show(content,caption='Opentility account',message=''){
    if(busy)return;
    modal(caption,'<div class="ac-body">'+content+'<div class="ac-message" role="status">'+esc(message)+'</div></div>');
    const box=$('.ac-body');
    box.addEventListener('click',e=>{
      const button=e.target.closest('[data-ac]');
      if(!button)return;
      if(button.dataset.ac==='reveal'){
        const input=button.previousElementSibling;
        const reveal=input.type==='password';
        input.type=reveal?'text':'password';
        button.textContent=reveal?'Hide':'Show';
        button.setAttribute('aria-pressed',String(reveal));
        button.setAttribute('aria-label',(reveal?'Hide ':'Show ')+input.labels[0].textContent.toLowerCase());
        input.focus();return;
      }
      void run(box,button.dataset.ac);
    });
    // Do not send credentials into the key tester, gamepad, macro or other shortcuts.
    for(const event of ['keydown','keyup','keypress','input','change']){
      box.addEventListener(event,e=>{
        e.stopPropagation();
        if(e.type==='keydown'&&e.key==='Enter'&&e.target.matches('input')&&!e.isComposing){
          e.preventDefault();
          if(!e.repeat)box.querySelector('.primary,.danger')?.click();
        }
      });
    }
    box.querySelector('input')?.focus();
  }
  function confirm(title,description,label,id,danger=false){
    show(note(description)+buttons(item('Cancel','back')+item(label,id,danger?'danger':'primary')),title);
  }
  const home=message=>show(welcome(),'Opentility account',message);
  async function run(box,id){
    if(box.dataset.pending||!box.isConnected||!dlg.open)return;
    const active=()=>box.isConnected&&dlg.open;
    const msg=box.querySelector('.ac-message');
    if(id==='close'){dlg.close();return;}
    if(id==='manager'&&isManager()&&typeof manager!=='undefined'){await manager.open();return;}
    if(id==='back'||id==='login')return home();
    if(id==='signup'||id==='upgrade')return show(welcome(id));
    if(id==='logout'){
      try {await clear();home('You’re signed out. Local profiles stay on this device.');}
      catch {home('Could not remove the saved sign-in. Allow site storage, then try signing out again.');}
      return;
    }
    const value=key=>box.querySelector('#ac-'+key).value;
    const password=()=>{
      const p=value('password');
      if(p!==value('repeat'))throw Error('The passwords don’t match.');
      return p;
    };
    const name=handle(), version=me.version;
    const currentProof=async()=>{
      const derived=await accountVault.derive(session.keys.login,value('current'),session.salt);
      return derived.proof;
    };
    const finish=(next,notice)=>{
      restoreMessage='';set(next);
      if(active())home(notice);
    };
    box.dataset.pending='1';
    box.setAttribute('aria-busy','true');
    const controls=[...box.querySelectorAll('button,input')];
    controls.forEach(el=>el.disabled=true);
    msg.classList.remove('bad');
    msg.textContent='Working…';
    try{
      if(id==='refresh')return finish(await request('status'),'Account refreshed.');
      if(id==='register'||id==='upgrade-ok'){
        const upgrading=id==='upgrade-ok';
        const username=value('login').trim(), pass=password();
        const publicName=upgrading?legacy:value('name').trim().replace(/^@/,'');
        if(!upgrading&&!validName('@'+publicName))throw Error(problems.name);
        if(username.toLowerCase()===publicName.replace(/^@/,'').toLowerCase())
          throw Error('Choose a Community name different from your private username.');
        if(pass.toLowerCase()===username.toLowerCase())throw Error('Choose a password different from your username.');
        const login=await accountVault.lookup(username);
        const {record,keys}=await accountVault.create(login,pass);
        if(!active())return;
        const next=await send({op:upgrading?'upgrade':'signup',handle:publicName,record},upgrading);
        if(!active())return;
        legacy='';
        const warning=await remember(keys,record.salt,next);
        return finish(next,warning||(upgrading?'Your upgraded account is ready.':'Your account is ready.'));
      }
      if(id==='signin'){
        const pass=value('password'),login=await accountVault.lookup(value('login'));
        const {salt}=await send({op:'salt',login});
        const derived=await accountVault.derive(login,pass,salt);
        if(!active())return;
        const record=await send({op:'unlock',login,proof:derived.proof});
        const keys=await accountVault.open(record,derived);
        const next=await send(await accountVault.sign(keys,{op:'status'}));
        if(!active())return;
        const warning=await remember(keys,salt,next);
        return finish(next,warning||('Signed in as '+next.handle+'.'));
      }
      if(id==='change'){
        show(current()+fresh('New password')+
          note('Your backup stays intact. Other devices will need to sign in again.')+
          buttons(item('Cancel','back')+item('Change password','rotate','primary')),'Change password');return;
      }
      if(id==='rotate'){
        const nextPassword=password();
        if(nextPassword.normalize('NFC')===value('current').normalize('NFC'))throw Error('Choose a different password.');
        const proof=await currentProof();
        const {record,keys}=await accountVault.create(session.keys.login,nextPassword,session.keys);
        if(!active())return;
        const next=await request('rotate',{proof,record});
        const warning=await remember(keys,record.salt,next);
        return finish(next,warning||'Password changed. Sign in again on your other devices.');
      }
      if(id==='save'){
        const {count,pads,mouse=0}=cloudProfiles.inspect(cloudProfiles.capture());
        return confirm('Back up to '+name+'?',count+' keyboard profiles, '+mouse+' mouse profiles and '+pads+' gamepad presets will be encrypted with your preferences. Profiles can include macros and typed text. '+(me.backup?'This replaces your previous private backup.':'Nothing is published to Community.'),'Save backup','save-ok');
      }
      if(id==='save-ok'){
        const workspace=await accountVault.seal(session.keys,cloudProfiles.capture(),version+1);
        if(active())return finish(await request('save',{workspace,version}),'Encrypted backup saved.');
        return;
      }
      if(id==='load'){
        const result=await request('load');
        if(!active())return;
        if(result.version!==version||name!==handle())throw Error(problems.conflict);
        const restored=me.backup?.legacy?result.workspace:await accountVault.unseal(session.keys,result.workspace,version);
        const stats=cloudProfiles.inspect(restored);
        if(!active())return;
        confirm('Restore your backup?','Merge '+stats.count+' keyboard profiles'+(stats.mouse===undefined?'':(' and '+stats.mouse+' mouse profiles'))+' and replace gamepad presets and app preferences. Matching profiles are skipped. Connected devices stay unchanged.','Restore','install');
        $('.ac-body').restoreData=restored;
        return;
      }
      if(id==='install'){
        cloudProfiles.install(box.restoreData);
        render();
        home('Private backup restored.');return;
      }
      if(id==='erase')return confirm('Delete private backup?','This permanently deletes your saved cloud copy. Local settings stay on your devices.','Delete backup','erase-ok',true);
      if(id==='erase-ok')return finish(await request('erase',{version}),'Backup deleted.');
      if(id==='remove'){
        show(note('This permanently deletes your account, private backup, posts and reactions. Your local settings and guest posts remain.')+
          current()+field('remove','Type '+name+' to confirm','off')+
          buttons(item('Cancel','back')+item('Delete account','remove-ok','danger')),'Delete account?');return;
      }
      if(id==='remove-ok'){
        if(value('remove').trim()!==name)throw Error('Enter your Community name including @.');
        const proof=await currentProof();
        if(!active())return;
        await request('delete',{proof});
        await clear();
        if(active())home('Your account and backup were deleted.');
      }
    }catch(error){
      if(active()){
        if(name&&!handle()){home(problems.login);return;}
        msg.classList.add('bad');msg.textContent=error.message;
        if(['signin','rotate','remove-ok'].includes(id))
          box.querySelectorAll('input[autocomplete="current-password"]').forEach(el=>el.value='');
      }
    }finally{
      if(active()){delete box.dataset.pending;box.removeAttribute('aria-busy');controls.forEach(el=>el.disabled=false);}
    }
  }
  function open(message=''){
    document.body.classList.remove('drawer');
    if(busy)return;
    if(macSession||mapTrial||padSession.active||padSession.starting||padSession.listen>=0||
        (typeof windowsRemap!=='undefined'&&windowsRemap.running())){
      show(note('Stop key capture, remap testing, gamepad output and Windows actions before opening your account.')+
        buttons(item('Close','close')));return;
    }
    home(typeof message==='string'&&message?message:restoreMessage);
    if(web&&!restoring&&!handle()&&!legacy)void send({op:'legacy'},true).then(value=>{
      if(!validName(value.legacy)||session)return;
      legacy=value.legacy;
      const holder=$('.ac-legacy');
      if(holder&&dlg.open)holder.innerHTML=item('Upgrade existing account','upgrade','ac-quiet');
    }).catch(()=>{});
  }
  function start(){
    if(web&&GALLERY_ONLY)return;
    try {
      channel=new BroadcastChannel('opentility-account');
      channel.onmessage=event=>{
        if(event.data==='signed-out'){clearMemory();if($('.ac-body')&&dlg.open)home('You’re signed out.');}
        if(event.data==='changed'){
          clearMemory();
          if(restoring)void restoring.finally(()=>restore());else void restore();
        }
      };
    } catch {} // Persistence still works in browsers without BroadcastChannel.
    void restore();
    dlg.addEventListener('close',()=>{
      if(!dlg.open&&$('.ac-body'))dlg.replaceChildren();
    });
    if(web&&new URLSearchParams(location.search).has('account')){
      window.history.replaceState(null,'',location.pathname+location.hash);
      open();
    }
    window.addEventListener('pagehide',()=>{
      if($('.ac-body')){dlg.close();dlg.replaceChildren();}
      legacy='';
    });
    window.addEventListener('pageshow',event=>{if(event.persisted)void restore();});
    return restoring;
  }
  return {rail,card,start,handle,open,isManager,community:(action,fields)=>request('community',{action,fields}),
    manager:(action,fields)=>request('manager',{action,fields})};
})();
action.account=accounts.open;
