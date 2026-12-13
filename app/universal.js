// Universal tester is deliberately independent of the selected USB transport.
// It consumes ordinary browser key events and optional samples from its host.
// Only explicitly chosen layout settings are saved. No key history, USB writes, or synthetic events.
const digitalLayouts = [
  { id: 'full', label: 'Full size · 104', count: 104 },
  { id: 'iso', label: 'Full size ISO · 105', count: 104, iso: true },
  { id: '96', label: '96% · 98', count: 98 },
  { id: 'tkl', label: 'Tenkeyless · 87', count: 87 },
  { id: '75', label: '75% · 82', count: 82 },
  { id: '65', label: '65% · 68', count: 68 },
  { id: '60', label: '60% · 61', count: 61 },
];
// The designer changes digital templates only. Official sensor maps retain
// the manufacturer's geometry and can never inherit these custom legends.
const canDesignLayout = model => model.name === 'Other keyboard' || !!(model.custom || model.layout);
const digitalLayoutKey = model => 'opentility.layout.v1.' + JSON.stringify([model.brand || '', model.name]);
const namedTestLayout = model => {
  const physical=window.AulaLayouts?.get(model.name);
  return physical ? {id:'aula-win'+(physical.count===61?'60':'68'),
    label:'WIN'+(physical.count===61?'60':'68')+' · '+physical.count+' keys',
    count:physical.count, rows:physical.rows} : null;
};
const layoutChoices = model => model.via?.keys?.length
  ? [{id:'via', label:'Imported VIA layout', via:model.via}, ...digitalLayouts]
  : model.layout === 'uwu'
    ? [{id:'uwu', label:'Three keys · UwU', count:3}, ...digitalLayouts]
    : namedTestLayout(model) ? [namedTestLayout(model), ...digitalLayouts] : digitalLayouts;
function digitalLayout(model = modelInfo()) {
  let preferred;
  if (model.name === 'Other keyboard') preferred = prefs.digitalLayout;
  else {
    try { preferred = localStorage.getItem(digitalLayoutKey(model)); } catch {}
  }
  const match = id => layoutChoices(model).find(layout => layout.id === id);
  return match(preferred) || namedTestLayout(model) || match(model.layout) || digitalLayouts[0];
}
function saveDigitalLayout(model, id) {
  if (model.name === 'Other keyboard') {
    prefs.digitalLayout = id;
    persist();
  } else localStorage.setItem(digitalLayoutKey(model), id);
}
const hasPhysicalLayout = () => !!padSource()?.board?.rows?.length;
function universalLayoutPicker(model) {
  if (!canDesignLayout(model) || hasPhysicalLayout()) return '';
  const layout = digitalLayout(model);
  return '<label class="u-layout-label" for="u-layout">Layout<select id="u-layout">' +
    layoutChoices(model).map(entry => option(entry.id, entry.label, layout.id)).join('') +
    '</select></label>' +
    '<button class="btn" id="u-edit-layout" type="button">' + icon('edit', 16) + 'Edit layout</button>' +
    ((!padSource() && (model.via?.usb || window.ViaDefinitions?.get(model.name))) ? btn('via-hardware','Edit VIA keyboard','usb','primary') : '') +
    (model.via ? btn('via-export', 'Export layout', 'download') : '');
}
document.addEventListener('change', event => {
  if (event.target.id !== 'u-layout' || view !== 'universal' || hasPhysicalLayout()) return;
  if (!layoutChoices(modelInfo()).some(layout => layout.id === event.target.value)) return;
  try { saveDigitalLayout(modelInfo(), event.target.value); }
  catch {
    event.target.value = digitalLayout(modelInfo()).id;
    toast('Layout unavailable', 'Allow local storage to keep a layout for this keyboard.');
    return;
  }
  render();
});

