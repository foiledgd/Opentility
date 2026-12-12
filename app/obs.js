// Local OBS WebSocket 5. Direct commands require a freshly authenticated
// desktop connection and an explicitly started set of companion bindings.
const opOBS = (() => {
  const names = [
    'Toggle recording', 'Toggle stream', 'Next scene', 'Previous scene',
    'Scene 1', 'Scene 2', 'Scene 3', 'Scene 4', 'Toggle recording pause',
    'Save replay', 'Toggle virtual camera', 'Toggle microphone',
  ].map(label => 'OBS · ' + label);
  const requests = {
    1: 'ToggleRecord', 2: 'ToggleStream', 9: 'ToggleRecordPause',
    10: 'SaveReplayBuffer', 11: 'ToggleVirtualCam',
  };
  let session = null, armed = null;
  const connected = () => !!session?.ready && session.ws.readyState === WebSocket.OPEN;
  function arm(enabled) {
    armed = enabled && connected() ? { session, since: performance.now() } : null;
  }
  function controls() {
    if (!session) return btn('obs-connect', 'Connect OBS');
    if (!connected()) return btn('obs-close', 'Cancel OBS connection');
    return btn('obs-scenes', 'OBS scenes') + btn('obs-close', 'Disconnect OBS');
  }
  function tools() {
    return desktopPad() ? '<span class="buttons" data-obs-tools>' + controls() + '</span>' : '';
  }
  function refresh(changed = false) {
    for (const el of $$('[data-obs-tools]')) el.innerHTML = controls();
    if (changed) window.dispatchEvent(new Event('op-obs-change'));
  }
  function close(s, reason = '') {
    if (!s || session !== s) return;
    session = armed = null;
    s.secret = '';
    clearTimeout(s.timer);
    s.ws.onmessage = s.ws.onerror = s.ws.onclose = null;
    s.ws.close();
    for (const request of s.pending.values()) request.fail('OBS disconnected.');
    s.pending.clear();
    refresh(s.ready);
    if (reason) toast('OBS disconnected', reason);
  }
  function request(s, requestType, requestData = {}) {
    return new Promise((resolve, reject) => {
      if (!connected() || s !== session) return reject(Error('Reconnect OBS first.'));
      const requestId = String(++s.last);
      const done = () => { clearTimeout(timer); s.pending.delete(requestId); };
      const fail = message => { done(); reject(Error(message)); };
      const timer = setTimeout(() => fail('OBS did not respond. Check OBS before retrying.'), 4000);
      s.pending.set(requestId, {
        requestType, fail, ok: result => { done(); resolve(result); },
      });
      try {
        s.ws.send(JSON.stringify({ op: 6, d: { requestId, requestType, requestData } }));
      } catch {
        close(s, 'The connection closed.');
      }
    });
  }
  async function hash(text) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return btoa(String.fromCharCode(...new Uint8Array(digest)));
  }
  async function receive(s, raw) {
    if (session !== s) return;
    try {
      if (typeof raw !== 'string' || raw.length > 2097152) throw Error();
      const { op, d } = JSON.parse(raw);
      if (!d || typeof d !== 'object') throw Error();
      if (s.phase === 'hello' && op === 0 && d.rpcVersion >= 1) {
        const { salt, challenge } = d.authentication || {};
        if (![salt, challenge].every(v => typeof v === 'string' && v.length && v.length <= 256))
          return close(s, 'Enable authentication in OBS WebSocket Server Settings.');
        s.phase = 'hashing';
        const secret = hash(s.secret + salt);
        s.secret = '';
        const authentication = await hash((await secret) + challenge);
        if (s !== session) return;
        s.phase = 'identify';
        s.ws.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, authentication, eventSubscriptions: 0 } }));
      } else if (s.phase === 'identify' && op === 2 && d.negotiatedRpcVersion === 1) {
        clearTimeout(s.timer);
        s.phase = 'ready';
        s.ready = true;
        refresh(true);
        toast('OBS connected', 'Choose OBS scenes and start your desktop bindings.');
      } else if (s.ready && op === 7) {
        const reply = s.pending.get(d.requestId);
        if (!reply || reply.requestType !== d.requestType) return;
        if (d.requestStatus?.result === true) reply.ok(d.responseData || {});
        else reply.fail('OBS declined ' + d.requestType + '. Check your OBS settings.');
      } else if (!s.ready) throw Error();
    } catch {
      close(s, 'Expected OBS WebSocket 5 with authentication.');
    }
  }
  function open(secret) {
    if (!desktopPad() || session || !secret) return;
    let ws;
    try {
      ws = new WebSocket('ws://127.0.0.1:4455');
    } catch {
      return toast('Could not open OBS', 'Allow localhost connections and retry.');
    }
    const s = session = { ws, secret, phase: 'hello', ready: false, pending: new Map(), last: 0, slots: [] };
    secret = '';
    s.timer = setTimeout(() => close(s, 'The connection timed out.'), 7000);
    ws.onmessage = e => receive(s, e.data);
    ws.onerror = () => close(s, 'Check OBS is running with its WebSocket server on port 4455.');
    ws.onclose = e => close(s, e.code === 4009 ? 'Check your WebSocket password.' : 'OBS closed the connection.');
    refresh();
  }
  action['obs-connect'] = () => {
    if (!desktopPad() || session) return;
    modal('Connect OBS Studio',
      '<p>In OBS, open Tools → WebSocket Server Settings. Enable the server and authentication on port 4455.</p>' +
      '<label class="pair">Server password<input class="num" style="width:60%;text-align:left;padding:0 9px" ' +
      'id="obs-password" type="password" autocomplete="off" maxlength="512" spellcheck="false"></label>' +
      '<p>Only this PC is contacted. Opentility forgets your password after authentication. ' +
      'When you start desktop bindings, mapped keys can start a live stream or recording.</p>',
      'Connect OBS', () => {
        const input = $('#obs-password');
        if (!input) return;
        open(input.value);
        input.value = '';
      });
    const input = $('#obs-password');
    const confirm = $('#dialog [data-do="confirm"]');
    confirm.disabled = true;
    input.oninput = () => { confirm.disabled = !input.value; };
    input.onkeydown = event => {
      if (event.key === 'Enter') { event.preventDefault(); confirm.click(); }
    };
    dlg.addEventListener('close', () => { input.value = ''; }, { once: true });
    input.focus();
  };
  action['obs-close'] = () => close(session);
  function scenes(data) {
    // OBS returns scene indices from bottom to top. Present the UI order.
    const rows = (Array.isArray(data.scenes) ? data.scenes : [])
      .filter(row => typeof row?.sceneName === 'string' && row.sceneName)
      .sort((a, b) => b.sceneIndex - a.sceneIndex)
      .map(row => row.sceneName);
    if (!rows.length) throw Error('No scenes available in OBS.');
    return rows;
  }
  action['obs-scenes'] = async () => {
    if (!connected()) return;
    const s = session;
    try {
      const list = scenes(await request(s, 'GetSceneList'));
      if (s !== session || dlg.open) return;
      modal('OBS scene bindings',
        '<p>Choose which live program scene each key selects for this connection. Next and previous follow the OBS scene list.</p>' +
        [0, 1, 2, 3].map(i => {
          const chosen = s.slots[i] === undefined ? (list[i] ? i : -1) : list.indexOf(s.slots[i]);
          return '<label class="pair">Scene ' + (i + 1) + '<select data-obs-slot style="max-width:70%">' +
            option(-1, 'Unassigned', chosen) + list.map((name, n) => option(n, name, chosen)).join('') +
            '</select></label>';
        }).join(''),
        'Use scenes', () => {
          if (s === session) s.slots = $$('[data-obs-slot]').map(el => list[+el.value] ?? null);
        });
    } catch (error) {
      if (s === session) toast('Could not list scenes', error.message);
    }
  };
  async function trigger(binding, id) {
    const s = binding.session;
    if (requests[id]) return request(s, requests[id]);
    if (id === 12) {
      const { mic1 } = await request(s, 'GetSpecialInputs');
      if (binding !== armed) return;
      if (!mic1) throw Error('Set up Mic/Aux in OBS audio settings.');
      return request(s, 'ToggleInputMute', { inputName: mic1 });
    }
    const data = await request(s, 'GetSceneList');
    if (binding !== armed) return;
    const list = scenes(data);
    let sceneName;
    if (id <= 4) {
      const current = list.indexOf(data.currentProgramSceneName);
      if (current < 0) throw Error('No active program scene found.');
      sceneName = list[(current + (id === 3 ? 1 : -1) + list.length) % list.length];
    } else {
      const slot = id - 5;
      sceneName = s.slots[slot] === undefined ? list[slot] : s.slots[slot];
    }
    if (!list.includes(sceneName)) throw Error('Choose a live scene in OBS scenes.');
    return request(s, 'SetCurrentProgramScene', { sceneName });
  }
  window.addEventListener('op-obs', event => {
    const id = event.detail, binding = armed;
    if (!binding || binding.session !== session || !connected() || !desktopPad() ||
        !Number.isInteger(id) || id < 1 || id > names.length ||
        event.timeStamp < binding.since || performance.now() - event.timeStamp > 1500) return;
    trigger(binding, id).catch(error => {
      if (binding === armed) toast(names[id - 1], error.message);
    });
  });
  window.addEventListener('pagehide', () => close(session));
  return { connected, tools, arm, code: name => names.indexOf(name) + 1 };
})();
