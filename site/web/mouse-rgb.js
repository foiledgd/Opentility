// Device RGB editor. Host effects use only explicitly temporary, capability-checked
// lighting sessions. Saved palettes never start USB output by themselves.
(() => {
  'use strict';
  const KEY='opentility.mouse.rgb.v1',HEX=/^#[0-9a-f]{6}$/i;
  const defaults={mode:'solid',color:'#70cfff',brightness:70,speed:2,zones:null,palette:['#70cfff','#a879ff','#ff739b'],syncKeyboard:false};
  const builtins=Object.freeze([
    {id:'aurora',name:'Aurora',colors:['#36e1b0','#59b8ff','#b58aff']},
    {id:'sunset',name:'Sunset',colors:['#ff584d','#ffb84f','#ba64e8']},
    {id:'ice',name:'Ice',colors:['#b4edff','#4c9eff','#e9faff']},
    {id:'spectrum',name:'Spectrum',colors:['#ff5964','#ffcf5a','#58dc9b','#5bbcff','#b480ff']},
  ]);
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const clone=value=>JSON.parse(JSON.stringify(value));
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const integer=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi;
  const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
  const plain=value=>value&&typeof value==='object'&&!Array.isArray(value);
  const rgb=hex=>[1,3,5].map(start=>parseInt(hex.slice(start,start+2),16));
  const hex=values=>'#'+values.map(n=>Math.round(n).toString(16).padStart(2,'0')).join('');
  function fields(value,allowed,required=[]) {
    check(plain(value),'Provide RGB settings.');
    const keys=Reflect.ownKeys(value);
    check(keys.every(key=>allowed.includes(key))&&required.every(key=>keys.includes(key)),'Unsupported RGB field.');
    const result={};
    for(const key of keys){const property=Object.getOwnPropertyDescriptor(value,key);check(property&&'value' in property,'RGB settings must contain plain values.');result[key]=property.value;}
    return result;
  }
  function list(value,min,max,valid,message) {
    check(Array.isArray(value)&&value.length>=min&&value.length<=max,message);
    const result=[];
    for(let i=0;i<value.length;i++){const property=Object.getOwnPropertyDescriptor(value,String(i));check(property&&'value' in property&&valid(property.value),message);result.push(property.value);}
    return result;
  }
  function validateLighting(caps,value) {
    const light=caps?.lighting??caps;
    check(light?.color===true&&light?.brightness===true,'This connection does not support RGB editing.');
    const data=fields(value,['color','brightness','zones'],['color','brightness']);
    check(typeof data.color==='string'&&HEX.test(data.color)&&integer(data.brightness,0,100),'Choose a six-digit RGB colour and brightness from 0 to 100%.');
    const result={color:data.color.toLowerCase(),brightness:data.brightness};
    if(own(data,'zones')) {
      const zones=Array.isArray(light.zones)?light.zones:[];
      result.zones=list(data.zones,1,zones.length,id=>Number.isInteger(id)&&zones.some(zone=>zone.id===id),'Choose reported RGB zones.');
      check(new Set(result.zones).size===result.zones.length,'Choose each RGB zone once.');
    }
    return result;
  }
  function sanitizeConfig(value={}) {
    const data=fields(value,['mode','color','brightness','speed','zones','palette','syncKeyboard']);
    const config={...defaults,...data};
    check(['solid','breathe','cycle'].includes(config.mode),'Choose Solid, Breathe or Colour cycle.');
    check(typeof config.color==='string'&&HEX.test(config.color)&&integer(config.brightness,0,100)&&integer(config.speed,1,5),'Invalid RGB colour, brightness or speed.');
    check(typeof config.syncKeyboard==='boolean','Invalid keyboard sync preference.');
    config.color=config.color.toLowerCase();
    config.palette=list(config.palette,1,6,color=>typeof color==='string'&&HEX.test(color),'Use one to six hex colours in a palette.').map(color=>color.toLowerCase());
    if(config.zones!==null){config.zones=list(config.zones,1,512,id=>integer(id,0,65535),'Invalid RGB zones.');check(new Set(config.zones).size===config.zones.length,'Choose each RGB zone once.');}
    return config;
  }
  function sanitizePalette(value) {
    const data=fields(value,['id','name','colors'],['id','name','colors']);
    check(typeof data.id==='string'&&/^[a-z0-9_-]{1,64}$/.test(data.id)&&typeof data.name==='string'&&data.name.trim().length>0&&data.name.length<=32&&!/[\x00-\x1f]/.test(data.name),'Choose a palette name up to 32 characters.');
    return {id:data.id,name:data.name.trim(),colors:list(data.colors,1,6,color=>typeof color==='string'&&HEX.test(color),'Use one to six hex colours.').map(color=>color.toLowerCase())};
  }
  function load() {
    try {
      const raw=localStorage.getItem(KEY);if(!raw)return {config:sanitizeConfig(),palettes:[]};
      check(raw.length<=20000,'Saved RGB settings are too large.');
      const data=fields(JSON.parse(raw),['version','config','palettes'],['version','config','palettes']);
      check(data.version===1&&Array.isArray(data.palettes)&&data.palettes.length<=20,'Invalid saved RGB settings.');
      const palettes=data.palettes.map(sanitizePalette);check(new Set(palettes.map(p=>p.id)).size===palettes.length,'Duplicate saved palette.');
      return {config:sanitizeConfig(data.config),palettes};
    }catch{return {config:sanitizeConfig(),palettes:[],error:'Saved RGB data could not be read. Reset saved RGB to save changes; the original will be kept for recovery.'};}
  }
  const loaded=load();
  let saved={config:loaded.config,palettes:loaded.palettes},storageError=loaded.error||'',storageBlocked=!!loaded.error,context=null,active=null,lastStop=Promise.resolve(),lastStopSession=null,lastMessage='',startEpoch=0;
  const drafts=new WeakMap();
  function persist(config) {
    saved.config=sanitizeConfig(config);
    if(storageBlocked)return;
    try{localStorage.setItem(KEY,JSON.stringify({version:1,...saved}));storageError='';}
    catch{storageError='Palette changes could not be saved on this device.';}
  }
  function savePalette(name,colors,id) {
    check(!storageBlocked,storageError);
    const palette=sanitizePalette({id:id||'palette-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7),name,colors});
    const index=saved.palettes.findIndex(p=>p.id===palette.id);
    check(index>=0||saved.palettes.length<20,'You can save up to 20 palettes.');
    if(index>=0)saved.palettes[index]=palette;else saved.palettes.push(palette);
    persist(saved.config);return clone(palette);
  }
  function removePalette(id){check(!storageBlocked,storageError);saved.palettes=saved.palettes.filter(p=>p.id!==id);persist(saved.config);}
  function resetSaved() {
    const raw=localStorage.getItem(KEY);
    if(raw!==null)localStorage.setItem(KEY+'.recovery',raw);
    const next={config:sanitizeConfig(),palettes:[]};
    localStorage.setItem(KEY,JSON.stringify({version:1,...next}));
    saved=next;storageBlocked=false;storageError='';
  }
  function sample(config,elapsed) {
    const phase=((Math.max(0,elapsed)/(12000/config.speed))%1);
    if(config.mode==='breathe')return {color:config.color,brightness:Math.round(config.brightness*(0.08+0.92*(0.5+0.5*Math.cos(phase*Math.PI*2))))};
    if(config.mode==='cycle') {
      const t=phase*config.palette.length,index=Math.floor(t),part=t-index,a=rgb(config.palette[index]),b=rgb(config.palette[(index+1)%config.palette.length]);
      return {color:hex(a.map((v,i)=>v+(b[i]-v)*part)),brightness:config.brightness};
    }
    return {color:config.color,brightness:config.brightness};
  }
  const keyboardTools=()=>typeof hardwareTools!=='undefined'?hardwareTools:null;
  const keyboardCapability=()=>keyboardTools()?.lightingSyncCapability?.()||{available:false,animated:false};
  function currentSession(){return context?.hooks.connectedSession?context.hooks.connectedSession():context?.session||null;}
  function say(message,error=false){lastMessage=message;const node=document?.querySelector?.('#mouse-rgb-status');if(node){node.textContent=message;node.classList.toggle('error',error);}}
  function runtime(session,config,hooks) {
    check(session&&session.connected!==false&&!session.closed,'Connect a mouse before applying RGB.');
    const caps=session.capabilities?.lighting;
    validateLighting(caps,{color:config.color,brightness:config.brightness,...(config.zones?{zones:config.zones}:{})});
    if(config.mode!=='solid')check(caps.hostEffects===true&&caps.checkpoint===true&&typeof session.captureLighting==='function'&&typeof session.restoreLighting==='function','Animated RGB is unavailable for this interface.');
    if(config.syncKeyboard){check(caps.checkpoint===true&&typeof session.captureLighting==='function'&&typeof session.restoreLighting==='function','This mouse cannot safely restore its previous lighting after sync.');const keyboard=keyboardCapability();check(keyboard.available&&(config.mode==='solid'||keyboard.animated),'This keyboard does not support the selected temporary RGB sync.');}
    check(typeof hooks?.write==='function','RGB connection is unavailable.');
    return Math.max(250,Number(caps.minFrameIntervalMs)||250);
  }
  function stop({restore=true,cancelStarting=true}={}) {
    if(cancelStarting)startEpoch++;
    const job=active;
    if(!job) {
      const waiting=lastStop,stoppedSession=lastStopSession;
      return waiting.catch(error=>{
        // A previously reported restore failure belongs to its own connection.
        // Still await that cleanup, but do not block a fresh mouse's edits.
        if(currentSession()===stoppedSession)throw error;
        if(lastStop===waiting&&lastStopSession===stoppedSession){lastStop=Promise.resolve();lastStopSession=null;}
      });
    }
    active=null;lastStopSession=job.session;job.cancelled=true;clearTimeout(job.timer);
    const closing=Promise.resolve().then(async()=>{
      await job.pending?.catch(()=>{});
      const failures=[];
      if(restore&&job.checkpoint&&job.session.connected!==false&&!job.session.closed){try{await job.session.restoreLighting(job.checkpoint);}catch(error){failures.push(error.message);}}
      try{await job.keyboard?.stop({restore});}catch(error){failures.push(error.message);}
      if(failures.length)throw Error('RGB stopped, but restoration was incomplete. '+failures.join(' '));
    });
    lastStop=closing.catch(error=>{say(error.message,true);throw error;});lastStop.catch(()=>{});
    return lastStop;
  }
  async function applyProfile(value,{session=currentSession(),hooks=context?.hooks}={}) {
    const config=sanitizeConfig(value),interval=runtime(session,config,hooks),generation=++startEpoch;
    try{await stop({restore:true,cancelStarting:false});}catch(error){if(lastStopSession===session)throw error;}
    check(generation===startEpoch,'RGB start cancelled.');
    check(!hooks.connectedSession||hooks.connectedSession()===session,'Mouse connection changed.');
    const job={session,config,hooks,interval,cancelled:false,timer:null,pending:null,checkpoint:null,keyboard:null,start:Date.now()};
    active=job;
    try {
      if(session.capabilities.lighting.checkpoint&&typeof session.captureLighting==='function'){job.pending=session.captureLighting();job.checkpoint=await job.pending;}
      if(active!==job)throw Error('RGB start cancelled.');
      if(config.syncKeyboard){job.pending=keyboardTools().beginLightingSync({animated:config.mode!=='solid',onStop:()=>{if(active===job)void stop({restore:true}).catch(()=>{});}});job.keyboard=await job.pending;}
      if(active!==job)throw Error('RGB start cancelled.');
      const tick=async()=>{
        if(active!==job||job.cancelled)return;
        check(session.connected!==false&&!session.closed&&(!hooks.connectedSession||hooks.connectedSession()===session),'Mouse connection changed. RGB stopped.');
        const frame=sample(config,Date.now()-job.start),lighting=validateLighting(session.capabilities,{...frame,...(config.zones?{zones:config.zones}:{})});
        job.pending=Promise.resolve().then(()=>{if(active!==job)throw Error('RGB stopped.');return hooks.write({lighting},{quiet:true,expectedSession:session});});
        await job.pending;
        if(active!==job)return;
        if(job.keyboard){job.pending=job.keyboard.write(rgb(frame.color),frame.brightness);await job.pending;}
        if(active!==job)return;
        const preview=document.querySelector?.('#mouse-rgb-editor .mouse-rgb-preview');
        preview?.style?.setProperty('--rgb-preview',frame.color);preview?.style?.setProperty('--rgb-brightness',String(frame.brightness/100));
        say(config.mode==='solid'?(config.syncKeyboard?'Mouse and keyboard colour applied.':'Colour applied.'):'Live '+(config.mode==='breathe'?'Breathe':'Colour cycle')+(config.syncKeyboard?' · keyboard synced':''));
        if(config.mode!=='solid')job.timer=setTimeout(()=>{void tick().catch(async error=>{say(error.message,true);await stop({restore:true}).catch(()=>{});});},Math.max(interval,job.keyboard?.minFrameIntervalMs||0));
        else if(!config.syncKeyboard)active=null;
      };
      await tick();
      drafts.set(session,config);persist(config);
      return snapshot();
    }catch(error){if(active===job)await stop({restore:true}).catch(()=>{});throw error;}
  }
  function snapshot(){return {version:1,config:clone(active?.config||saved.config),running:!!active};}
  async function restore(value) {
    const data=fields(value,['version','config','running'],['version','config','running']);check(data.version===1&&typeof data.running==='boolean','Invalid RGB snapshot.');
    const config=sanitizeConfig(data.config);await stop({restore:true});persist(config);
    if(data.running)return applyProfile(config);
    return snapshot();
  }
  function draft(session) {
    if(!session)return sanitizeConfig(saved.config);
    if(!drafts.has(session)){
      const config=sanitizeConfig(saved.config),light=session.state?.lighting;
      if(HEX.test(light?.color||''))config.color=light.color;
      if(integer(light?.brightness,0,100))config.brightness=light.brightness;
      if(session.capabilities?.lighting?.hostEffects!==true || session.capabilities?.lighting?.checkpoint!==true)config.mode='solid';
      config.zones=null;config.syncKeyboard=false;drafts.set(session,config);
    }
    return drafts.get(session);
  }
  function render(session) {
    const config=draft(session),caps=session?.capabilities?.lighting,enabled=!!(caps?.color&&caps?.brightness),zones=caps?.zones||[];
    const effects=enabled&&caps.hostEffects===true&&caps.checkpoint===true,keyboard=keyboardCapability(),syncAllowed=enabled&&caps.checkpoint===true&&keyboard.available&&(config.mode==='solid'||keyboard.animated);
    const disabled=enabled?'':' disabled',animateDisabled=effects?'':' disabled',selected=value=>config.mode===value?' selected':'';
    const palettes=[...builtins,...saved.palettes],paletteMatch=palettes.find(p=>JSON.stringify(p.colors)===JSON.stringify(config.palette));
    const zoneValue=config.zones?.length===1?String(config.zones[0]):'all';
    const proof=!enabled?'Connect a supported RGB interface.':caps.readback?'Each colour is read back from the mouse.':caps.brightnessReadback?'Brightness is verified; colour is acknowledged by the mouse.':'Colours are sent to the mouse; colour readback is unavailable.';
    return '<section class="mouse-device-section mouse-rgb" id="mouse-rgb-editor"><div class="mouse-rgb-title"><h3>RGB studio</h3><span class="mouse-chip">'+(enabled?(effects?'Live effects':'Static colour'):'Unavailable')+'</span></div>'+
      '<div class="mouse-rgb-preview" style="--rgb-preview:'+esc(config.color)+';--rgb-brightness:'+config.brightness/100+'"><span></span><div><strong>'+esc(config.mode==='solid'?'Solid colour':config.mode==='breathe'?'Breathe':'Colour cycle')+'</strong><small>'+esc(zones.length>1?zones.length+' editable zones':'Device lighting')+'</small></div></div>'+
      '<div class="mouse-hardware-grid"><label>Effect<select id="mouse-rgb-mode"'+disabled+'><option value="solid"'+selected('solid')+'>Solid</option><option value="breathe"'+selected('breathe')+animateDisabled+'>Breathe</option><option value="cycle"'+selected('cycle')+animateDisabled+'>Colour cycle</option></select></label><label>Zone<select id="mouse-rgb-zone"'+(enabled&&zones.length>1?'':' disabled')+'><option value="all"'+(zoneValue==='all'?' selected':'')+'>All zones</option>'+zones.map(zone=>'<option value="'+zone.id+'"'+(zoneValue===String(zone.id)?' selected':'')+'>'+esc(zone.name)+'</option>').join('')+'</select></label><label>Colour<input type="color" id="mouse-rgb-colour" value="'+esc(config.color)+'"'+disabled+'></label><label>Brightness <output id="mouse-rgb-level">'+config.brightness+'%</output><input type="range" id="mouse-rgb-brightness" min="0" max="100" value="'+config.brightness+'"'+disabled+'></label><label class="mouse-rgb-wide">Effect speed <output id="mouse-rgb-speed-value">'+config.speed+' / 5</output><input type="range" id="mouse-rgb-speed" min="1" max="5" value="'+config.speed+'"'+(!effects||config.mode==='solid'?' disabled':'')+'></label></div>'+
      '<div class="mouse-rgb-palette"><label>Palette<select id="mouse-rgb-palette"><option value="custom">Custom colours</option>'+palettes.map(p=>'<option value="'+esc(p.id)+'"'+(paletteMatch?.id===p.id?' selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label><div class="mouse-rgb-swatches">'+config.palette.map(color=>'<button type="button" data-rgb-swatch="'+color+'" aria-label="Use '+color+'" style="--swatch:'+color+'"></button>').join('')+'</div><label>Palette colours<input id="mouse-rgb-colors" maxlength="53" value="'+esc(config.palette.join(' '))+'" placeholder="#70cfff #a879ff #ff739b"></label><div class="mouse-rgb-save"><input id="mouse-rgb-name" maxlength="32" aria-label="Palette name" placeholder="Name your palette"><button type="button" class="btn" id="mouse-rgb-save">Save palette</button><button type="button" class="btn" id="mouse-rgb-delete"'+(saved.palettes.some(p=>p.id===paletteMatch?.id)?'':' disabled')+'>Delete</button></div></div>'+
      '<label class="mouse-rgb-sync"><input type="checkbox" id="mouse-rgb-sync"'+(config.syncKeyboard?' checked':'')+(syncAllowed?'':' disabled')+'> Sync connected keyboard</label><p class="mouse-fine">'+proof+(effects?' Effects pause and restore lighting when this page is hidden.':enabled?' Animated effects are unavailable for this interface.':'')+(enabled&&caps.checkpoint!==true?' Keyboard sync is unavailable for this mouse interface.':!keyboard.available?' Keyboard sync needs a connected LampArray or Wooting RGB interface.':!keyboard.animated?' This keyboard supports solid-colour sync.':'')+'</p>'+
      '<div class="mouse-rgb-actions">'+(storageBlocked?'<button type="button" class="btn" id="mouse-rgb-reset-saved">Reset saved RGB</button>':'')+'<button type="button" class="btn primary" id="mouse-rgb-apply"'+disabled+'>'+(config.mode==='solid'?'Apply colour':'Start effect')+'</button><button type="button" class="btn" id="mouse-rgb-stop"'+(active?'':' disabled')+'>Stop and restore</button></div><p id="mouse-rgb-status" class="mouse-fine" role="status" aria-live="polite">'+esc(storageError||lastMessage)+'</p></section>';
  }
  function mount(session,on,hooks) {
    context={session,hooks};const root=document.querySelector('#mouse-rgb-editor');if(!root)return;
    const node=id=>root.querySelector('#mouse-rgb-'+id),config=draft(session);
    const report=error=>say(error.message,true);
    const refresh=()=>hooks.refresh?.();
    async function update(patch,apply=false){try{if(apply)await window.DesktopWorkspace?.beforeManualMouseEdit?.();await stop({restore:true});const next=sanitizeConfig({...config,...patch});Object.assign(config,next);if(session)drafts.set(session,config);persist(config);if(apply&&session)await applyProfile(config,{session,hooks});refresh();}catch(error){report(error);}}
    on(node('mode'),'change',event=>void update({mode:event.target.value}));
    on(node('zone'),'change',event=>void update({zones:event.target.value==='all'?null:[Number(event.target.value)]}));
    on(node('colour'),'change',event=>void update({color:event.target.value,mode:'solid'},true));
    on(node('brightness'),'input',event=>{node('level').textContent=event.target.value+'%';});
    on(node('brightness'),'change',event=>void update({brightness:Number(event.target.value)},true));
    on(node('speed'),'input',event=>{node('speed-value').textContent=event.target.value+' / 5';});
    on(node('speed'),'change',event=>void update({speed:Number(event.target.value)},!!active));
    on(node('sync'),'change',event=>void update({syncKeyboard:event.target.checked}));
    on(node('palette'),'change',event=>{const palette=[...builtins,...saved.palettes].find(p=>p.id===event.target.value);if(palette)void update({palette:palette.colors.slice(),color:palette.colors[0]});});
    on(node('colors'),'change',event=>{try{const colors=event.target.value.trim().split(/[\s,]+/);void update({palette:colors});}catch(error){report(error);}});
    on(node('save'),'click',()=>{try{savePalette(node('name').value,config.palette);say(storageError||'Palette saved on this device.');refresh();}catch(error){report(error);}});
    on(node('delete'),'click',()=>{try{removePalette(node('palette').value);refresh();}catch(error){report(error);}});
    on(node('reset-saved'),'click',()=>{try{resetSaved();say('Saved RGB reset. Original data was kept for recovery.');refresh();}catch(error){report(error);}});
    for(const swatch of root.querySelectorAll('[data-rgb-swatch]'))on(swatch,'click',()=>void update({color:swatch.dataset.rgbSwatch,mode:'solid'},true));
    on(node('apply'),'click',()=>{void Promise.resolve().then(()=>window.DesktopWorkspace?.beforeManualMouseEdit?.()).then(()=>applyProfile(config,{session,hooks})).then(refresh).catch(report);});
    on(node('stop'),'click',()=>{void stop({restore:true}).then(()=>{say('Previous lighting restored.');refresh();}).catch(report);});
  }
  window.addEventListener?.('pagehide',()=>{void stop({restore:true}).catch(()=>{});});
  document?.addEventListener?.('visibilitychange',()=>{if(document.hidden)void stop({restore:true}).then(()=>say('RGB effect paused. Start it again when ready.')).catch(()=>{});});
  window.MouseRGB=Object.freeze({render,mount,validateLighting,sanitizeConfig,sample,savePalette,removePalette,resetSaved,
    get palettes(){return clone([...builtins,...saved.palettes]);},snapshot,restore,applyProfile,stop,get running(){return !!active;}});
})();