const { universalPanel, mountUniversal, setUniversalDepths } = (() => {
  const names = {
    Escape: 'Esc',
    Backquote: '`',
    Minus: '−',
    Equal: '=',
    Backspace: 'Backspace',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    IntlBackslash: '\\',
    CapsLock: 'Caps',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    ShiftLeft: 'Shift',
    ShiftRight: 'Shift',
    ControlLeft: 'Ctrl',
    ControlRight: 'Ctrl',
    MetaLeft: 'Win',
    MetaRight: 'Win',
    AltLeft: 'Alt',
    AltRight: 'Alt',
    Space: 'Space',
    ContextMenu: 'Menu',
    PrintScreen: 'PrtSc',
    ScrollLock: 'ScrLk',
    Pause: 'Pause',
    Insert: 'Ins',
    Delete: 'Del',
    PageUp: 'PgUp',
    PageDown: 'PgDn',
    ArrowUp: '↑',
    ArrowLeft: '←',
    ArrowDown: '↓',
    ArrowRight: '→',
    NumLock: 'Num',
    NumpadDivide: '÷',
    NumpadMultiply: '×',
    NumpadSubtract: '−',
    NumpadAdd: '+',
    NumpadDecimal: '.',
    NumpadEnter: 'Enter',
    NumpadEqual: '=',
    NumpadComma: ',',
    AudioVolumeMute: 'Mute',
    AudioVolumeUp: 'Vol+',
    AudioVolumeDown: 'Vol−',
    MediaPlayPause: 'Play',
    MediaTrackPrevious: 'Prev',
    MediaTrackNext: 'Next',
    IntlRo: '/',
    IntlYen: '¥',
    FnLock: 'Fn',
    VolumeMute: 'Mute',
  };
  const label = (c) => Object.hasOwn(names, c) ? names[c] : c.replace(/^(Key|Digit|Numpad)(?=\w$)/, '');
  const legend = (c) =>
    /^Arrow/.test(c)
      ? label(c)
      : label(c).length > 6 && c !== 'Backspace'
        ? label(c).slice(0, 5) + '…'
        : label(c);
  const letters = (s) => Array.from(s, (c) => 'Key' + c);
  const digits = Array.from('1234567890', (c) => 'Digit' + c);
  const functions = Array.from({ length: 12 }, (_, n) => 'F' + (n + 1));
  const arrows = ['ArrowLeft', 'ArrowDown', 'ArrowRight'];

  // Approximate ANSI test layouts for devices without a published physical map.
  // Codes outside these layouts are still accepted in the event readout.
  function standard(model) {
    if (Array.isArray(model.rows) && model.rows.length) return model.rows.map(row => row.slice());
    // Editable starter assignments for the three main keys.
    if (model.id === 'uwu') return [['KeyZ', 'KeyX', 'KeyC']];
    if (model.via?.keys?.length) return [model.via.keys.map(k => k.code)];
    const n = Number(model.count) || 0,
      size = String(model.size || '');
    if ((n && n <= 42) || /one.hand/i.test(size)) {
      const large = n > 30;
      return [
        ...(large ? [['F1', 'F2', 'F3', 'F4', 'F5', 'F6']] : []),
        ['Escape', ...digits.slice(0, large ? 6 : 5)],
        ['Tab', ...letters('QWERT')],
        ['CapsLock', ...letters('ASDFG')],
        ['ShiftLeft', ...letters('ZXCVB')],
        ['ControlLeft', 'MetaLeft', 'AltLeft', 'Fn', 'Space'],
      ];
    }
    const full = n >= 104 || (!n && /100%|full/i.test(size));
    const pad = full || n >= 91 || /9[56]%|Numpad/.test(size);
    const classic = full || (!pad && (n >= 86 || (!n && /TKL|8[07]%/i.test(size))));
    const tiny = (n && n <= 63) || (!n && /60%/.test(size));
    const compact = !classic && !tiny;
    const hasF = classic || pad || n >= 75 || (!n && !/6[05]%/.test(size));
    const rows = [
      [hasF ? 'Backquote' : 'Escape', ...digits, 'Minus', 'Equal', 'Backspace'],
      ['Tab', ...letters('QWERTYUIOP'), 'BracketLeft', 'BracketRight', 'Backslash'],
      ['CapsLock', ...letters('ASDFGHJKL'), 'Semicolon', 'Quote', 'Enter'],
      ['ShiftLeft', ...letters('ZXCVBNM'), 'Comma', 'Period', 'Slash', 'ShiftRight'],
      ['ControlLeft', 'MetaLeft', 'AltLeft', 'Space', 'AltRight'],
    ];
    if (classic || tiny) rows[4].push('MetaRight', tiny ? 'Fn' : 'ContextMenu', 'ControlRight');
    if (classic) {
      rows[0].push('Insert', 'Home', 'PageUp');
      rows[1].push('Delete', 'End', 'PageDown');
      rows[3].push('ArrowUp');
      rows[4].push(...arrows);
    } else if (compact) {
      if (n === 64) {
        rows[3].push('ArrowUp', 'Delete');
        rows[4].push('Fn', ...arrows);
      } else {
        rows[0].push(pad ? 'Home' : 'Delete');
        rows[1].push('PageUp');
        rows[2].push('PageDown');
        rows[3].push('ArrowUp');
        const sparse = n === 66 || n === 79 || n === 80;
        if (!pad && !sparse) rows[3].push('End');
        if (!sparse && n !== 67) rows[4].push('Fn');
        rows[4].push('ControlRight', ...arrows);
        if (n === 71) {
          rows[0].push('Insert');
          rows[1].push('Home');
          rows[2].push('PrintScreen');
        }
      }
    }
    if (pad) {
      rows[0].push('NumLock', 'NumpadDivide', 'NumpadMultiply', 'NumpadSubtract');
      rows[1].push('Numpad7', 'Numpad8', 'Numpad9', 'NumpadAdd');
      rows[2].push('Numpad4', 'Numpad5', 'Numpad6');
      rows[3].push('Numpad1', 'Numpad2', 'Numpad3', 'NumpadEnter');
      rows[4].push('Numpad0', 'NumpadDecimal');
    }
    if (hasF) {
      const nav = classic
        ? ['PrintScreen', 'ScrollLock', 'Pause']
        : pad
          ? ['Insert', 'Delete', 'PrintScreen', 'ScrollLock', 'Pause', 'End']
          : ['Home', 'Insert', 'PrintScreen'];
      const count = n ? clamp(n - rows.flat().length - 13, 0, nav.length) : nav.length;
      rows.unshift(['Escape', ...functions, ...nav.slice(0, count)]);
    }
    if (model.iso) {
      const shift = rows.find(row => row.includes('ShiftLeft'));
      shift.splice(1, 0, 'IntlBackslash');
      // Move the key above ANSI Enter to the home row for the ISO template.
      const tab = rows.find(row => row.includes('Tab'));
      const enter = rows.find(row => row.includes('Enter'));
      tab[tab.indexOf('Backslash')] = 'Enter';
      enter[enter.indexOf('Enter')] = 'Backslash';
    }
    return rows;
  }
  function geometry(rows) {
    const all = rows.flat();
    const has = (c) => all.includes(c);
    const hasF = has('F1') && has('F12'),
      pad = has('Numpad0');
    const classic =
      has('Insert') &&
      rows.some(
        (r) =>
          r.includes('Home') && r.includes('PageUp') && (r.includes('Backspace') || r.includes('Tab')),
      );
    const compact = has('ArrowUp') && !classic;
    const tight =
      compact &&
      !hasF &&
      rows.every((row) => !row.includes('Backspace') || row.at(-1) === 'Backspace') &&
      !has('PageUp');
    const isoEnter = rows.some((row) => row.includes('Enter') && row.includes('Tab'));
    const mini = all.length < 44;
    const geom = [];
    const wBase = {
      Tab: 1.5,
      CapsLock: 1.75,
      Backslash: 1.5,
      Backspace: 2,
      Enter: 2.25,
      ShiftLeft: 2.25,
      ShiftRight: tight ? 1 : compact ? 1.75 : 2.75,
      Space: mini ? 2.75 : 6.25,
      Numpad0: compact ? 1 : 2,
    };
    const mods = [
      'ControlLeft',
      'ControlRight',
      'MetaLeft',
      'MetaRight',
      'AltLeft',
      'AltRight',
      'ContextMenu',
      'Fn',
    ];
    rows.forEach((row, idx) => {
      let x = 0;
      const y = idx + (idx && hasF ? (classic ? 0.45 : 0.22) : 0);
      const fRow = hasF && idx === 0;
      const iso = row.includes('IntlBackslash');
      let numStart = -1;
      for (const [position, code] of row.entries()) {
        const keypad = /^Numpad|^NumLock$/.test(code);
        const arrow = /^Arrow/.test(code);
        let w = mini ? (code === 'Space' ? (all.length > 30 ? 3 : 2) : 1) : wBase[code] || 1;
        if (isoEnter && code === 'Enter') w = 1.5;
        if (isoEnter && code === 'Backslash') w = 2.25;
        if (tight && code === 'ShiftLeft') w = 2;
        if (!mini && mods.includes(code)) w = compact && position > row.indexOf('Space') ? 1 : 1.25;
        if (code === 'ShiftLeft' && iso) w = 1.25;
        if (code === 'ShiftRight' && has('IntlRo')) w -= 1;
        if (code === 'Backslash' && row.includes('Enter')) w = 1;
        if (code === 'Enter' && row.includes('Backslash')) w = 1.25;
        if (fRow) {
          if (code === 'F1') x += classic ? 1 : row.length > 15 && !pad ? 0 : 0.5;
          if (code === 'F5' || code === 'F9') x += classic ? 0.5 : row.length > 15 && !pad ? 0 : 0.25;
          if (position === 13)
            x = classic ? 15.25 : pad ? 20.2 - (row.length - 13) : 16 - (row.length - 13);
        }
        if (
          classic &&
          !fRow &&
          (code === 'PrintScreen' ||
            code === 'Insert' ||
            code === 'Delete' ||
            code === 'ArrowLeft' ||
            code === 'ArrowUp')
        ) {
          x = Math.max(x, code === 'ArrowUp' ? 16.25 : 15.25);
        }
        if (compact && arrow) {
          const anchor = code === 'ArrowUp' ? 14 : code === 'ArrowLeft' ? 13 : 0;
          x = Math.max(x, anchor - (tight ? 1 : 0));
        }
        if (keypad && numStart < 0) {
          x = Math.max(x, classic ? 18.5 : 16.2);
          numStart = x;
          if (code === 'Numpad0' && w === 1) x += 1;
        }
        const h = (code === 'NumpadAdd' && !has('NumpadEqual')) || code === 'NumpadEnter' ? 2 : 1;
        geom.push({ code, w, h, x, y });
        x += w;
      }
    });
    return {
      geom,
      width: Math.max(...geom.map((k) => k.x + k.w)),
      height: Math.max(...geom.map((k) => k.y + k.h)),
    };
  }
  const u = {
    root: null,
    nodes: new Map(),
    tested: new Set(),
    held: new Map(),
    peak: 0,
    presses: 0,
    last: '',
    duration: null,
    previous: new Set(),
    maxSample: 0,
    pointer: null,
  };
  const designKey = (model, layout) => digitalLayoutKey(model) + '.' + layout.id;
  const validCode = code => typeof code === 'string' && /^[A-Za-z][\w-]{0,47}$/.test(code)
    && code !== 'Unidentified' && !Object.hasOwn(Object.prototype, code);
  const emptyDesign = () => ({hidden: [], labels: Object.create(null), bindings: Object.create(null), extra: []});
  function readDesign(model, layout) {
    const design = emptyDesign();
    try {
      const data = JSON.parse(localStorage.getItem(designKey(model, layout)));
      if (!data || typeof data !== 'object') return design;
      const codes = new Set(standard(layout).flat());
      if (Array.isArray(data.extra)) {
        for (const code of data.extra) {
          if (design.extra.length === 32) break;
          if (!validCode(code) || codes.has(code)) continue;
          design.extra.push(code);
          codes.add(code);
        }
      }
      const used = new Set(codes);
      for (const code of codes) {
        const mapped = data.bindings?.[code];
        if (validCode(mapped) && !used.has(mapped)) {
          design.bindings[code] = mapped;
          used.add(mapped);
        }
        if (Array.isArray(data.hidden) && data.hidden.includes(code)) design.hidden.push(code);
        const text = data.labels?.[code];
        if (typeof text === 'string' && text.trim()) design.labels[code] = text.trim().slice(0, 12);
      }
      if (design.hidden.length >= codes.size) design.hidden = [];
    } catch {}
    return design;
  }
  function plate(rows, design, modelLabel, editing = false, via = null) {
    const { geom, width, height: baseHeight } = via ? {
      geom: [...via.keys],
      width: Math.max(1, ...via.keys.map(k => k.x + k.w)),
      height: Math.max(1, ...via.keys.map(k => k.y + k.h)),
    } : geometry(rows);
    const perRow = Math.floor(width);
    const height = baseHeight + Math.ceil(design.extra.length / perRow);
    design.extra.forEach((code, n) => {
      geom.push({code, w:1, h:1, x:n % perRow, y:baseHeight + Math.floor(n / perRow)});
    });
    const keyHTML = geom
      .map(({ code: position, label: imported, w, h, x, y }) => {
        const c = design.bindings[position] || position;
        const accent = /^Key[WASD]$|^Arrow/.test(c);
        const hidden = design.hidden.includes(position);
        if (!editing && hidden) return '';
        const custom = design.labels[position] || imported;
        const text = custom && w < 1.4 && Array.from(custom).length > 6
          ? Array.from(custom).slice(0,5).join('') + '…' : custom || legend(c);
        const mini = text.length > 3 && w < 1.4;
        return (
          '<button class="u-cap' +
          (accent ? ' u-accent' : '') +
          (mini ? ' u-mini' : '') +
          (/^Arrow/.test(c) && !custom ? ' u-arrow' : '') +
          (hidden ? ' u-hidden' : '') +
          '" type="button" aria-label="' + (editing ? 'Edit ' : 'Preview ') +
          esc(c + (hidden ? ' (hidden)' : '')) +
          (editing ? '" data-u-edit-code="' : '" data-ut-key="') +
          esc(editing ? position : c) +
          '" title="' +
          esc(custom ? c + ' · ' + custom : c) +
          '" tabindex="-1" style="left:' +
          (x * 100) / width +
          '%;top:' +
          (y * 100) / height +
          '%;width:' +
          (w * 100) / width +
          '%;height:' +
          (h * 100) / height +
          '%"><span><i></i><b>' +
          esc(text) +
          '</b></span></button>'
        );
      })
      .join('');
    return (
      '<div class="u-plate-wrap"><div class="u-plate" style="--u-columns:' +
      width +
      ';--u-rows:' +
      height +
      ';--u-max:' +
      Math.min(1150, width * (width <= 4 ? 83 : 58)) +
      'px">' +
      '<div class="u-housing"><div class="u-model">' +
      esc(modelLabel) +
      '</div><div class="u-lights"><i></i><i></i><i></i></div><div class="u-keys">' +
      keyHTML +
      '</div></div></div></div>'
    );
  }
  function openDesigner() {
    const model = modelInfo();
    if (view !== 'universal' || hasPhysicalLayout() || !canDesignLayout(model)) return;
    const layout = digitalLayout(model), rows = standard(layout), original = rows.flat();
    let design = readDesign(model, layout), selected = original.includes('KeyA') ? 'KeyA' : original[0];
    modal('Edit layout',
      '<div id="u-designer">' +
      '<p>' + esc(displayModel(model)) + ' · ' + esc(layout.label) +
      ' · Pick a key to edit its label or visibility. Changes only affect this visual layout.</p>' +
      '<div id="u-design-keyboard"></div>' +
      '<div class="u-edit-row"><label>Selected key<select id="u-selected-code"></select></label>' +
      '<label>Legend<input id="u-key-legend" type="text" maxlength="12" autocomplete="off"></label>' +
      '<button class="btn" id="u-toggle-key" type="button">Hide key</button>' +
      '<button class="btn" id="u-remove" type="button" hidden>Remove</button></div>' +
      '<div class="u-edit-row"><label>Keyboard event code<input type="text" id="u-add-code" autocomplete="off" maxlength="48" placeholder="e.g. F13 or MediaPlayPause"></label>' +
      '<button class="btn" type="button" id="u-detect-key">Detect key</button>' +
      '<button class="btn" type="button" id="u-add-key">Add key</button>' +
      '<button class="btn" type="button" id="u-bind-key">Assign to selected</button></div>' +
      '<p role="status" id="u-layout-status"></p>' +
      '<div class="dlgfoot"><button class="btn" id="u-reset-layout" type="button">Reset layout</button>' +
      btn('cancel', 'Cancel') +
      '<button class="btn primary" type="button" id="u-apply-layout">Save layout</button></div></div>');
    const status = $('#u-layout-status'), input = $('#u-add-code'), text = $('#u-key-legend'),
      select = $('#u-selected-code'), canvas = $('#u-design-keyboard'), detect = $('#u-detect-key');
    const codes = () => [...original, ...design.extra];
    const shown = () => codes().length - design.hidden.length;
    const keyCode = c => design.bindings[c] || c;
    const note = message => {status.textContent = message;};
    const draw = () => {
      const previous = canvas.querySelector('.u-plate-wrap')?.scrollLeft || 0;
      canvas.innerHTML = plate(rows, design, displayModel(model), true, layout.via);
      const wrap = canvas.querySelector('.u-plate-wrap');
      wrap.scrollLeft = previous;
      const chosen = canvas.querySelector('[data-u-edit-code="' + selected + '"]');
      chosen.classList.add('u-current');
      if (chosen.offsetLeft < previous || chosen.offsetLeft + chosen.offsetWidth > previous + wrap.clientWidth)
        wrap.scrollLeft = chosen.offsetLeft - wrap.clientWidth / 2;
    };
    function refreshEditor(code = selected) {
      selected = code;
      draw();
      select.innerHTML = codes().map(c => option(c, keyCode(c) + (design.hidden.includes(c) ? ' · hidden' : ''), code)).join('');
      text.value = design.labels[code] || '';
      text.placeholder = layout.via?.keys.find(k => k.code === code)?.label || label(keyCode(code));
      $('#u-toggle-key').textContent = design.hidden.includes(code) ? 'Show key' : 'Hide key';
      $('#u-remove').hidden = !design.extra.includes(code);
      note(shown() + ' visible keys. Click Detect key, then press a key to get its code.');
    }
    select.onchange = () => refreshEditor(select.value);
    canvas.onclick = event => {
      const key = event.target.closest('[data-u-edit-code]');
      if (key) refreshEditor(key.dataset.uEditCode);
    };
    text.oninput = () => {
      if (text.value.trim()) design.labels[selected] = text.value.trim();
      else delete design.labels[selected];
      draw();
    };
    $('#u-toggle-key').onclick = () => {
      if (design.hidden.includes(selected)) design.hidden = design.hidden.filter(c => c !== selected);
      else if (shown() === 1) return note('Keep at least one key visible.');
      else design.hidden.push(selected);
      refreshEditor();
    };
    $('#u-remove').onclick = () => {
      if (shown() === 1 && !design.hidden.includes(selected)) return note('Keep at least one key visible.');
      design.extra = design.extra.filter(c => c !== selected);
      design.hidden = design.hidden.filter(c => c !== selected);
      delete design.labels[selected];
      delete design.bindings[selected];
      refreshEditor(original[0]);
    };
    if (validCode(u.last) && !codes().some(c => keyCode(c) === u.last)) input.value = u.last;
    const stopCapture = () => {
      detect.onkeydown = null;
      detect.textContent = 'Detect key';
    };
    detect.onblur = stopCapture;
    detect.onclick = () => {
      detect.focus();
      detect.textContent = 'Press a key…';
      detect.onkeydown = event => {
        if (event.repeat || event.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        stopCapture();
        if (event.code === 'Escape') return;
        if (!validCode(event.code)) return note('No usable code was received. Type a code instead.');
        input.value = event.code;
        note('Choose Add key for a new position or Assign to selected for an existing position.');
      };
    };
    function add(assign) {
      const code = input.value.trim();
      if (!validCode(code)) return note('Enter a keyboard event code such as F13, KeyA or MediaPlayPause.');
      const existing = codes().find(c => keyCode(c) === code || c === code);
      if (existing && !(assign && existing === selected)) {
        refreshEditor(existing);
        return note('This code already has a position. Select Show key if it is hidden.');
      }
      if (assign) {
        if (code === selected) delete design.bindings[selected];
        else design.bindings[selected] = code;
        design.hidden = design.hidden.filter(c => c !== selected);
      } else {
        if (design.extra.length >= 32) return note('Remove an extra key before adding another.');
        design.extra.push(code);
      }
      input.value = '';
      refreshEditor(assign ? selected : code);
    }
    $('#u-add-key').onclick = () => add(false);
    $('#u-bind-key').onclick = () => add(true);
    input.onkeydown = event => {if (event.key === 'Enter') add(false);};
    $('#u-reset-layout').onclick = () => {
      design = emptyDesign();
      refreshEditor(original[0]);
    };
    $('#u-apply-layout').onclick = () => {
      try { localStorage.setItem(designKey(model, layout), JSON.stringify(design)); }
      catch { return note('Could not save. Allow local storage to save this layout.'); }
      dlg.close();
      render();
    };
    refreshEditor();
  }
  document.addEventListener('click', event => {
    if (event.target.closest?.('#u-edit-layout') && !dlg.open && !busy) openDesigner();
  });
  function universalPanel(model = {}, board = null) {
    model = model || {};
    const exact =
      board?.rows?.length &&
      board.rows.every((row) => Array.isArray(row) && row.every(c => typeof c === 'string'));
    const layout = !exact && canDesignLayout(model) ? digitalLayout(model) : null;
    const design = layout ? readDesign(model, layout) : emptyDesign();
    const customized = design.hidden.length || design.extra.length || Object.keys(design.labels).length || Object.keys(design.bindings).length;
    const modelLabel = model.name ? displayModel(model) : board?.name || 'Keyboard';
    return (
      '<div id="uni-test" class="wide' +
      (prefs.motion ? '' : ' u-still') +
      '">' +
      plate(exact ? board.rows : standard(layout || model), design, modelLabel, false, layout?.via) +
      '<div class="u-caption"><span>' +
      esc(exact ? 'Model key map' : customized ? 'Custom test layout' : layout?.via ? 'Imported VIA layout' : layout?.rows ? 'Model test layout' : 'Approximate test layout') +
      '</span><span><i></i>Held</span><span><i></i>Tested</span></div>' +
      '<div class="u-panels"><article><h2>Input Test</h2><p>Press a physical key to test it. Click a key above for a preview.</p>' +
      '<div class="u-read"><div id="u-last">–</div><div><b id="u-code">Waiting for input</b><small id="u-state">This window only</small></div></div>' +
      '<div class="u-held" id="u-heldkeys"></div></article>' +
      '<article><h2>Key Activity<span class="grow"></span><button id="u-clear" class="btn" type="button">' +
      icon('refresh', 15) +
      'Clear</button></h2>' +
      '<dl><dt>Unique keys</dt><dd id="u-unique">0</dd><dt>Total presses</dt><dd id="u-count">0</dd><dt>Held now</dt><dd id="u-held">0</dd><dt>Most held together</dt><dd id="u-peak">0</dd></dl></article>' +
      '<article><h2 id="u-mode">Keyboard Input</h2><p id="u-explain">Hold several keys together to check rollover. Fn and system shortcuts may stay inside the keyboard or Windows.</p>' +
      '<div hidden id="u-sensor"><div class="u-track"><i id="u-depth"></i></div><div class="u-values"><span id="u-depth-value"></span><span id="u-depth-peak"></span></div></div>' +
      '<div class="bottom">' +
      btn('nav-gamepad', 'Open Gamepad', 'game') +
      '</div></article></div></div>'
    );
  }
  const node = (id) => u.root?.querySelector('#u-' + id);
  const active = () =>
    view === 'universal' && u.root?.isConnected && !busy && !dlg.open && !document.hidden;
  function refresh() {
    if (!u.root?.isConnected) return;
    const last = u.pointer || u.last;
    node('last').textContent = last ? u.nodes.get(last)?.querySelector('b').textContent || legend(last) : '–';
    node('last').classList.toggle('u-down', !!u.pointer || u.held.has(last));
    node('code').textContent = last || 'Waiting for input';
    node('state').textContent = u.pointer
      ? 'Preview only'
      : !last
        ? 'This window only'
        : u.held.has(last)
          ? 'Pressed'
          : u.duration === null
            ? 'Released'
            : 'Released · ' + u.duration + ' ms held';
    node('peak').textContent = u.peak;
    node('held').textContent = u.held.size;
    node('unique').textContent = u.tested.size;
    node('count').textContent = u.presses;
    node('heldkeys').textContent = Array.from(u.held.keys(), c => u.nodes.get(c)?.querySelector('b').textContent || label(c)).join(' + ');
    for (const [c, el] of u.nodes) {
      el.classList.toggle('u-down', u.held.has(c) || u.pointer === c);
      el.classList.toggle('u-seen', u.tested.has(c));
    }
  }
  function clear() {
    u.held.clear();
    u.tested.clear();
    u.peak = u.presses = 0;
    u.last = '';
    u.duration = null;
    u.maxSample = 0;
    u.pointer = null;
    refresh();
    setUniversalDepths({});
  }
  function setUniversalDepths(valuesByCode) {
    if (!active()) return;
    const sensor = node('sensor');
    const normalized = typeof padSource === 'function' && padSource()?.normalized === true;
    const scale = normalized ? 4 : 3.5;
    const value = n => normalized ? Math.round(clamp(n / scale, 0, 100)) + '%' : unit(n);
    const seen = new Set();
    let strongest = '',
      n = 0,
      available = false;
    for (const [c, depth] of Object.entries(valuesByCode || {})) {
      if (!Number.isFinite(depth) || depth < 0) continue;
      available = true;
      if (depth > n) {
        strongest = c;
        n = depth;
      }
      if (depth > 0 && u.nodes.has(c)) {
        seen.add(c);
        u.nodes.get(c).style.setProperty('--u-depth', clamp(depth / scale, 0, 100) + '%');
      }
    }
    for (const c of u.previous) if (!seen.has(c)) u.nodes.get(c)?.style.removeProperty('--u-depth');
    u.previous = seen;
    if (available) {
      if (sensor.hidden) {
        sensor.hidden = false;
        node('mode').textContent = 'Live Travel';
        node('explain').textContent = normalized ? 'Normalized key travel from the controller, shown as a percentage.' : 'Deepest switch in the current sensor sample.';
      }
      u.maxSample = Math.max(n, u.maxSample);
      node('depth').style.width = clamp(n / scale, 0, 100) + '%';
      node('depth-value').textContent = (strongest ? label(strongest) + ' · ' : '') + value(n);
      node('depth-peak').textContent = 'Peak ' + value(u.maxSample);
    } else if (!sensor.hidden) {
      sensor.hidden = true;
      node('mode').textContent = 'Keyboard Input';
      node('explain').textContent =
        'Hold several keys together to check rollover. Fn and system shortcuts may stay inside the keyboard or Windows.';
    }
  }
  function mountUniversal() {
    const root = $('#uni-test');
    if (!root || u.root === root) return;
    u.root = root;
    u.nodes.clear();
    u.previous.clear();
    const surface = root.querySelector('.u-plate-wrap');
    surface.tabIndex = -1;
    if (active()) surface.focus({ preventScroll: true });
    for (const el of root.querySelectorAll('[data-ut-key]')) u.nodes.set(el.dataset.utKey, el);
    clear();
    node('clear').addEventListener('click', () => {
      if (active()) {
        clear();
        surface.focus({ preventScroll: true });
      }
    });
    root.addEventListener('pointerdown', (e) => {
      const k = e.target.closest('[data-ut-key]');
      if (!k || e.button !== 0 || !active() || !e.isPrimary) return;
      e.preventDefault();
      k.setPointerCapture(e.pointerId);
      u.pointer = k.dataset.utKey;
      refresh();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      root.addEventListener(type, () => {
        if (!u.pointer) return;
        u.pointer = null;
        refresh();
      });
  }
  function keyEvent(e) {
    if (
      !active() ||
      e.target.closest?.('input,select,textarea,[contenteditable="true"]') ||
      e.isComposing
    )
      return;
    const c = e.code || 'Unidentified';
    if (
      e.target.closest?.('button') &&
      ['Space', 'Enter', 'NumpadEnter'].includes(c) &&
      e.target.matches(':focus-visible')
    )
      return;
    if (
      !e.metaKey &&
      !e.ctrlKey &&
      !e.altKey &&
      [
        'Space',
        'Enter',
        'NumpadEnter',
        'PageUp',
        'PageDown',
        'Home',
        'End',
        'Backspace',
        ...arrows,
        'ArrowUp',
      ].includes(c)
    )
      e.preventDefault();
    if (e.type === 'keydown') {
      if (e.repeat || u.held.has(c)) return;
      u.last = c;
      u.duration = null;
      u.presses++;
      u.tested.add(c);
      u.held.set(c, performance.now());
      u.peak = Math.max(u.peak, u.held.size);
    } else {
      if (!u.held.has(c)) return;
      if (c === u.last) u.duration = Math.round(performance.now() - u.held.get(c));
      u.held.delete(c);
    }
    refresh();
  }
  function release() {
    if (!u.root?.isConnected) return;
    u.held.clear();
    u.pointer = null;
    for (const c of u.previous) u.nodes.get(c)?.style.removeProperty('--u-depth');
    u.previous.clear();
    refresh();
  }
  document.addEventListener('keydown', keyEvent);
  document.addEventListener('keyup', keyEvent);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) release();
  });
  document.addEventListener('focusin', (e) => {
    if (e.target.closest?.('dialog, input, select, textarea')) release();
  });
  return { universalPanel, mountUniversal, setUniversalDepths };
})();
