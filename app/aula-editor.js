// The connected adapter owns physical key IDs, capability checks and limits.
const aulaEditor=(()=>{
  const titles={quick:'Quick Settings',act:'Actuation Point',rapid:'Rapid Trigger',dead:'Dead Zone',performance:'Performance',rgb:'RGB Settings',remap:'Remap',snap:'Snappy Tappy'};
  const sessions=new WeakMap();let mounted=null;
  const copy=value=>JSON.parse(JSON.stringify(value));
  const finite=value=>typeof value==='number'&&Number.isFinite(value);
  const canEditColor=lighting=>!!lighting&&(lighting.effect===0||lighting.dynamicColor!==false);
  const name=code=>({Space:'Space',Escape:'Esc',ControlLeft:'Left Ctrl',ControlRight:'Right Ctrl',ShiftLeft:'Left Shift',ShiftRight:'Right Shift',AltLeft:'Left Alt',AltRight:'Right Alt',MetaLeft:'Win',MetaRight:'Right Win'})[code]||String(code).replace(/^(Key|Digit)/,'').replace(/([a-z])([A-Z])/g,'$1 $2');
  function limitsFor(snapshot,field){const r=snapshot.limits?.[field];return r&&finite(r.min)&&finite(r.max)&&finite(r.step)&&r.min<r.max&&r.step>0?r:null;}
  function handles(page,source){
    if(!source?.aula||!titles[page])return false;
    const caps=source.aula.capabilities||{};
    if(page==='quick')return !!source.aula.snapshot;
    if(page==='dead')return !!(caps.dead||caps.top);
    if(page==='performance')return !!caps.rate;
    return !!caps[page];
  }
  // Repeated edits coalesce. Each job retains its original physical key IDs.
  function createWriter({valid,changed,delay=250}){
    const jobs=new Map();let timer=null,running=false,closed=false,error='',tail=Promise.resolve();
    const emit=()=>changed?.({pending:jobs.size,busy:running,error});
    const cancelTimer=()=>{if(timer!==null){clearTimeout(timer);timer=null;}};
    function flush(){
      cancelTimer();if(closed||running||!jobs.size||!valid())return tail;
      running=true;error='';emit();
      tail=(async()=>{
        while(!closed&&valid()&&jobs.size){
          const [id,job]=jobs.entries().next().value;
          try{await job.run();}catch(e){error=e?.message||'The keyboard could not verify this change.';break;}
          if(jobs.get(id)===job){jobs.delete(id);job.saved?.();}
        }
      })().finally(()=>{running=false;emit();});return tail;
    }
    return {schedule(id,run,saved){if(closed||!valid())return false;jobs.set(id,{run,saved});error='';cancelTimer();if(!running)timer=setTimeout(flush,delay);emit();return true;},
      flush,discard(){if(running)return false;cancelTimer();jobs.clear();error='';emit();return true;},close(){closed=true;cancelTimer();return tail;},
      get busy(){return running;},get pending(){return jobs.size;},get error(){return error;}};
  }
  function dispose(){mounted?.dispose();mounted=null;}
  function release(source){
    const state=sessions.get(source);state?.writer?.close();
    if(mounted?.source===source)dispose();sessions.delete(source);
  }
  const hasPending=source=>{const writer=sessions.get(source)?.writer;return !!(writer&&(writer.busy||writer.pending));};
  if(typeof window!=='undefined'&&window.addEventListener){
    window.addEventListener('beforeunload',event=>{if(typeof padSource==='function'&&hasPending(padSource())){event.preventDefault();event.returnValue='';}});
    window.addEventListener('pagehide',()=>{if(typeof padSource==='function'&&padSource()?.aula)release(padSource());});
  }
  function mount(source,page){
    dispose();const api=source.aula,panel=$('#panel'),snapshot=api.snapshot,caps=api.capabilities;
    if(!handles(page,source)||!snapshot)return;
    let state=sessions.get(source);if(!state){state={selected:new Set(),drafts:new Map(),writer:null,notify:null,everSaved:false,layer:0};sessions.set(source,state);}
    const keys=(snapshot.keys||[]).filter(k=>Number.isInteger(k.id)&&typeof k.code==='string'),keyMap=new Map(keys.map(k=>[k.id,k]));
    const editable=k=>k.editable!==false&&k.protected!==true&&(page!=='remap'||k.remappable!==false);
    state.selected=new Set([...state.selected].filter(id=>keyMap.has(id)&&editable(keyMap.get(id))));
    if(!state.selected.size){const first=keys.find(k=>k.code==='KeyA'&&editable(k))||keys.find(editable);if(first)state.selected.add(first.id);}
    const viewKey=page+':'+[...state.selected].sort((a,b)=>a-b).join(',');
    const drafts=state.drafts.get(viewKey)||new Map();state.drafts.set(viewKey,drafts);
    panel.className='aula-editor';delete panel.dataset.communityView;
    $('#heading').innerHTML='<h1>'+titles[page]+'</h1><div class="buttons">'+btn('capabilities','Keyboard check','test')+'</div>';
    panel.innerHTML='<article class="wide aula-map"><div class="aula-maphead"><div><strong>'+esc(source.board.name)+'</strong><small id="aula-selection"></small></div><span class="grow"></span><button type="button" class="btn" id="aula-select-all">Select all</button></div><div id="aula-keys"></div></article><div class="wide aula-fields" id="aula-fields"></div><article class="wide aula-save"><div><strong id="aula-status" role="status" aria-live="polite">Changes save automatically</strong><small id="aula-detail">Only controls read from this keyboard are available.</small></div><div class="buttons"><button type="button" class="btn" id="aula-discard" hidden>Use keyboard values</button><button type="button" class="btn primary" id="aula-retry" hidden>Retry change</button></div></article>';
    const root=panel.querySelector('#aula-fields'),status=panel.querySelector('#aula-status'),detail=panel.querySelector('#aula-detail');
    const current=()=>panel.querySelector('#aula-fields')===root&&root.isConnected&&padSource()===source;
    const active=()=>current()&&view===page;let closed=false,refreshControls=()=>{};
    const writer=state.writer||(state.writer=createWriter({valid:()=>padSource()===source&&source.device?.opened!==false,changed:result=>{
      if(state.notify)state.notify(result);
      else if(result.error&&padSource()===source)toast('Change not saved',result.error);
    }}));
    state.notify=result=>{
      if(!current())return;panel.setAttribute('aria-busy',String(result.busy));
      for(const node of panel.querySelectorAll('input,select,button')){
        if(node.id==='aula-retry'||node.id==='aula-discard')continue;
        node.disabled=result.busy||node.dataset.aulaDisabled==='true'||(result.pending>0&&node.dataset.aulaSelect==='true');
      }
      status.dataset.error=String(!!result.error);
      status.textContent=result.error?'Change not saved':result.busy?'Saving to keyboard…':result.pending?'Change queued…':state.everSaved?'Saved and verified':'Changes save automatically';
      detail.textContent=result.error||'Only controls read from this keyboard are available.';
      panel.querySelector('#aula-retry').hidden=!result.error;panel.querySelector('#aula-discard').hidden=!result.error;
      panel.querySelector('#aula-retry').disabled=panel.querySelector('#aula-discard').disabled=result.busy;
      if(!result.busy&&!result.pending&&!result.error)refreshControls();
    };
    const lifecycle={source,dispose(){
      if(closed)return;closed=true;observer.disconnect();
      // A tab change finishes edits to their original keyboard. Disconnect
      // cancels unsent jobs through release(), before changing the source.
      state.notify=null;
      if(!writer.error)void writer.flush();
    }};mounted=lifecycle;
    const observer=new MutationObserver(()=>{if(!current()){lifecycle.dispose();if(mounted===lifecycle)mounted=null;}});observer.observe(panel,{childList:true});
    const schedule=(id,value,run)=>{
      if(closed||!active())return;const saved=copy(value);drafts.set(id,saved);
      writer.schedule(viewKey+':'+id,()=>run(copy(saved)),()=>{if(JSON.stringify(drafts.get(id))===JSON.stringify(saved))drafts.delete(id);state.everSaved=true;});
    };
    panel.querySelector('#aula-retry').onclick=()=>writer.flush();
    panel.querySelector('#aula-discard').onclick=()=>{if(writer.discard()){state.drafts.clear();mount(source,page);}};
    const chosen=()=>[...state.selected].map(id=>keyMap.get(id)).filter(Boolean),selectedIds=()=>chosen().filter(editable).map(k=>k.id);
    const oneValue=get=>{const values=chosen().map(get);return values.length&&values.every(v=>JSON.stringify(v)===JSON.stringify(values[0]))?values[0]:null;};
    function select(id,multiple=false){if(writer.busy||writer.pending)return;if(multiple){state.selected.has(id)?state.selected.delete(id):state.selected.add(id);if(!state.selected.size)state.selected.add(id);}else state.selected=new Set([id]);mount(source,page);}
    const template=document.createElement('template');template.innerHTML=universalPanel({name:source.board.name,brand:'AULA',layout:source.board.layout},source.board);
    const plate=template.content.querySelector('.u-plate-wrap');if(plate)panel.querySelector('#aula-keys').append(plate);
    const byCode=new Map(keys.map(k=>[k.code,k]));
    const perKey=!['rgb','performance'].includes(page);
    for(const button of panel.querySelectorAll('[data-ut-key]')){
      const key=byCode.get(button.dataset.utKey),allowed=perKey&&!!key&&editable(key);
      button.dataset.aulaSelect='true';button.dataset.aulaDisabled=String(!allowed);button.disabled=!allowed;button.tabIndex=allowed?0:-1;
      button.classList.toggle('aula-selected',perKey&&!!key&&state.selected.has(key.id));button.setAttribute('aria-pressed',String(perKey&&!!key&&state.selected.has(key.id)));
      button.classList.toggle('aula-preview',!perKey);
      button.setAttribute('aria-label',allowed?'Select '+name(key.code):name(key?.code||button.dataset.utKey)+(perKey?' · protected':''));
      if(allowed)button.onclick=e=>select(key.id,e.ctrlKey||e.metaKey||e.shiftKey);
    }
    const all=panel.querySelector('#aula-select-all');all.hidden=!perKey;all.dataset.aulaSelect='true';all.onclick=()=>{if(!writer.busy&&!writer.pending){state.selected=new Set(keys.filter(editable).map(k=>k.id));mount(source,page);}};
    panel.querySelector('#aula-selection').textContent=perKey?(chosen().length===1?name(chosen()[0].code):chosen().length+' keys selected')+' · Ctrl / ⌘ click to select more':'Whole keyboard';
    function card(title){const article=document.createElement('article');article.className='aula-control';article.innerHTML='<h2>'+esc(title)+'</h2>';root.append(article);return article;}
    function numeric(parent,id,label,value,range,run,unit='mm'){
      if(!range)return;const present=drafts.has(id)?drafts.get(id):value,row=document.createElement('label');row.className='aula-number';
      row.innerHTML='<span>'+esc(label)+'</span><span class="aula-value"><input type="number" min="'+range.min+'" max="'+range.max+'" step="'+range.step+'" aria-label="'+esc(label)+'" placeholder="Mixed"><small>'+unit+'</small></span><input type="range" min="'+range.min+'" max="'+range.max+'" step="'+range.step+'" aria-label="'+esc(label)+' slider">';parent.append(row);
      const number=row.querySelector('[type=number]'),slider=row.querySelector('[type=range]');number.value=finite(present)?present:'';slider.value=finite(present)?present:range.min;
      const apply=value=>{if(!Number.isFinite(value)||value<range.min||value>range.max)return;number.value=slider.value=value;number.setCustomValidity('');schedule(id,value,run);};
      number.onchange=()=>{if(number.value===''||!number.checkValidity()){number.reportValidity();return;}apply(Number(number.value));};slider.oninput=()=>apply(Number(slider.value));
    }
    function toggle(parent,id,label,value,run){
      const row=document.createElement('label');row.className='aula-toggle';row.innerHTML='<input type="checkbox"><span>'+esc(label)+'</span>';parent.append(row);
      const input=row.querySelector('input');input.checked=drafts.has(id)?drafts.get(id):!!value;input.indeterminate=value===null&&!drafts.has(id);input.onchange=()=>{input.indeterminate=false;schedule(id,input.checked,run);};return input;
    }
    const ids=selectedIds(),setKeys=patch=>api.setKeys(ids,patch);
    if((page==='quick'||page==='act')&&caps.act&&chosen().every(k=>finite(k.actuation))){const article=card('Actuation');numeric(article,'actuation','Activation distance',oneValue(k=>k.actuation),limitsFor(snapshot,'actuation'),v=>setKeys({actuation:v}));}
    if((page==='quick'||page==='rapid')&&caps.rapid&&chosen().every(k=>k.rt)){
      const article=card('Rapid Trigger');toggle(article,'rt-enabled','Enable Rapid Trigger',oneValue(k=>k.rt.enabled),v=>setKeys({rt:{enabled:v}}));
      numeric(article,'rt-press','Press sensitivity',oneValue(k=>k.rt.press),limitsFor(snapshot,'rapid'),v=>setKeys({rt:{press:v}}));numeric(article,'rt-release','Release sensitivity',oneValue(k=>k.rt.release),limitsFor(snapshot,'rapid'),v=>setKeys({rt:{release:v}}));
    }
    if(page==='dead'){
      const article=card('Dead zones');if(caps.top&&chosen().every(k=>finite(k.top)))numeric(article,'top','Top dead zone',oneValue(k=>k.top),limitsFor(snapshot,'top'),v=>setKeys({top:v}));
      if(caps.dead&&chosen().every(k=>finite(k.bottom)))numeric(article,'bottom','Bottom dead zone',oneValue(k=>k.bottom),limitsFor(snapshot,'bottom'),v=>setKeys({bottom:v}));
    }
    if(page==='performance'&&caps.rate&&snapshot.pollingRates?.length){
      const article=card('Polling rate'),select=document.createElement('select');select.setAttribute('aria-label','Polling rate');select.innerHTML=snapshot.pollingRates.map(rate=>'<option value="'+Number(rate)+'">'+Number(rate).toLocaleString('en')+' Hz</option>').join('');
      select.value=drafts.get('polling')??snapshot.pollingHz;select.onchange=()=>schedule('polling',Number(select.value),v=>api.setPolling(v));article.append(select);
    }
    if(page==='rgb'&&caps.rgb&&snapshot.lighting){
      const light=snapshot.lighting,article=card('Lighting effect'),select=document.createElement('select');select.setAttribute('aria-label','Lighting effect');
      const knownEffect=effect=>(light.effects||[]).some(entry=>entry.id===effect);
      select.innerHTML=(!knownEffect(light.effect)?'<option value="'+Number(light.effect)+'" disabled>Current custom effect (read only)</option>':'')+(light.effects||[]).map(effect=>'<option value="'+esc(String(effect.id))+'">'+esc(effect.name)+'</option>').join('');select.value=drafts.get('effect')??light.effect;
      select.onchange=()=>schedule('effect',Number(select.value),v=>api.setLighting({effect:v}));article.append(select);
      if(finite(light.maxBrightness)&&light.maxBrightness>0)numeric(article,'brightness','Brightness',light.brightness,{min:0,max:light.maxBrightness,step:1},v=>api.setLighting({brightness:v}),'');
      if(finite(light.maxSpeed)&&light.maxSpeed>0)numeric(article,'speed','Effect speed',light.speed,{min:0,max:light.maxSpeed,step:1},v=>api.setLighting({speed:v}),'');
      const colours=card('Colour'),color=document.createElement('input');color.type='color';color.setAttribute('aria-label','Lighting colour');color.className='aula-color';
      const rgb=drafts.get('rgb')||light.rgb;color.value='#'+rgb.map(v=>Number(v).toString(16).padStart(2,'0')).join('');colours.append(color);
      let rainbowInput=null;
      const sendColour=v=>api.setLighting({rgb:v,...(typeof light.rainbow==='boolean'?{rainbow:false}:{})});
      color.oninput=()=>{if(rainbowInput){rainbowInput.checked=false;if(drafts.has('rainbow'))schedule('rainbow',false,v=>api.setLighting({rainbow:v}));}schedule('rgb',[1,3,5].map(at=>parseInt(color.value.slice(at,at+2),16)),sendColour);};
      if(typeof light.rainbow==='boolean')rainbowInput=toggle(colours,'rainbow','Rainbow colours',drafts.has('rgb')?false:light.rainbow,v=>api.setLighting({rainbow:v}));
      const chips=document.createElement('div');chips.className='aula-swatches';
      for(const hex of ['#ff465b','#ff9d45','#ffdc62','#69e4a1','#5fcdff','#8990ff','#d586ff','#ffffff']){const chip=document.createElement('button');chip.type='button';chip.style.background=hex;chip.setAttribute('aria-label','Set colour '+hex);chip.onclick=()=>{color.value=hex;color.oninput();};chips.append(chip);}colours.append(chips);
      const effectNotice=document.createElement('p');effectNotice.className='aula-note';effectNotice.textContent='Choose an effect above to edit its lighting.';article.append(effectNotice);
      const colorNotice=document.createElement('p');colorNotice.className='aula-note';colorNotice.textContent='Colour follows this effect on this firmware.';colours.append(colorNotice);
      refreshControls=()=>{
        const actual=api.snapshot?.lighting;if(!actual)return;
        const ready=knownEffect(actual.effect);effectNotice.hidden=ready;
        const colorReady=ready&&canEditColor(actual);colorNotice.hidden=!ready||colorReady;
        for(const node of article.querySelectorAll('input,button')){node.dataset.aulaDisabled=String(!ready);node.disabled=!ready;}
        for(const node of colours.querySelectorAll('input,button')){node.dataset.aulaDisabled=String(!colorReady);node.disabled=!colorReady;}
        select.value=actual.effect;color.value='#'+actual.rgb.map(v=>Number(v).toString(16).padStart(2,'0')).join('');if(rainbowInput)rainbowInput.checked=actual.rainbow;
        for(const [label,value] of [['Brightness',actual.brightness],['Effect speed',actual.speed]])for(const node of article.querySelectorAll('input[aria-label="'+label+'"],input[aria-label="'+label+' slider"]'))node.value=value;
      };
      if(!knownEffect(light.effect))for(const node of [...article.querySelectorAll('input,button'),...colours.querySelectorAll('input,button')]){node.dataset.aulaDisabled='true';node.disabled=true;}
      if(!canEditColor(light))for(const node of colours.querySelectorAll('input,button')){node.dataset.aulaDisabled='true';node.disabled=true;}
      colorNotice.hidden=!knownEffect(light.effect)||canEditColor(light);
      effectNotice.hidden=knownEffect(light.effect);
    }
    if(page==='remap'&&caps.remap){
      const article=card('Key assignment');if(caps.fn){const layer=document.createElement('select');layer.setAttribute('aria-label','Key layer');layer.innerHTML='<option value="0">Main layer</option><option value="1">Fn layer</option>';layer.value=state.layer;layer.dataset.aulaSelect='true';layer.onchange=()=>{if(!writer.busy&&!writer.pending){state.layer=Number(layer.value);mount(source,page);}};article.append(layer);}
      const bindings=document.createElement('select');bindings.setAttribute('aria-label','Assign key');
      const entries=typeof choices!=='undefined'?choices.filter(c=>!c[2]&&Number.isInteger(c[1])&&c[1]>=4&&c[1]<=231):[];
      bindings.innerHTML='<option value="">Choose a key</option>'+entries.map(([label,usage])=>'<option value="'+usage+'">'+esc(label)+'</option>').join('');
      const currentBinding=oneValue(k=>state.layer?k.fnBinding:k.binding);bindings.value=drafts.get('binding-'+state.layer)??(Number.isInteger(currentBinding)?currentBinding:'');
      const layer=state.layer;bindings.onchange=()=>{if(bindings.value!=='')schedule('binding-'+layer,Number(bindings.value),async v=>{for(const id of ids)await api.setBinding(id,v,layer);});};article.append(bindings);
    }
    if(page==='snap'&&caps.snap&&Array.isArray(snapshot.snapPairs)&&Array.isArray(snapshot.snapModes)){
      const article=card('Opposing-key pairs'),pairs=copy(drafts.get('snapPairs')||snapshot.snapPairs),keyOptions=keys.filter(editable).map(k=>'<option value="'+k.id+'">'+esc(name(k.code))+'</option>').join('');
      const rows=document.createElement('div');article.append(rows);
      const send=()=>schedule('snapPairs',pairs,v=>api.setSnap(v));
      function drawPairs(){
        rows.replaceChildren();pairs.forEach((pair,index)=>{const row=document.createElement('div');row.className='aula-pair';row.innerHTML='<select aria-label="Pair '+(index+1)+' first key">'+keyOptions+'</select><span>+</span><select aria-label="Pair '+(index+1)+' second key">'+keyOptions+'</select><select aria-label="Pair '+(index+1)+' priority">'+snapshot.snapModes.map(mode=>'<option value="'+esc(String(mode.id))+'">'+esc(mode.name)+'</option>').join('')+'</select><button type="button" class="btn">Remove</button>';
          const inputs=row.querySelectorAll('select');inputs[0].value=pair.first;inputs[1].value=pair.second;inputs[2].value=pair.mode;
          inputs.forEach((input,at)=>input.onchange=()=>{pair[['first','second','mode'][at]]=Number(input.value);send();});row.querySelector('button').onclick=()=>{pairs.splice(index,1);drawPairs();send();};rows.append(row);
        });
      }drawPairs();
      const add=document.createElement('button');add.type='button';add.className='btn';add.textContent='Add pair';add.onclick=()=>{const used=new Set(pairs.flatMap(p=>[p.first,p.second])),free=keys.filter(k=>editable(k)&&!used.has(k.id));if(free.length>=2&&snapshot.snapModes.length){pairs.push({first:free[0].id,second:free[1].id,mode:snapshot.snapModes[0].id});drawPairs();send();}};article.append(add);
    }
    if(page==='quick'&&caps.rgb){const article=card('Lighting');article.innerHTML+='<p>Effects and colours are ready to edit.</p>'+btn('nav-rgb','RGB Settings','rgb');}
    if(!root.children.length)root.innerHTML='<article class="wide aula-control"><p>Select a key with editable settings.</p></article>';
    state.notify({pending:writer.pending,busy:writer.busy,error:writer.error});
    return lifecycle;
  }
  return {mount,dispose,release,hasPending,handles,createWriter,limitsFor,canEditColor};
})();
