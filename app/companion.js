// Windows only. Only send fixed action codes to the authenticated app loopback.
// Never start from a saved state. Require review again after any binding change.
const windowsRemap = (() => {
  const messages = {
    invalid:'Check your target keys. F12, recursive remaps and duplicate outputs that trigger another source are unavailable.',
    conflict:'One of the keys is already registered in Windows. Change the binding or close the conflicting app.',
    blocked:'Open the desktop app again to enable the local action service.',
    expired:'Opentility lost contact with the local action service.',
    f12:'Emergency stop pressed.'
  };
  let token=0, armed=null, pendingReview=null, heartbeat=null, pendingPing=false, chain=Promise.resolve();
  const obsReady=()=>typeof opOBS!=='undefined' && opOBS.connected();
  const obsCode=v=>v.type==='integration' && obsReady() && opOBS.code(v.name);
  function encode(v) {
    if (v.type==='text') return 't,'+v.text.split('').map(ch=>ch.charCodeAt(0).toString(16).padStart(4,'0')).join('');
    if (v.type==='move') return (v.variable?'v':'m')+','+v.x+','+v.y;
    if (v.type==='scroll') return 's,'+v.x+','+v.y;
    if (obsCode(v)) return 'o,'+obsCode(v);
    if (v.type==='integration') v=v.combo;
    if (v[0]===1) return 'b,'+(v[2]-239);
    if (v[0]===3 && ![111,112].includes(v[2])) return 'c,'+(v[2]+v[3]*256);
    if (v[0]!==0 || v[2]===69 || !v[2]) throw Error('This action needs compatible keyboard firmware or a different output key.');
    const mask = h => !h?0:1<<(h%4);
    return 'k,'+(mask(v[1])|mask(v[3]))+','+v[2];
  }
  function send(command) {
    const task=chain.then(async()=>{
      const response=await fetch('/actions',{method:'POST',credentials:'omit',cache:'no-store',
        headers:{'X-Attackting':window.ATTACKTING_SESSION,'X-Actions':command},signal:AbortSignal.timeout(2800)});
      const status=await response.json();
      if (!response.ok || !status.ok || (!status.active && command!=='stop')) throw Error(messages[status.status] || 'Windows actions stopped.');
    });
    chain=task.catch(()=>{});
    return task;
  }
  function stop() {
    ++token;pendingReview=null;if (!armed) return;
    armed=null; clearInterval(heartbeat);
    if(typeof opOBS!=='undefined') opOBS.arm(false);
    send('stop').catch(()=>{});
  }
  function error(err,id) {
    if (token!==id) return;
    stop(); render(); toast('Windows actions stopped',err.message);
  }
  function ping() {
    if (!armed?.active || pendingPing) return;
    const id=token; pendingPing=true;
    send('ping').catch(err=>error(err,id)).finally(()=>{pendingPing=false;});
  }
  function validate(rows) {
    const record=armed||pendingReview;if(record&&(record.profile!==active()||record.session!==syncSession||!eq(rows,record.rows)||record.keyboard!==prefs.keyboard||record.obs!==obsReady()))stop();
  }
  function review(rows) {
    if (!rows.length || armed || !desktopPad()) return;
    if (rows.length>24) return explain('Too many actions','Choose at most 24 active Windows bindings per profile.');
    let command='start';
    const display=[];
    try {
      for (const [key,v] of rows) {
        const n=+key;
        if (!desktopSource(n))
          throw Error(sourceName(n)+' is reserved. Use an ordinary letter, digit, arrow or function key other than F12.');
        command+=';'+key+','+encode(v);
        display.push('<dt>'+esc(sourceName(n))+'</dt><dd>'+esc(remapName(v))+
          (v.type==='integration' ? ' · '+(obsCode(v)?'OBS WebSocket':esc(chordName(v.combo))) : '')+'</dd>');
      }
    } catch(e){ return explain('Change a binding',e.message); }
    const record={profile:active(),rows:clone(rows),session:syncSession,keyboard:prefs.keyboard,obs:obsReady(),active:false},id=++token;pendingReview=record;
    modal('Start Windows actions?', '<p>These keys will replace ordinary key presses across all keyboards while Opentility is running. Review every output. App shortcuts go to Windows and can affect the foreground app.</p><dl>'+
      display.join('')+'</dl><p>Press F12 to stop. Changing a binding or profile stops output.</p>','Start actions',async()=>{
        const current=()=>token===id&&!armed&&!mapTrial&&active()===record.profile&&record.session===syncSession&&record.keyboard===prefs.keyboard&&record.obs===obsReady()&&eq(rows,record.rows);
        if(!current())return;
        try {
          await window.DesktopWorkspace?.resumeManualOutput();if(!current())return;
          armed=record;pendingReview=null;
          await send(command); if (token!==id) return;
          armed.active=true;
          if (typeof opOBS!=='undefined') opOBS.arm(record.obs);
          heartbeat=setInterval(ping,1500);
          render();
        } catch(e) { error(e,id); }
      });
  }
  window.addEventListener('attackting-pulse',ping);
  window.addEventListener('pagehide',stop);
  window.addEventListener('keydown',event=>{if(event.code==='F12')stop();});
  window.addEventListener('op-obs-change',()=>{stop(); if(view==='remap'&&!dlg.open) render();});
  return {validate,review,stop,running:()=>!!armed,encode};
})();
