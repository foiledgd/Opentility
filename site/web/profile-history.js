// Local, bounded profile versions. Never stores account proofs, preferences,
// USB identifiers or live device drafts. Recovery creates an unselected copy.
(function(root) {
  'use strict';
  const storageKey='opentility.profile-history.v1', maxEntries=80, maxBytes=1500000;
  const schemas={keyboard:'keyboard-settings-v1',mouse:'mouse-profile-v1'};
  let loaded=false, blocked=false, error='', entries=[], scope='all', selectedId='', editedHere=new Set();
  const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
  const copy=value=>JSON.parse(JSON.stringify(value));
  const bytes=value=>new TextEncoder().encode(value).byteLength;
  const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(value);
  const fail=message=>{throw Error(message);};
  const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const stable=value=>JSON.stringify(value,(_key,item)=>plain(item)?Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
  function exact(value,allowed) {
    if(!plain(value)||Object.keys(value).some(key=>!allowed.includes(key)))fail('Profile history contains unsupported data.');
  }
  function cleanKeyboard(value,strict=false) {
    if(!plain(value)||!validId(value.id)||value.id==='device'||!/^[a-z0-9-]{1,50}$/.test(value.id))fail('Invalid saved keyboard profile.');
    if(strict)exact(value,['id','name','patch','focus','gdKey']);
    const clean=safeProfile({id:value.id,name:value.name,patch:value.patch,focus:value.focus,...(value.gdKey===undefined?{}:{gdKey:value.gdKey})},true);
    // Build afresh: shared-remap links and unknown fields never enter history.
    return {id:clean.id,name:clean.name,patch:clean.patch,focus:clean.focus,...(clean.gdKey===undefined?{}:{gdKey:clean.gdKey})};
  }
  function cleanProfile(kind,value,strict=false) {
    if(kind==='keyboard')return cleanKeyboard(value,strict);
    if(kind==='mouse'&&root.MouseCore)return root.MouseCore.sanitizeProfile(value);
    fail('This profile type is unavailable.');
  }
  function signature(kind,data) {
    if(kind==='keyboard')return stable({name:data.name,patch:data.patch,gdKey:data.gdKey});
    const {id,...settings}=data;return stable(settings);
  }
  function checkedRecord(value) {
    exact(value,['id','scope','schema','profileId','time','kind','data']);
    if(!validId(value.id)||!Object.hasOwn(schemas,value.scope)||value.schema!==schemas[value.scope]||
       !validId(value.profileId)||!Number.isSafeInteger(value.time)||value.time<0||value.time>8640000000000000||
       !['baseline','change','checkpoint','recovered'].includes(value.kind))fail('Profile history contains an invalid version.');
    const data=cleanProfile(value.scope,value.data,true);
    if(data.id!==value.profileId)fail('Profile history does not match its profile.');
    return {id:value.id,scope:value.scope,schema:value.schema,profileId:data.id,time:value.time,kind:value.kind,data};
  }
  function read() {
    const raw=root.localStorage.getItem(storageKey);
    if(raw===null)return [];
    if(bytes(raw)>maxBytes)fail('Saved profile history exceeds its storage limit.');
    const value=JSON.parse(raw);exact(value,['version','entries']);
    if(value.version!==1||!Array.isArray(value.entries)||value.entries.length>maxEntries)fail('Saved profile history is not supported.');
    const rows=value.entries.map(checkedRecord);
    if(new Set(rows.map(row=>row.id)).size!==rows.length)fail('Saved profile history has duplicate versions.');
    return rows;
  }
  function load(force=false) {
    if(loaded&&!force)return !blocked;
    loaded=true;
    try{entries=read();blocked=false;error='';return true;}
    catch{blocked=true;error='Profile history could not be read. Its saved data was kept unchanged. Export your current settings to keep a copy.';return false;}
  }
  function pack(rows) {
    const keep=rows.slice(0,maxEntries);
    let encoded=JSON.stringify({version:1,entries:keep});
    while(keep.length>1&&bytes(encoded)>maxBytes){keep.pop();encoded=JSON.stringify({version:1,entries:keep});}
    if(bytes(encoded)>maxBytes)fail('This profile is too large for local history. Export it to keep a copy.');
    return {rows:keep,encoded};
  }
  function append(rows,kind,data,reason='change',force=false) {
    const previous=rows.find(row=>row.scope===kind&&row.profileId===data.id);
    if(!force&&previous&&signature(kind,previous.data)===signature(kind,data))return rows;
    const result=rows.slice();
    const time=Date.now();
    // Preserve the baseline, then group a continuous slider/colour edit.
    if(!force&&previous?.kind==='change'&&editedHere.has(previous.id)&&time>=previous.time&&time-previous.time<1000)
      result.splice(result.indexOf(previous),1);
    const id=root.crypto.randomUUID();editedHere.add(id);
    result.unshift({id,scope:kind,schema:schemas[kind],profileId:data.id,time,
      kind:previous||reason!=='change'?reason:'baseline',data:copy(data)});
    return result;
  }
  function observe(kind,input) {
    // Merge the newest durable versions, including another app window's edits.
    if(!load(true)||blocked)return false;
    try {
      const data=kind==='keyboard'?input.map(row=>cleanKeyboard(row)):root.MouseCore.sanitizeState(input).profiles;
      if(data.length>(kind==='keyboard'?150:40)||new Set(data.map(row=>row.id)).size!==data.length)fail('Too many or duplicate profiles for history.');
      let next=entries;
      for(const row of data)next=append(next,kind,row);
      if(next===entries)return true;
      const packed=pack(next);root.localStorage.setItem(storageKey,packed.encoded);entries=packed.rows;error='';return true;
    } catch {error='Profile history could not be saved. Your profile changes are still saved; export a copy to keep them.';return false;}
    finally {editedHere=new Set(entries.filter(row=>editedHere.has(row.id)).map(row=>row.id));}
  }
  const observeKeyboard=rows=>observe('keyboard',rows);
  const observeMouse=workspace=>observe('mouse',workspace);
  function captureCurrent() {
    if(typeof profiles!=='undefined')observeKeyboard(profiles);
    try {
      if(root.MouseCore&&root.localStorage.getItem(root.MouseCore.storageKey)!==null){const value=root.MouseCore.load();if(root.MouseCore.storageStatus().ok)observeMouse(value);}
    } catch {error='Mouse history could not be checked. Your saved data was kept unchanged.';}
  }
  function liveProfile(record) {
    if(record.scope==='keyboard')return typeof profiles==='undefined'?null:profiles.find(row=>row.id===record.profileId)||null;
    const workspace=root.MouseCore.load();
    if(!root.MouseCore.storageStatus().ok)fail('Saved mouse profiles could not be read.');
    return workspace.profiles.find(row=>row.id===record.profileId)||null;
  }
  function differences(kind,current,saved) {
    if(!current)return ['Profile is no longer in your local list'];
    const a=cleanProfile(kind,current),b=cleanProfile(kind,saved), out=[];
    const add=(label,x,y)=>{if(stable(x)!==stable(y))out.push(label);};
    add('Name',a.name,b.name);
    if(kind==='keyboard') {
      const keyIds=new Set([...Object.keys(a.patch.keys),...Object.keys(b.patch.keys)]);
      const changed=[...keyIds].filter(id=>stable(a.patch.keys[id])!==stable(b.patch.keys[id])).length;
      if(changed)out.push(changed+' key'+(changed===1?'':'s'));
      for(const [field,label] of [['light','Lighting effect'],['colors','Per-key colours'],['rate','Polling rate'],['advanced','Advanced keys'],['macros','Macros'],['companion','Software bindings'],['options','Performance options']])add(label,a.patch[field],b.patch[field]);
    } else {
      for(const [field,label] of [['brand','Brand'],['model','Model'],['shape','Shape'],['accent','Preview colour'],['buttons','Button labels'],['mappings','Button actions'],['dpi','Reference DPI'],['dpiStages','DPI stages'],['dpiStage','Selected DPI stage'],['polling','Polling preference'],['sensitivity','Sensitivity'],['yaw','Yaw'],['labThresholdMs','Test threshold']])add(label,a[field],b[field]);
    }
    return out.length?out:['Matches current profile settings'];
  }
  function guard() {
    if((typeof busy!=='undefined'&&busy)||(typeof slotChanging!=='undefined'&&slotChanging)||
       (typeof syncing==='function'&&syncing())||(typeof failedSync!=='undefined'&&failedSync)||
       (typeof macSession!=='undefined'&&macSession)||(typeof mapTrial!=='undefined'&&mapTrial))
      fail('Finish or resolve the current keyboard edit before restoring a profile.');
    if((typeof padSession!=='undefined'&&(padSession.active||padSession.starting||padSession.listen>=0))||
       (typeof windowsRemap!=='undefined'&&windowsRemap.running())||
       (typeof mouseWindows!=='undefined'&&mouseWindows.running())||
       (typeof mouseWorkspace!=='undefined'&&mouseWorkspace.state?.().busy))
      fail('Stop active output and finish mouse changes before restoring a profile.');
    root.DesktopWorkspace?.beforeHistoryRestore?.();
  }
  function uniqueName(name,rows,max) {
    const names=new Set(rows.map(row=>row.name.toLowerCase()));
    for(let n=1;n<1000;n++) {
      const suffix=n===1?' (restored)':' (restored '+n+')',candidate=name.slice(0,max-suffix.length)+suffix;
      if(!names.has(candidate.toLowerCase()))return candidate;
    }
    fail('Could not name the recovered profile.');
  }
  function transaction(writes) {
    const prior=writes.map(([key])=>root.localStorage.getItem(key));let count=0;
    try{for(const [key,value] of writes){root.localStorage.setItem(key,value);count++;}}
    catch {
      let failed=false;
      for(let i=count-1;i>=0;i--)try{if(prior[i]===null)root.localStorage.removeItem(writes[i][0]);else root.localStorage.setItem(writes[i][0],prior[i]);}catch{failed=true;}
      if(failed)fail('Storage recovery failed. Check your profiles and export current settings before continuing.');
      fail('The restored copy could not be saved. Your previous profiles were kept.');
    }
  }
  function restoreCopy(id) {
    guard();if(!load(true))fail(error);
    const record=entries.find(row=>row.id===id);if(!record)fail('This history version is no longer available.');
    const target=checkedRecord(record), old=liveProfile(target);
    let nextHistory=entries, restored, next, key, encoded;
    if(old)nextHistory=append(nextHistory,target.scope,cleanProfile(target.scope,old),'checkpoint',true);
    if(target.scope==='keyboard') {
      const saved=root.localStorage.getItem(storeName);
      if(saved!==null) {
        if(bytes(saved)>3500000)fail('Saved keyboard profiles are too large to verify.');
        let local;try{local=JSON.parse(saved);}catch{fail('Saved keyboard profiles could not be read.');}
        if(!plain(local)||!Array.isArray(local.profiles)||!local.profiles.length||local.profiles.length>150||
           stable(storedProfiles(local.profiles))!==stable(profiles))
          fail('Keyboard profiles changed in another window. Reload before restoring.');
      }
      if(profiles.length>=150)fail('Remove a local keyboard profile before restoring another.');
      restored=safeProfile({...target.data,name:uniqueName(target.data.name,profiles,38)},false);
      next=[...profiles,restored];key=storeName;
      encoded=JSON.stringify({profiles:next,shared:sharedRemap,current:current==='device'?profiles[0].id:current,prefs});
    } else {
      const workspace=root.MouseCore.load();if(!root.MouseCore.storageStatus().ok)fail('Saved mouse profiles could not be read.');
      if(workspace.profiles.length>=40)fail('Remove a local mouse profile before restoring another.');
      restored=root.MouseCore.sanitizeProfile({...target.data,id:root.MouseCore.defaultProfile().id,name:uniqueName(target.data.name,workspace.profiles,60)});
      next=root.MouseCore.sanitizeState({...workspace,profiles:[...workspace.profiles,restored]});key=root.MouseCore.storageKey;
      encoded=JSON.stringify(next);if(bytes(encoded)>100*1024)fail('Restoring would exceed the mouse profile storage limit.');
    }
    nextHistory=append(nextHistory,target.scope,restored,'recovered',true);
    const packed=pack(nextHistory);
    // Both records commit before in-memory selection/UI state can change.
    transaction([[storageKey,packed.encoded],[key,encoded]]);
    entries=packed.rows;editedHere=new Set(entries.filter(row=>editedHere.has(row.id)).map(row=>row.id));error='';
    if(target.scope==='keyboard'){profiles=next;storageOK=true;}
    else if(typeof mouseWorkspace!=='undefined')mouseWorkspace.reload?.();
    return {scope:target.scope,id:restored.id,name:restored.name};
  }
  function list() {load();return entries.map(row=>({id:row.id,scope:row.scope,profileId:row.profileId,time:row.time,kind:row.kind,name:row.data.name}));}
  function inspect(id) {
    if(!load(true))fail(error);
    const record=entries.find(row=>row.id===id);if(!record)fail('This history version is no longer available.');
    return {...list().find(row=>row.id===id),differences:differences(record.scope,liveProfile(record),record.data)};
  }
  function card() {
    const state=status();
    return '<article class="profile-history-card"><h2>Profile history</h2><p>Recover earlier keyboard and mouse settings.</p><div class="buttons">'+btn('profile-history','Browse history','history')+'</div><small>'+state.count+' saved versions · this device</small>'+(state.error?'<p class="profile-history-error" role="status">'+escape(state.error)+'</p>':'')+'</article>';
  }
  function open() {
    captureCurrent();load();
    const rows=entries.filter(row=>scope==='all'||row.scope===scope);
    if(!rows.some(row=>row.id===selectedId))selectedId=rows[0]?.id||'';
    const chosen=rows.find(row=>row.id===selectedId);
    let details='';
    if(chosen) {
      let diff;try{diff=differences(chosen.scope,liveProfile(chosen),chosen.data);}catch{diff=['Current profile could not be read'];}
      details='<section class="profile-history-detail"><h3>'+escape(chosen.data.name)+'</h3><p>'+escape(new Date(chosen.time).toLocaleString())+'</p><strong>Compared with current settings</strong><ul>'+diff.map(line=>'<li>'+escape(line)+'</li>').join('')+'</ul><p>Restore an unselected copy. Connected devices keep their current settings.</p><button class="btn primary" data-history-restore="'+escape(chosen.id)+'">Restore copy</button></section>';
    }
    modal('Profile history','<div class="profile-history"><div class="profile-history-toolbar"><label>Show<select id="profile-history-scope">'+[['all','All profiles'],['keyboard','Keyboard'],['mouse','Mouse']].map(([value,label])=>'<option value="'+value+'"'+(scope===value?' selected':'')+'>'+label+'</option>').join('')+'</select></label><span>Up to '+maxEntries+' recent versions</span></div>'+(error?'<p class="profile-history-error" role="status">'+escape(error)+'</p>':'')+'<div class="profile-history-grid"><div class="profile-history-list" role="group" aria-label="Saved profile versions">'+(rows.map(row=>'<button data-history-id="'+escape(row.id)+'" aria-pressed="'+(row.id===selectedId)+'"><span><strong>'+escape(row.data.name)+'</strong><small>'+ (row.scope==='mouse'?'Mouse':'Keyboard')+' · '+escape(new Date(row.time).toLocaleString())+'</small></span></button>').join('')||'<p>No saved versions yet. Changes to local profiles appear here.</p>')+'</div>'+details+'</div></div>');
    document.querySelector('#profile-history-scope')?.addEventListener('change',event=>{scope=event.target.value;open();});
  }
  function review(id) {
    let info;try{guard();info=inspect(id);}catch(err){return explain('Could not restore profile',err.message);}
    modal('Restore a profile copy','<p>Recover <strong>'+escape(info.name)+'</strong> from '+escape(new Date(info.time).toLocaleString())+'?</p><p>Your current profile stays selected. Choose the recovered copy from Profiles when you want to use it.</p>','Restore copy',()=>{
      try{const result=restoreCopy(id);dlg.close();render();toast('Profile copy restored',result.name+' is ready in '+(result.scope==='mouse'?'Mouse → Profiles':'My Profiles')+'.');}
      catch(err){explain('Could not restore profile',err.message);}
    });
  }
  function status(){load();return {count:entries.length,error,ok:!blocked&&!error};}
  document.addEventListener('click',event=>{
    const node=event.target.closest?.('[data-history-id],[data-history-restore]');if(!node)return;
    if(node.dataset.historyId){selectedId=node.dataset.historyId;open();}
    else if(node.dataset.historyRestore)review(node.dataset.historyRestore);
  });
  action['profile-history']=open;
  root.ProfileHistory=Object.freeze({storageKey,observeKeyboard,observeMouse,open,card,status,list,inspect,restoreCopy,flush:captureCurrent});
})(window);
