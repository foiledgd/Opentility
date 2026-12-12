// The catalogue contains inert values. Editing the collection never applies a
// binding or starts host output. Only the explicit assign action calls writeBinding.
const { pickerItems, pickerTools, editPickerItem, pickerChordLabel, pickerSource } = (() => {
  const storageKey = 'opentility.picker.v1';
  const systems = { auto: 'Auto', win: 'Windows', mac: 'macOS', linux: 'Linux' };
  const layouts = {
    auto: 'Auto', us: 'QWERTY', de: 'QWERTZ', fr: 'AZERTY', dv: 'Dvorak', cm: 'Colemak',
  };
  const alpha = 'QWERTYUIOPASDFGHJKL;ZXCVBNM,./';
  const legends = {
    de: 'QWERTZUIOPASDFGHJKLÖYXCVBNM,.-',
    fr: 'AZERTYUIOPQSDFGHJKLMWXCVBN,;:!',
    dv: "',.PYFGCRLAOEUIDHTNS;QJKXBMWVZ",
    cm: 'QWFPGJLUY;ARSTDHNEIOZXCVBKM,./',
  };
  const additionalCodes = {
    Backquote: 53, CapsLock: 57, PrintScreen: 70, ScrollLock: 71, Pause: 72, Insert: 73,
    Home: 74, End: 77, NumLock: 83, NumpadDivide: 84, NumpadMultiply: 85, NumpadSubtract: 86,
    NumpadAdd: 87, NumpadEnter: 88, Numpad0: 98, NumpadDecimal: 99, AltRight: 230, MetaRight: 231,
  };
  for (let i = 1; i <= 24; i++) additionalCodes['F' + i] = i <= 12 ? 57 + i : 91 + i;
  for (let i = 1; i <= 9; i++) additionalCodes['Numpad' + i] = 88 + i;
  const codeHid = { ...Object.fromEntries(keys.map(k => [k.code, k.hid])), ...additionalCodes };
  const hidNames = new Map(choices.filter(c => !c[2]).map(c => [c[1], c[0]]));
  const charHid = Object.fromEntries(keys.map(k => [k.label, k.hid]));
  const systemDefault = /Mac|iPhone|iPad/i.test(navigator.userAgentData?.platform || navigator.platform) ?
    'mac' : /Linux/.test(navigator.platform) ? 'linux' : 'win';
  const system = () => settings.system === 'auto' ? systemDefault : settings.system;
  let detected = null;
  function defaultLayout() {
    const locale = navigator.language || 'en-US';
    return detected || (/^de(-|$)/i.test(locale) ? 'de' : /^fr-(FR|BE)$/i.test(locale) ? 'fr' : 'us');
  }
  const layout = () => settings.layout === 'auto' ? defaultLayout() : settings.layout;
  // getLayoutMap is optional. A denied lookup leaves the manual selector usable.
  async function detectLayout() {
    try {
      const map = await navigator.keyboard?.getLayoutMap?.();
      if (!map) return;
      const before = defaultLayout();
      const start = Array.from('QWERTY', key => map.get('Key' + key)).join('').toUpperCase();
      if (start.length !== 6) return;
      detected = Object.keys(legends).find(id => legends[id].startsWith(start)) ||
        (start === 'QWERTY' ? 'us' : null);
      if (before !== defaultLayout() && settings.layout === 'auto' && !dlg.open && $('#picker-layout')) render();
    } catch { /* Keep the language-based fallback. */ }
  }
  function legend(hid) {
    if (hid >= 224 && hid <= 231)
      return (hid >= 228 ? 'R ' : '') +
        ['Ctrl', 'Shift', system() === 'mac' ? 'Option' : 'Alt',
          system() === 'mac' ? 'Cmd' : system() === 'linux' ? 'Super' : 'Win'][hid % 4];
    const label = hidNames.get(hid);
    const index = label?.length === 1 ? alpha.indexOf(label) : -1;
    return index === -1 ? label : (legends[layout()] || alpha)[index];
  }
  function pickerChordLabel(combo) {
    return [combo[1], combo[3], combo[2]].filter(Boolean).map(legend).join(' + ');
  }
  function keyFor(letter) {
    if (typeof letter === 'number') return letter;
    const index = (legends[layout()] || alpha).indexOf(letter);
    return charHid[index === -1 ? letter : alpha[index]];
  }
  function stock() {
    const mac = system() === 'mac', primary = mac ? 227 : 224;
    const basic = [
      ['Copy', 'C'], ['Paste', 'V'], ['Cut', 'X'], ['Undo', 'Z'],
      ['Redo', system() === 'win' ? 'Y' : 'Z', primary, system() === 'win' ? 0 : 225],
      ['Select all', 'A'], ['Save', 'S'], ['Find', 'F'], ['Paste as plain text', 'V', primary, 225],
      ['Print', 'P'], ['Open', 'O'], ['New window', 'N'], ['New tab', 'T'], ['Close tab', 'W'],
      ['Reopen tab', 'T', primary, 225], ['Address bar', 'L'],
      ['Next tab', 43, 224], ['Previous tab', 43, 224, 225],
      ['Switch apps', 43, mac ? 227 : 226], ['Close app', mac ? 'Q' : 61, mac ? 227 : 226],
      ['Bold', 'B'], ['Italic', 'I'], ['Underline', 'U'],
      ...(system() === 'win' ? [
        ['Screenshot', 'S', 227, 225], ['Show desktop', 'D', 227], ['File Explorer', 'E', 227],
        ['Task Manager', 41, 224, 225], ['Clipboard history', 'V', 227],
      ] : mac ? [['Screenshot', 33, 227, 225], ['Spotlight', 44, 227]] : [['Terminal', 'T', 224, 225]]),
    ];
    return basic.map(([name, key, mod = primary, second = 0]) => {
      const value = [0, mod, keyFor(key), second];
      return { category: 'Shortcuts', name, value, keywords: pickerChordLabel(value) };
    });
  }
  const appHotkeys = () => [
    ['discord-mute', 'Discord · Toggle mute', 'M'],
    ['discord-deaf', 'Discord · Toggle deafen', 'D'],
    ['obs-rec', 'OBS · Toggle recording', 61],
    ['obs-stream', 'OBS · Toggle stream', 62],
    ['obs-next', 'OBS · Next scene', 63],
    ['obs-prev', 'OBS · Previous scene', 64],
    ...[1, 2, 3, 4].map(n => ['obs' + n, 'OBS · Scene ' + n, 64 + n]),
    ['obs-pause', 'OBS · Toggle recording pause', 58],
    ['obs-replay', 'OBS · Save replay', 59],
    ['obs-camera', 'OBS · Toggle virtual camera', 60],
    ['obs-mic', 'OBS · Toggle microphone', 'U'],
  ].map(([custom, name, key]) => {
    const combo = [0, system() === 'mac' ? 227 : 224, keyFor(key), 225];
    return {
      custom, category: 'Integrations', name,
      value: { type: 'integration', name, combo }, keywords: pickerChordLabel(combo),
    };
  });

  // Multiple tags keep search useful even when the keyboard cannot type the glyph.
  function glyphs(category, rows) {
    return rows.split('|').map(row => {
      const [glyph, ...rest] = row.split(' ');
      const name = rest.join(' ');
      return { category, name, glyph, value: { type: 'text', text: glyph }, keywords: glyph + ' ' + name };
    });
  }
  const chars = glyphs('Symbols',
    '© Copyright|® Registered|™ Trademark|℠ Service mark|€ Euro|£ Pound sterling|¥ Yen|¢ Cent|₿ Bitcoin|₩ Won|₹ Rupee|₽ Ruble|' +
    '° Degree|± Plus minus|× Multiply times|÷ Divide|≠ Not equal|≤ Less than or equal|≥ Greater than or equal|≈ Approximately|' +
    '∞ Infinity|√ Square root|∑ Sum|∏ Product|π Pi|Δ Delta|Ω Omega|µ Micro|α Alpha|β Beta|γ Gamma|λ Lambda|θ Theta|σ Sigma|' +
    '² Squared|³ Cubed|½ Half|¼ Quarter|¾ Three quarters|⅓ One third|⅔ Two thirds|‰ Per mille|∂ Partial|∫ Integral|' +
    '← Left arrow|→ Right arrow|↑ Up arrow|↓ Down arrow|↔ Both arrows|↗ Up right|⇒ Implies|↵ Return|⌘ Command|⌥ Option|⇧ Shift|⌃ Control|' +
    '✓ Check tick|✗ Cross|★ Star|☆ Hollow star|♥ Heart|♪ Music|♫ Notes|● Circle|○ Open circle|■ Square|□ Open square|◆ Diamond|▲ Triangle|▶ Play|' +
    '• Bullet|… Ellipsis|— Em dash|– En dash|· Middle dot|§ Section|¶ Paragraph|† Dagger|“ Open quotation|” Close quotation|‘ Left quote|’ Apostrophe|' +
    '« Open angle|» Close angle|¿ Inverted question mark|¡ Inverted exclamation|á A acute|é E acute|è E grave|ñ N tilde|ü U umlaut|ö O umlaut|ä A umlaut|ß Eszett|ø O stroke|å A ring|æ AE ligature');
  const emojis = glyphs('Emoji',
    '😀 Grin|😃 Happy|😄 Smile|😁 Beaming|😆 Laugh|😅 Sweat smile|😂 Tears of joy laugh|🤣 Rolling laugh|🥲 Happy tear|😊 Blush|🙂 Slight smile|🙃 Upside down|' +
    '😉 Wink|😇 Angel|🥰 Hearts|😍 Heart eyes|🤩 Star struck|😘 Kiss|😋 Tasty|😜 Tongue|🤪 Zany|🫠 Melting|😎 Cool sunglasses|🤓 Nerd|🧐 Monocle|' +
    '🥳 Party|🥺 Pleading|🤔 Thinking|🫡 Salute|🤫 Quiet|🫢 Oops|🤯 Mind blown|😮 Shock|😱 Scream|🥶 Cold|🥵 Hot|😳 Flushed|😴 Sleep|🙄 Eye roll|' +
    '😬 Grimace|😢 Sad|😭 Crying|😤 Frustrated|😡 Angry|🤬 Cursing|🤡 Clown|💀 Skull|👻 Ghost|👾 Alien|🤖 Robot|😈 Devil|💩 Poop|' +
    '👍 Thumbs up like|👎 Thumbs down dislike|👏 Clap|🙌 Celebrate|🫶 Heart hands|👋 Wave|✌️ Peace|🤞 Fingers crossed|👌 OK|💪 Flex|🙏 Thanks pray|🤝 Handshake|🫵 Point|🤟 Love you|' +
    '❤️ Red heart|🧡 Orange heart|💛 Yellow heart|💚 Green heart|💙 Blue heart|💜 Purple heart|🖤 Black heart|🤍 White heart|💔 Broken heart|💕 Two hearts|💯 Hundred|' +
    '🔥 Fire|✨ Sparkles|⭐ Star|⚡ Lightning|💥 Boom|🎉 Party popper|👀 Eyes|💡 Idea|💎 Diamond|🚀 Rocket|🏆 Trophy|🥇 Gold medal|🎯 Bullseye|🎮 Gamepad|⌨️ Keyboard|🖱️ Mouse|🎧 Headphones|' +
    '💻 Laptop|📷 Camera|🎤 Microphone|🔴 Record|🔊 Loud|🔇 Mute|🎵 Music|🌍 Earth|🌈 Rainbow|☀️ Sun|🌙 Moon|🍀 Luck|🌹 Rose|🌸 Flower|🐈 Cat|🐶 Dog|🐰 Rabbit|🦈 Shark|🐸 Frog|' +
    '🍕 Pizza|🍔 Burger|☕ Coffee|🍿 Popcorn|🎂 Birthday cake|⚠️ Warning|✅ Check|❌ Cross|⏰ Alarm|🔒 Lock|💬 Chat|🔔 Bell|📌 Pin|🔗 Link|🚫 No|⬆️ Up|⬇️ Down|⬅️ Left|➡️ Right');
  const validString = (s, limit) => typeof s === 'string' && s.length <= limit && !!s.trim() &&
    !/[\p{Cc}\p{Cs}\u2028-\u202e\u2066-\u2069\ufffe\uffff]/u.test(s);
  const validCombo = c => isChord(c) && hidNames.has(c[2]);
  const validItem = it => {
    if (!it || !validString(it.name, 32) || typeof it.custom !== 'string') return false;
    const builtIn = /^obs(?:[1-4]|-rec|-stream|-prev|-next|-pause|-replay|-camera|-mic)$|^discord-(?:mute|deaf)$/.test(it.custom);
    if (!builtIn && !/^item-[a-f0-9-]{1,48}$/.test(it.custom)) return false;
    if (it.category === 'Integrations')
      return it.value?.type === 'integration' && it.name === it.value.name && validCombo(it.value.combo) && it.value.combo[2] !== 69;
    if (builtIn) return false;
    if (it.category === 'Shortcuts') return validCombo(it.value);
    return ['Symbols', 'Emoji'].includes(it.category) && it.value?.type === 'text' &&
      validString(it.value.text, 16) && it.glyph === it.value.text;
  };
  const settings = { system: 'auto', layout: 'auto', items: [] };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    for (const [k, options] of [['system', systems], ['layout', layouts]])
      if (typeof saved?.[k] === 'string' && Object.hasOwn(options, saved[k])) settings[k] = saved[k];
    if (Array.isArray(saved?.items)) {
      for (const item of saved.items.slice(0, 128)) {
        if (validItem(item) && !settings.items.some(x => x.custom === item.custom)) settings.items.push(item);
      }
    }
  } catch { /* Private windows may disable storage. */ }
  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(settings)); }
    catch { toast('Saved for this session', 'Local storage is unavailable.'); }
  }
  function pickerItems() {
    const defaults = appHotkeys().filter(x => !settings.items.some(it => it.custom === x.custom));
    const mine = settings.items.map(({ category, name, value, glyph, custom }) => ({
      category, name, value: clone(value), glyph, custom,
      keywords: glyph || pickerChordLabel(value.combo || value),
    }));
    return mine.concat(stock(), defaults, chars, emojis);
  }
  const titles = { Shortcuts: 'shortcut', Integrations: 'app hotkey', Symbols: 'symbol', Emoji: 'emoji' };
  let started = false;
  function pickerTools(category) {
    if (!Object.hasOwn(titles, category)) return '';
    let controls = btn('picker-new-' + category.toLowerCase(), 'Add new', 'plus');
    if (category === 'Shortcuts' || category === 'Integrations') {
      if (!started) { started = true; detectLayout(); }
      const choice = (k, name, values, fallback) =>
        '<select id="picker-' + k + '" aria-label="' + name + '" title="' + name + '">' +
        Object.entries(values).map(([v, l]) => option(v, v === 'auto' ? l + ' · ' + values[fallback] : l,
          settings[k])).join('') + '</select>';
      controls += choice('system', 'Shortcut operating system', systems, systemDefault);
      controls += choice('layout', 'Shortcut layout', layouts, defaultLayout());
    }
    if (category === 'Integrations') {
      controls += btn('picker-setup', 'Set up hotkeys', 'gear');
      if (typeof opOBS !== 'undefined') controls += opOBS.tools();
    }
    return '<div class="picker-tools">' + controls + '</div>';
  }
  document.addEventListener('change', e => {
    const k = e.target.id === 'picker-layout' ? 'layout' : e.target.id === 'picker-system' ? 'system' : '';
    if (!k || !Object.hasOwn(k === 'layout' ? layouts : systems, e.target.value)) return;
    settings[k] = e.target.value;
    save();
    render();
  });
  action['picker-setup'] = () => {
    const rows = pickerItems().filter(it => it.category === 'Integrations').map(it =>
      '<div><span>' + esc(it.name) + '</span><kbd>' + esc(pickerChordLabel(it.value.combo)) + '</kbd></div>');
    modal('Set up app hotkeys',
      '<p>These actions send keyboard shortcuts through the Windows app. Set the same shortcut in the target app and keep it running.</p>' +
      '<p><strong>Discord</strong> · In User Settings → Keybinds, add Toggle Mute and Toggle Deafen.</p>' +
      '<p><strong>OBS Studio</strong> · For direct control, connect OBS in the Windows app before starting the companion. Keep the original action names for direct commands. For hotkeys, disconnect OBS and restart the companion.</p>' +
      '<p>In Settings → Hotkeys, bind a scene’s Switch to scene action. To make a toggle, use the same shortcut for start and stop. Next and previous scene need an OBS plugin or script that exposes those hotkeys.</p>' +
      '<div class="picker-facts">' + rows.join('') + '</div>' +
      '<p>Use the pencil to match an existing shortcut, then assign the edited tile to a key. Test recording and streaming controls before going live.</p>' +
      '<div class="dlgfoot">' + btn('cancel', 'Done', '', 'primary') + '</div>');
  };
  function editPickerItem(customId) {
    const item = pickerItems().find(it => it.custom === customId && it.custom);
    if (item) editor(item.category, item);
  }
  for (const category of Object.keys(titles))
    action['picker-new-' + category.toLowerCase()] = () => editor(category);

  // A recorder exists only while this dialog is open and Record is active.
  // Combinations are stored as HID usages so they also work in an offline export.
  function editor(category, original) {
    const pickText = category === 'Symbols' || category === 'Emoji', app = category === 'Integrations';
    const title = titles[category], basis = app ? original?.value.combo : original?.value;
    const itemId = original?.custom || 'item-' + newId();
    const isPreset = !itemId.startsWith('item-');
    const hasChanges = settings.items.some(it => it.custom === itemId);
    const keyOK = hid => hidNames.has(hid) && hid < 224 && (!app || hid !== 69);
    let modifiers = basis && !pickText ? [basis[1], basis[3]].filter(Boolean) : [];
    let key = basis && !pickText ? basis[2] : 0;
    let recording = false;
    const combo = () => [0, modifiers[0] || 0, key, modifiers[1] || 0];
    const controls = new AbortController();
    function keycap(h) {
      return '<button type="button" data-usage="' + h + '" aria-pressed="false">' + esc(legend(h)) + '</button>';
    }
    const keyset = (label, keys) =>
      '<div class="picker-section">' + label + '</div><div class="picker-keyset">' + keys.map(keycap).join('') + '</div>';
    function keyboard() {
      const main = choices.filter(c => !c[2] && keyOK(c[1])).map(c => c[1]);
      const alphabet = [...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890', keyFor), 44];
      const other = main.filter(h => !alphabet.includes(h));
      return '<div class="picker-rec"><output aria-live="polite" id="picker-combo"></output>' +
        btn('picker-record', 'Record') + btn('picker-clear', 'Clear') + '</div>' +
        keyset('Modifiers · choose one or two', [224, 225, 226, 227, 228, 229, 230, 231]) +
        keyset('Letters and numbers', alphabet) +
        '<details class="picker-extra"' + (other.includes(key) ? ' open' : '') + '>' +
        '<summary>Function, navigation and other keys</summary><div class="picker-keyset">' +
        other.map(keycap).join('') + '</div></details>';
    }
    function field(id, label, value, limit) {
      return '<label>' + label + '<input id="picker-' + id + '" type="text" autocomplete="off" spellcheck="false" maxlength="' +
        limit + '" value="' + esc(value || '') + '"></label>';
    }
    modal((original ? 'Edit ' : 'Add ') + title,
      '<div class="picker-editor' + (pickText ? '' : ' picker-wide') + '">' +
      (pickText ? field('text', 'Paste or type your ' + title, original?.glyph, 16) :
        '<p>Record a shortcut or click the keys below. Use the buttons for combinations your system reserves.</p>' + keyboard()) +
      field('name', app ? 'Action name' : 'Name (optional)', original?.name, 32) +
      (app ? '<p>Match the hotkey in the target app. Changing a preset here won’t update previously assigned keys.</p>' : '') +
      '<div id="picker-error" role="alert"></div>' +
      '<div class="dlgfoot">' +
      (hasChanges ? btn('picker-remove', isPreset ? 'Reset preset' : 'Remove', isPreset ? 'undo' : 'trash') : '') +
      btn('cancel', 'Cancel') + btn('picker-save', 'Save') +
      btn('picker-assign', 'Save + assign', '', 'primary', !selected.size || (pickText || app) && mapLayer === 'fn') +
      '</div></div>');
    const box = $('.picker-editor'), label = $('#picker-name'), glyph = $('#picker-text');
    const readout = $('#picker-combo'), record = box.querySelector('[data-do="picker-record"]');
    dlg.addEventListener('close', () => controls.abort(), { once: true });
    const error = msg => { $('#picker-error').textContent = msg; };
    function draw(msg = '') {
      error(msg);
      if (pickText) {
        label.placeholder = glyph.value || 'Name for search';
        return;
      }
      const short = pickerChordLabel(combo());
      const extra = box.querySelector('.picker-extra');
      if (key && extra.querySelector('[data-usage="' + key + '"]')) extra.open = true;
      label.placeholder = app ? 'For example, OBS · Gameplay' : short || 'Name for search';
      readout.textContent = (recording ? 'Listening… ' : '') + (short || (recording ? '' : 'Choose your shortcut'));
      record.textContent = recording ? 'Stop' : 'Record';
      record.setAttribute('aria-pressed', String(recording));
      for (const b of box.querySelectorAll('[data-usage]')) {
        const h = +b.dataset.usage;
        b.setAttribute('aria-pressed', String(h === key || modifiers.includes(h)));
      }
    }
    function remove() {
      settings.items = settings.items.filter(it => it.custom !== itemId);
      save();
      dlg.close();
      render();
      toast(isPreset ? 'Preset restored' : 'Removed from picker', 'Existing assignments stay unchanged.');
    }
    function submit(assign) {
      recording = false;
      draw();
      if (!pickText && !validCombo(combo())) return error('Choose one or two modifiers and a main key.');
      if (pickText && !validString(glyph.value, 16)) return error('Enter up to 16 printable text units.');
      const name = label.value.trim() || (pickText ? glyph.value : app ? '' : pickerChordLabel(combo()));
      if (!validString(name, 32)) return error('Enter a short, readable name.');
      const value = pickText ? { type: 'text', text: glyph.value } :
        app ? { type: 'integration', name, combo: combo() } : combo();
      const item = { custom: itemId, category, name, value, ...(pickText ? { glyph: glyph.value } : {}) };
      if (!validItem(item)) return error('This shortcut or symbol cannot be used.');
      if (!hasChanges && settings.items.length >= 128) return error('Remove a custom binding before adding another.');
      settings.items = [item, ...settings.items.filter(it => it.custom !== itemId)];
      save();
      dlg.close();
      render();
      if (assign) writeBinding(first(), clone(item.value));
    }
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.usage) {
        recording = false;
        const h = +b.dataset.usage;
        if (h < 224) key = h;
        else if (modifiers.includes(h)) modifiers = modifiers.filter(m => m !== h);
        else if (modifiers.length === 2) return draw('Remove a modifier before adding a different one.');
        else modifiers.push(h);
        draw();
      }
      switch (b.dataset.do) {
        case 'picker-record':
          recording = !recording;
          if (recording) { modifiers = []; key = 0; }
          draw();
          break;
        case 'picker-clear': recording = false; key = 0; modifiers = []; draw(); break;
        case 'picker-remove': remove(); break;
        case 'picker-save': submit(false); break;
        case 'picker-assign': submit(true); break;
      }
    });
    box.addEventListener('focusin', e => {
      if (recording && e.target.matches('input')) { recording = false; draw(); }
    });
    if (pickText) {
      glyph.addEventListener('input', () => draw());
      glyph.focus();
    } else {
      const capture = { capture: true, signal: controls.signal };
      window.addEventListener('keydown', e => {
        if (!recording || !dlg.open || !box.isConnected) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        if (e.code === 'Escape' && !e.ctrlKey && !e.shiftKey && !e.metaKey && !e.altKey) {
          recording = false;
          return draw();
        }
        const code = codeHid[e.code];
        // KeyboardEvent exposes aggregate modifier flags. Keep the side of a
        // physical modifier when its own keydown was delivered to the page.
        const flags = [e.ctrlKey, e.shiftKey, e.altKey, e.metaKey];
        modifiers = flags.flatMap((on, index) => on ?
          [code >= 224 && code % 4 === index ? code : modifiers.find(m => m % 4 === index) || 224 + index] : []);
        if (modifiers.length > 2) {
          modifiers = [];
          recording = false;
          return draw('This binding supports at most two modifiers.');
        }
        if (code >= 224) return draw();
        recording = false;
        if (!keyOK(code)) return draw('That key is unavailable for this action.');
        key = code;
        draw(modifiers.length ? '' : 'Use at least one modifier with this key.');
      }, capture);
      window.addEventListener('blur', () => {
        if (recording && box.isConnected && dlg.open) { recording = false; draw(); }
      }, capture);
    }
    draw();
  }
  return { pickerItems, pickerTools, editPickerItem, pickerChordLabel, pickerSource: code => codeHid[code] || 0 };
})();
