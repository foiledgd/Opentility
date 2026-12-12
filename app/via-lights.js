// QMK's VIA v3 lighting channels. A built-in menu is permission to *check* a
// feature. Only a validated response from the paired device unlocks a control.
(() => {
  const modules = ['', 'qmk_backlight', 'qmk_rgblight', 'qmk_rgb_matrix'];
  const names = ['', 'Backlight', 'RGB underglow', 'RGB matrix'];
  const fields = ['', 'brightness', 'effect', 'effect_speed', 'color'];
  const types = ['', 'range', 'dropdown', 'range', 'color'];
  const ids = [1, 2, 3];
  const validChannel = n => ids.includes(n);
  function channels(definition) {
    const menus = definition?.menus;
    if (!Array.isArray(menus) || menus.length > 64) return [];
    const builtIn = new Set(), conflicts = new Set();
    const explicit = ids.map(() => new Set());
    // Inspect data only. No imported expressions, controls or effect IDs run.
    let nodes = 0;
    function visit(node, depth) {
      if (depth > 10 || ++nodes > 1024) return false;
      const tuple = node?.content;
      if (!Array.isArray(tuple)) return true;
      if (typeof tuple[0] !== 'string')
        return tuple.every(child => visit(child, depth + 1));
      const [key, channel, setting] = tuple;
      if (!validChannel(channel)) return true;
      if (tuple.length !== 3 || !Number.isInteger(setting) || setting < 1 ||
          setting > (channel === 1 ? 2 : 4) || node.type !== types[setting] ||
          key !== 'id_' + modules[channel] + '_' + fields[setting] ||
          (node.type === 'range' && !(Array.isArray(node.options) && node.options.length === 2 &&
            node.options[0] === 0 && node.options[1] === 255))) {
        conflicts.add(channel);
      } else explicit[channel - 1].add(setting);
      return true;
    }
    for (const menu of menus) {
      if (menu === 'qmk_backlight_rgblight') {
        builtIn.add(1);
        builtIn.add(2);
      } else if (validChannel(modules.indexOf(menu))) builtIn.add(modules.indexOf(menu));
      else if (!visit(menu, 0)) return [];
    }
    return ids.filter(ch => !conflicts.has(ch) && (builtIn.has(ch) ||
      (ch === 1 ? explicit[0].has(1) : explicit[ch - 1].size === 4)));
  }
  const bytes = (a, setting) => Array.isArray(a) && a.length === (setting === 4 ? 2 : 1) &&
    Array.from(a).every(n => Number.isInteger(n) && n >= 0 && n <= 255);
  const equal = (a, b) => a.length === b.length && a.every((n, i) => n === b[i]);
  function context(session, via) {
    const usb = via?.usb;
    if (!session?.connected) return 'Connect the keyboard again to check lighting.';
    if (!Number.isInteger(session.protocol) || session.protocol < 11 || session.protocol > 13 || typeof session.readLight !== 'function')
      return 'Lighting checks support VIA protocols 11 through 13.';
    if (!usb || !Number.isInteger(usb.vendorId) || !Number.isInteger(usb.productId) ||
        session.vendorId !== usb.vendorId || session.productId !== usb.productId ||
        session.rows !== usb.rows || session.cols !== usb.cols)
      return 'The device does not match the selected keyboard definition.';
    if (!Array.isArray(usb.lights) || !usb.lights.length || usb.lights.length > 3 ||
        !Array.from(usb.lights).every(validChannel) || new Set(usb.lights).size !== usb.lights.length)
      return 'No standard lighting menu in this definition. Try the manufacturer’s VIA v3 JSON.';
    return '';
  }
  async function inspect(session, via) {
    const reason = context(session, via);
    if (reason) return { channels: [], reason };
    const list = [];
    for (const channel of via.usb.lights) {
      const values = {};
      for (const field of channel === 1 ? [1] : [1, 2, 3, 4]) {
        const value = await session.readLight(channel, field);
        if (bytes(value, field)) values[field] = value.slice();
      }
      list.push({ channel, values });
    }
    if (list.some(item => [1, 3, 4].some(id => item.values[id]))) return { channels: list, reason: '' };
    return { channels: list, reason: 'The keyboard did not confirm any editable lighting settings.' };
  }
  // One channel and field per edit. Firmware often quantizes brightness to
  // fewer than 256 levels. Display what the GET returned, even on undo.
  async function change(session, item, field, desired, restore = false) {
    const { channel, values } = item;
    const before = values[field];
    if (!session.connected || !validChannel(channel) || !(channel === 1 ? [1] : [1, 3, 4]).includes(field) ||
        !bytes(before, field) || !bytes(desired, field)) throw Error('This lighting control is unavailable.');
    if (equal(before, desired)) return null;
    let after = await session.setLight(channel, field, desired.slice(), before.slice());
    if (!bytes(after, field)) throw Error('Lighting readback failed.');
    // QMK can floor twice when translating a brightness step to and from
    // a byte. Compensate by one byte only when restoring a previous level.
    if (restore && field === 1 && after[0] < desired[0] && desired[0] < 255) {
      after = await session.setLight(channel, field, [desired[0] + 1], after.slice());
      if (!bytes(after, field)) throw Error('Brightness readback failed.');
    }
    if (equal(after, before)) return null;
    if (field !== 1 && !equal(after, desired))
      throw Error('The keyboard returned an unexpected value. Check lighting again.');
    if (await session.saveLight(channel) !== true)
      throw Error('Could not confirm the lighting save. Reconnect to check the keyboard.');
    values[field] = after.slice();
    return { channel, field, before: before.slice(), after: after.slice() };
  }
  // QMK stores hue and saturation separately from the brightness channel.
  // An RGB swatch selects chroma at full value. It never overwrites brightness.
  function swatch([h, s]) {
    const part = shift => {
      const k = (shift + 6 * h / 256) % 6;
      return Math.round(255 - s * Math.max(0, Math.min(k, 4 - k, 1))).toString(16).padStart(2, '0');
    };
    return '#' + [5, 3, 1].map(part).join('');
  }
  function chroma(hex, previous) {
    const [r, g, b] = hex.slice(1).match(/../g).map(x => parseInt(x, 16));
    const hi = Math.max(r, g, b), gap = hi - Math.min(r, g, b);
    if (hi === 0) throw Error('Use Brightness to turn the lights down to black.');
    if (!gap) return [previous[0], 0];
    const hue = hi === r ? (g - b) / gap : hi === g ? (b - r) / gap + 2 : (r - g) / gap + 4;
    return [Math.round(hue * 256 / 6 + 256) % 256, Math.round(gap * 255 / hi)];
  }
  const pct = n => Math.round(n * 100 / 255) + '%';
  function slider(field, name, value) {
    const val = value?.[0] ?? 0;
    return '<label class="vl-slider"><span>' + name + '</span><output>' + (value ? pct(val) : '—') +
      '</output><input type="range" min="0" max="255" class="range" data-vl-field="' + field +
      '" aria-label="' + name + '" value="' + val + '" style="--fill:' + pct(val) + '"' +
      (value ? '' : ' disabled') + '></label>';
  }
  function panel({ channel, values }) {
    const on = values[2]?.[0];
    const field = values[4];
    const colour = field ? swatch(field) : '#55595d';
    return '<div class="vl-row" data-vl-channel="' + channel + '">' +
      '<div class="vl-label"><strong>' + names[channel] + '</strong>' +
      (channel === 1 ? '' : '<small>' + (on === 0 ? 'Off · enable on keyboard' :
        on ? 'Effect ' + on : 'Effect unavailable') + '</small>') + '</div>' +
      slider(1, 'Brightness', values[1]) +
      (channel === 1 ? '' :
        '<label class="vl-colour" title="Select hue and saturation. Brightness is independent.">' +
        '<input type="color" aria-label="' + names[channel] + ' colour" value="' + colour +
        '" data-vl-field="4"' + (field ? '' : ' disabled') + '>Colour</label>' +
        slider(3, 'Speed', values[3])) + '</div>';
  }
  async function mount(root, session, via) {
    let disposed = false, busy = false, history = [], report, invalid = false;
    const live = () => !disposed && root.isConnected && session.connected;
    const supported = () => !!report && !invalid && !report.reason && live();
    const listeners = new AbortController();
    root.classList.add('via-lights');
    root.innerHTML = '<div class="vl-heading"><strong>Lighting</strong><span class="vl-badge"></span>' +
      '<button type="button" class="btn vl-undo" disabled>Undo lighting</button>' +
      '<button type="button" class="btn vl-scan" disabled>Check again</button></div>' +
      '<fieldset class="vl-fields" aria-label="Onboard lighting"></fieldset>' +
      '<div class="vl-status" role="status"></div>';
    const find = selector => root.querySelector(selector);
    const fieldsBox = find('.vl-fields'), status = find('.vl-status'), badge = find('.vl-badge');
    const scan = find('.vl-scan'), undo = find('.vl-undo');
    const on = (target, event, fn) => target.addEventListener(event, fn, {signal: listeners.signal});
    function reflect() {
      fieldsBox.disabled = busy || !supported();
      scan.disabled = busy || !live() || !!context(session, via);
      undo.disabled = busy || !supported() || !history.length;
      badge.textContent = busy ? 'Checking…' : supported() ? 'Detected' : 'Unavailable';
      badge.classList.toggle('vl-ok', supported());
    }
    function say(message, error = false) {
      status.textContent = message;
      status.classList.toggle('vl-error', error);
    }
    function render() {
      fieldsBox.innerHTML = report?.channels.length ? report.channels.map(panel).join('') :
        '<div class="vl-empty">Brightness · Colour · Speed</div>';
      reflect();
    }
    async function run(task) {
      if (busy || !live()) return;
      const focused = document.activeElement;
      const focusChannel = focused?.closest('[data-vl-channel]')?.dataset.vlChannel;
      const focusField = focused?.dataset.vlField;
      busy = true;
      reflect();
      try {
        await task();
      } catch (error) {
        invalid = true;
        history = [];
        say(error.message || 'Lighting check failed. Reconnect the keyboard.', true);
      } finally {
        busy = false;
        if (!disposed) {
          render();
          if (focusChannel && focusField && document.activeElement === document.body)
            find('[data-vl-channel="' + focusChannel + '"] [data-vl-field="' + focusField + '"]')?.focus({ preventScroll:true });
        }
      }
    }
    function probe() {
      return run(async () => {
        say('Reading the lighting controls…');
        report = await inspect(session, via);
        invalid = false;
        history = [];
        say(report.reason || (report.channels.some(item => item.channel !== 1) ?
          'Changes save on release. Some effects choose their own colours or speed.' :
          'Changes save on release. The keyboard may round brightness to a supported level.'));
      });
    }
    function edit(item, field, desired, restore) {
      return run(async () => {
        say('Checking and applying lighting…');
        const result = await change(session, item, field, desired(), restore);
        if (!result) return say('The keyboard kept its previous value.');
        if (restore) history.pop();
        else {
          history.push(result);
          if (history.length > 20) history.shift();
        }
        say((restore ? 'Restored' : 'Saved live') + ' · ' + names[item.channel] +
          (field === 1 ? ' brightness ' + pct(result.after[0]) : field === 3 ?
            ' speed ' + pct(result.after[0]) : ' colour ' + swatch(result.after).toUpperCase()));
      });
    }
    on(scan, 'click', probe);
    on(undo, 'click', () => {
      const entry = history.at(-1);
      if (!entry || !supported()) return;
      const item = report.channels.find(x => x.channel === entry.channel);
      if (item && equal(item.values[entry.field], entry.after))
        edit(item, entry.field, () => entry.before, true);
    });
    on(fieldsBox, 'input', e => {
      const input = e.target;
      if (input.type !== 'range' || input.matches(':disabled')) return;
      const current = pct(+input.value);
      input.parentElement.querySelector('output').textContent = current;
      input.style.setProperty('--fill', current);
    });
    on(fieldsBox, 'change', e => {
      const input = e.target, field = +input.dataset.vlField;
      if (!supported() || busy || !field || input.matches(':disabled')) return;
      const channel = +input.closest('[data-vl-channel]').dataset.vlChannel;
      const item = report.channels.find(x => x.channel === channel);
      if (!item || !item.values[field]) return;
      if (field === 4 && input.value === '#000000') {
        say('Use Brightness to turn the lights down to black.');
        render();
        return;
      }
      edit(item, field, () => field === 4 ? chroma(input.value, item.values[4]) : [+input.value], false);
    });
    await probe();
    return {
      get busy() { return busy; },
      get supported() { return supported(); },
      destroy() { disposed = true; listeners.abort(); reflect(); }
    };
  }
  window.ViaLights = Object.freeze({ channels, inspect, change, mount, swatch, chroma });
})();
