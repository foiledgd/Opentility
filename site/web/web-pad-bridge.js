// Only bounded gamepad commands cross this session. Native credentials stay local.
const webPadBridge = (() => {
  const origin = 'http://127.0.0.1:56868';
  const channel = 'opentility-gamepad';
  let helper = null, nonce = '', phase = 'disconnected', sequence = 0, pending = 0;
  let opened = 0, lastSeen = 0, requested = 0, message = '', controllers = ['x360'], selected = 'x360';
  const ready = () => ['ready', 'starting', 'active', 'stopping'].includes(phase) && helper && !helper.closed;
  function post(type, extra = {}) {
    if (nonce && helper && !helper.closed) helper.postMessage({channel, version:1, nonce, type, ...extra}, origin);
  }
  function reset(reason = '') {
    nonce = '';
    controllers = ['x360'];
    phase = 'disconnected';
    pending = 0;
    message = reason;
    stopPad(reason, false);
    refreshPad();
  }
  function connect() {
    if (ready()) { helper.focus(); return; }
    post('bye');
    nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
    sequence = pending = 0;
    phase = 'connecting';
    message = '';
    opened = lastSeen = Date.now();
    // Run directly from a click. An opener is needed for this exact-origin channel.
    helper = window.open(origin + '/#web-gamepad=' + nonce, 'opentility-gamepad-' + nonce,
      'popup,width=1040,height=760');
    if (!helper) return reset('The helper window was blocked. Allow popups for Opentility and try again.');
    refreshPad();
    post('hello');
  }
  function stop() {
    if (!ready() || !['active','starting'].includes(phase)) return;
    phase = 'stopping';
    requested = Date.now();
    pending = ++sequence;
    post('stop', {id:pending});
  }
  function start() {
    if (padSession.active || padSession.starting || phase === 'stopping') return;
    if (!ready()) return connect();
    if (padCfg().mode === 'analog') return explain('Choose Digital input',
      'Web-controlled game output uses digital keyboard keys. Choose Digital, or use the Windows app directly for analog key travel.');
    let config;
    try { config = PadMath.clean({...padCfg(), mode:'digital'}); }
    catch (e) { return explain('Check your mapping', e.message); }
    selected = PadMath.controller(config);
    if (!controllers.includes(selected)) return explain('Update the Windows helper',
      'PS4 output needs Opentility 6.6 or later. Update the Windows app, reconnect the helper, then start output.');
    if (!config.binds.some(Boolean)) return explain('No assignments', 'Assign at least one keyboard key to a controller input.');
    updatePadConfig(c => { c.mode = 'digital'; }, false);
    padSession.starting = true;
    padSession.error = '';
    phase = 'starting';
    requested = Date.now();
    pending = ++sequence;
    post('start', {id:pending, config});
    refreshPad();
  }
  function receive(event) {
    const data = event.data;
    if (!nonce || event.origin !== origin || event.source !== helper || !data ||
        data.channel !== channel || data.version !== 1 || data.nonce !== nonce) return;
    lastSeen = Date.now();
    if (['ready','approved'].includes(data.type)) controllers = Array.isArray(data.controllers)
      ? ['x360','ds4'].filter(c => data.controllers.includes(c)) : ['x360'];
    if (data.type === 'heartbeat') { post('heartbeat'); return; }
    if (data.type === 'ready' && phase === 'connecting') {
      phase = 'awaiting';
      refreshPad();
    } else if (data.type === 'approved' && ['connecting','awaiting'].includes(phase)) {
      phase = 'ready'; message = ''; refreshPad();
    } else if (data.type === 'started' && phase === 'starting' && data.id === pending && data.mode === 2) {
      if ((data.controller || 'x360') !== selected) {
        post('bye'); return reset('The helper did not confirm the selected controller. Update the Windows app and reconnect.');
      }
      phase = 'active';
      padSession.active = 2;
      padSession.starting = false;
      refreshPad();
    } else if ((data.type === 'stopped' || data.type === 'error') && data.id === pending &&
        ['active','starting','stopping'].includes(phase)) {
      phase = 'ready';
      padSession.active = 0;
      padSession.starting = false;
      padSession.error = typeof data.message === 'string' ? data.message.slice(0,240) : '';
      padSession.pose = PadMath.fresh();
      padSession.buttons = {};
      refreshPad();
    } else if (data.type === 'rejected' || data.type === 'bye') {
      reset(data.type === 'rejected' ? 'Connection was not approved. Open the helper to try again.' : 'The Windows helper disconnected.');
    }
  }
  function tick() {
    if (!nonce) return;
    if (!helper || helper.closed) return reset('The Windows helper closed. Reconnect to start output again.');
    if (phase === 'connecting') {
      if (Date.now() - opened > 20000) {
        post('bye');
        return reset('No helper response. Open Opentility 6.4 or later on Windows, then try again.');
      }
      post('hello');
    }
    if (['starting','stopping'].includes(phase) && Date.now() - requested > 10000) {
      post('bye');
      return reset('Windows did not confirm the operation. Press F12, then reconnect the helper.');
    }
    if (ready() && Date.now() - lastSeen > 12000) {
      post('bye');
      reset('The helper connection timed out. Reconnect to start output again.');
    }
  }
  function card() {
    const text = phase === 'connecting' ? 'Opening Windows helper…' : phase === 'awaiting'
      ? 'Allow this browser session in the helper window.' : phase === 'active'
      ? 'Windows controller connected. Switch to your game; F12 stops output.' : phase === 'starting'
      ? 'Starting the Windows controller…' : phase === 'stopping' ? 'Waiting for Windows to stop output…' : phase === 'ready'
      ? 'Helper connected. Your keyboard is ready for game output.'
      : message || 'Play with keyboard keys using the Windows app. Edit and preview your mapping here.';
    return '<article class="web-pad-link" aria-label="Windows gamepad connection"><div><strong>' +
      (phase === 'active' ? 'Game output on' : 'Keyboard to controller') + '</strong><p role="status">' + esc(text) +
      '</p></div><div class="web-pad-actions">' +
      (['connecting','awaiting'].includes(phase) ? '<button class="btn" type="button" data-web-pad="focus">Show helper</button>' : '') +
      (!ready() ? windowsLink() : '<button class="btn" type="button" data-web-pad="disconnect">Disconnect helper</button>') + '</div></article>';
  }
  window.addEventListener('message', receive);
  document.addEventListener('click', event => {
    const target = event.target.closest('[data-web-pad]');
    if (!target) return;
    if (target.dataset.webPad === 'focus' && helper && !helper.closed) helper.focus();
    if (target.dataset.webPad === 'disconnect') { post('bye'); reset(); }
  });
  window.addEventListener('pagehide', () => { post('bye'); nonce = ''; });
  setInterval(tick, 500);
  return {ready, connect, start, stop, card, stopping:() => phase === 'stopping'};
})();
