const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const load = new Function('window', readFileSync(join(__dirname, '../app/via-lights.js'),'utf8') + '\nreturn window.ViaLights;');
const lights = load({});
const usb = {vendorId: 0x534d, productId: 0x2211, rows: 5, cols: 16, lights: [3]};
const fixture = (values = {1:[216],2:[6],3:[44],4:[10,127]}) => ({
  ...usb, protocol: 12, connected: true, reads: [], writes: [], saved: [],
  async readLight(channel, field) {
    this.reads.push([channel, field]);
    return values[field]?.slice() || null;
  },
  async setLight(channel, field, target, expected) {
    assert.deepEqual(values[field], expected);
    this.writes.push([channel, field, ...target]);
    values[field] = target;
    return values[field].slice();
  },
  async saveLight(channel) { this.saved.push(channel); return true; }
});
test('VIA v3 menu tokens are exact, deduplicated and limited to supported QMK lighting modules', () => {
  assert.deepEqual(lights.channels({menus:['qmk_rgb_matrix','qmk_backlight_rgblight','qmk_rgblight','qmk_audio']}), [1,2,3]);
  assert.deepEqual(lights.channels({menus:['qmk_backlight']}),[1]);
  assert.deepEqual(lights.channels({menus:['qmk_rgblight']}),[2]);
  assert.deepEqual(lights.channels({lighting:'qmk_rgb_matrix'}),[]);
  assert.deepEqual(lights.channels({menus:['qmk_rgb_matrix_custom', 'qmk_led_matrix', 'constructor', 'rgb']}),[]);
  assert.deepEqual(lights.channels({menus:[{label:'qmk_rgb_matrix'}]}),[]);
});
test('explicit v3 controls need matching IDs, ranges, types and consistent channels', () => {
  const controls = ['brightness','effect','effect_speed','color'].map((name, i) => ({
    content:['id_qmk_rgb_matrix_'+name,3,i+1],
    type:['range','dropdown','range','color'][i], options:[0,255]
  }));
  const definition = {menus:[{label:'Lighting', content:[{label:'Matrix', content:controls}]}]};
  assert.deepEqual(lights.channels(definition),[3]);
  controls[0].options = [0,200];
  assert.deepEqual(lights.channels(definition),[]);
  controls[0].options = [0,255];
  controls[2].content[1] = 2;
  assert.deepEqual(lights.channels(definition),[]);
  controls[2].content[1] = 3;
  controls[3].type = 'button';
  assert.deepEqual(lights.channels(definition),[]);
  controls[3].type = 'color';
  controls.push({content:['vendor_turbo',3,8],type:'toggle'});
  definition.menus.push('qmk_rgb_matrix');
  assert.deepEqual(lights.channels(definition),[]);
});
test('missing menus, older protocol, disconnected or mismatched USB devices trigger no probes', async () => {
  const session = fixture();
  for (const metadata of [{...usb,lights:[]}, {...usb,lights:[4]}, {...usb,lights:[3,3]},
    {...usb,lights:['3']}, {...usb,rows:4}, {...usb,vendorId: 1}, {...usb,productId: 2}, null]) {
    assert.ok((await lights.inspect(session,{usb:metadata})).reason);
  }
  session.protocol = 10;
  assert.ok((await lights.inspect(session,{usb})).reason);
  session.protocol = 14;
  assert.ok((await lights.inspect(session,{usb})).reason);
  session.protocol = 11;
  session.connected = false;
  assert.ok((await lights.inspect(session,{usb})).reason);
  assert.deepEqual(session.reads,[]);
  assert.deepEqual(session.writes,[]);
});
test('scan reads only declared channels, detects partial support and never writes',async () => {
  const session = fixture({1:[0],2:[5],3:[256],4:[230]});
  const report = await lights.inspect(session, {usb:{...usb,lights:[1,2]}});
  assert.equal(report.reason,'');
  assert.deepEqual(session.reads, [[1,1],[2,1],[2,2],[2,3],[2,4]]);
  assert.deepEqual(report.channels,[{channel:1,values:{1:[0]}},{channel:2,values:{1:[0],2:[5]}}]);
  assert.deepEqual(session.writes,[]);
  assert.deepEqual(session.saved,[]);
  await assert.rejects(lights.change(session,report.channels[1],4,[4,55]),/unavailable/);
  await assert.rejects(lights.change(session,report.channels[1],2,[2]),/unavailable/);
  await assert.rejects(lights.change(session,report.channels[0],1,[-1]),/unavailable/);
  assert.ok((await lights.inspect(fixture({2:[5]}),{usb})).reason);
  assert.deepEqual(session.writes,[]);
});
test('colour edits preserve brightness, use prior readback, save only changes and can be undone',async () => {
  const session = fixture();
  const [item] = (await lights.inspect(session, {usb})).channels;
  assert.equal(await lights.change(session,item,4,[10,127]),null);
  assert.deepEqual(session.writes,[]);
  const entry = await lights.change(session,item,4,[36,211]);
  assert.deepEqual(entry, {channel:3,field:4,before:[10,127],after:[36,211]});
  assert.deepEqual(item.values[4],[36,211]);
  assert.deepEqual(item.values[1],[216]);
  await lights.change(session,item,4,entry.before,true);
  assert.deepEqual(session.writes,[[3,4,36,211],[3,4,10,127]]);
  assert.deepEqual(session.saved,[3,3]);
});
test('brightness honors firmware steps and compensates for double flooring on restore', async () => {
  const session = fixture({1:[127]});
  session.setLight = async function(channel, field, target, before) {
    this.writes.push([...before,...target]);
    return [Math.floor(Math.floor(target[0] * 4 / 255) * 255 / 4)];
  };
  const [item] = (await lights.inspect(session, {usb:{...usb,lights:[1]}})).channels;
  const entry = await lights.change(session,item,1,[225]);
  assert.deepEqual(entry.after,[191]);
  const restored = await lights.change(session,item,1,entry.before,true);
  assert.deepEqual(restored.after,[127]);
  assert.deepEqual(session.writes,[[127,225],[191,127],[63,128]]);
  assert.deepEqual(session.saved,[1,1]);
});
test('readback failures and unsupported values never send a persistence command',async () => {
  const session = fixture();
  const [item] = (await lights.inspect(session,{usb})).channels;
  session.setLight = async () => null;
  await assert.rejects(lights.change(session,item,1,[237]),/readback/);
  session.setLight = async () => [211,80];
  await assert.rejects(lights.change(session,item,4,[1,80]),/unexpected/);
  session.setLight = async () => [44];
  assert.equal(await lights.change(session,item,3,[100]),null);
  assert.deepEqual(session.saved,[]);
  assert.deepEqual(item.values[4],[10,127]);
});
test('declined saves do not change the last confirmed value',async () => {
  const session = fixture();
  const [item] = (await lights.inspect(session,{usb})).channels;
  session.saveLight = async () => false;
  await assert.rejects(lights.change(session,item,1,[40]),/confirm/);
  assert.deepEqual(item.values[1],[216]);
});
test('picker converts hue and saturation without reading brightness from RGB',() => {
  for (const [hex,hsv] of [['#ff0000',[0,255]],['#00ff00',[85,255]],['#0000ff',[171,255]],
    ['#808080',[124,0]],['#080000',[0,255]],['#00ffff',[128,255]]])
    assert.deepEqual(lights.chroma(hex,[124,32]),hsv);
  assert.equal(lights.swatch([0,255]),'#ff0000');
  assert.equal(lights.swatch([128,255]),'#00ffff');
  assert.equal(lights.swatch([39,0]),'#ffffff');
  assert.throws(()=>lights.chroma('#000000',[32,127]),/Brightness/);
});
