// A VIA connection belongs to this dialog. Neither digital templates nor the
// user's locally edited key labels are used to select physical matrix positions.
(() => {
  const hex = n => n.toString(16).toUpperCase().padStart(4, '0');
  const pair = d => hex(d.vendorId) + ' · ' + hex(d.productId);
  const range = (a, b) => Array.from({length:b-a+1}, (_,i)=>a+i);
  const groups = {
    Letters:range(4,29), '123 & symbols':[...range(30,39), ...range(45,56), 100],
    Controls:[...range(40,44), 57, ...range(224,231), 101],
    Navigation:range(70,82), Function:[...range(58,69), ...range(104,115)],
    Numpad:[...range(83,99), 103],
  };
  const names = {
    ...Object.fromEntries(choices.filter(k=>!k[2]).map(([name,code])=>[code,name])),
    0:'Empty', 1:'Transparent', 50:'ISO #', 100:'ISO \\', 101:'Menu', 103:'Num =',
    224:'L-Ctrl',225:'L-Shift',226:'L-Alt',227:'L-Win',228:'R-Ctrl',229:'R-Shift',230:'R-Alt',231:'R-Win',
  };
  const keyName = n => names[n] || '0x'+hex(n);
  const capName = n => ({
    0:'–', 1:'▽', 42:'Bksp',44:'Space', 53:'`',70:'PrtSc',71:'ScrLk',73:'Ins',
    75:'PgUp',78:'PgDn',79:'→',80:'←',81:'↓',82:'↑',83:'Num',88:'N-Ent',
  })[n] || keyName(n).replace(/^Num /,'N');
  const button = (id,text,ico='',primary=false) =>
    '<button type="button" class="btn'+(primary?' primary':'')+'" id="vh-'+id+'">'+
    (ico?icon(ico,16):'')+esc(text)+'</button>';

  function open(device=null) {
    if (busy || typeof GALLERY_ONLY !== 'undefined' && GALLERY_ONLY) return;
    if (padSource()) return explain('VIA keyboard','Disconnect the current keyboard before opening the VIA editor.');
    if (padSession.active || padSession.starting || typeof windowsRemap!=='undefined' && windowsRemap.running())
      return explain('VIA keyboard','Stop gamepad output and Windows actions before editing a VIA keyboard.');
    const api = window.ViaHID, defs = window.ViaDefinitions;
    const usb = !!(api && navigator.hid?.requestDevice && window.isSecureContext);
    const model = modelInfo();
    modal('Edit VIA keyboard',
      '<div id="vh-editor"><div id="vh-start">'+
        '<p>Connect a keyboard running VIA firmware by USB. Close other keyboard apps first. Pairing reads the onboard keymap.</p>'+
        '<div id="vh-definition"><div class="vh-row">'+icon('keyboard',29)+
        '<div><strong id="vh-name"></strong><small id="vh-summary" class="vh-label"></small></div>'+
        '<button type="button" class="btn" id="vh-clear">Clear</button></div></div>'+
        button('connect','Find VIA keyboard','usb',true)+
        '<progress id="vh-progress" hidden aria-label="Reading keymap"></progress>'+
        (defs?.list?.length ? '<div id="vh-find"><label for="vh-search">Find a built-in layout</label>'+
          '<input id="vh-search" type="search" autocomplete="off" list="vh-models" placeholder="Search '+defs.list.length.toLocaleString('en')+' VIA layouts">'+
          '<datalist id="vh-models"></datalist></div>':'')+
        '<div id="vh-choose">'+
          '<label for="vh-file">Have a manufacturer’s VIA JSON?</label>'+
          '<input id="vh-file" type="file" accept=".json,application/json">'+
          '<small class="vh-label">Use the exact revision and layout. Your file stays on this device.</small>'+
        '</div></div>'+
        '<div id="vh-live" hidden></div><p id="vh-status" role="status" aria-live="polite"></p>'+
      '</div>');
    const root = $('#vh-editor');
    const el = id => root.querySelector('#vh-'+id);
    let via=null, title='', session=null, lights=null, selected=null, layer=0, section='Letters';
    let working=false, writing=false, closed=false, fileVersion=0;
    const life = new AbortController();
    const alive = () => !closed && root.isConnected && dlg.open;
    const announce = (message,type='') => {
      el('status').textContent=message;
      el('status').dataset.type=type;
    };
    const inactive = () => !alive() || !session?.connected;
    const rowIndex = k => k.row * session.cols + k.col;
    const current = k => session.keymap[layer][rowIndex(k)];
    const initial = k => session.backup().keymap[layer][rowIndex(k)];
    const sameDevice = (layout,device) => !!(layout && device && layout.usb.vendorId===device.vendorId &&
      layout.usb.productId===device.productId);
    function cleanup() {
      if (closed) return;
      closed=true;
      watch.disconnect();
      lights?.destroy();
      life.abort();
      void session?.close();
    }
    // modal() reuses the same <dialog>. An older queued 'close' event can
    // arrive after this view opens, so observe ownership instead.
    const watch = new MutationObserver(()=>{ if (!alive()) cleanup(); });
    watch.observe(dlg,{attributes:true,attributeFilter:['open'],childList:true});
    window.addEventListener('pagehide',cleanup,{signal:life.signal,once:true});
    function guardClose(e) {
      if (!alive() || !(writing || lights?.busy)) return;
      if (e.type==='click' && e.target!==dlg && !e.target.closest('[data-do="cancel"]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      announce('Wait for the keyboard to finish saving.');
    }
    dlg.addEventListener('click',guardClose,{capture:true,signal:life.signal});
    dlg.addEventListener('cancel',guardClose,{signal:life.signal});

    function ready() {
      el('name').textContent=title || device?.productName || 'Automatic detection';
      el('summary').textContent=via ? pair(via.usb)+' · '+via.keys.length+' keys · '+via.usb.rows+' × '+via.usb.cols+' matrix' :
        device ? pair(device)+' · Definition needed' : 'Opentility looks for a matching USB definition.';
      if (el('search')) el('search').disabled=working;
      el('clear').hidden=!(via || device || el('search')?.value);
      el('clear').disabled=el('file').disabled=working;
      el('connect').disabled=!usb || working || !!((device || el('search')?.value) && !via);
      el('connect').innerHTML=icon('usb',16)+(working?'Connecting…':via?'Read VIA keyboard':'Find VIA keyboard');
      el('progress').hidden=!working;
      if (!usb) announce('Open this page directly in desktop Chrome or Edge with WebHID enabled.','error');
    }
    function choose(layout,name) {
      if (!api.supports(layout))
        throw Error('Choose a VIA definition with USB IDs and a physical key matrix. A keymap alone cannot identify hardware.');
      if (device && !sameDevice(layout,device))
        throw Error('This file does not match the selected USB keyboard. Choose the exact revision or clear the selection.');
      via=layout;
      title=String(name || 'VIA keyboard').slice(0,90);
    }
    function useDefinition(raw) {
      if (!Array.isArray(raw?.layouts?.keymap)) throw Error('Choose the manufacturer’s VIA definition JSON with a key layout.');
      choose(parseVia(raw),raw.name);
    }
    el('clear').onclick=()=>{
      if (working) return;
      ++fileVersion;
      el('file').value='';
      if (el('search')) el('search').value='';
      device=via=null;
      title='';
      announce('');
      ready();
    };
    if (el('search')) {
      const search=el('search');
      search.onfocus=()=>{
        if (!el('models').firstChild)
          el('models').innerHTML=defs.list.map(n=>'<option value="'+esc(n)+'"></option>').join('');
      };
      search.oninput=()=>{
        if (working) return;
        ++fileVersion;
        el('file').value='';
        via=null;
        title='';
        const match=defs.get(search.value);
        if (match) {
          try {
            useDefinition(match);
            announce('USB IDs must match this exact keyboard revision.');
          } catch(e) { announce(e.message,'error'); }
        } else announce(search.value?'Select an exact layout from the list or clear the search to detect automatically.':'');
        ready();
      };
    }
    el('file').onchange=async event=>{
      if (working) return;
      const file=event.target.files[0];
      if (!file) return;
      const id=++fileVersion;
      if (el('search')) el('search').value='';
      via=null;
      title='';
      el('connect').disabled=true;
      try {
        if (file.size>512000) throw Error('Choose a VIA definition under 500 KB.');
        const raw=JSON.parse(await file.text());
        if (id!==fileVersion || !alive()) return;
        useDefinition(raw);
        announce('Definition loaded. Check that the revision and key layout match your keyboard.');
      } catch (e) {
        if (id!==fileVersion || !alive()) return;
        announce(e instanceof SyntaxError ? 'Choose a valid VIA JSON file.' : e.message,'error');
        el('file').value='';
      }
      ready();
    };
    function disconnected(message) {
      if (!alive()) return;
      lights?.destroy();
      lights=null;
      if (el('keys')) {
        el('keys').disabled=el('light-lock').disabled=true;
        el('connected').textContent='Disconnected';
        el('connected').classList.remove('vh-connection');
        el('disconnect').textContent='Close';
      }
      announce(message || 'Keyboard disconnected. Reopen the VIA editor to reconnect.','error');
    }
    async function connect() {
      if (!alive() || working || !usb || session) return;
      working=true;
      el('progress').removeAttribute('value');
      announce(device?'Checking the USB interface…':'Choose a VIA keyboard in the browser prompt.');
      ready();
      try {
        if (!via) {
          if (!device) device=await api.pick();
          if (!alive()) return;
          if (!device) throw Error('No VIA keyboard selected.');
          const match=defs?.match(device);
          if (!match) {
            announce('Upload the matching VIA JSON for this keyboard or clear the selection to try another device.');
            return;
          }
          useDefinition(match);
        }
        session=await api.connect(via,{
          device:device || undefined,
          signal:life.signal,
          onDisconnect:disconnected,
          onProgress:(count,total)=>{
            if (!alive()) return;
            el('progress').max=total;
            el('progress').value=count;
            announce('Reading the onboard keymap… '+Math.round(count/total*100)+'%');
          },
        });
        if (!alive()) { void session.close(); return; }
        connected();
        if (window.ViaLights) {
          try {
            const controller=await window.ViaLights.mount(el('light-lock').firstElementChild,session,via);
            if (inactive()) controller?.destroy();
            else lights=controller;
          } catch {
            if (!inactive()) el('light-lock').firstElementChild.textContent='Lighting is unavailable on this configuration.';
          }
        }
      } catch (e) {
        if (!alive()) return;
        if (session) { void session.close(); disconnected(e.message); }
        else {
          announce(['AbortError','NotFoundError'].includes(e.name)?'No keyboard selected. Try the USB cable and close any other configurator.':e.message,'error');
          if (!via) el('file').value='';
        }
      } finally {
        working=false;
        if (alive() && !session) ready();
        else if (!inactive()) el('keys').disabled=false;
      }
    }
    function connected() {
      root.toggleAttribute('data-ready',true);
      el('start').hidden=true;
      el('live').hidden=false;
      el('live').innerHTML=
        '<div class="vh-row vh-header"><div class="vh-title"><strong id="vh-board-name">'+esc(title||session.name)+'</strong>'+
        '<small class="vh-label"><span id="vh-connected" class="vh-connection">Connected</span> · VIA '+session.protocol+' · '+pair(session)+'</small></div>'+
        button('backup','Original keymap','download')+button('disconnect','Disconnect','usb')+'</div>'+
        '<fieldset id="vh-keys" disabled><div class="vh-row vh-split">'+
        '<label>Layer <select id="vh-layer">'+range(0,session.layerCount-1).map(i=>option(i,i+(i===0?' · Base':''),layer)).join('')+'</select></label>'+
        '<span class="vh-label">Check the default layout against your keyboard before editing.</span></div>'+
        '<div id="vh-grid"></div>'+
        '<div class="vh-row vh-selection"><strong id="vh-source"></strong><span id="vh-where"></span>'+
        button('restore','Restore key','refresh')+button('undo','Undo','undo')+'</div>'+
        '<div class="vh-categories" aria-label="Key groups">'+Object.keys(groups).map(name=>
        '<button type="button" data-vh-group="'+esc(name)+'">'+esc(name)+'</button>').join('')+'</div>'+
        '<div id="vh-outputs"></div></fieldset>'+
        '<fieldset id="vh-light-lock"><section id="via-lights"></section></fieldset>';
      el('light-lock').before(el('status'));
      el('backup').title='Download a copy of all key assignments from the start of this session';
      el('backup').onclick=()=>jsonDownload('Opentility-VIA-'+hex(session.vendorId)+'-'+hex(session.productId)+'-original.json',session.backup());
      el('disconnect').onclick=()=>{ if (!writing && !lights?.busy) dlg.close(); };
      el('layer').onchange=()=>{
        if (working || inactive()) return;
        layer=+el('layer').value;
        selected=null;
        draw();
        explainSelection();
      };
      el('keys').onclick=e=>{
        if (working || inactive()) return;
        const b=e.target.closest('button');
        if (!b || b.disabled) return;
        const d=b.dataset;
        if (d.vhIndex!==undefined) {
          selected=via.keys[+d.vhIndex];
          refresh();
          explainSelection();
        } else if (d.vhGroup!==undefined) {
          section=d.vhGroup;
          outputs();
        } else if (d.vhCode!==undefined) void write('set',+d.vhCode);
        else if (b===el('restore')) void write('restore');
        else if (b===el('undo')) void write('undo');
      };
      draw();
      explainSelection();
    }
    function explainSelection() {
      announce(!selected?'Choose a physical key. Selecting its replacement writes it to the keyboard immediately.':
        !api.writable(current(selected))?'This is a protected firmware action. Choose another key.':
        'Select a replacement below to save it directly to the keyboard.');
    }
    function draw() {
      const w=Math.max(...via.keys.map(k=>k.x+k.w)), h=Math.max(...via.keys.map(k=>k.y+k.h));
      const caps=via.keys.map((k,i)=>
        '<button type="button" class="u-cap" data-vh-index="'+i+'" style="left:'+k.x*100/w+'%;top:'+k.y*100/h+'%;width:'+k.w*100/w+'%;height:'+k.h*100/h+'%"><span><b></b></span></button>');
      el('grid').innerHTML='<div class="u-plate-wrap"><div class="u-plate" style="--u-columns:'+w+';--u-rows:'+h+';--u-max:'+w*61+'px">'+
        '<div class="u-housing"><div class="u-keys">'+caps.join('')+'</div></div></div></div>';
      refresh();
    }
    function refresh() {
      el('layer').value=String(layer);
      el('grid').querySelectorAll('[data-vh-index]').forEach((b,i)=>{
        const k=via.keys[i], value=current(k), name=capName(value);
        b.setAttribute('aria-pressed',String(k===selected));
        b.setAttribute('aria-disabled',String(!api.writable(value)));
        b.title=keyName(value)+' · Row '+k.row+', column '+k.col+(!api.writable(value)?' · Protected':'');
        b.setAttribute('aria-label',b.title);
        b.querySelector('b').textContent=name;
        b.classList.toggle('u-mini',name.length>4);
        b.classList.toggle('vh-edited',value!==initial(k));
      });
      el('source').textContent=selected ? keyName(current(selected)) : 'Choose a key';
      el('where').textContent=selected ? 'Row '+selected.row+' · Column '+selected.col+
        (initial(selected)!==current(selected)?' · Was '+keyName(initial(selected)):'') : '';
      el('restore').disabled=!selected || !api.writable(current(selected)) || !api.writable(initial(selected)) || initial(selected)===current(selected);
      el('undo').disabled=!session.canUndo;
      outputs();
    }
    function outputs() {
      root.querySelectorAll('[data-vh-group]').forEach(b=>b.setAttribute('aria-pressed',String(section===b.dataset.vhGroup)));
      const value=selected?current(selected):null;
      el('outputs').dataset.group=section;
      el('outputs').innerHTML=groups[section].filter(api.assignable).map(code=>
        '<button type="button" class="btn" data-vh-code="'+code+'" aria-pressed="'+(code===value)+'" '+
        (!api.writable(value)||value===code?'disabled':'')+'>'+esc(keyName(code))+'</button>').join('');
    }
    async function write(mode,code) {
      if (inactive() || working) return;
      if (lights?.busy) return announce('Wait for the lighting change to finish.');
      if (mode!=='undo' && (!selected || !api.writable(current(selected)))) return;
      working=writing=true;
      el('keys').disabled=el('light-lock').disabled=el('disconnect').disabled=true;
      announce('Saving and checking the keyboard…');
      try {
        if (mode==='undo') {
          const result=await session.undo();
          layer=result.layer;
          selected=via.keys.find(k=>k.row===result.row && k.col===result.col);
        } else {
          const {row,col}=selected, expected=current(selected);
          if (mode==='restore') await session.restoreKey(layer,row,col,expected);
          else await session.setKey(layer,row,col,code,expected);
        }
        if (!inactive()) announce('Saved live · Layer '+layer+' · '+keyName(current(selected))+' verified on the keyboard.','ok');
      } catch(e) {
        if (!inactive()) announce(e.message,'error');
      } finally {
        working=writing=false;
        if (alive()) el('disconnect').disabled=false;
        if (!inactive()) {
          refresh();
          el('keys').disabled=el('light-lock').disabled=false;
        }
      }
    }
    try {
      const selectedLayout=model.via && validateVia(model.via);
      if (api?.supports(selectedLayout) && (!device || sameDevice(selectedLayout,device)))
        choose(selectedLayout,displayModel(model));
      else if (!device && defs?.get(model.name)) useDefinition(defs.get(model.name));
    } catch(e) { announce(e.message,'error'); }
    ready();
    el('connect').onclick=connect;
    if (device) void connect();
  }
  window.ViaEditor=Object.freeze({open});
  action['via-hardware']=()=>open();
})();
