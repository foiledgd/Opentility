// Desktop-only mouse actions. No persistent background service, automatic
// start, raw input logging or executable commands. The native lease is final.
const mouseWindows = (() => {
  const messages = {
    invalid:'Check the button assignments. Left/right clicks, duplicate output keys and F12 cannot be remapped.',
    blocked:'Windows could not start mouse actions. Reopen the desktop app and try again.',
    conflict:'Release the mouse buttons and stop keyboard Windows actions before starting.',
    expired:'Mouse actions stopped because the app lost contact with Windows.',
    f12:'F12 stopped mouse actions.',
    hold:'Mouse actions stopped after a key was held for six seconds.',
    off:'Mouse actions stopped.'
  };
  const buttonNames={1:'Middle button',3:'Back button',4:'Forward button'};
  const mediaNames={205:'Play / pause',233:'Volume up',234:'Volume down',226:'Mute',181:'Next track',182:'Previous track',183:'Stop media'};
  let revision=0,armed=null,heartbeat=null,pending=false,chain=Promise.resolve();
  const available=()=>!!window.ATTACKTING_SESSION && location.origin==='http://127.0.0.1:56868';
  const sanitize=rows=>window.MouseCore.sanitizeMappings(rows);
  const fingerprint=rows=>JSON.stringify(sanitize(rows));
  function encode(rows) {
    const clean=sanitize(rows),entries=Object.entries(clean);
    if(!entries.length)throw Error('Choose at least one middle or side button action.');
    const outputs=new Set();
    return 'start'+entries.map(([id,value])=>{
      // The native parser independently rejects target collisions.
      const output=value.type+':'+value.code;
      if(outputs.has(output))throw Error('Choose a different output for each mouse button.');
      outputs.add(output);
      return ';'+id+','+(value.type==='key'?'k,'+value.modifiers+','+value.code:'c,'+value.code);
    }).join('');
  }
  function send(command) {
    const task=chain.then(async()=>{
      const response=await fetch('/mouse-actions',{method:'POST',credentials:'omit',cache:'no-store',
        headers:{'X-Attackting':window.ATTACKTING_SESSION,'X-Mouse-Actions':command},
        signal:AbortSignal.timeout(2500)});
      const value=await response.json();
      if(!response.ok || !value.ok || (command!=='stop'&&!value.active))
        throw Error(messages[value.status]||'Mouse actions stopped.');
      return value;
    });
    chain=task.catch(()=>{});return task;
  }
  function stop() {
    ++revision;
    if(!armed)return;
    armed=null;clearInterval(heartbeat);heartbeat=null;
    void send('stop').catch(()=>{});
  }
  function failed(error,id) {
    if(id!==revision)return;
    stop();
    if(view==='mouse')render();
    toast('Mouse actions stopped',error.message);
  }
  function ping() {
    if(!armed?.active || pending)return;
    const id=revision;pending=true;
    void send('ping').catch(error=>failed(error,id)).finally(()=>{pending=false;});
  }
  function validate(rows) {
    if(!armed)return;
    try{if(armed.fingerprint!==fingerprint(rows) ||
      (typeof mouseWorkspace!=='undefined' && armed.profileId!==mouseWorkspace.profile().id))stop();}catch{stop();}
  }
  function label(value) {
    if(value.type==='media')return mediaNames[value.code];
    const names=['Ctrl','Shift','Alt'].filter((_,i)=>value.modifiers&(1<<i));
    names.push(typeof sourceName==='function'?sourceName(value.code):'Key '+value.code);
    return names.join(' + ')+(value.modifiers?' · tap':' · hold');
  }
  function review(rows) {
    if(!available() || armed)return;
    let command,copy,mark,profileId;
    try{copy=sanitize(rows);command=encode(copy);mark=fingerprint(copy);}catch(error){return explain('Change a button action',error.message);}
    profileId=typeof mouseWorkspace!=='undefined'?mouseWorkspace.profile().id:null;
    const id=++revision;
    const list=Object.entries(copy).map(([button,value])=>'<dt>'+esc(buttonNames[button])+'</dt><dd>'+esc(label(value))+'</dd>').join('');
    modal('Start mouse actions?',
      '<p>These buttons will send keys to the foreground Windows app on every connected mouse. Left and right clicks stay unchanged.</p>'+
      '<dl>'+list+'</dl><p>Press F12 to stop. Single keys follow the button for up to six seconds; shortcuts and media send one tap.</p>',
      'Start actions',async()=>{
        if(id!==revision || armed || view!=='mouse' || !available())return;
        if(typeof mouseWorkspace!=='undefined') {
          try {
            const current=mouseWorkspace.profile();
            if(current.id!==profileId || fingerprint(current.mappings)!==mark)
              return explain('Review the current profile','The mouse profile changed. Review its current assignments before starting.');
          }catch{return;}
        }
        if(typeof windowsRemap!=='undefined' && windowsRemap.running())
          return explain('Stop keyboard actions first','Stop Windows keyboard actions before starting mouse actions.');
        armed={active:false,fingerprint:mark,profileId};
        try {
          await send(command);
          if(id!==revision)return;
          armed.active=true;heartbeat=setInterval(ping,1500);
          render();
        }catch(error){failed(error,id);}
      });
  }
  window.addEventListener('attackting-pulse',ping);
  window.addEventListener('pagehide',stop);
  window.addEventListener('keydown',event=>{if(event.code==='F12')stop();});
  return Object.freeze({available,review,stop,validate,running:()=>!!armed,encode});
})();
