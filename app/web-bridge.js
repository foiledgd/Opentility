// Optional, explicitly approved control of one local keyboard-to-controller session.
// The web page receives no native token, owner ID, USB, driver or update commands.
const webPadHost = (() => {
  const channel = 'opentility-gamepad';
  const webOrigin = 'https://opentility.kamiliscool.com';
  const nonce = /^#web-gamepad=([a-f0-9]{32})$/.exec(location.hash)?.[1];
  const parent = window.opener;
  if (!desktopPad() || !parent || !nonce) return null;
  let approved = false, pending = false, ended = false, owned = false;
  let lastSeen = Date.now(), lastId = 0, ownedId = 0, oldMap = null, oldIndex = -1;
  let chain = Promise.resolve();
  function send(type, extra = {}) {
    if (!parent.closed) parent.postMessage({channel, version:1, nonce, type, controllers:['x360','ds4'], ...extra}, webOrigin);
  }
  function restore() {
    if (oldMap && oldIndex >= 0) pcPads.maps[oldIndex] = oldMap;
    oldMap = null; oldIndex = -1;
  }
  function finish(message = '', id = ownedId) {
    owned = false;
    restore();
    send('stopped', {id, message});
    refreshPad();
  }
  function revoke(message = 'Browser connection ended.') {
    if (ended) return;
    ended = true; approved = false; pending = false;
    if (owned) stopPad(message);
    owned = false;
    restore();
    send('bye');
    refreshPad();
  }
  function ask() {
    if (pending || approved || ended) return;
    if (padSession.active || padSession.starting || padSession.stopping || busy || dlg.open) {
      send('rejected'); ended = true; return;
    }
    pending = true;
    modal('Allow web gamepad control?',
      '<p><b>opentility.kamiliscool.com</b> wants to control this session’s keyboard-to-controller mapping.</p>' +
      '<p>Starting output lets the Windows app read your mapped keys while a game has focus. Key presses stay on this computer. Press <b>F12</b> to stop.</p>' +
      '<p>Keep this window open. Closing either window or losing the connection stops output. Permission ends when this helper window closes.</p>',
      'Allow this session', () => {
        if (ended || parent.closed) return;
        pending = false; approved = true; lastSeen = Date.now();
        navigate('gamepad'); send('approved');
      });
    dlg.addEventListener('close', () => {
      if (!pending) return;
      pending = false; ended = true; send('rejected');
    }, {once:true});
  }
  async function launch(data) {
    if (!approved || ended) return;
    if (padSession.active || padSession.starting || padSession.stopping) {
      send('error', {id:data.id, message:'Stop the current Windows output before starting another mapping.'}); return;
    }
    let config;
    try {
      config = PadMath.clean(data.config);
      if (config.mode !== 'digital' || !config.binds.some(Boolean)) throw Error('Choose a digital mapping with at least one key.');
    } catch (e) { send('error', {id:data.id, message:e.message}); return; }
    oldIndex = pcPads.idx; oldMap = pcPads.maps[oldIndex];
    pcPads.maps[oldIndex] = config;
    owned = true; ownedId = data.id;
    await startPad();
    if (!approved || ended) return;
    if (padSession.active === 2) send('started', {id:data.id, mode:2, controller:PadMath.controller(config)});
    else {
      const message = padSession.error || 'Output did not start. Check Setup in the Windows helper.';
      owned = false; restore(); send('error', {id:data.id, message}); refreshPad();
    }
  }
  async function halt(data) {
    if (!owned) { send('stopped', {id:data.id, message:''}); return; }
    ownedId = data.id;
    const result = await stopPad('', false);
    finish(result?.ok && result.mode === 0 ? '' : 'Windows did not confirm the stop. Press F12 if needed.', data.id);
  }
  function receive(event) {
    const data = event.data;
    if (ended || event.origin !== webOrigin || event.source !== parent || !data ||
        data.channel !== channel || data.version !== 1 || data.nonce !== nonce) return;
    if (data.type === 'hello') { send(approved ? 'approved' : 'ready'); ask(); return; }
    if (data.type === 'bye') { revoke(); return; }
    if (!approved) return;
    if (data.type === 'heartbeat') { lastSeen = Date.now(); return; }
    if (!['start','stop'].includes(data.type) || !Number.isSafeInteger(data.id) || data.id <= lastId) return;
    lastId = data.id; lastSeen = Date.now();
    chain = chain.then(() => {
      if (ended || !approved) return;
      return data.type === 'start' ? launch(data) : halt(data);
    }).catch(() => revoke('The gamepad connection failed.'));
  }
  function pulse() {
    if (ended) return;
    if (parent.closed) { revoke(); return; }
    if (approved && Date.now() - lastSeen > 12000) { revoke('The browser connection timed out.'); return; }
    if (owned && !padSession.active && !padSession.starting && !padSession.stopping) finish(padSession.error || 'Output stopped.');
    if (approved) send('heartbeat');
  }
  window.addEventListener('message', receive);
  window.addEventListener('pagehide', () => revoke('Helper closed.'));
  window.addEventListener('attackting-pulse', pulse);
  setInterval(pulse, 1500);
  return {revoke};
})();
