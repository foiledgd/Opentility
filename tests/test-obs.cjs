// Real Web Crypto and event handling, fake local OBS socket. No network or app control.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash, webcrypto } = require('node:crypto');
const { readFileSync } = require('node:fs');
const src = readFileSync(require('node:path').join(__dirname, '../app/obs.js'), 'utf8');
const digest = text => createHash('sha256').update(text).digest('base64');
const tick = () => new Promise(done => setImmediate(done));
const scenes = {
  currentProgramSceneName: 'Title',
  scenes: ['Outro', 'Middle', 'Title'].map((sceneName, sceneIndex) => ({ sceneName, sceneIndex })),
};
function mock(desktop = true) {
  const action = {}, window = new EventTarget(), dlg = new EventTarget(), sockets = [], messages = [];
  class Socket {
    static OPEN = 1;
    constructor(url) {
      assert.equal(url, 'ws://127.0.0.1:4455');
      this.readyState = 1;
      this.sent = [];
      sockets.push(this);
    }
    send(data) { this.sent.push(JSON.parse(data)); }
    receive(op, d) { return this.onmessage({ data: JSON.stringify({ op, d }) }); }
    reply(requestType, responseData = {}) {
      const request = this.sent.shift();
      assert.equal(request.op, 6);
      assert.equal(request.d.requestType, requestType);
      this.receive(7, { requestType, requestId: request.d.requestId, requestStatus: { result: true }, responseData });
      return request.d.requestData;
    }
    close() { this.readyState = 3; }
  }
  let confirm;
  const input = { focus() {}, value: '' };
  const context = {
    action, window, dlg, desktopPad: () => desktop, crypto: webcrypto, WebSocket: Socket,
    btn: id => id, option: () => '', toast: (...args) => messages.push(args),
    modal: (title, html, ok, cb) => { confirm = cb; },
    $: key => key === '#obs-password' ? input : {},
    $$: key => key === '[data-obs-slot]' ? [{ value: '1' }] : [],
  };
  const obs = new Function(...Object.keys(context), src + '\nreturn opOBS;')(...Object.values(context));
  function begin() {
    action['obs-connect']();
    input.value = 'demo password';
    confirm();
    assert.equal(input.value, '');
    return sockets.at(-1);
  }
  const fire = detail => window.dispatchEvent(Object.assign(new Event('op-obs'), { detail }));
  async function login() {
    const ws = begin();
    const salt = 'test salt', challenge = 'first challenge';
    await ws.receive(0, { rpcVersion: 1, authentication: { challenge, salt } });
    assert.deepEqual(ws.sent.shift(), { op: 1, d: { rpcVersion: 1, eventSubscriptions: 0,
      authentication: digest(digest('demo password' + salt) + challenge) } });
    assert.equal(obs.connected(), false);
    await ws.receive(2, { negotiatedRpcVersion: 1 });
    assert.equal(obs.connected(), true);
    return ws;
  }
  return { obs, sockets, action, messages, fire, begin, login, confirm: () => confirm() };
}

test('Desktop only, authenticated by explicit opt-in and repeated on reconnect', async () => {
  const web = mock(false);
  assert.equal(web.obs.tools(), '');
  web.action['obs-connect']();
  assert.equal(web.sockets.length, 0);
  const { obs, fire, sockets, begin, login, action } = mock();
  assert.match(obs.tools(), /obs-connect/);
  assert.equal(sockets.length, 0);
  const refused = begin();
  await refused.receive(0, { rpcVersion: 1 });
  assert.equal(refused.readyState, 3);
  assert.equal(refused.sent.length, 0);
  const cancelled = begin();
  const pending = cancelled.receive(0, { rpcVersion: 1, authentication: { salt: 'a', challenge: 'b' } });
  action['obs-close']();
  await pending;
  assert.equal(cancelled.sent.length, 0);
  const ws = await login();
  fire(2);
  assert.deepEqual(ws.sent, []);
  obs.arm(true);
  for (const value of [0, 13, 1.5, '2', null]) fire(value);
  assert.deepEqual(ws.sent, []);
  fire(3);
  obs.arm(false);
  ws.reply('GetSceneList', scenes);
  await tick();
  assert.deepEqual(ws.sent, []);
  obs.arm(true);
  action['obs-close']();
  const next = await login();
  fire(1);
  assert.deepEqual(next.sent, []);
  action['obs-close']();
});

test('12 direct actions, live scene cycling, chosen slots and microphone lookup', async () => {
  const { obs, fire, action, login, confirm } = mock();
  const ws = await login();
  obs.arm(true);
  assert.equal(obs.code('OBS · Toggle recording'), 1);
  assert.equal(obs.code('OBS · Scene 4'), 8);
  assert.equal(obs.code('OBS · Toggle microphone'), 12);
  assert.equal(obs.code('Unmapped shortcut'), 0);
  for (const [id, name] of [[1,'ToggleRecord'], [2,'ToggleStream'], [9,'ToggleRecordPause'],
    [10,'SaveReplayBuffer'], [11,'ToggleVirtualCam']]) {
    fire(id);
    ws.reply(name);
  }
  for (const [id, expected] of [[3,'Middle'], [4,'Outro'], [5,'Title'], [6,'Middle'], [7,'Outro']]) {
    fire(id);
    ws.reply('GetSceneList', scenes);
    await tick();
    assert.deepEqual(ws.reply('SetCurrentProgramScene'), { sceneName: expected });
  }
  fire(8);
  ws.reply('GetSceneList', scenes);
  await tick();
  assert.equal(ws.sent.length, 0);
  const choosing = action['obs-scenes']();
  ws.reply('GetSceneList', scenes);
  await choosing;
  confirm();
  fire(5);
  ws.reply('GetSceneList', scenes);
  await tick();
  assert.deepEqual(ws.reply('SetCurrentProgramScene'), { sceneName: 'Middle' });
  fire(12);
  ws.reply('GetSpecialInputs', { mic1: 'My mic' });
  await tick();
  assert.deepEqual(ws.reply('ToggleInputMute'), { inputName: 'My mic' });
  action['obs-close']();
});
