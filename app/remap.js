// The global store contains key assignments only. Linked profiles have portable
// copies so that exporting one never creates a link on someone else's machine.
let extraSource = 0, mapTrial = null, bindingTerm = '', menuItems = [],
  mouseSpeed = 14, wheelSpeed = 1, variableSpeed = true;
function cleanCompanion(rows) {
  const bad = () => { throw Error('Unsupported software binding.'); };
  if (!rows || typeof rows !== 'object' || Array.isArray(rows)) bad();
  const out = {};
  for (const [id, v] of Object.entries(rows)) {
    if (!/^[1-9][0-9]{0,2}$/.test(id) || +id > 231 || !v) bad();
    const printable = (s, max) => typeof s === 'string' && s.length > 0 && s.length <= max &&
      !/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u.test(s);
    if (v.type === 'text' && printable(v.text, 16)) out[id] = {type:'text', text:v.text};
    else if (v.type === 'integration' && printable(v.name, 32) && isChord(v.combo))
      out[id] = {type:v.type, name:v.name, combo:v.combo};
    else if (['move','scroll'].includes(v.type) && [v.x,v.y].every(n=>Number.isInteger(n) && Math.abs(n) <= (v.type==='move'?64:8)) && (v.x || v.y))
      out[id] = {type:v.type,x:v.x,y:v.y,variable:v.variable === true};
    else if (isUserMapping(v)) out[id] = v;
    else bad();
  }
  return out;
}
function remapOnly(patch) {
  const keys = {};
  for (const [i,row] of Object.entries(patch.keys)) {
    for (const layer of ['map','fn']) if (isUserMapping(row[layer])) (keys[i] ??= {})[layer] = clone(row[layer]);
  }
  return {keys, companion: clone(patch.companion || {})};
}
function useShared(patch) {
  for (const row of Object.values(patch.keys)) {
    for (const layer of ['map','fn']) if (isUserMapping(row[layer])) delete row[layer];
  }
  for (const [i,fields] of Object.entries(sharedRemap.keys))
    for (const [layer,value] of Object.entries(fields))
      if (!isMacroBinding(patch.keys[i]?.[layer])) (patch.keys[i] ??= {})[layer] = clone(value);
  patch.companion = clone(sharedRemap.companion);
}
function syncGlobalRemap() {
  sharedRemap = remapOnly(active().patch);
  for (const profile of profiles) if (profile.linked && profile !== active()) useShared(profile.patch);
}
function restoreGlobalRemap(saved) {
  try { sharedRemap = saved ? remapOnly(sanitizePatch(saved)) : null; }
  catch { sharedRemap = null; }
  for (const profile of profiles) {
    if (!sharedRemap) delete profile.linked;
    else if (profile.linked) useShared(profile.patch);
  }
}
action['remap-link'] = () => {
  const profile = active();
  if (profile.id === 'device' || mapTrial) return;
  if (profile.linked) {
    edit(()=> { profile.linked = false; });
    return;
  }
  modal('Link to Global Remap', '<p>' + (sharedRemap ?
    'Replace the regular key assignments of ' + esc(profile.name) + ' with your shared bindings?' :
    'Start a shared remap with the bindings from ' + esc(profile.name) + '?') +
    ' Linked profiles share changes to these keys. Lighting and actuation stay independent. Unlink to keep a private copy.</p>',
    'Link profile', () => {
      if (active() !== profile) return;
      edit(p => {
        if (sharedRemap) useShared(p);
        state(p);
        profile.linked = true;
      });
    });
};
const originalKey = hid => [0,0,hid,0];
const sourceName = hid => choices.find(c=>!c[2] && c[1]===hid)?.[0] || 'Key '+hid;
const sourceHid = () => extraSource || byId[first()].hid;
function desktopSource(n) {
  return (n>=4&&n<=39)||(n>=44&&n<=49)||(n>=51&&n<=68)||(n>=73&&n<=82)||
    (n>=84&&n<=87)||(n>=89&&n<=99)||(n>=104&&n<=115);
}
function unavailableBinding(value,hid) {
  if (mapLayer==='fn' && !Array.isArray(value)) return 'Windows actions need the main layer.';
  const software = !Array.isArray(value) || !keyboardCapabilities.currentReport().editing || !keys.some(k=>k.hid===hid);
  if (!software) return '';
  if (!desktopSource(hid)) return 'Windows reserves this source key. Choose a letter, digit, arrow or a different function key.';
  if (value[0]===3 && [111,112].includes(value[2])) return 'Brightness needs compatible keyboard firmware.';
  if ((value[0]===0 && value[2]===69) || value.combo?.[2]===69) return 'F12 is reserved to stop Windows actions.';
  return '';
}
const trialReady = () => mapTrial && mapTrial.owner === active() && mapTrial.session === syncSession && mapTrial.model === prefs.keyboard;
function mapValue(s, i, fn, extra = 0) {
  const hid = extra || byId[i].hid;
  if (trialReady()) {
    const row = mapTrial.changes.get((fn?'fn':'map')+hid);
    if (row) return row.value;
  }
  if (!fn && active().patch.companion?.[hid]) return active().patch.companion[hid];
  return extra ? originalKey(extra) : (fn ? s.fn[i] : s.map[i]);
}
function remapName(v,fn=false) {
  if (Array.isArray(v)) return isChord(v) ? pickerChordLabel(v) : mapped(v,fn);
  if (v.type === 'text') return v.text;
  if (v.type === 'integration') return v.name;
  const move = v.type === 'move', arrow = v.x ? v.x>0?'→':'←' : (v.y>0)===move?'↓':'↑';
  return (move?'Move ':'Scroll ') + arrow + ' ×' + Math.abs(v.x || v.y);
}
function remapLegend(i,s,fn) {
  const v = mapValue(s,i,fn), key = byId[i];
  if (!key.hid || eq(v,fn?[0,0,0,0]:originalKey(key.hid))) return key.label;
  const label = remapName(v,fn);
  return label.length > 12 ? label.slice(0,10)+'…' : label;
}
function updateMap(p,{i,extra,hid,layer,value}) {
  if (layer === 'map' && p.companion) delete p.companion[hid];
  if (Array.isArray(value) && !extra && keyboardCapabilities.currentReport().editing) {
    (p.keys[i] ??= {})[layer] = value;
  } else if (!eq(value,originalKey(hid))) {
    if (!extra && dev && !eq(state(p).map[i], originalKey(hid)))
      throw Error('Reset this key to its original output first so Windows can recognize it.');
    const row = cleanCompanion({[hid]:value});
    (p.companion ??= {})[hid] = row[hid];
  } else if (!extra && p.keys[i]?.map) delete p.keys[i].map;
}
function writeBinding(i,value,extra = extraSource) {
  const reason = extra ? '' : bindingReason(state(), i);
  if (reason) return toast('Cannot remap this key',reason);
  if (Array.isArray(value) && !isUserMapping(value)) return;
  if (mapLayer === 'fn' && (!Array.isArray(value) || extra || !keyboardCapabilities.currentReport().available.fn))
    return toast('Main layer only','Windows cannot see the Fn layer.');
  if (!extra) selection([i]);
  const hid = extra || byId[i].hid, data = {i,extra,hid,layer:mapLayer,value};
  const blocked = unavailableBinding(value,hid);
  if (blocked && !eq(value,originalKey(hid))) return toast('Unavailable',blocked);
  if (trialReady()) {
    mapTrial.changes.set(mapLayer+hid, data);
    mapTrial.last = sourceName(hid) + '  →  ' + remapName(value,mapLayer==='fn');
    render();
  } else edit(p=>updateMap(p,data));
}
function assignBinding(n,i=first()) {
  if (n>=0 && !choices[n]) return;
  writeBinding(i,n>=0 ? takeMap(choices[n]) : n===-2 || mapLayer==='fn' ? [0,0,0,0] : originalKey(extraSource||byId[i].hid));
}
action['remap-try'] = () => {
  companion.stop();
  mapTrial = {owner:active(), session:syncSession, model:prefs.keyboard, changes:new Map(),last:'Assign a binding, then press its source key.'};
  render();
};
action['remap-discard'] = () => { mapTrial = null; render(); };
action['remap-apply'] = () => {
  if (!trialReady()) return action['remap-discard']();
  const next = mapTrial;
  edit(p=>{
    for (const change of next.changes.values()) updateMap(p,change);
    state(p);
    mapTrial = null;
  });
};
function extraKeys() {
  return choices.filter(c=>!c[2] && !keys.some(k=>k.hid===c[1]));
}
function previewRemap(hid) {
  if (!trialReady() || !hid) return;
  const i = keys.find(k=>k.hid===hid)?.i;
  const v = mapValue(state(),i,mapLayer==='fn',i===undefined ? hid:0);
  mapTrial.last = sourceName(hid)+'  →  '+remapName(v,mapLayer==='fn');
  const result = $('#remap-result');
  if (!result) return;
  result.textContent = mapTrial.last;
  if (prefs.motion) result.animate([{opacity:.5,transform:'translateY(3px)'},{opacity:1,transform:'none'}],{duration:170});
  const dot = $('#remap-dot');
  if (!dot) return;
  if (v.type==='move') {
    mapTrial.x = clamp((mapTrial.x ?? 50) + v.x/2,4,96);
    mapTrial.y = clamp((mapTrial.y ?? 50) + v.y/2,6,94);
    dot.style.left = mapTrial.x+'%'; dot.style.top = mapTrial.y+'%';
  } else if(v.type==='scroll') {
    mapTrial.scroll = (mapTrial.scroll || 0) + (v.y || v.x);
    result.textContent += ' · '+mapTrial.scroll+' steps';
  }
}
document.addEventListener('keydown', e=>{
  if (view !== 'remap' || !trialReady() || busy || dlg.open || e.target.closest('input,textarea,select,[contenteditable]') ||
     (e.target.closest('button') && ['Space','Enter'].includes(e.code))) return;
  const hid = byCode[e.code]?.hid || extraKeys().find(c=>c[0]===e.code)?.[1] ||
    ({Backquote:53, PrintScreen:70, ScrollLock:71, AltRight:230, MetaRight:231, NumLock:83,
      NumpadDivide:84,NumpadMultiply:85,NumpadSubtract:86,NumpadAdd:87,NumpadEnter:88,Numpad0:98,NumpadDecimal:99})[e.code] ||
    (/^Numpad[1-9]$/.test(e.code)?88+Number(e.code.at(-1)):0);
  if (!hid) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (!e.repeat) { if (byCode[e.code]) held.add(byCode[e.code].i); showKeys(); }
  previewRemap(hid);
},true);
function movementItems() {
  const buttons = [];
  for (const [dir,x,y] of [['left',-1,0],['up',0,-1],['down',0,1],['right',1,0]]) {
    buttons.push({category:'Mouse', name:'Move '+dir,value:{type:'move',x:x*mouseSpeed,y:y*mouseSpeed,variable:variableSpeed}});
    buttons.push({category:'Mouse', name:'Scroll '+dir,value:{type:'scroll',x:x*wheelSpeed,y:-y*wheelSpeed,variable:false}});
  }
  return buttons;
}
const bindingCategories = ['Shortcuts', 'Keyboard','Function keys','Navigation','Number pad','Mouse','Media','Symbols','Emoji','Integrations','Applications'];
function bindingList() {
  const term = bindingTerm.trim().toLowerCase();
  menuItems = [
    ...Object.entries(mapGroups).flatMap(([category,items])=>items.map(c=>({category,name:c[0], value:takeMap(c)}))),
    ...movementItems(), ...pickerItems()
  ].filter(item=>term ? [item.category,item.name,item.glyph,item.keywords,remapName(item.value)].join(' ').toLowerCase().includes(term) : item.category === mapFilter);
  return menuItems.map(({name, value, glyph, custom},index)=>{
    const blocked = unavailableBinding(value,sourceHid());
    const off = !!blocked;
    const hint = isChord(value) ? pickerChordLabel(value) : value.type==='integration' ? pickerChordLabel(value.combo) : '';
    const title = off ? blocked : name + (hint ? ' · '+hint : '');
    return '<span class="rb-entry"><button class="actionKey'+(glyph?' rb-glyph':'')+'" draggable="'+ !off +
      '" data-bind="'+index+'" title="'+esc(title)+'" aria-label="'+esc(name)+'" '+(off?'disabled':'')+'>'+
      esc(glyph||name) + (hint?'<small>'+esc(hint)+'</small>':'') + '</button>' +
      (custom ? '<button class="rb-edit" aria-label="Edit '+esc(name)+'" data-edit-binding="'+index+'">'+icon('edit',13)+'</button>':'')+
      '</span>';
  }).join('') || '<p>No matching actions. Try a key name, symbol or shortcut.</p>';
}
function mouseTools() {
  return '<div class="rb-mouse">'+[['mouseSpeed','Move speed',mouseSpeed,64],['wheelSpeed','Scroll steps',wheelSpeed,8]].map(([id,label,value,max])=>
    '<label>'+label+' <input type="range" min="1" max="'+max+'" value="'+value+'" id="'+id+'"><output>'+value+'</output></label>').join('') +
    '<label title="Accelerate over the first half second while held">Variable speed '+toggle('variable-speed',variableSpeed,'Variable speed')+'</label></div>';
}
action['variable-speed']=()=>{ variableSpeed=!variableSpeed; render(); };
function remap(s) {
  if (!trialReady()) mapTrial = null;
  if (!keyboardCapabilities.currentReport().available.fn || extraSource) mapLayer = 'map';
  const fn = mapLayer==='fn', i = first(), hid = sourceHid(), reason = extraSource ? '' : bindingReason(s,i);
  const value = mapValue(s,i,fn,extraSource), off = !!reason;
  const currentIndex = choices.findIndex(c=>eq(takeMap(c),value));
  const trial = mapTrial ? '<section class="rb-trial"><div><b>Try in app</b><output id="remap-result" aria-live="polite">'+
    esc(mapTrial.last)+'</output><small>Original keys only. Output stays inside this preview.</small></div>'+
    '<div class="rb-track"><i id="remap-dot"></i></div><div class="buttons">'+btn('remap-discard','Discard')+
    btn('remap-apply','Apply ('+mapTrial.changes.size+')','check','primary',!mapTrial.changes.size)+'</div></section>' : '';
  return '<article class="wide rb-work"><div class="rb-line"><h2>Key bindings</h2><div class="layer-switch">'+
    ['Main','Fn'].map((name,n)=>'<button class="btn" data-do="map-'+name.toLowerCase()+'" aria-pressed="'+(!!n===fn)+'" '+
      (n && (!keyboardCapabilities.currentReport().available.fn || extraSource)?'disabled':'')+'>'+name+' layer</button>').join('')+
    '</div><span class="grow"></span><div class="rb-global" title="'+(current==='device'?'Use a local profile to share remaps':'Share only your bindings across linked profiles')+'">'+
    'Global Remap '+toggle('remap-link',!!active().linked,'Link to Global Remap',current==='device'||!!mapTrial)+'</div>'+
    (mapTrial?'':btn('remap-try','Try in app','test'))+'</div>'+trial+
    '<div class="rb-line rb-current"><div class="bind-display"><strong>'+esc(extraSource?sourceName(hid):byId[i].label)+'</strong>'+
    icon('right',19)+'<div class="value">'+esc(remapName(value,fn))+'</div></div>'+
    (!dev?'<select aria-label="Source key" id="extra-source">'+option(0,'On keyboard',extraSource)+
    extraKeys().filter(c=>desktopSource(c[1])).map(c=>option(c[1],c[0],extraSource)).join('')+'</select>':'')+
    '<span class="grow"></span><select id="assign" aria-label="Key assignment" '+(off?'disabled':'')+'>'+
    option(-1,'Select assignment',currentIndex)+Object.entries(mapGroups).map(([g,arr])=>'<optgroup label="'+esc(g)+'">'+
    arr.map(c=>option(choices.indexOf(c),c[0],currentIndex).replace('<option ',unavailableBinding(takeMap(c),hid)?'<option disabled ':'<option ')).join('')+'</optgroup>').join('')+'</select>'+
    btn('original',fn?'Pass through':'Reset key','undo','',off)+
    (fn?'':btn('disable-key','Disable key','close','',off||!keyboardCapabilities.currentReport().editing||!!extraSource))+
    '</div>'+(off?'<p>'+esc(reason)+'</p>':(!desktopSource(hid) && !fn ? '<p>Windows reserves this source key. Choose a letter, digit or arrow for software actions.</p>':''))+'</article>'+
    '<article class="wide rb-picker"><div class="rb-left"><div class="rb-nav" aria-label="Action category">'+
    bindingCategories.map(g=>'<button data-rb-cat="'+g+'" aria-pressed="'+(mapFilter===g&&!bindingTerm)+'">'+esc(g)+'</button>').join('')+
    '</div></div><div class="rb-body"><div class="map-filters"><input type="search" id="binding-search" value="'+esc(bindingTerm)+
    '" placeholder="Search keys and actions" aria-label="Search assignments">'+btn('shortcut','Combination key','plus','',off)+'</div>'+
    '<div id="rb-tools">'+(!bindingTerm ? (mapFilter==='Mouse'?mouseTools():pickerTools(mapFilter)):'')+'</div>'+
    '<div id="bindings">'+bindingList()+'</div></div></article>'+companion.card();
}
document.addEventListener('input',e=>{
  const t=e.target;
  if (view!=='remap' || !$('#bindings')) return;
  if (t.id==='binding-search') {
    bindingTerm=t.value;
    $$('.rb-nav button').forEach(b=>b.setAttribute('aria-pressed',String(!bindingTerm&&mapFilter===b.dataset.rbCat)));
    $('#rb-tools').innerHTML=bindingTerm?'':(mapFilter==='Mouse'?mouseTools():pickerTools(mapFilter));
  } else if (t.id==='mouseSpeed' || t.id==='wheelSpeed') {
    if (t.id==='mouseSpeed') mouseSpeed=+t.value;
    else wheelSpeed=+t.value;
    t.nextElementSibling.textContent=t.value;
  } else return;
  $('#bindings').innerHTML=bindingList();
});
document.addEventListener('change',e=>{
  if (e.target.id==='extra-source') { extraSource=+e.target.value; render(); }
});
document.addEventListener('click',e=>{
  if (busy||view!=='remap'||dlg.open) return;
  const b=e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.dataset.rbCat) { mapFilter=b.dataset.rbCat; bindingTerm=''; render(); }
  if (b.dataset.editBinding) editPickerItem(menuItems[+b.dataset.editBinding].custom);
  if (b.dataset.bind) {
    const item=menuItems[+b.dataset.bind];
    if (item) writeBinding(first(), item.value);
  }
});
document.addEventListener('dragstart',e=>{
  const b=e.target.closest('[data-bind]');
  if (!b || b.disabled || view!=='remap') return;
  dragBinding=+b.dataset.bind;
  e.dataTransfer.effectAllowed='copy';
  e.dataTransfer.setData('text/plain', b.innerText);
});
function endDrop(){
  dragBinding=-1; $$('.dropping').forEach(b=>b.classList.remove('dropping'));
}
document.addEventListener('dragend',endDrop);
$('#board').addEventListener('dragover',e=>{
  const b=e.target.closest('.key');
  if (!b || dragBinding<0) return;
  e.preventDefault(); e.dataTransfer.dropEffect='copy';
  $$('.dropping').forEach(k=>k.classList.remove('dropping')); b.classList.add('dropping');
});
$('#board').addEventListener('drop',e=>{
  const b=e.target.closest('.key');
  if (!b || dragBinding<0 || busy || view!=='remap') return;
  e.preventDefault(); const item=menuItems[dragBinding]; endDrop(); extraSource=0;
  if (item) writeBinding(+b.dataset.key,item.value);
});
// These assignments stay in the profile, outside the USB patch. A browser
// export contains data only. Imports, reconnects and startup cannot arm them.
const companion = (() => {
  const desktop = () => typeof windowsRemap !== 'undefined' && desktopPad();
  const rows = () => {
    const items = {...active().patch.companion};
    if (!dev) for (const [i,key] of Object.entries(active().patch.keys)) {
      const hid = byId[i]?.hid;
      if (hid && key.map && isUserMapping(key.map) && !eq(key.map,originalKey(hid)) && key.map[2])
        items[hid] ??= key.map;
    }
    return Object.entries(items);
  };
  const stop = () => { if (desktop()) windowsRemap.stop(); };
  const validate = () => {
    if (!trialReady()) mapTrial=null;
    if (view!=='remap' || dev) extraSource=0;
    if (desktop()) windowsRemap.validate(rows());
  };
  action['rb-export']=()=>exportProfile({name:active().name+' bindings',focus:[first()],patch:remapOnly(active().patch)});
  action['rb-start']=()=>{ if (desktop() && !mapTrial) windowsRemap.review(rows()); };
  action['rb-stop']=()=>{stop();render();};
  function card(){
    const actions = rows(), live = desktop() && windowsRemap.running();
    const chips = actions.map(([id,v])=>'<button class="rb-chip" data-rb-source="'+id+'">'+esc(sourceName(+id))+' → <strong>'+esc(remapName(v))+'</strong></button>').join('');
    return '<article class="wide rb-service"><div class="rb-status"><h2>Windows actions</h2>'+
      (live ? '<small>Active · F12 to stop</small>':'')+'<span class="grow"></span>'+
      btn('rb-export','Export remap','download','',!!mapTrial)+
      (live ? btn('rb-stop','Stop actions','close','danger') :
        btn('rb-start','Start actions','bolt','primary',!!mapTrial || !desktop() || !actions.length))+
      '</div><p>'+(desktop()?'While enabled, these keys work across apps. Keep Opentility open. Press F12 to stop.':
      'Try actions here, then export your remap and import it in Opentility on Windows to use it across apps.')+
      (current==='device'?' Export before disconnecting to keep software actions.':'')+
      '</p>'+(chips?'<div class="rb-actions">'+chips+'</div>':'')+'</article>';
  }
  document.addEventListener('click',e=>{
    const hid=+e.target.closest('[data-rb-source]')?.dataset.rbSource;
    if (!hid || busy || dlg.open) return;
    const key=keys.find(k=>k.hid===hid);
    extraSource=key?0:hid;
    if (key) selection([key.i]);
    mapLayer='map';render();$('.rb-work')?.scrollIntoView({block:'nearest'});
  });
  return {validate,stop,card};
})();
