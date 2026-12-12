// Recover legacy cached homepage documents without touching user settings.
(() => {
  const page=new URL(window.location.href);
  if ((page.pathname==='/' || page.pathname==='/about') && page.searchParams.get('ui')!=='20261212-14') {
    page.searchParams.set('ui','20261212-14');
    window.location.replace(page.href);
    return;
  }
// This preview never requests USB access or listens for physical keystrokes.
(() => {
  const preview=document.querySelector('.preview');
  const controls=preview.querySelector('[role=group]');
  const palette=Array.from(controls.querySelectorAll('button'));
  const board=document.getElementById('lightboard');
  const keys=Array.from(board.querySelectorAll('[data-key]'),group=>{
    const rect=group.getBBox();
    const {e,f}=group.transform.baseVal.getItem(0).matrix;
    return {group,x:e+rect.width/2,y:f+rect.height/2,flash:group.querySelector('.flash')};
  });
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  function light(hit){
    if(reduced.matches || !Element.prototype.animate) return;
    for(const key of keys){
      const distance=Math.hypot(key.x-hit.x,key.y-hit.y);
      key.flash.getAnimations().forEach(a=>a.cancel());
      key.flash.animate([{opacity:0},{opacity:.72,offset:.24},{opacity:0}],{duration:355,delay:distance*.67});
    }
  }
  palette.forEach((button,i)=>button.addEventListener('click',()=>{
    preview.dataset.tone=String(i);
    palette.forEach(el=>el.setAttribute('aria-pressed',String(button===el)));
    light(keys[0]);
  }));
  controls.hidden=false;
  const surface=document.createElement('button');
  surface.type='button';
  surface.className='ripple';
  surface.setAttribute('aria-label','Preview a ripple on the X68 HE keyboard');
  surface.append(board.firstElementChild);
  board.append(surface);
  surface.addEventListener('click',event=>{
    const hit=keys.find(k=>k.group.contains(event.target))||keys.find(k=>k.group.dataset.key==='KeyG');
    light(hit);
  });
})();

})();
