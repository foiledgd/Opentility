// Offline layout exchange. Do not infer a USB protocol from a name or VID/PID.
// VIA definitions use KLE coordinates. Save + Load files use matrix order.
function validateVia(value) {
  const bad = () => { throw Error('Invalid layout. Check key positions, matrix size and layer lengths.'); };
  if (!value || !Array.isArray(value.keys) || !value.keys.length || value.keys.length > 256) bad();
  const unique = new Set(), matrix = new Set();
  const keys = value.keys.map(k => {
    if (!k || ![k.x,k.y,k.w,k.h].every(Number.isFinite) ||
        k.w < .25 || k.h < .25 || k.x < 0 || k.y < 0 || k.x+k.w > 40 || k.y+k.h > 24 ||
        ![k.row,k.col].every(i=>Number.isInteger(i) && i>=0 && i<64) ||
        typeof k.code !== 'string' || Object.hasOwn(Object.prototype,k.code) || !/^[A-Za-z][\w-]{0,47}$/.test(k.code) ||
        typeof k.label !== 'string' || !/^[^\x00-\x1f\x7f<>]{1,18}$/u.test(k.label)) bad();
    const id = k.row+','+k.col;
    if (matrix.has(id) || unique.has(k.code)) bad();
    matrix.add(id); unique.add(k.code);
    return {x:k.x,y:k.y,w:k.w,h:k.h,row:k.row,col:k.col,code:k.code,label:k.label};
  });
  const out = { keys };
  if (value.usb !== undefined) {
    const {vendorId,productId,rows,cols,lights} = value.usb || {};
    if (![vendorId,productId].every(n=>Number.isInteger(n) && n>0 && n<=65535) ||
        ![rows,cols].every(n=>Number.isInteger(n) && n>0 && n<=64) || rows*cols>512 ||
        keys.some(k=>k.row>=rows || k.col>=cols) ||
        (value.vendorProductId!==undefined && value.vendorProductId!==vendorId*65536+productId)) bad();
    out.usb={vendorId,productId,rows,cols,lights:Array.isArray(lights) ?
      [...new Set(lights.filter(id=>id===1 || id===2 || id===3))] : []};
  }
  if (value.layers !== undefined) {
    const a = value.layers;
    if (!Array.isArray(a) || !a.length || a.length>32 || !Array.isArray(a[0]) ||
        !a[0].length || a[0].length>512 || a.length*a[0].length>8192 ||
        a.some(layer=>!Array.isArray(layer) || layer.length!==a[0].length ||
          layer.some(k=>typeof k!=='string' || !/^[a-zA-Z0-9_(), +|.-]{1,80}$/.test(k)))) bad();
    out.layers = a.map(layer=>layer.slice());
  }
  if (Number.isInteger(value.vendorProductId) && value.vendorProductId>=0 && value.vendorProductId<=0xffffffff)
    out.vendorProductId = value.vendorProductId;
  for (const f of ['keyboard','layout','keymap']) if (typeof value[f]==='string' && /^[\w./-]{1,96}$/.test(value[f])) out[f]=value[f];
  return out;
}
function viaLegend(raw) {
  const k = raw.replace(/^KC_/,'');
  if (/^[A-Z]$/.test(k)) return ['Key'+k,k];
  if (/^\d$/.test(k)) return ['Digit'+k,k];
  if (/^F([1-9]|1\d|2[0-4])$/.test(k)) return [k,k];
  if (/^(?:P|KP_)\d$/.test(k)) return ['Numpad'+k.at(-1),k.at(-1)];
  const codes = {
    ESC:'Escape',ENT:'Enter',BSPC:'Backspace',SPC:'Space',TAB:'Tab',CAPS:'CapsLock',
    MINS:'Minus',EQL:'Equal',LBRC:'BracketLeft',RBRC:'BracketRight',BSLS:'Backslash',
    SCLN:'Semicolon',QUOT:'Quote',GRV:'Backquote',COMM:'Comma',DOT:'Period',SLSH:'Slash',
    LCTL:'ControlLeft',RCTL:'ControlRight',LSFT:'ShiftLeft',RSFT:'ShiftRight',LALT:'AltLeft',
    RALT:'AltRight',LGUI:'MetaLeft',RGUI:'MetaRight',APP:'ContextMenu',NUBS:'IntlBackslash',
    LEFT:'ArrowLeft',RGHT:'ArrowRight',UP:'ArrowUp',DOWN:'ArrowDown',PGUP:'PageUp',PGDN:'PageDown',
    HOME:'Home',END:'End',INS:'Insert',DEL:'Delete',PSCR:'PrintScreen',SCRL:'ScrollLock',
    PAUS:'Pause',NUM:'NumLock',PSLS:'NumpadDivide',PAST:'NumpadMultiply',PMNS:'NumpadSubtract',
    PPLS:'NumpadAdd',PENT:'NumpadEnter',PDOT:'NumpadDecimal',VOLD:'AudioVolumeDown',
    VOLU:'AudioVolumeUp',MUTE:'AudioVolumeMute',MPLY:'MediaPlayPause',MPRV:'MediaTrackPrevious',MNXT:'MediaTrackNext'
  };
  const direct = Object.values(codes).find(code=>code.toUpperCase()===k.replaceAll('_',''));
  const alias = ({RIGHT:'RGHT',LCTRL:'LCTL',RCTRL:'RCTL',LSHIFT:'LSFT',RSHIFT:'RSFT',
    ENTER:'ENT',ESCAPE:'ESC',SPACE:'SPC',BACKSPACE:'BSPC',DELETE:'DEL',INSERT:'INS'})[k] || k;
  const short = ({LEFT:'←',RGHT:'→',UP:'↑',DOWN:'↓',MINS:'-',EQL:'=',LBRC:'[',RBRC:']',
    BSLS:'\\',SCLN:';',QUOT:"'",GRV:'`',COMM:',',DOT:'.',SLSH:'/',SPC:'Space',ENT:'Enter'})[alias];
  return [Object.hasOwn(codes,alias) ? codes[alias] : direct,short || k.slice(0,8)];
}
function parseVia(definition, saved, columns = 15, layer = 0) {
  if (definition?.format === 'Opentility-layout-1') {
    const {usb,...layout}=definition;
    return validateVia(layout);
  }
  const source = saved || definition;
  if (!definition || !source || typeof source !== 'object') throw Error('Choose a keyboard definition or a saved keymap.');
  const layers = source.layers;
  if (saved && !layers) throw Error('The second file needs a layers array.');
  if (layers && !Array.isArray(layers[layer])) throw Error('Choose a layer included in your keymap.');
  const points = [], codes = new Set();
  const add = (x,y,w,h,row,col,index) => {
    let raw = layers?.[layer]?.[index];
    if (layers && typeof raw !== 'string') throw Error('Keymap length does not match this keyboard.');
    if (layer && ['KC_TRNS','_______','KC_TRANSPARENT'].includes(raw)) raw = layers[0][index];
    const [key,label] = raw ? viaLegend(raw) : [null,row+','+col];
    const code = key && !codes.has(key) ? key : 'ViaRow'+row+'Col'+col;
    codes.add(code);
    points.push({x,y,w,h,row,col,code,label});
    if (points.length>256) throw Error('This layout has more than 256 keys.');
  };
  if (definition?.layouts?.keymap) {
    const {rows,cols} = definition.matrix || {};
    if (![rows,cols].every(n=>Number.isInteger(n) && n>=1 && n<=64) ||
        !Array.isArray(definition.layouts.keymap)) throw Error('Missing VIA matrix dimensions.');
    if (layers && layers[0].length!==rows*cols) throw Error('Use the matching VIA Save + Load file for this matrix.');
    if (definition.vendorId && definition.productId && Number.isInteger(source.vendorProductId) &&
        Number(definition.vendorId)*65536+Number(definition.productId)!==source.vendorProductId)
      throw Error('These files belong to different keyboards.');
    let y=0;
    for (const line of definition.layouts.keymap) {
      if (!Array.isArray(line)) throw Error('Use a VIA definition with KLE key rows.');
      let x=0,w=1,h=1;
      for (const item of line) {
        if (typeof item==='string') {
          const [position,...extra] = item.split('\n');
          const match = /^(\d+),\s*(\d+)$/.exec(position.trim());
          const option = extra.find(v=>/^\d+,\s*\d+$/.test(v));
          if (match && (!option || +option.split(',')[1]===0)) {
            const r=+match[1], c=+match[2];
            if (r>=rows || c>=cols) throw Error('A key falls outside the VIA matrix.');
            add(x,y,w,h,r,c,r*cols+c);
          }
          x+=w; w=h=1;
        } else {
          if (!item || typeof item!=='object' || item.r || item.rx || item.ry || item.d)
            throw Error('Choose an unrotated VIA keyboard layout.');
          x+=item.x??0; y+=item.y??0; w=item.w??w; h=item.h??h;
        }
      }
      y++;
    }
  } else if (definition?.layouts) {
    const qmk = definition.layouts[source.layout || Object.keys(definition.layouts)[0]]?.layout;
    if (!Array.isArray(qmk) || (layers && layers[0].length!==qmk.length))
      throw Error('Choose the corresponding QMK layout and keymap.');
    qmk.forEach(({x,y,w=1,h=1,r,matrix},i)=>{
      if (r || !Array.isArray(matrix)) throw Error('QMK layouts need unrotated keys and matrix positions.');
      add(x,y,w,h,matrix[0],matrix[1],i);
    });
  } else {
    if (!layers || !Number.isInteger(columns) || columns<1 || columns>40)
      throw Error('Choose a VIA or QMK JSON file and set the grid width to 1–40.');
    layers[layer].forEach((k,i)=>{
      if (!['KC_NO','XXXXXXX'].includes(k)) add(i%columns,Math.floor(i/columns),1,1,Math.floor(i/columns),i%columns,i);
    });
  }
  const result = {...source,keys:points};
  delete result.usb;
  if (definition?.layouts?.keymap) {
    const vendorId=Number(definition.vendorId),productId=Number(definition.productId);
    const {rows,cols}=definition.matrix;
    if ([vendorId,productId].every(id=>Number.isInteger(id)&&id>0&&id<=65535) && rows*cols<=512)
      result.usb={vendorId,productId,rows,cols,lights:typeof ViaLights!=='undefined' ? ViaLights.channels(definition):[]};
  }
  return validateVia(result);
}
action['via-open'] = () => {
  modal('Import a VIA or QMK layout',
    '<p>Choose a VIA definition or QMK keyboard JSON. Pair it with a saved keymap for live highlights, or assign matrix positions later in Edit layout.</p>'+
    '<div style="display:grid;gap:12px"><label style="display:grid;gap:4px">Layout or keymap<input type="file" id="via-file" accept=".json"></label>'+
    '<label style="display:grid;gap:4px">Matching keymap (optional)<input type="file" id="via-pair" accept=".json"></label></div>'+
    '<p>Keymap alone uses a grid in file order. Default physical options only. Use unrotated layouts.</p>'+
    '<div style="display:flex;gap:12px;flex-wrap:wrap"><label>Grid columns <input style="width:70px" type="number" id="via-cols" min="1" max="40" value="15"></label> '+
    '<label>Layer <input style="width:70px" type="number" id="via-layer" min="0" max="31" value="0"></label></div>'+
    '<label class="make-board">Keyboard name<input type="text" id="via-name" maxlength="48" placeholder="My keyboard"></label>'+
    '<p id="via-status" role="status">Files stay local. No macros or firmware changes.</p>'+
    '<div class="dlgfoot">'+btn('cancel','Cancel')+btn('via-hardware','Edit VIA keyboard','usb')+'<button id="via-use" class="btn primary" disabled>Use layout</button></div>');
  const file=$('#via-file'), pair=$('#via-pair'), status=$('#via-status'), use=$('#via-use');
  const read=async f=>{
    if (!f) return null;
    if (f.size>512000) throw Error('Choose a JSON file under 500 KB.');
    return JSON.parse(await f.text());
  };
  let revision=0;
  const preview=async()=>{
    const id=++revision;
    use.disabled=true;
    try {
      const [def,map]=await Promise.all([read(file.files[0]),read(pair.files[0])]);
      if (id!==revision || !file.isConnected) return;
      const via=parseVia(def,map,+$('#via-cols').value,+$('#via-layer').value);
      const name=String(def.name||def.keyboard_name||def.keyboard||file.files[0].name.replace(/\.json$/i,'')).slice(0,48);
      const field=$('#via-name');
      if (!field.value || field.value===field.dataset.auto) field.value=name;
      field.dataset.auto=name;
      const n=via.keys.filter(k=>!k.code.startsWith('ViaRow')).length;
      status.textContent=name+' · '+via.keys.length+' keys · '+n+' distinct key codes. '+(n<via.keys.length?'Unknown and duplicate outputs are labels only.':'');
      use.disabled=false;
      use.onclick=()=>{
        try {
          const model=addCustomKeyboard(field.value.trim(),'via',{via});
          chooseModel(catalogItems.indexOf(model));
        } catch(e) { status.textContent=e.message; }
      };
    } catch(e) { if (id===revision) status.textContent=e.message; }
  };
  for (const el of [file,pair,$('#via-cols'),$('#via-layer')]) el.onchange=preview;
};
action['via-export'] = () => {
  const m=modelInfo();
  if (!m.via) return;
  const data={format:'Opentility-layout-1',name:m.label||m.name,...validateVia(m.via)};
  delete data.usb; // Hardware access requires the original VIA definition.
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  link.download='Opentility-'+data.name.replace(/[^a-zA-Z0-9_-]+/g,'-')+'-layout.json';
  link.click();
  toast('Original layout exported','Designer changes stay on this device.');
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
};
