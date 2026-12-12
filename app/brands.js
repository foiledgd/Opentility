// Catalogue metadata is for local layout selection only. Neither the name
// nor an imported file can enable writes. VIA metadata is checked against USB.
const heroBoards = [['AULA','https://www.aulastar.com/aula-hub/',[
  ['HERO 68 HE','65'],['HERO 68 HE Pro','65'],['HERO 68 HE Ultra','65'],
  ['HERO 68 Mini','65'],['HERO 68 Mini Air','65'],['HERO 68 Air','65'],
  ['HERO 68 XS','65'],['HERO 75 HE','75'],['HERO 84 HE','75']
]]];
const keyboardLibrary = (() => {
  const localKey = 'opentility.custom-keyboards.v1';
  const names = { full:'Full size', iso:'ISO', '96':'96%', tkl:'Tenkeyless', '75':'75%', '65':'65%', '60':'60%', via:'VIA layout',uwu:'3 keys' };
  const cleanLabel = name => typeof name === 'string' ? name.replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069]/g,'').trim().slice(0,48) : '';
  function add(groups, budget=false) {
    const existing = new Set(catalogItems.map(m=>m.name.toUpperCase()));
    for (const [brand,link,models] of groups)
      for (const [label,layout] of models) {
        const name=brand+' '+label;
        if (existing.has(name.toUpperCase())) continue;
        existing.add(name.toUpperCase());
        const url=/^https:\/\//.test(link) ? link : '';
        catalogItems.push({brand,name,label,layout:brand==='Wooting' && label.startsWith('UwU')?'uwu':layout,url,kind:'Layout',size:names[brand==='Wooting' && label.startsWith('UwU')?'uwu':layout],budget});
      }
  }
  add(heroBoards,true);
  add(mainstreamBoards);
  add(enthusiastBoards);
  add(budgetBoards,true);
  function fromDisk(m) {
    const label=cleanLabel(m?.label);
    if (!label || !/^custom-[a-f0-9-]{36}$/.test(m.name)) throw Error('Invalid custom keyboard.');
    const via=m.via ? validateVia(m.via) : null;
    const layout=via?'via':m.layout;
    if (!(layout in names) || !Object.hasOwn(names,layout) || (layout==='via'&&!via)) throw Error('Choose a keyboard size.');
    return {name:m.name,label,layout,custom:true,brand:'Custom',kind:'Custom',size:names[layout],url:'',...(via?{via}:{})};
  }
  function saved(){ return catalogItems.filter(m=>m.custom); }
  function save() {
    const text=JSON.stringify(saved());
    if (text.length>1800000) throw Error('Custom keyboards exceed local storage limits. Remove an unused layout first.');
    localStorage.setItem(localKey,text);
  }
  function insert(m) {
    if (saved().length>=64) throw Error('You can keep up to 64 custom keyboards.');
    if (saved().some(x=>x.label.toLowerCase()===m.label.toLowerCase())) throw Error('Choose a different name for this keyboard.');
    catalogItems.push(m);
    try { save(); } catch (e) {catalogItems.pop();throw e;}
    return m;
  }
  try {
    const rows=JSON.parse(localStorage.getItem(localKey));
    if (Array.isArray(rows)) for (const item of rows.slice(0,64)) {
      try {
        const clean=fromDisk(item);
        if (!catalogItems.some(m=>m.name===clean.name)) catalogItems.push(clean);
      } catch {}
    }
  } catch {}
  function create(label,layout,extra={}) {
    return insert(fromDisk({name:'custom-'+newId(),label,layout,via:extra?.via}));
  }
  function editor(m=null) {
    const editing=!!m;
    const choices=digitalLayouts.map(x=>option(x.id,x.label,m?.layout||'75')).join('');
    modal(editing?'Edit custom keyboard':'Add custom keyboard',
      '<div class="make-board"><label for="custom-name">Keyboard name</label>'+
      '<input id="custom-name" autocomplete="off" maxlength="48" placeholder="My split keyboard" value="'+esc(m?.label||'')+'">'+
      (m?.via ? '<p>Imported VIA layout · '+m.via.keys.length+' keys</p>' : '<label for="custom-size">Starting layout</label><select id="custom-size">'+choices+'</select>')+
      '<p>Fine-tune the keys in Key Tester. Custom boards use digital input until a supported USB controller is detected.</p>'+
      '<p id="custom-error" role="alert"></p></div><div class="dlgfoot">'+
      (editing ? btn('custom-remove','Delete','trash','danger') : '')+
      btn('models','Back')+btn('custom-create',editing?'Save changes':'Create keyboard','check','primary')+'</div>');
    action['custom-create']=()=>{
      try {
        const label=cleanLabel($('#custom-name').value),layout=$('#custom-size')?.value||'via';
        if (!label) throw Error('Name your keyboard first.');
        if (!editing) return chooseModel(catalogItems.indexOf(create(label,layout)));
        if (saved().some(x=>x!==m && x.label.toLowerCase()===label.toLowerCase())) throw Error('That name is already in use.');
        const i=catalogItems.indexOf(m);
        catalogItems[i]=fromDisk({...m,label,layout});
        try {save();} catch(err){catalogItems[i]=m;throw err;}
        chooseModel(i);
      } catch (e){ $('#custom-error').textContent=e.message; }
    };
    action['custom-remove']=()=>{
      if (!m || !m.custom) return;
      modal('Remove custom keyboard?', '<p>Remove '+esc(m.label)+' from this device? Your profiles will remain available.</p>', 'Remove',()=>{
        const idx=catalogItems.indexOf(m);
        if (idx<0) return;
        catalogItems.splice(idx,1);
        try { save(); } catch(e) {catalogItems.splice(idx,0,m);return explain('Could not remove',e.message);}
        if (prefs.keyboard===m.name) runDigital();
        else render();
        modelPicker();
      },true);
    };
    $('#custom-name').focus();
    $('#custom-name').addEventListener('keydown',e=>{if(e.key==='Enter') { e.preventDefault();action['custom-create'](); }});
  }
  return {create,editor,saved,fromDisk,save};
})();
function addCustomKeyboard(label,layout,extra={}) {return keyboardLibrary.create(label,layout,extra);}
action['custom-new']=()=>keyboardLibrary.editor();
document.addEventListener('click',e=>{
  const edit=e.target.closest('[data-custom-board]');
  if (edit && !busy) keyboardLibrary.editor(catalogItems[Number(edit.dataset.customBoard)]);
});
// In software mode the remap surface uses the selected model or imported
// geometry. Never translate a digital position to a USB matrix address.
function remapSurface(s) {
  $('#digital-bindings')?.remove();
  if (view!=='remap' || supportedEditor()) return;
  $('#overview').hidden=true;
  const section=document.createElement('div');
  section.id='digital-bindings';
  const model=modelInfo(), tmp=document.createElement('template');
  tmp.innerHTML=universalPanel(model,travelDevice?.board || boardsFor(model.name)[0] || null);
  const wrap=tmp.content.querySelector('.u-plate-wrap');
  section.append(wrap);
  const rows=[];
  for (const key of wrap.querySelectorAll('[data-ut-key]')) {
    const hid=pickerSource(key.dataset.utKey);
    const active=desktopSource(hid);
    key.disabled=!active;
    if (!active) {key.title='No Windows action source for this key'; continue;}
    key.dataset.rbHid=hid;
    const source=keys.find(k=>k.hid===hid);
    const value=mapValue(s,source?.i,false,source?0:hid);
    const changed=!eq(value,originalKey(hid));
    if (changed) {
      const name=remapName(value);
      key.title+=' → '+name;
      key.classList.add('assigned');
      key.querySelector('b').textContent=name.length>12?name.slice(0,10)+'…':name;
    }
    key.setAttribute('aria-label','Remap '+key.title);
    key.tabIndex=0;
    rows.push([key,hid]);
  }
  function select(hid) {
    const k=keys.find(k=>k.hid===hid);
    extraSource=k?0:hid;
    if (k) selection([k.i]);
    mapLayer='map';
  }
  if (rows.length && !rows.some(([,hid])=>hid===sourceHid()) && !extraSource) select(rows[0][1]);
  for (const [key,hid] of rows) {
    key.classList.toggle('selected',hid===sourceHid());
    key.onclick=()=>{if(!busy){select(hid);render();}};
    key.ondragover=e=>{if(dragBinding>=0){e.preventDefault();key.classList.add('dropping');}};
    key.ondragleave=()=>key.classList.remove('dropping');
    key.ondrop=e=>{
      const item=menuItems[dragBinding];
      if(!item||busy)return;
      e.preventDefault();endDrop();select(hid);writeBinding(first(),item.value);
    };
  }
  $('#hint').before(section);
}
