// Mouse tools keep local profiles separate from hardware state. Selecting a
// brand never grants a protocol capability or writes to a device.
const mouseWorkspace = (() => {
  let workspace, tab = 'tester', picked = 0, search = '', session = null, device = null;
  let connectEpoch = 0, connectAbort = null, recording = null;
  let connecting = false, writing = false, status = '', statusError = false, cleanup = null, clearScroll = null, tracker;
  let storageError = '', lampColor = '#70cfff', lampBrightness = 70;
  const tabs = [['tester','test','Tester'],['customize','edit','Customize'],['profiles','profiles','Profiles'],['compatibility','usb','Compatibility']];
  const buttonNames = ['Left click','Middle click','Right click','Back','Forward'];
  const bindings = [
    ['none','Default',null],['copy','Copy',{type:'key',code:6,modifiers:1}],['paste','Paste',{type:'key',code:25,modifiers:1}],
    ['cut','Cut',{type:'key',code:27,modifiers:1}],['undo','Undo',{type:'key',code:29,modifiers:1}],
    ['escape','Escape',{type:'key',code:41,modifiers:0}],['space','Space',{type:'key',code:44,modifiers:0}],
    ['play','Play / pause',{type:'media',code:205}],['mute','Mute',{type:'media',code:226}],
    ['volumeup','Volume up',{type:'media',code:233}],['volumedown','Volume down',{type:'media',code:234}],
    ['next','Next track',{type:'media',code:181}],['previous','Previous track',{type:'media',code:182}],
  ];
  const C = () => window.MouseCore;
  const transport = () => window.MouseHardware || window.MouseHID;
  const native = () => typeof mouseWindows !== 'undefined' ? mouseWindows : null;
  function init() {
    if (workspace) return;
    try { workspace = C().load(); storageError=C().storageStatus().error || ''; } catch(error) { const profile=C().defaultProfile();workspace={version:1,activeId:profile.id,profiles:[profile]};storageError=error.message; }
    tracker = C().createTracker();
  }
  function profile() { init(); return workspace.profiles.find(p=>p.id===workspace.activeId) || workspace.profiles[0]; }
  function commit(next, message='') {
    try { workspace=C().save(next);storageError='';if(message)say(message);return true; }
    catch(error) {storageError=error.message; say(error.message,true);return false;}
  }
  function edit(patch) {
    try { const next=C().sanitizeProfile({...profile(),...patch});return commit({...workspace,profiles:workspace.profiles.map(p=>p.id===workspace.activeId?next:p)}); }
    catch(error) {say(error.message,true);return false;}
  }
  function say(text,error=false) { status=text;statusError=error; const box=$('#mouse-status');if(box){box.textContent=text;box.hidden=!text;box.classList.toggle('error',error);} }
  function refresh() { if (view==='mouse') render(); }
  function label(id) { return profile().buttons.find(b=>b.id===id)?.label || buttonNames[id]; }
  function sidebar() {
    const p=profile();
    return '<div class="sidehead"><strong class="wordmark">'+appWordmark()+'</strong>'+ib('collapse','collapse','Collapse menu')+'</div>'+
      '<div class="mouse-side-device"><span class="mini generic">'+icon('mouse',28)+'</span><span><small>'+(session?(session.receiver?'Connected via LIGHTSPEED':'Connected mouse'):'Local mouse profile')+'</small><strong>'+esc(session?.name || p.model || p.name)+'</strong></span></div>'+
      '<div class="group">Mouse tools</div>'+tabs.map(([id,ico,name])=>'<button class="menu '+(id===tab?'active':'')+'" data-mouse-tab="'+id+'">'+icon(ico,17)+name+'</button>').join('')+
      '<div class="mouse-side-note">'+(session?'Controls follow the connected device’s reported features.':'Test any mouse. Connect USB to check hardware settings.')+'</div>'+(typeof browserBadge==='function'?browserBadge():typeof updates!=='undefined'?updates.badge():'');
  }
  function top() {
    const p=profile();
    return '<div class="mouse-top"><span class="avatar">'+icon('mouse',25)+'</span><span><strong>'+esc(session?.name || p.name)+'</strong><small>'+(session?(session.receiver?'LIGHTSPEED · slot '+session.receiver.slot:'USB connected'):'Mouse workspace')+'</small></span></div><div id="toolbar">'+
      (session ? btn('mouse-disconnect','Disconnect','usb','',writing) : btn('mouse-connect',connecting?'Checking mouse…':'Connect Mouse','usb','primary',connecting))+'</div>';
  }
  function drawing(interactive=false) {
    const p=profile(), shapes={
      symmetric:{body:'M120 20C77 20 51 44 47 87L40 211C37 261 69 298 120 300C171 298 203 261 200 211L193 87C189 44 163 20 120 20Z',left:'M115 28C78 29 59 48 55 88L52 133H115Z',right:'M125 28C162 29 181 48 185 88L188 133H125Z',side:43},
      ergonomic:{body:'M119 20C77 20 53 45 49 89C46 127 54 151 48 183L39 224C36 266 70 298 124 300C181 301 210 268 204 219L192 88C188 44 160 20 119 20Z',left:'M114 28C79 29 61 49 57 90C55 106 56 120 57 133H114Z',right:'M124 28C160 29 180 49 184 89L188 133H124Z',side:47},
      compact:{body:'M120 36C78 36 54 57 51 96L47 205C45 246 73 275 120 277C167 275 195 246 193 205L189 96C186 57 162 36 120 36Z',left:'M115 44C80 45 62 62 59 97L58 133H115Z',right:'M125 44C160 45 178 62 181 97L182 133H125Z',side:48}
    }, shape=shapes[p.shape]||shapes.symmetric;
    const part=(id,cls,content)=>'<g data-mouse-part="'+id+'" class="mouse-button '+cls+(interactive&&picked===id?' selected':'')+'"'+(interactive?' role="button" tabindex="0" aria-label="'+esc(label(id))+'" aria-pressed="'+(picked===id)+'"':'')+'><title>'+esc(label(id))+'</title>'+content+'</g>';
    return '<div class="mouse-art shape-'+esc(p.shape)+'" style="--mouse-accent:'+esc(p.accent)+'"><svg class="mouse-model" viewBox="0 0 240 320" role="'+(interactive?'group':'img')+'" aria-label="Mouse input overlay. '+esc(p.shape)+' shape.">'+
      '<path class="mouse-body" d="'+shape.body+'"/>'+
      part(0,'mouse-left','<path class="mouse-button-face" d="'+shape.left+'"/><text x="83" y="100">LMB</text>')+
      part(2,'mouse-right','<path class="mouse-button-face" d="'+shape.right+'"/><text x="157" y="100">RMB</text>')+
      part(4,'mouse-side','<rect class="mouse-button-face" x="'+(shape.side-12)+'" y="151" width="17" height="33" rx="5"/><text x="'+(shape.side-3.5)+'" y="172">5</text>')+
      part(3,'mouse-side','<rect class="mouse-button-face" x="'+(shape.side-13)+'" y="191" width="17" height="33" rx="5"/><text x="'+(shape.side-4.5)+'" y="212">4</text>')+
      '<rect class="mouse-wheel-track" x="106" y="70" width="28" height="68" rx="14"/>'+
      part(1,'mouse-wheel','<rect class="mouse-button-face" x="112" y="82" width="16" height="44" rx="7"/><path class="mouse-wheel-lines" d="M116 94h8m-8 7h8m-8 7h8m-8 7h8"/>')+
      '<path class="mouse-scroll-cue mouse-scroll-up" d="m116 66 4-4 4 4"/><path class="mouse-scroll-cue mouse-scroll-down" d="m116 143 4 4 4-4"/>'+
      '</svg></div>'+(interactive?'<span class="mouse-art-caption">Select a button to customize its label.</span>':'');
  }
  function metrics() {
    return '<div class="mouse-metrics"><div><span>Clicks</span><strong id="mouse-clicks">0</strong></div><div><span>Clicks / second</span><strong id="mouse-cps">0</strong></div><div><span>Peak CPS</span><strong id="mouse-peak">0</strong></div><div><span>Wheel ΔY</span><strong id="mouse-wheel">0</strong></div></div>';
  }
  function tester() {
    return '<div class="mouse-grid"><article class="mouse-test-card"><div class="mouse-card-head"><div><h2>Give it a click.</h2><p>Move, scroll and press buttons inside this area.</p></div>'+btn('mouse-reset','Clear','refresh')+'</div>'+
      '<div id="mouse-testpad" tabindex="0" role="region" aria-label="Mouse test area. Move, click and scroll here.">'+drawing()+'<span class="mouse-test-prompt" id="mouse-last">Ready for input</span><span class="mouse-trail" aria-hidden="true"></span></div>'+metrics()+'</article>'+
      '<div class="mouse-stack"><article><h2>Buttons</h2><div class="mouse-button-readings">'+[0,2,1,3,4].map(id=>'<div data-mouse-reading="'+id+'"><span><i></i>'+esc(label(id))+'</span><strong data-mouse-count="'+id+'">0</strong></div>').join('')+'</div><p class="mouse-fine">Extra buttons may send keyboard shortcuts instead of mouse events.</p></article>'+
      '<article><h2>Movement</h2><dl class="mouse-readings"><div><dt>Horizontal</dt><dd id="mouse-x">0</dd></div><div><dt>Vertical</dt><dd id="mouse-y">0</dd></div><div><dt>Browser events / second</dt><dd id="mouse-event-rate">0</dd></div></dl><p class="mouse-fine">Event delivery depends on the browser. This is not a hardware polling-rate measurement.</p></article></div></div>';
  }
  function bindingOptions(id) {
    const current=profile().mappings?.[id];let found=false;
    const html=bindings.map(([key,name,value])=>{const selected=JSON.stringify(current||null)===JSON.stringify(value);found ||= selected;return '<option value="'+key+'" '+(selected?'selected':'')+'>'+name+'</option>';}).join('');
    return html+'<option value="custom" '+(!found?'selected':'')+'>'+esc(!found?bindingLabel(current):'Custom shortcut…')+'</option>';
  }
  const hidKeys = {Escape:41,Enter:40,Tab:43,Space:44,Backspace:42,Minus:45,Equal:46,BracketLeft:47,BracketRight:48,Backslash:49,Semicolon:51,Quote:52,Backquote:53,Comma:54,Period:55,Slash:56,CapsLock:57,Insert:73,Home:74,PageUp:75,Delete:76,End:77,PageDown:78,ArrowRight:79,ArrowLeft:80,ArrowDown:81,ArrowUp:82,NumLock:83,NumpadDivide:84,NumpadMultiply:85,NumpadSubtract:86,NumpadAdd:87,NumpadEnter:88,Numpad0:98,NumpadDecimal:99,IntlBackslash:100,ContextMenu:101};
  for(let n=0;n<26;n++)hidKeys['Key'+String.fromCharCode(65+n)]=4+n;
  for(let n=1;n<=9;n++){hidKeys['Digit'+n]=29+n;hidKeys['Numpad'+n]=88+n;}hidKeys.Digit0=39;
  for(let n=1;n<=11;n++)hidKeys['F'+n]=57+n;
  for(let n=13;n<=24;n++)hidKeys['F'+n]=91+n;
  function bindingLabel(binding) {
    if(!binding)return 'Default';
    if(binding.type==='media')return bindings.find(x=>x[2]?.type==='media'&&x[2].code===binding.code)?.[1]||'Media action';
    const name=Object.entries(hidKeys).find(([,hid])=>hid===binding.code)?.[0]||('Key '+binding.code);
    return [(binding.modifiers&1)?'Ctrl':'',(binding.modifiers&2)?'Shift':'',(binding.modifiers&4)?'Alt':'',name.replace(/^Key|^Digit/,'')].filter(Boolean).join(' + ');
  }
  function recordingPanel() {
    if(recording===null)return '';
    return '<div class="mouse-recorder"><label>Record '+esc(buttonNames[recording])+' action<input id="mouse-key-recorder" type="text" readonly aria-label="Record a mouse shortcut" placeholder="Press a shortcut…"></label><span>Ctrl, Shift and Alt are supported. Escape cancels. Windows and F12 are reserved.</span>'+btn('mouse-record-cancel','Cancel')+'</div>';
  }
  function recordKey(event) {
    if(!native() || recording===null || event.target!==document.activeElement || event.repeat)return;
    event.preventDefault();event.stopPropagation();
    if(event.code==='Escape'){recording=null;say('Shortcut recording cancelled.');refresh();return;}
    if(event.metaKey || event.code==='F12'){say('Windows-key combinations and F12 cannot be assigned.',true);return;}
    if(/^(Control|Shift|Alt)/.test(event.code))return;
    const code=hidKeys[event.code];if(!code){say('This key is unavailable for mouse shortcuts.',true);return;}
    const value={type:'key',code,modifiers:(event.ctrlKey?1:0)|(event.shiftKey?2:0)|(event.altKey?4:0)};
    native()?.stop();const mappings={...profile().mappings,[recording]:value};
    if(edit({mappings})){recording=null;say('Saved '+bindingLabel(value)+' to the local mouse profile.');refresh();}
  }
  function buttonActions() {
    const windows=native();if(!windows)return '';
    const supported=windows.available();
    return '<article class="mouse-actions-card"><div class="mouse-card-head"><div><h2>Button actions</h2><p>Software shortcuts while the Windows app is running.</p></div><span class="mouse-chip">Windows</span></div><div class="mouse-binding-grid">'+[1,3,4].map(id=>'<div><label>'+esc(buttonNames[id])+'<select data-mouse-binding="'+id+'">'+bindingOptions(id)+'</select></label><button type="button" class="mouse-record-button" data-mouse-record="'+id+'">'+icon('keyboard',14)+'Record shortcut</button></div>').join('')+'</div>'+recordingPanel()+'<div class="mouse-actions-foot">'+btn('mouse-actions-review','Review Windows actions','play','primary',!supported)+btn('mouse-actions-stop','Stop actions','pause','',!windows.running())+'<span>F12 stops actions. Left and right click keep their normal behavior.</span></div></article>';
  }
  function customize() {
    const p=profile();
    return hardware()+'<div class="mouse-grid mouse-local-settings"><article class="mouse-look"><div class="mouse-card-head"><h2>Your mouse</h2><span class="mouse-chip">Local profile</span></div><div id="mouse-custom-drawing">'+drawing(true)+'</div><div class="mouse-button-picks" role="group" aria-label="Select mouse button">'+[0,2,1,3,4].map(id=>'<button data-mouse-pick="'+id+'" aria-pressed="'+(picked===id)+'">'+esc(buttonNames[id])+'</button>').join('')+'</div></article>'+
      '<div class="mouse-stack"><article><h2>Appearance</h2><div class="mouse-form"><label>Shape<select id="mouse-shape">'+[['symmetric','Symmetric'],['ergonomic','Ergonomic'],['compact','Compact']].map(([id,name])=>option(id,name,p.shape)).join('')+'</select></label><label>Preview accent<input id="mouse-accent" type="color" value="'+esc(p.accent)+'"></label><label class="mouse-full">'+esc(buttonNames[picked])+' label<input id="mouse-button-label" maxlength="32" value="'+esc(label(picked))+'"></label></div><p class="mouse-fine">Local preview only.</p></article>'+
      '<article class="mouse-calculator"><div class="mouse-card-head"><h2>Sensitivity calculator</h2><span class="mouse-chip">Calculator</span></div><div class="mouse-form"><label>Reference DPI<input id="mouse-calc-dpi" inputmode="numeric" type="number" min="50" max="60000" step="50" value="'+p.dpi+'"></label><label>In-game sensitivity<input id="mouse-sensitivity" inputmode="decimal" type="number" min="0.001" max="100" step="0.001" value="'+p.sensitivity+'"></label></div><div class="mouse-edpi"><span>eDPI</span><strong id="mouse-edpi">'+format(C().eDPI(p.dpi,p.sensitivity))+'</strong></div><p class="mouse-fine">A calculation only. Change the mouse itself in Device settings above.</p></article></div></div>'+buttonActions();
  }
  function format(value) { return Number.isFinite(value)?Number(value.toFixed(2)).toLocaleString():'—'; }
  function lightingNote(lights) {
    if(!lights)return session?'No supported RGB interface on this connection.':'Connect to check RGB support.';
    const note=lights.readback?'RGB settings are read back after writing.':lights.brightnessReadback?'Brightness is verified. RGB colour cannot be read back.':'Colour is sent to the mouse; hardware readback is unavailable.';
    return note+(lights.brightnessMethod==='rgb-scale'?' Brightness scales the RGB colour.':'');
  }
  function batteryText(data) {
    const value=typeof data.battery==='number'?data.battery:data.battery?.percent;
    const level=Number.isFinite(value) && value>=0 && value<=100?String(value)+'%'+(data.batteryApproximate?' (approximate)':''):({critical:'Critical',low:'Low',good:'Good',full:'Full'})[data.batteryLevel]||'Unknown';
    const status=({charging:'Charging','slow-charging':'Charging slowly',complete:'Charged',error:'Battery status error'})[data.batteryStatus];
    return level+(status?' · '+status:'');
  }
  function hardware() {
    const caps=session?.capabilities || {}, data=session?.state || {}, dpi=caps.dpi, polling=caps.polling, lights=caps.lighting;
    const color=lights?.color===true, brightness=lights?.brightness===true;
    const unavailable=session?'Not supported by this interface.':'Connect to check support.';
    const dpiControl=dpi?.values?.length ? '<select id="mouse-device-dpi" '+(writing?'disabled':'')+'>'+dpi.values.map(v=>option(v,String(v),data.dpi)).join('')+'</select>' :
      '<input id="mouse-device-dpi" type="number" min="'+(dpi?.min||50)+'" max="'+(dpi?.max||30000)+'" step="'+(dpi?.step||50)+'" value="'+(data.dpi||profile().dpi)+'" '+(!dpi||writing?'disabled':'')+'>';
    return '<article class="mouse-hardware"><div class="mouse-card-head"><div><h2>Device settings</h2><p>'+(session?esc(session.name)+' · changes apply directly to the mouse.':'Connect your mouse to edit DPI, polling and RGB.')+'</p></div>'+(session?btn('mouse-read','Read device','refresh','',writing):btn('mouse-connect',connecting?'Checking mouse…':'Connect Mouse','usb','primary',connecting))+'</div><div class="mouse-hardware-sections">'+
      '<section class="mouse-device-section"><h3>Performance</h3><div class="mouse-hardware-grid"><label>Mouse DPI'+dpiControl+'<small>'+(!dpi?unavailable:'Verified after each change.')+'</small></label><label>Polling rate<select id="mouse-device-polling" '+(!polling||writing?'disabled':'')+'>'+(!polling?'<option>Unavailable</option>':polling.values.map(v=>option(v,v+' Hz',data.polling)).join(''))+'</select><small>'+(!polling?unavailable:'Verified after each change.')+'</small></label></div></section>'+
      '<section class="mouse-device-section"><h3>RGB lighting</h3><div class="mouse-hardware-grid"><label>Colour<input id="mouse-device-color" type="color" value="'+esc(data.lighting?.color||lampColor)+'" '+(!color||writing?'disabled':'')+'><small>'+(!color?unavailable:'Solid colour')+'</small></label><label>Brightness<input id="mouse-device-brightness" type="range" min="0" max="100" value="'+(data.lighting?.brightness??lampBrightness)+'" '+(!brightness||writing?'disabled':'')+'><small>'+(!brightness?unavailable:(data.lighting?.brightness??lampBrightness)+'%')+'</small></label></div><p class="mouse-fine">'+lightingNote(lights)+(lights?.persistence==='while-connected'?' Disconnect to restore device lighting.':lights?.persistence==='device'?' Changes may remain after disconnect.':'')+(lights?.zoneCount>1?' Applies to all '+lights.zoneCount+' lighting zones.':'')+(data.lighting?.mixedBrightness?' Zones currently have different brightness.':'')+'</p></section></div>'+
      (caps.battery?'<p class="mouse-fine">Battery: '+esc(batteryText(data))+'</p>':'')+'</article>';
  }
  function profilesPanel() {
    const p=profile();
    return '<article><div class="mouse-card-head"><div><h2>Mouse profiles</h2><p>Saved on this device. Switching profiles does not write hardware settings.</p></div><div class="buttons">'+btn('mouse-import','Import','upload')+btn('mouse-new','New profile','plus','primary')+'</div></div><div class="mouse-profile-list">'+workspace.profiles.map(item=>'<button class="mouse-profile '+(p.id===item.id?'selected':'')+'" data-mouse-profile="'+esc(item.id)+'" aria-pressed="'+(p.id===item.id)+'"><span class="mouse-profile-icon" style="--mouse-accent:'+esc(item.accent)+'">'+icon('mouse',24)+'</span><span><strong>'+esc(item.name)+'</strong><small>'+esc([item.brand,item.model].filter(Boolean).join(' · ')||'Custom mouse')+'</small></span>'+icon(p.id===item.id?'check':'right',17)+'</button>').join('')+'</div></article>'+
      '<article><h2>Profile details</h2><div class="mouse-form"><label>Name<input id="mouse-profile-name" maxlength="48" value="'+esc(p.name)+'"></label><label>Brand<select id="mouse-profile-brand">'+Array.from(new Set([...C().brands,p.brand])).sort().map(b=>option(esc(b),b,esc(p.brand))).join('')+'</select></label><label class="mouse-full">Model<input id="mouse-profile-model" maxlength="80" value="'+esc(p.model)+'" placeholder="Add your model"></label></div><div class="mouse-actions-foot">'+btn('mouse-export','Export profile','download')+btn('mouse-duplicate','Duplicate','copy')+btn('mouse-delete','Delete','trash','',workspace.profiles.length<2)+'</div><input id="mouse-file" type="file" accept=".json,application/json" hidden></article>';
  }
  function compatibilityRows() {
    const term=search.toLowerCase().trim();
    return C().brands.filter(b=>b.toLowerCase().includes(term)).map(brand=>'<button class="mouse-brand-row" data-mouse-brand="'+esc(brand)+'"><span>'+icon('mouse',20)+'<strong>'+esc(brand)+'</strong></span><span>Tester & profiles</span>'+icon('plus',16)+'</button>').join('') || '<p class="mouse-empty">No match. Choose Custom and add your model.</p>';
  }
  function compatibility() {
    return '<article class="mouse-compat-intro"><h2>One workspace. Your mouse.</h2><p>Button testing, movement tools and local profiles work with any mouse that sends pointer events.</p><div class="mouse-support-levels"><div><strong>Any brand</strong><span>Tester, calculator and profiles'+(native()?' · Windows button actions':'')+'</span></div><div><strong>Verified USB</strong><span>Logitech wired / LIGHTSPEED, five wired Razer revisions and USB LampArray</span></div><div><strong>Custom & budget mice</strong><span>Add your brand and model. Hardware support depends on its USB interface.</span></div></div><p class="mouse-fine">A brand match is not proof of hardware support. Connection checks do not apply settings.</p></article>'+
      '<article><div class="mouse-card-head"><h2>Find your brand</h2><input id="mouse-brand-search" type="search" placeholder="Search brands" aria-label="Search mouse brands" value="'+esc(search)+'"></div><div id="mouse-brand-results">'+compatibilityRows()+'</div></article>'+hardware();
  }
  function renderPanel() {
    init(); native()?.validate(profile().mappings); cleanup?.(); cleanup=null;
    $('#overview').hidden=true;$('#hint').hidden=true;$('#digital-bindings')?.remove();$('#community-nav').hidden=true;$('#community-nav').replaceChildren();
    $('#heading').innerHTML='<h1>'+tabs.find(t=>t[0]===tab)[2]+'</h1><span class="mouse-heading-label">Mouse</span>';
    const panel=$('#panel');panel.className='mouse';delete panel.dataset.communityView;
    panel.innerHTML='<div id="mouse-status" class="mouse-status '+(statusError?'error':'')+'" role="status" aria-live="polite" '+(!status?'hidden':'')+'>'+esc(status)+'</div>'+
      (storageError?'<div class="mouse-storage-warning">'+esc(storageError)+' Export a copy before closing.</div>':'')+
      (tab==='tester'?tester():tab==='customize'?customize():tab==='profiles'?profilesPanel():compatibility());
    mount();
  }
  function paint() {
    if (view!=='mouse' || tab!=='tester') return;
    const s=tracker.snapshot(), set=(id,value)=>{const el=$('#'+id);if(el)el.textContent=String(value);};
    set('mouse-clicks',s.totalClicks);set('mouse-cps',s.cps);set('mouse-peak',s.peakCps);set('mouse-wheel',Math.round(s.wheelY));set('mouse-x',Math.round(s.movementX));set('mouse-y',Math.round(s.movementY));set('mouse-event-rate',s.eventRate);
    for(let i=0;i<5;i++){const active=s.held.includes(i);$('[data-mouse-reading="'+i+'"]')?.classList.toggle('held',active);$('[data-mouse-count="'+i+'"]')?.replaceChildren(String(s.clicks[i]));$('#mouse-testpad [data-mouse-part="'+i+'"]')?.classList.toggle('held',active);}
  }
  function clearHeld() {tracker?.clearHeld();clearScroll?.();paint();}
  function mountTester(on) {
    const pad=$('#mouse-testpad');if(!pad)return;
    let lastPoint=null,pointerType='mouse',scrollTimer=null;
    const stopScroll=()=>{clearTimeout(scrollTimer);scrollTimer=null;delete pad.dataset.scroll;};clearScroll=stopScroll;
    on(pad,'pointerenter',e=>{lastPoint=null;pointerType=e.pointerType||'mouse';});
    on(pad,'pointerdown',e=>{pointerType=e.pointerType||'mouse';});
    on(pad,'pointerleave',()=>{lastPoint=null;clearHeld();});
    on(pad,'mousedown',e=>{
      if(pointerType!=='mouse'||e.sourceCapabilities?.firesTouchEvents||e.button<0||e.button>4)return;
      e.preventDefault();pad.focus({preventScroll:true});tracker.press(e.button);$('#mouse-last').textContent=buttonNames[e.button];paint();
    });
    on(window,'mouseup',e=>{if(e.button>=0&&e.button<=4){tracker.release(e.button);paint();}});
    on(pad,'pointermove',e=>{
      if(e.pointerType!=='mouse')return;
      const dx=lastPoint?e.clientX-lastPoint.x:0,dy=lastPoint?e.clientY-lastPoint.y:0;lastPoint={x:e.clientX,y:e.clientY};
      tracker.move(dx,dy);const rect=pad.getBoundingClientRect(),dot=pad.querySelector('.mouse-trail');dot.style.left=(e.clientX-rect.left)+'px';dot.style.top=(e.clientY-rect.top)+'px';paint();
    });
    on(pad,'wheel',e=>{
      e.preventDefault();tracker.wheel(e.deltaX,e.deltaY);$('#mouse-last').textContent=e.deltaY>0?'Scroll down':e.deltaY<0?'Scroll up':'Horizontal scroll';
      stopScroll();if(e.deltaY)pad.dataset.scroll=e.deltaY>0?'down':'up';
      scrollTimer=setTimeout(()=>{delete pad.dataset.scroll;},180);paint();
    },{passive:false});
    on(pad,'contextmenu',e=>e.preventDefault());on(pad,'auxclick',e=>e.preventDefault());
    on(pad,'mousedown',e=>{if(e.button===3||e.button===4)e.preventDefault();});on(pad,'mouseup',e=>{if(e.button===3||e.button===4)e.preventDefault();});
    on(window,'blur',()=>{lastPoint=null;clearHeld();});on(document,'visibilitychange',()=>{if(document.hidden){lastPoint=null;clearHeld();}});on(pad,'pointercancel',clearHeld);
    paint();const paintTimer=setInterval(paint,100);return ()=>{clearInterval(paintTimer);stopScroll();if(clearScroll===stopScroll)clearScroll=null;};
  }
  function mount() {
    const ac=new AbortController(), on=(target,type,fn,options={})=>target?.addEventListener(type,fn,{...options,signal:ac.signal});
    const stopTester=tab==='tester'?mountTester(on):null;
    cleanup=()=>{ac.abort();stopTester?.();};
    on($('#mouse-brand-search'),'input',e=>{search=e.target.value;$('#mouse-brand-results').innerHTML=compatibilityRows();});
    for(const [id,field] of [['mouse-profile-name','name'],['mouse-profile-brand','brand'],['mouse-profile-model','model'],['mouse-shape','shape']])
      on($('#'+id),'change',e=>{if(edit({[field]:e.target.value}))refresh();});
    on($('#mouse-accent'),'input',e=>{if(edit({accent:e.target.value}))$('#mouse-custom-drawing .mouse-art')?.style.setProperty('--mouse-accent',e.target.value);});
    on($('#mouse-button-label'),'change',e=>{if(edit({buttons:profile().buttons.map(b=>b.id===picked?{...b,label:e.target.value}:b)}))refresh();});
    for(const [id,field] of [['mouse-calc-dpi','dpi'],['mouse-sensitivity','sensitivity']])on($('#'+id),'change',e=>{if(edit({[field]:Number(e.target.value)}))$('#mouse-edpi').textContent=format(C().eDPI(profile().dpi,profile().sensitivity));});
    for(const select of native()?$$('[data-mouse-binding]'):[])on(select,'change',e=>{if(e.target.value==='custom'){native()?.stop();recording=Number(e.target.dataset.mouseBinding);refresh();return;}const binding=bindings.find(b=>b[0]===e.target.value);if(!binding)return;native()?.stop();const mappings={...profile().mappings};if(binding[2])mappings[e.target.dataset.mouseBinding]=binding[2];else delete mappings[e.target.dataset.mouseBinding];if(edit({mappings}))refresh();});
    on($('#mouse-device-dpi'),'change',e=>write({dpi:Number(e.target.value)}));on($('#mouse-device-polling'),'change',e=>write({polling:Number(e.target.value)}));
    on($('#mouse-device-color'),'change',e=>{lampColor=e.target.value;write({lighting:{color:lampColor,brightness:Number($('#mouse-device-brightness').value)}});});
    on($('#mouse-device-brightness'),'change',e=>{lampBrightness=Number(e.target.value);write({lighting:{color:$('#mouse-device-color').value,brightness:lampBrightness}});});
    const recorder=$('#mouse-key-recorder');
    on(recorder,'keydown',recordKey);on(recorder,'blur',()=>{if(recording!==null){recording=null;say('Shortcut recording cancelled.');}});if(recorder)recorder.focus({preventScroll:true});
    on($('#mouse-file'),'change',async e=>{const file=e.target.files?.[0];if(!file)return;try{if(file.size>100000)throw Error('Mouse profile is too large.');const imported=C().parseImport(await file.text());const p=C().sanitizeProfile({...imported,id:crypto.randomUUID()});native()?.stop();if(commit({...workspace,activeId:p.id,profiles:[...workspace.profiles,p]},'Mouse profile imported.'))refresh();}catch(error){say(error.message,true);}});
    for(const el of $$('#mouse-custom-drawing [data-mouse-part]')){
      const select=keyboard=>{picked=Number(el.dataset.mousePart);refresh();if(keyboard)$('#mouse-custom-drawing [data-mouse-part="'+picked+'"]')?.focus({preventScroll:true});};
      on(el,'click',()=>select(false));
      on(el,'keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();select(true);}});
    }
  }
  function chooseReceiverMouse(candidates, epoch, abort) {
    const cancelled=()=>Object.assign(Error('Mouse selection cancelled.'),{name:'AbortError'});
    if(epoch!==connectEpoch || abort.signal.aborted)return Promise.reject(cancelled());
    if(!Array.isArray(candidates) || candidates.length<2 || candidates.length>6 ||
      candidates.some(item=>!Number.isInteger(item.slot) || item.slot<1 || item.slot>6 || typeof item.name!=='string') ||
      new Set(candidates.map(item=>item.slot)).size!==candidates.length)
      return Promise.reject(Error('The receiver returned an invalid mouse list. Reconnect and try again.'));
    if(dlg.open)return Promise.reject(Error('Close the open dialog, then connect the receiver again.'));
    return new Promise((resolve,reject)=>{
      let settled=false;
      const controls=new AbortController();
      const finish=(slot,error)=>{
        if(settled)return;settled=true;controls.abort();abort.signal.removeEventListener('abort',onAbort);
        if(dlg.open && dlg.querySelector('[data-mouse-receiver-picker]'))dlg.close();
        if(error)reject(error);else resolve(slot);
      };
      const onAbort=()=>finish(null,cancelled());
      modal('Choose a paired mouse','<div class="mouse-receiver-picker" data-mouse-receiver-picker><p>Choose the mouse to configure through this receiver.</p><div class="mouse-receiver-list">'+candidates.map(item=>'<button type="button" data-mouse-receiver-slot="'+item.slot+'">'+icon('mouse',24)+'<span><strong>'+esc(item.name)+'</strong><small>LIGHTSPEED · slot '+item.slot+'</small></span>'+icon('right',18)+'</button>').join('')+'</div><p class="mouse-fine">Only awake, verified mice appear. Pairing stays unchanged.</p><div class="dlgfoot"><button type="button" class="btn" data-mouse-receiver-cancel>Cancel</button></div></div>');
      dlg.addEventListener('click',event=>{
        const target=event.target.closest('[data-mouse-receiver-slot],[data-mouse-receiver-cancel]');if(!target)return;
        if(target.hasAttribute('data-mouse-receiver-cancel'))return finish(null,cancelled());
        const slot=Number(target.dataset.mouseReceiverSlot);
        if(candidates.some(item=>item.slot===slot))finish(slot);
      },{signal:controls.signal});
      dlg.addEventListener('close',onAbort,{signal:controls.signal});
      abort.signal.addEventListener('abort',onAbort,{once:true});
      if(abort.signal.aborted)return onAbort();
      dlg.querySelector('[data-mouse-receiver-slot]')?.focus({preventScroll:true});
    });
  }
  async function accepted(request) {
    const epoch=++connectEpoch, abort=new AbortController();let disconnectedError=null;connectAbort=abort;
    connecting=true;say('Checking the device. If you selected a receiver, wake your mouse.');refresh();
    try {
      const devices=await request;if(epoch!==connectEpoch || abort.signal.aborted)return;if(!devices?.length){say('No device selected. The tester works without USB pairing.');return;}
      const selected=devices.find(d=>transport()?.match(d));if(!selected)throw Error('This device has no supported configuration interface. You can still use its tester and local profiles.');
      device=selected;
      const connected=await transport().connect(selected,{signal:abort.signal,selectReceiverMouse:candidates=>chooseReceiverMouse(candidates,epoch,abort),onDisconnect:error=>{if(device!==selected)return;disconnectedError=error||Error('Mouse connection closed. Reconnect to read its settings.');session=null;device=null;abort.abort();say(disconnectedError.message,true);refresh();}});
      if(epoch!==connectEpoch || abort.signal.aborted || connected.closed){await connected.close();return;}
      session=connected;await connected.read();if(epoch!==connectEpoch || abort.signal.aborted || session!==connected){await connected.close();return;}connectAbort=null;say('Connected. Available controls have been checked.');
    } catch(error) { if(epoch!==connectEpoch)return;abort.abort();error=disconnectedError||error;if(session){try{await session.close();}catch{}session=null;}device=null;if(error.name==='AbortError')say('Mouse selection cancelled.');else say(error.name==='NotAllowedError'||error.name==='SecurityError'?'Allow HID devices for this site in browser settings, then try again.':error.message,true); }
    finally {if(epoch===connectEpoch){connecting=false;connectAbort=null;refresh();}}
  }
  function connect() {
    if(connecting||session)return;
    if(!navigator.hid?.requestDevice || !window.isSecureContext){say('USB settings require desktop Chrome, Edge or the Windows app. The tester and local profiles are available here.',true);refresh();return;}
    try { const request=navigator.hid.requestDevice({filters:transport()?.filters||[]});void accepted(request); }
    catch(error){say(error.message,true);refresh();}
  }
  async function disconnect() {
    if(writing)return;
    const old=session;session=null;device=null;
    try{await old?.close();say('Mouse disconnected. Your local profiles are kept.');}catch(error){say(error.message,true);}refresh();
  }
  async function write(changes) {
    if(!session||writing)return;
    const current=session;writing=true;say('Applying to the mouse…');refresh();
    try {
      await current.write(changes);if(session!==current)return;
      if(changes.lighting)say(current.capabilities.lighting?.readback?'RGB settings verified.':current.capabilities.lighting?.brightnessReadback?'RGB colour sent. Brightness verified.':'Colour sent to the mouse. Hardware readback is unavailable.');else say('Device settings verified.');
    } catch(error){say(error.message,true);}
    finally {writing=false;refresh();}
  }
  async function read() {
    if(!session||writing)return;writing=true;
    const current=session;refresh();
    try {await current.read();if(session!==current)return;say(current.capabilities.lighting && !current.capabilities.lighting.readback?'Device settings refreshed. RGB colour cannot be read back.':'Device settings refreshed.');}
    catch(error){say(error.message,true);}finally{writing=false;refresh();}
  }
  function leave() {cleanup?.();cleanup=null;clearHeld();native()?.stop();recording=null;if(connecting){connectEpoch++;const pending=session;session=null;device=null;connectAbort?.abort();connectAbort=null;connecting=false;void Promise.resolve(pending?.close()).catch(()=>{});}}
  function reload() {native()?.stop();cleanup?.();cleanup=null;workspace=null;tracker=null;init();clearHeld();refresh();}
  function switchProfile(id) {if(!workspace.profiles.some(p=>p.id===id))return;native()?.stop();if(commit({...workspace,activeId:id})){status='';refresh();}}
  function addProfile(brand) {
    native()?.stop();const p=C().defaultProfile({brand:brand||'Custom',name:brand&&brand!=='Custom'?brand+' mouse':'New mouse'});
    if(commit({...workspace,activeId:p.id,profiles:[...workspace.profiles,p]})){tab='profiles';refresh();}
  }
  function download() {
    try{const p=profile(),blob=new Blob([C().exportProfile(p)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Opentility-Mouse-'+p.name.replace(/[^A-Za-z0-9_-]+/g,'-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(error){say(error.message,true);}
  }
  document.addEventListener('click',event=>{
    if(view!=='mouse')return;
    const el=event.target.closest('[data-mouse-tab],[data-mouse-pick],[data-mouse-profile],[data-mouse-brand],[data-mouse-record]');if(!el)return;
    if(el.dataset.mouseTab){clearHeld();recording=null;tab=el.dataset.mouseTab;if(tab==='tester')native()?.stop();refresh();}
    if(el.dataset.mousePick){picked=Number(el.dataset.mousePick);refresh();}
    if(el.dataset.mouseProfile)switchProfile(el.dataset.mouseProfile);
    if(el.dataset.mouseBrand)addProfile(el.dataset.mouseBrand);
    if(el.dataset.mouseRecord && native()){native()?.stop();recording=Number(el.dataset.mouseRecord);refresh();}
  });
  navigator.hid?.addEventListener?.('disconnect',event=>{if(event.device!==device)return;const old=session;session=null;device=null;void old?.close().catch(()=>{});say('Mouse unplugged. Reconnect to read its settings.',true);refresh();});
  action['mouse-connect']=connect;action['mouse-disconnect']=disconnect;action['mouse-read']=read;
  action['mouse-reset']=()=>{tracker.reset();clearHeld();$('#mouse-last').textContent='Ready for input';};
  action['mouse-new']=()=>addProfile();action['mouse-export']=download;action['mouse-import']=()=>$('#mouse-file')?.click();
  action['mouse-duplicate']=()=>{native()?.stop();const p=C().sanitizeProfile({...profile(),id:crypto.randomUUID(),name:(profile().name+' copy').slice(0,48)});if(commit({...workspace,activeId:p.id,profiles:[...workspace.profiles,p]},'Profile duplicated.'))refresh();};
  action['mouse-delete']=()=>{if(workspace.profiles.length<2)return;const p=profile();modal('Delete mouse profile','<p>Delete “'+esc(p.name)+'” from this device?</p>','Delete',()=>{native()?.stop();const profiles=workspace.profiles.filter(item=>item.id!==p.id);if(commit({...workspace,activeId:profiles[0].id,profiles})){dlg.close();refresh();}});};
  if(native()) {
    action['mouse-record-cancel']=()=>{recording=null;refresh();};
    action['mouse-actions-review']=()=>native().review(profile().mappings);
    action['mouse-actions-stop']=()=>{native().stop();refresh();};
  }
  return {sidebar,top,renderPanel,mount,leave,profile,reload};
})();
