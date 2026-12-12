(() => {
  'use strict';
  const stage=document.querySelector('.showcase');
  if(!stage) return;
  const byId=id=>document.getElementById(id);
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  const touch=window.matchMedia('(pointer: coarse)');
  const scenes=Array.from(stage.querySelectorAll('.model-scene'),element=>({
    element,id:element.dataset.layout,svg:element.querySelector('svg'),image:element.querySelector('img'),
    keys:Array.from(element.querySelectorAll('.key-hit'),group=>{
      const shape=group.querySelector('.key-light');
      return {group,code:group.dataset.code,label:group.dataset.label,accessible:group.dataset.accessible,shape,
        flash:group.querySelector('.key-flash'),face:group.querySelector('.key-label'),
        x:Number(shape.getAttribute('x'))+Number(shape.getAttribute('width'))/2,
        y:Number(shape.getAttribute('y'))+Number(shape.getAttribute('height'))/2};
    })
  }));
  let active=scenes.find(s=>s.id==='75'),mode='lighting',tone='gold',selected='KeyQ';
  let moving=!reduced.matches,visible=true,frame=0,last=0,changing=false;
  const mappings=new Map(),tested=new Set(),held=new Set();
  const layoutButtons=Array.from(stage.querySelectorAll('[data-layout-choice]'));
  const modeButtons=Array.from(stage.querySelectorAll('[data-mode-choice]'));
  const toneButtons=Array.from(stage.querySelectorAll('[data-tone-choice]'));
  const message=byId('preview-message');
  const colour=(key,time=0)=>{
    if(tone==='gold')return '#f2cc61';
    if(tone==='ice')return '#a0d9f5';
    return 'hsl('+Math.round(150+key.x/1440*145+Math.sin(time/4500)*10)+' 70% 72%)';
  };
  function paint(time=0){
    for(const key of active.keys){
      const amplitude=mode==='lighting'?.13+Math.pow((Math.sin(key.x/165+key.y/130-time/1600)+1)/2,3)*.36:0;
      key.shape.setAttribute('stroke',mode==='lighting'?colour(key,time):'transparent');
      key.shape.setAttribute('fill',mode==='lighting'?colour(key,time):'transparent');
      key.shape.setAttribute('stroke-opacity',String(amplitude));
      key.shape.setAttribute('fill-opacity',String(amplitude*.13));
    }
  }
  function tick(time){
    frame=0;
    if(!moving||reduced.matches||!visible||document.hidden||mode!=='lighting')return;
    if(time-last>36){paint(time);last=time;}
    frame=requestAnimationFrame(tick);
  }
  function resume(){if(frame)cancelAnimationFrame(frame);frame=0;paint();if(moving&&!reduced.matches&&visible&&!document.hidden&&mode==='lighting')frame=requestAnimationFrame(tick);}
  function ripple(hit){
    if(!hit||reduced.matches)return;
    for(const key of active.keys){
      const delay=Math.hypot(key.x-hit.x,key.y-hit.y)*.42;
      key.flash.setAttribute('fill',colour(key));
      key.flash.getAnimations().forEach(animation=>animation.cancel());
      key.flash.animate([{opacity:0},{opacity:.48,offset:.22},{opacity:0}],{duration:520,delay});
    }
  }
  function renderBindings(){
    for(const scene of scenes)for(const key of scene.keys){
      const binding=mappings.get(key.code);
      key.face.setAttribute('visibility',binding?'visible':'hidden');
      key.face.querySelector('text').textContent=binding?.label||'';
      key.group.classList.toggle('is-selected',mode==='remapping'&&key.code===selected);
      key.group.classList.toggle('is-tested',mode==='testing'&&tested.has(key.code));
      key.group.classList.toggle('is-held',mode==='testing'&&held.has(key.code));
      key.group.setAttribute('aria-label',binding?'Preview '+key.accessible+' mapped to '+binding.label:'Preview '+key.accessible+' key');
    }
  }
  function pick(code){
    selected=code;
    const key=active.keys.find(k=>k.code===code);
    if(!key)return;
    byId('binding-key').textContent=key.label;
    byId('key-picker').value=code;
    byId('demo-binding').value=mappings.get(code)?.code||'';
    renderBindings();
  }
  function activate(key){
    if(mode==='lighting')ripple(key);
    else if(mode==='remapping'){
      pick(key.code);
      message.textContent='Choose an action for '+key.label+'.';
    }else{
      tested.add(key.code);
      byId('test-count').textContent=tested.size+' '+(tested.size===1?'key':'keys')+' tested';
      renderBindings();
      message.textContent=key.label+' pressed.';
      if(!reduced.matches)key.flash.animate([{opacity:.45},{opacity:0}],{duration:330});
    }
  }
  for(const scene of scenes){
    scene.svg.removeAttribute('hidden');
    for(const key of scene.keys){
      key.group.addEventListener('click',()=>activate(key));
      key.group.addEventListener('focus',()=>{
        for(const other of scene.keys)other.group.setAttribute('tabindex',other===key?'0':'-1');
      });
      key.group.addEventListener('keydown',event=>{
        if(mode==='testing'&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&event.code!=='Tab'){
          const pressed=active.keys.find(k=>k.code===event.code);
          if(pressed){event.preventDefault();held.add(event.code);activate(pressed);}
          return;
        }
        if(event.key==='Enter'||event.key===' '){event.preventDefault();activate(key);return;}
        const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};
        const direction=directions[event.key];
        if(!direction)return;
        event.preventDefault();
        const candidates=scene.keys.filter(k=>direction[0]?(k.x-key.x)*direction[0]>5:(k.y-key.y)*direction[1]>5);
        candidates.sort((a,b)=>{
          const score=k=>Math.hypot(k.x-key.x,k.y-key.y)+Math.abs(direction[0]?k.y-key.y:k.x-key.x)*3;
          return score(a)-score(b);
        });
        candidates[0]?.group.focus();
      });
      key.group.addEventListener('keyup',event=>{if(held.delete(event.code))renderBindings();});
    }
    scene.svg.addEventListener('focusout',event=>{if(!scene.svg.contains(event.relatedTarget)){held.clear();renderBindings();}});
  }
  async function changeLayout(id){
    if(changing||id===active.id)return;
    changing=true;
    const next=scenes.find(s=>s.id===id);
    try{
      next.image.loading='eager';
      await next.image.decode();
      if(!reduced.matches)await active.element.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(7px)'}],{duration:140,easing:'ease-in',fill:'forwards'}).finished;
      active.element.hidden=true;
      active.element.getAnimations().forEach(a=>a.cancel());
      active=next;active.element.hidden=false;
      active.element.getAnimations().forEach(a=>a.cancel());
      if(!reduced.matches)active.element.animate([{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'translateY(0)'}],{duration:450,easing:'cubic-bezier(.2,.7,.2,1)'});
      layoutButtons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.layoutChoice===id)));
      byId('layout-name').textContent=active.element.dataset.name;
      byId('key-count').textContent=active.element.dataset.count+' keys';
      held.clear();fillKeyPicker();pick(active.keys.some(k=>k.code===selected)?selected:'KeyQ');resume();
      message.textContent=mode==='remapping'?'Choose a key and action.':mode==='testing'?'Tap keys to test.':'Tap a key.';
    }catch{
      message.textContent='This layout preview could not load. Try another layout.';
    }finally{changing=false;}
  }
  layoutButtons.forEach(button=>button.addEventListener('click',()=>changeLayout(button.dataset.layoutChoice)));
  function changeMode(next){
    mode=next;stage.dataset.mode=next;held.clear();
    for(const button of modeButtons){
      const chosen=button.dataset.modeChoice===next;
      button.setAttribute('aria-selected',String(chosen));button.tabIndex=chosen?0:-1;
      byId(button.getAttribute('aria-controls')).hidden=!chosen;
    }
    pick(selected);resume();
    message.textContent=next==='lighting'?'Tap a key.':next==='remapping'?'Choose a key and action.':touch.matches?'Tap keys to test.':'Start typing, or click a key.';
  }
  modeButtons.forEach((button,index)=>{
    button.addEventListener('click',()=>changeMode(button.dataset.modeChoice));
    button.addEventListener('keydown',event=>{
      const increment=event.key==='ArrowRight'?1:event.key==='ArrowLeft'?-1:0;
      if(!increment)return;
      event.preventDefault();
      const next=modeButtons[(index+increment+modeButtons.length)%modeButtons.length];
      next.focus();changeMode(next.dataset.modeChoice);
    });
  });
  toneButtons.forEach(button=>button.addEventListener('click',()=>{
    tone=button.dataset.toneChoice;stage.dataset.tone=tone;
    toneButtons.forEach(other=>other.setAttribute('aria-pressed',String(other===button)));
    resume();ripple(active.keys.find(k=>k.code==='KeyG')||active.keys[0]);
  }));
  byId('demo-binding').addEventListener('change',event=>{
    const value=event.target.value;if(!value)return;
    const label=event.target.selectedOptions[0].textContent;
    mappings.set(selected,{code:value,label});renderBindings();
    const key=active.keys.find(k=>k.code===selected);
    message.textContent=key.label+' mapped to '+label+' in this demo.';
  });
  byId('binding-reset').addEventListener('click',()=>{mappings.clear();pick(selected);message.textContent='Preview mappings reset.';});
  byId('test-focus').addEventListener('click',()=>{active.keys[0].group.focus();message.textContent='Type on your keyboard. Tab leaves the preview.';});
  byId('test-reset').addEventListener('click',()=>{tested.clear();held.clear();renderBindings();byId('test-count').textContent='0 keys tested';message.textContent='Typing preview cleared.';});
  function fillKeyPicker(){
    byId('key-picker').replaceChildren(...active.keys.map(key=>new Option(key.accessible,key.code)));
  }
  byId('key-picker').addEventListener('change',event=>{pick(event.target.value);message.textContent='Choose an action for '+event.target.selectedOptions[0].textContent+'.';});
  const zoomButton=byId('model-zoom');
  zoomButton.hidden=false;
  zoomButton.addEventListener('click',()=>{
    const zoomed=stage.classList.toggle('is-zoomed');
    zoomButton.setAttribute('aria-pressed',String(zoomed));
    zoomButton.setAttribute('aria-label',zoomed?'Fit keyboard preview':'Enlarge keyboard preview');
    zoomButton.textContent=zoomed?'Fit':'Zoom';
    byId('zoom-hint').hidden=!zoomed;
  });
  function touchControls(){byId('test-focus').hidden=touch.matches;}
  touch.addEventListener('change',touchControls);touchControls();
  function motionLabel(){
    byId('motion-toggle').textContent=reduced.matches?'Reduced motion':moving?'Pause motion':'Play motion';
    byId('motion-toggle').disabled=reduced.matches;
    byId('motion-toggle').setAttribute('aria-pressed',String(moving&&!reduced.matches));
    document.body.classList.toggle('motion-paused',!moving||reduced.matches);
  }
  byId('motion-toggle').addEventListener('click',()=>{moving=!moving;motionLabel();resume();});
  reduced.addEventListener('change',()=>{moving=!reduced.matches;motionLabel();resume();});
  document.addEventListener('visibilitychange',()=>{document.body.classList.toggle('page-hidden',document.hidden);held.clear();renderBindings();resume();});
  if('IntersectionObserver' in window){
    document.body.classList.add('js-motion');
    const viewport=new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;resume();},{threshold:.05});
    viewport.observe(stage);
  }
  stage.querySelector('.layout-tabs').hidden=false;
  stage.querySelector('.preview-toolbar').hidden=false;
  fillKeyPicker();pick(selected);motionLabel();resume();
})();
