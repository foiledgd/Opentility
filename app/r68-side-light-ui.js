// Side LED controls use the existing profile edit/live-save path. Input
// gestures preview locally; releasing a slider or closing the colour picker
// commits one edit. No USB operation is issued by this module.
const sideLighting = (() => {
  let mounted = null, sequence = 0;
  const api = () => window.R68SideLight;
  const number = (value,max) => Number.isInteger(value) && value >= 0 && value <= max;
  const toHex = value => '#' + value.map(n => n.toString(16).padStart(2,'0')).join('');
  const copy = light => ({effect:light.effect,speed:light.speed,bright:light.bright,
    option:0,rainbow:light.effect === 3 || light.rainbow,rgb:[...light.rgb]});
  function available(snapshot) {
    if (typeof dev === 'undefined' || !dev || dev.deviceId !== 3650 ||
        !dev.board?.writable || !dev.device?.opened || current !== 'device' ||
        typeof base === 'undefined' || !base.sideLight || !snapshot?.sideLight) return false;
    try { api().validate(base.sideLight);api().validate(snapshot.sideLight);return true; }
    catch { return false; }
  }
  const canColour = light => ![0,3].includes(light.effect);
  const canSpeed = light => light.effect >= 2;
  const disabled = value => value ? ' disabled' : '';
  const output = (field,value) => field === 'bright' ? value * 25 + '%' : value + 1 + ' / 4';
  function range(field,label,value,max,off) {
    return '<div class="rgb-slider"><label for="r68-side-' + field + '">' + label +
      '<span data-side-light-value="' + field + '">' + output(field,value) + '</span></label>' +
      '<input class="range" type="range" id="r68-side-' + field + '" data-side-light="' + field +
      '" aria-label="Side ' + label.toLowerCase() + '" min="0" max="' + max + '" step="1" value="' +
      value + '" style="--fill:' + value * 100 / max + '%"' + disabled(off) + '></div>';
  }
  function preview(light) {
    return light.effect === 0 || light.bright === 0 ? '#404448' :
      light.effect === 3 || light.rainbow ? 'linear-gradient(90deg,#ff5465,#ffc94c,#62dc9a,#51caff,#aa86ff)' : toHex(light.rgb);
  }
  function panel(snapshot) {
    if (!available(snapshot)) { mounted=null;return ''; }
    const light=copy(snapshot.sideLight),token=String(++sequence),colour=canColour(light);
    mounted={token,device:dev,slot:snapshot.slot};
    return '<article class="light-block wide" data-side-light-panel="' + token + '"><h2>Side lighting</h2>' +
      '<div aria-hidden="true" data-side-light-preview style="height:5px;border-radius:4px;margin:12px 0;background:' +
      preview(light) + ';opacity:' + (light.effect === 0 ? 1 : Math.max(.15,light.bright / 4)) + '"></div>' +
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:18px">' +
      '<div><label for="r68-side-effect">Effect</label><select id="r68-side-effect" data-side-light="effect" aria-label="Side lighting effect">' +
      api().effects.map(effect => option(effect.id,effect.name,light.effect)).join('') + '</select></div>' +
      '<div>' + range('bright','Brightness',light.bright,4,light.effect === 0) +
      range('speed','Speed',light.speed,3,!canSpeed(light)) + '</div>' +
      '<div><label for="r68-side-colour">Colour</label><div class="light-mix">' +
      '<input type="color" id="r68-side-colour" data-side-light="colour" aria-label="Side colour" value="' +
      toHex(light.rgb) + '"' + disabled(!colour) + '><span data-side-light-hex>' + toHex(light.rgb).toUpperCase() + '</span></div>' +
      '<label class="light-row" style="margin-top:10px"><input type="checkbox" data-side-light="rainbow" aria-label="Side rainbow"' +
      (light.rainbow ? ' checked' : '') + disabled(!colour) + '> Rainbow</label>' +
      (light.effect === 3 ? '<small>Colours cycle automatically.</small>' : '') + '</div></div></article>';
  }
  function targetOf(event) {
    const target=event.target;
    if (!mounted || !target?.dataset?.sideLight || target.disabled || !target.isConnected ||
        !['INPUT','SELECT'].includes(target.tagName) || !['rgb','quick'].includes(view) ||
        dev !== mounted.device || (typeof busy !== 'undefined' && busy) ||
        (typeof slotChanging !== 'undefined' && slotChanging) ||
        (typeof failedSync !== 'undefined' && failedSync)) return null;
    const root=target.closest('[data-side-light-panel]');
    if (!root || root.dataset.sideLightPanel !== mounted.token ||
        document.querySelector('[data-side-light-panel]') !== root) return null;
    const snapshot=state();
    if (!available(snapshot) || snapshot.slot !== mounted.slot) return null;
    return {target,root,light:copy(snapshot.sideLight)};
  }
  function changed({target,light}) {
    const field=target.dataset.sideLight;
    if (field === 'colour') {
      if (!canColour(light) || target.type !== 'color' || !/^#[\da-f]{6}$/i.test(target.value)) return null;
      light.rgb=[1,3,5].map(at => parseInt(target.value.slice(at,at+2),16));light.rainbow=false;
    } else if (field === 'rainbow') {
      if (!canColour(light) || target.type !== 'checkbox') return null;
      light.rainbow=!!target.checked;
    } else if (['effect','bright','speed'].includes(field)) {
      if (!/^\d+$/.test(target.value)) return null;
      const value=Number(target.value),max=field === 'effect' ? 5 : field === 'bright' ? 4 : 3;
      if (!number(value,max) || field === 'bright' && light.effect === 0 || field === 'speed' && !canSpeed(light)) return null;
      light[field]=value;if (light.effect === 3) light.rainbow=true;
    } else return null;
    try { api().validate(light);return light; } catch { return null; }
  }
  function paint(root,light,target) {
    const strip=root.querySelector('[data-side-light-preview]');
    if (strip) {strip.style.background=preview(light);strip.style.opacity=light.effect === 0 ? '1' : String(Math.max(.15,light.bright / 4));}
    const field=target.dataset.sideLight;
    if (field === 'bright' || field === 'speed') {
      const value=root.querySelector('[data-side-light-value="' + field + '"]');
      if (value) value.textContent=output(field,light[field]);
      target.style.setProperty('--fill',String(light[field]*100/(field === 'bright' ? 4 : 3))+'%');
    }
    if (field === 'colour') {
      const hex=root.querySelector('[data-side-light-hex]');if (hex) hex.textContent=toHex(light.rgb).toUpperCase();
    }
  }
  document.addEventListener('input',event => {
    const context=targetOf(event);if (!context || !['bright','speed','colour'].includes(context.target.dataset.sideLight)) return;
    const light=changed(context);if (light) paint(context.root,light,context.target);
  });
  document.addEventListener('change',event => {
    const context=targetOf(event);if (!context) return;
    const light=changed(context);if (!light || api().same(light,state().sideLight)) return;
    const focusId=document.activeElement === context.target ? context.target.id : null;
    edit(patch => {patch.sideLight=light;});
    if (focusId) {
      const replacement=document.getElementById(focusId);
      if (replacement && !replacement.disabled) replacement.focus({preventScroll:true});
    }
  });
  return Object.freeze({panel});
})();
