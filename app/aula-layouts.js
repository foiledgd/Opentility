// Physical ANSI key legends, independently transcribed from AULA's WIN60/68
// product photographs. These rows are digital tester geometry, never USB
// matrix addresses or permission to send settings. See docs/aula-win.md.
(() => {
  'use strict';
  const rows60 = [
    'Escape Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace',
    'Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash',
    'CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter',
    'ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight',
    'ControlLeft MetaLeft AltLeft Space AltRight ContextMenu ControlRight Fn',
  ].map(row => Object.freeze(row.split(' ')));
  const rows68 = [
    'Escape Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace Insert',
    'Tab KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash Delete',
    'CapsLock KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter PageUp',
    'ShiftLeft KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight ArrowUp PageDown',
    'ControlLeft MetaLeft AltLeft Space AltRight Fn ControlRight ArrowLeft ArrowDown ArrowRight',
  ].map(row => Object.freeze(row.split(' ')));
  Object.freeze(rows60);
  Object.freeze(rows68);
  const list = Object.freeze([60,68].flatMap(size => ['', ' Pro', ' Max'].map(edition =>
    Object.freeze({name:'AULA WIN'+size+' HE'+edition, brand:'AULA', layout:size===60?'60':'65',
      count:size===60?61:68, rows:size===60?rows60:rows68}))));
  const nameKey = value => typeof value==='string' ? value.toUpperCase().replace(/^AULA\s*/, '').replace(/[\s-]/g, '') : '';
  const get = name => {
    const key=nameKey(name).replace(/STANDARD$/, '');
    return list.find(model => nameKey(model.name)===key || nameKey(model.name).replace('HE','')===key) || null;
  };
  window.AulaLayouts=Object.freeze({list,get});
})();
