// Refresh Compatibility.csv from the same catalogue and filters as the UI.
const fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm'),
  assert = require('node:assert/strict');
const src = (name) => fs.readFileSync(path.join(__dirname, 'app', name + '.js'), 'utf8');
const ctx = {action:{}, document:{addEventListener(){}}, localStorage:{getItem:()=>null}};
ctx.window = ctx;
const matched = vm.runInNewContext(
  [src('boards'),src('attack-rgb'),src('via-definitions'),src('wooting'),
    src('aula-layouts'),src('aula-standard'),src('aula-pro'),src('aula'),
    src('catalog'),src('shell').split('const modelInfo =')[0],
    src('mainstream'),src('budget'),src('enthusiast'),src('brands'),
    'catalogItems.map(m=>({model:m,boards:m.brand?[]:boardsFor(m.name),wooting:m.brand==="Wooting" && WootingHID.supportsName(m.name),aula:AulaHID.supportsName(m.name)}));'].join('\n'),ctx,
);
const rows = [
  [
    'Model',
    'Digital input',
    'USB travel',
    'Live onboard editor',
    'Device ID',
    'USB VID',
    'USB PID',
    'Driver layout',
    'Official tool or downloads',
    'Lighting after USB check',
  ],
];
const hex = (x) => '0x' + x.toString(16).padStart(4, '0').toUpperCase();
let analog = 0;
for (const { model: m, boards, wooting, aula } of matched) {
  if (boards.length) {
    ++analog;
    for (const b of boards)
      rows.push([
        m.name,
        'Yes',
        'Yes',
        b.writable ? 'Yes' : 'No',
        b.id,
        hex(b.vid),
        ctx.X68Boards.filters.filter(f=>ctx.X68Boards.forDevice(b.id,f)).map(f=>hex(f.productId)).join(" / "),
        b.layout,
        m.url,
        ctx.AttackRGB.supports(b.id) ? (b.writable ? 'Onboard effects and optional per-key' : 'Onboard effects') : 'Check USB',
      ]);
  } else rows.push([m.name, 'Yes', wooting ? 'Normalized' : 'No', aula ? 'After USB check' : 'No', '', '', '', m.brand ? m.size : '', m.url || '',
    aula ? 'Onboard effects after USB check' : /^Wooting (?:Two HE|60HE(?:\+| v2)?|80HE\+?)$/.test(m.name) ? 'Session RGB' : 'Check VIA or LampArray']);
}
assert.equal(matched.length, 413);
assert.equal(matched.filter(m=>m.wooting).length,11);
assert.equal(analog, 37);
assert.equal(rows.filter((row) => row[3] === 'Yes').length, 6);
assert.equal(rows.filter((row) => row[2] === 'Yes').length, 50);
const quote = (s) => '"' + String(s).replace(/^([=+@\-\t\r])/, "'$1").replace(/"/g, '""') + '"';
assert.equal(rows.filter(r=>r[9]==='Session RGB').length,6);
const via = [['VIA definition','Vendor ID','Product ID','Rows','Columns','Declared standard lighting']];
for (const name of ctx.ViaDefinitions.list) {
  const spec = ctx.ViaDefinitions.get(name);
  via.push([name,hex(spec.vendorId),hex(spec.productId),spec.matrix.rows,spec.matrix.cols,
    spec.menus.join(', ') || 'None declared']);
}
assert.equal(via.length-1,1770);
fs.writeFileSync(path.join(__dirname,'VIA-Compatibility.csv'),
  via.map(r=>r.map(quote).join(',')).join('\r\n') + '\r\n');
console.log('VIA definitions:', via.length-1);
fs.writeFileSync(
  path.join(__dirname, 'Compatibility.csv'),
  rows.map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n',
);
const brands = new Set(matched.filter(x=>x.model.name!=='Other keyboard').map(x=>x.model.brand||'Attack Shark'));
console.log(matched.length-1, 'named models across',brands.size,'brands plus Other keyboard. 50 Attack Shark sensor revisions, 11 Wooting families, 6 onboard editors;',matched.filter(m=>m.aula).length,'AULA WIN models with settings after USB verification.');
