// Connect only identifies interfaces and reads their capabilities. A VIA
// keymap and global lighting are independent of the magnetic editor.
const hardwareTools = (() => {
  const filters=[...LampArray.filters,...WootingRGB.filters,{usagePage:0xff60,usage:0x61}];
  const matches=d=>ViaHID.matches(d)||LampArray.match(d)||WootingRGB.match(d);
  const hasLighting=d=>!!(d && (d.lamp?.connected || d.rgbLight));
  const sessions=new WeakMap(),syncLeases=new WeakMap();
  function lightingSyncCapability() {
    const source=padSource(),lamp=source?.lamp;
    const standard=lamp?.kind===1,wooting=!!lamp?.protocol && /^RGB SDK v[23]$/.test(lamp.protocol);
    const available=!!(lamp?.connected && (standard||wooting) && typeof lamp.setColor==='function' && typeof lamp.reset==='function');
    return {available,animated:available&&standard,name:available?lamp.name:null,
      minFrameIntervalMs:Math.max(250,lamp?.minimumUpdateInterval||0)};
  }
  async function beginLightingSync({animated=false,onStop}={}) {
    const source=padSource(),lamp=source?.lamp,capability=lightingSyncCapability();
    if(!capability.available || animated&&!capability.animated)throw Error(animated?'This keyboard does not support temporary animated sync.':'Connect a supported keyboard lighting interface first.');
    const existing=syncLeases.get(source);if(existing)await existing.stop({restore:true});
    let state=sessions.get(source);
    if(state?.busy)throw Error('Wait for the keyboard lighting change to finish.');
    if(lamp.active && !state?.frame?.size)throw Error('Restore the keyboard lighting before starting sync.');
    if(!state){state={busy:false,hue:[255,198,65],brightness:100,selection:new Set(),frame:new Map(),history:[],mode:'solid'};sessions.set(source,state);}
    const baseline={frame:new Map([...state.frame].map(([id,color])=>[id,color.slice()])),history:state.history.slice(),hue:state.hue.slice(),brightness:state.brightness,mode:state.mode};
    const wasActive=lamp.active;
    let stopped=false,closing,tail=Promise.resolve();
    const valid=()=>!stopped && padSource()===source && source.lamp===lamp && lamp.connected;
    const lease={
      name:lamp.name,animated:capability.animated,minFrameIntervalMs:capability.minFrameIntervalMs,
      get connected(){return valid();},
      write(color,brightness) {
        if(!Array.isArray(color)||color.length!==3||!color.every(v=>Number.isInteger(v)&&v>=0&&v<=255)||!Number.isInteger(brightness)||brightness<0||brightness>100)return Promise.reject(Error('Choose a valid sync colour.'));
        const rgb=color.slice(),level=brightness;
        const task=tail.then(async()=>{
          if(!valid())throw Error('Keyboard lighting connection changed. Sync stopped.');
          await lamp.setColor(...rgb,level);
          if(!valid())throw Error('Keyboard lighting connection changed. Sync stopped.');
          state.frame=new Map(lamp.lights.filter(light=>light.rgb!==false).map(light=>[light.id,rgb.map(v=>Math.round(v*level/100))]));
          state.hue=rgb;state.brightness=level;state.mode='solid';
        });tail=task.catch(()=>{});return task;
      },
      stop({restore=true}={}) {
        if(closing)return closing;
        stopped=true;
        closing=Promise.resolve().then(async()=>{
          try{onStop?.();}catch{}
          await tail;
          if(restore && lamp.connected && source.lamp===lamp){
            await lamp.reset();
            if(wasActive && baseline.frame.size)await lamp.setFrame(baseline.frame);
          }
          Object.assign(state,baseline);
        }).finally(()=>{if(syncLeases.get(source)===lease)syncLeases.delete(source);});
        return closing;
      }
    };
    syncLeases.set(source,lease);return Object.freeze(lease);
  }
  const stopLightingSync=source=>syncLeases.get(source)?.stop({restore:true})||Promise.resolve();
  async function lighting(device) {
    const isWooting=WootingRGB.match(device);
    const board = {name:String(device.productName||'RGB keyboard').slice(0,92),
      brand:'USB',lightingOnly:true,layout:'full',codes:{},url:''};
    const source = {
      board,device,deviceId:device.productId,firmware:isWooting?'Wooting RGB':'LampArray',
      travelAvailable:false, lamp:null,
      async inspect(report) {
        await this.lamp?.close();
        sessions.delete(this);
        report('Checking keyboard lighting…');
        this.lamp=await (isWooting?WootingRGB:LampArray).connect(device,{onProgress:(n,t)=>report('Checking lighting · '+n+' of '+t)});
        if(isWooting) {
          board.name=this.lamp.name;
          board.layout=board.name.includes('60HE')?'60':board.name.includes('80HE')?'tkl':'full';
          source.firmware=this.lamp.protocol;
        }
        return null;
      },
      async close(){await this.lamp?.close();}
    };
    await source.inspect(progress);
    return source;
  }
  async function addLighting(d, devices) {
    // Only combine interfaces from the same explicit chooser selection.
    // Previously allowed interfaces can belong to different keyboards.
    const candidates=devices.filter(x=>x!==d.device && x.vendorId===d.device.vendorId &&
      x.productId===d.device.productId && WootingRGB.match(x));
    if(candidates.length!==1)return;
    try {
      progress('Checking Wooting lighting…');
      d.lamp=await WootingRGB.connect(candidates[0]);
      d.readIssue='Depth follows your active Wooting profile. Lighting changes are temporary.';
    } catch(e){d.readIssue+=' Lighting could not be verified. '+e.message;}
  }
  async function choose(devices) {
    const via=devices.find(d=>ViaHID.matches(d));
    // Prefer an exact built-in VIA interface, then a standard lighting
    // interface. A definition can also be supplied manually under Edit VIA.
    if (via && window.ViaDefinitions?.match(via)) return {viaDevice:via};
    let failure;
    for(const device of devices.filter(d=>LampArray.match(d)||WootingRGB.match(d))){
      try {return await lighting(device);} catch(e){failure=e;}
    }
    if (via) return {viaDevice:via};
    throw failure || Error('No supported configuration interface responded. Try wired USB mode or use the digital tester.');
  }
  function mount(d) {
    const lamp=d.lamp;
    let state=sessions.get(d);
    if(!state) {
      state={busy:false, hue:[255,198,65], brightness:100, selection:new Set(), frame:new Map(), history:[],mode:'solid'};
      sessions.set(d,state);
    }
    const panel=$('#panel'), head=$('#heading');
    panel.className='hw-light';
    delete panel.dataset.communityView;
    head.innerHTML='<h1>RGB Settings</h1><div class="buttons">'+btn('capabilities','Keyboard check','test')+'</div>';
    const title=lamp?'USB lighting':'Onboard lighting';
    const detail=lamp?.protocol?lamp.protocol+' · '+lamp.layout+' · '+lamp.count+' SDK positions':lamp?lamp.rgbCount+' programmable lamps · '+lamp.count+' detected':'Live editing · '+d.rgbEffects.length+' supported effects';
    const descriptor=lamp?.protocol?'Select the keys to colour. The SDK grid can include unused positions. Disconnect to return control to the active Wooting profile.':lamp?'Select lamps above or leave all selected. Disconnecting returns control to the keyboard.':
      'Changes are read back from the active profile. Brightness zero turns lighting off.';
    const light=d.rgbLight;
    const levels=(id,label,min,max,value)=>'<label class="hw-range">'+label+'<output id="hw-'+id+'-v">'+value+'</output>'+
      '<input type="range" min="'+min+'" max="'+max+'" value="'+value+'" id="hw-'+id+'" aria-label="'+label+'"></label>';
    const presets=['#fe5263','#ff9735','#ffdc68','#67ef9b','#3adde6','#6b9bff','#b38dff','#ff68cf','#ffffff'];
    const chip=hex=>'<button aria-label="Set colour '+hex+'" title="'+hex+'" data-hw-paint="'+hex+'" style="--chip:'+hex+'"></button>';
    const buttons=lamp?'<button class="btn" id="hw-reset">Restore device lighting</button>':'';
    panel.innerHTML='<article class="wide hw-title"><div class="hw-led">'+icon('rgb',24)+'</div><div><h2>'+
      esc(d.board.name)+'</h2><span>'+esc(detail)+'</span></div><strong>'+title+'</strong></article>'+
      '<article class="wide hw-map"><div class="hw-maphead"><strong id="hw-selection"></strong><span class="grow"></span>'+
      (lamp?'<button id="hw-all" class="btn">All lamps</button><button id="hw-clear" class="btn">Clear selection</button>':'')+
      '</div><div id="hw-grid"></div></article>'+
      '<article class="hw-controls"><h2>'+(lamp?'Lighting pattern':'Lighting effect')+'</h2>'+
      '<select id="hw-effect" aria-label="Lighting effect">'+
      (lamp?[['solid','Solid colour'],['sunset','Sunset gradient'],['lagoon','Lagoon gradient'],['prism','Spectrum']].map(([v,n])=>option(v,n,state.mode)).join(''):
      d.rgbEffects.map(n=>option(n,effects[n],light.effect)).join(''))+'</select>'+
      (lamp?'': '<label id="hw-option-box">Direction<select id="hw-option"></select></label>')+
      levels('brightness','Brightness',0,lamp?100:4,lamp?state.brightness:light.bright)+
      (lamp?'':levels('speed','Speed',0,4,light.speed))+'</article>'+
      '<article class="hw-controls"><h2>Colour</h2><div class="hw-palette"><input type="color" id="hw-colour" aria-label="Pick a colour" value="'+
      colorHex(lamp?state.hue:light.rgb)+'"><div><label for="hw-hex">Hex colour</label><input id="hw-hex" maxlength="7" spellcheck="false"></div></div>'+
      '<div class="hw-swatches">'+presets.map(chip).join('')+'</div>'+
      (lamp?'':'<label class="hw-check"><input id="hw-rainbow" type="checkbox"'+(light.rainbow?' checked':'')+'> Rainbow</label>')+
      '</article><article class="wide hw-bar"><div><strong role="status" id="hw-result"></strong><p>'+descriptor+
      '</p></div><div class="buttons">'+buttons+'<button class="btn" id="hw-undo">'+icon('undo',15)+'Undo</button></div></article>';
    const node=k=>panel.querySelector('#hw-'+k);
    const live=()=>padSource()===d && view==='rgb' && node('result')===status;
    const status=node('result'), grid=node('grid');
    const say=(text,err=false)=>{if(live()){status.textContent=text;status.classList.toggle('hw-error',err);}};
    const colour=node('colour'), hex=node('hex'), bright=node('brightness'), speed=node('speed'),
      mode=node('effect'), rainbow=node('rainbow'), direction=node('option');
    let ids=[], cells=[];
    if(lamp) {
      const lamps=lamp.lights.filter(x=>x.rgb);
      ids=lamps.map(x=>x.id);
      // When positions coincide the firmware is describing lighting zones.
      // Use a grid in that case so that each controllable light stays reachable.
      const unique=new Set(lamps.map(x=>x.x+','+x.y));
      const xs=lamps.map(l=>l.x), ys=lamps.map(l=>l.y);
      const x0=Math.min(...xs),y0=Math.min(...ys),w=Math.max(...xs)-x0,h=Math.max(...ys)-y0;
      const fit=unique.size===lamps.length && w && h && w/h<10 && h/w<1.2;
      let step=Infinity;
      if(fit)for(const a of lamps)for(const b of lamps)if(a!==b)step=Math.min(step,Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y)));
      const positioned=fit && w/step<28 && h/step<11;
      if(positioned){grid.className='hw-spatial';grid.style.aspectRatio=(w+step)/(h+step);}
      for(const l of lamps){
        const cell=document.createElement('button');
        const key=l.key ? sourceName(l.key) : '#'+(l.id+1);
        cell.type='button';
        cell.dataset.hwId=l.id;
        cell.textContent=key;
        cell.title=key+' · Lamp '+(l.id+1);
        cell.setAttribute('aria-label',cell.title);
        if(positioned) Object.assign(cell.style,{left:(l.x-x0)/(w+step)*100+'%',top:(l.y-y0)/(h+step)*100+'%',
          width:step*94/(w+step)+'%',height:step*92/(h+step)+'%'});
        cell.onclick=()=>{
          const sel=state.selection;
          if(sel.size===ids.length && sel.size>1)sel.clear();
          if(sel.has(l.id))sel.delete(l.id);else sel.add(l.id);
          redraw();
        };
        grid.append(cell);cells.push([cell,l]);
      }
      if(!state.initialized){state.selection=new Set(ids);state.initialized=true;}
      node('all').onclick=()=>{state.selection=new Set(ids);redraw();};
      node('clear').onclick=()=>{state.selection.clear();redraw();};
      node('reset').onclick=()=>send('reset');
    } else {
      grid.className='hw-plate';
      const tmp=document.createElement('template');
      tmp.innerHTML=universalPanel(modelInfo(),d.board);
      const plate=tmp.content.querySelector('.u-plate-wrap');
      if(plate){
        grid.append(plate);
        const dots=[...plate.querySelectorAll('[data-ut-key]')].map((cell)=>{
          cell.tabIndex=-1;
          const x=(parseFloat(cell.style.left)+parseFloat(cell.style.width)/2)*.16,
            y=(parseFloat(cell.style.top)+parseFloat(cell.style.height)/2)*.05-.5;
          let at=0,best=Infinity;
          keys.forEach((k,i)=>{const r=(x-k.x-k.w/2)**2+(y-k.y)**2;if(r<best){best=r;at=i;}});
          return [cell,at];
        });
        const start=performance.now();
        function draw(t){
          if(!live() || !plate.isConnected)return;
          if(!document.hidden && light.effect){
            const pixels=presetPixels({light},prefs.motion?t-start+350:350);
            for(const [cell,index] of dots)cell.style.setProperty('--hw-color',colorHex(pixels[index]));
          }
          if(prefs.motion && light.effect>1)setTimeout(()=>requestAnimationFrame(draw),48);
        }
        draw(start);
      }
    }
    function redraw() {
      const locked=state.busy;
      for(const e of panel.querySelectorAll('select,button,input')) e.disabled=locked;
      node('undo').disabled=locked || !(lamp?state.history.length:d.rgbUndo);
      hex.value=colour.value.toUpperCase();
      node('brightness-v').textContent=bright.value+(lamp?'%':' / 4');
      if(lamp){
        for(const [cell,l] of cells) {
          const value=state.frame.get(l.id);
          cell.setAttribute('aria-pressed',String(state.selection.has(l.id)));
          cell.style.setProperty('--light',value?colorHex(value):'#43494f');
        }
        node('selection').textContent=state.selection.size+' of '+ids.length+' selected';
        node('reset').disabled=locked||!lamp.active;
        mode.disabled=bright.disabled=locked||!state.selection.size;
      }else{
        node('selection').textContent='All keys · '+effects[+mode.value];
        node('speed-v').textContent=speed.value+' / 4';
        const n=+mode.value, max=AttackRGB.maxOption(d.deviceId,n);
        direction.innerHTML=(lightOptions[n]||['Default']).slice(0,max+1).map((name,i)=>option(i,name,light.option)).join('');
        node('option-box').hidden=!max;
        speed.disabled=locked||n===1||!n;
        rainbow.disabled=locked||n===3||!n;
        bright.disabled=locked||!n;
        grid.style.setProperty('--hw-color',colour.value);
        grid.classList.toggle('rainbow',rainbow.checked && +mode.value>0);
        grid.style.opacity=.35+.65*(n?+bright.value/4:0);
      }
      const colorDisabled=locked || !!(lamp&&!state.selection.size);
      for(const el of [colour,hex,...panel.querySelectorAll('[data-hw-paint]')]) el.disabled=colorDisabled;
    }
    function lampFrame() {
      const next=new Map(state.frame), base=rgb(colour.value);
      const selected=cells.filter(([,l])=>state.selection.has(l.id)).map(([,l])=>l);
      const x=selected.map(l=>l.x),lo=Math.min(...x),hi=Math.max(...x);
      const palettes={sunset:[[254,76,91],[255,185,54],[162,93,255]],lagoon:[[22,127,255],[51,255,214],[194,254,129]],
        prism:[[250,51,79],[252,207,69],[9,218,137],[60,149,253],[163,95,252]]};
      const ramp=palettes[mode.value];
      for(const [i,l] of selected.entries()){
        const t=(hi>lo?(l.x-lo)/(hi-lo):i/Math.max(1,selected.length-1))*(ramp?.length-1||0);
        const a=Math.floor(t),b=Math.ceil(t);
        const c=ramp?ramp[a].map((v,ch)=>v+(ramp[b][ch]-v)*(t-a)):base;
        next.set(l.id,c.map(v=>Math.round(v*+bright.value/100)));
      }
      return next;
    }
    async function send(kind='edit') {
      try{await stopLightingSync(d);}catch(error){say(error.message,true);return;}
      if(state.busy || !live() || lamp && kind==='edit' && !state.selection.size)return;
      state.busy=true;
      const o=direction?.value;
      say('Applying lighting…');
      redraw();
      try{
        if(lamp){
          const before=state.frame;
          const next=kind==='reset'?new Map():kind==='undo'?state.history.at(-1):lampFrame();
          if(!next)throw Error('No previous lighting to restore.');
          if(!next.size)await lamp.reset();
          else {
            if(next.size<before.size)await lamp.reset();
            const patch=kind==='edit'?new Map([...next].filter(([id])=>state.selection.has(id))):next;
            await lamp.setFrame(patch);
          }
          if(kind==='undo')state.history.pop();
          else {state.history.push(before);if(state.history.length>24)state.history.shift();}
          state.frame=next;
          state.hue=rgb(colour.value);state.brightness=+bright.value;state.mode=mode.value;
        }else{
          const n=+mode.value;
          if(kind==='undo')await d.undoRGB();
          else await d.applyRGB({effect:n,bright:+bright.value,speed:+speed.value,option:n===light.effect?+(o||0):0,
            rgb:rgb(colour.value),rainbow:n===3||rainbow.checked});
        }
        state.busy=false;
        if(padSource()===d && view==='rgb'){
          mount(d);
          $('#hw-result').textContent=lamp?(lamp.active?'Live on keyboard':'Device lighting restored'):'Saved and verified';
        }
      }catch(e){
        state.busy=false;
        if(padSource()!==d)return;
        if(!hasLighting(d)){render();explain('Lighting paused',e.message);return;}
        if(lamp&&!lamp.active){state.frame=new Map();state.history=[];}
        if(view==='rgb'){mount(d);$('#hw-result').textContent=e.message;$('#hw-result').classList.add('hw-error');}
      }
    }
    for(const field of [bright,speed].filter(Boolean)){
      field.oninput=()=>{node(field===bright?'brightness-v':'speed-v').textContent=field.value+(lamp?'%':' / 4');};
      field.onchange=()=>send();
    }
    mode.onchange=()=>send();
    if(rainbow)rainbow.onchange=()=>send();
    if(direction)direction.onchange=()=>send();
    function paint(value){
      colour.value=value;
      if(lamp)mode.value='solid';
      else {
        // Neon cycles colours in firmware. Switch to its fixed-colour
        // counterpart, just as the full editor does, when picking a colour.
        if(+mode.value===3)mode.value='2';
        else if(!+mode.value)mode.value='1';
        rainbow.checked=false;
        if(!+bright.value)bright.value='4';
      }
      send();
    }
    colour.onchange=()=>paint(colour.value);
    hex.onchange=()=>{const v=hex.value.trim().replace(/^#/,'');if(/^[a-f0-9]{6}$/i.test(v))paint('#'+v);else{hex.value=colour.value;say('Enter six hex digits.',true);}};
    hex.onkeydown=e=>{if(e.key==='Enter')hex.blur();};
    for(const b of panel.querySelectorAll('[data-hw-paint]'))b.onclick=()=>paint(b.dataset.hwPaint);
    node('undo').onclick=()=>send('undo');
    redraw();
    say(state.busy?'Applying lighting…':lamp?(lamp.active?'Live on keyboard':'Ready · choose a colour'):'Read from keyboard');
  }
  return {hasLighting,filters,matches,choose,mount,addLighting,lightingSyncCapability,beginLightingSync};
})();
