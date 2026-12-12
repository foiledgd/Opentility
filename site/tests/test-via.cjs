const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const code = readFileSync(join(__dirname,'../web/via.js'),'utf8');
const {parseVia,validateVia} = new Function('action',code+'\nreturn {parseVia,validateVia};')({});
const definition = {name:'Four',vendorId:'0x1234',productId:'0x0001',matrix:{rows:2,cols:3},
  layouts:{keymap:[['0,1','0,0','0,2'],[{w:2},'1,0\n\n\n0,0','1,2'],['1,1\n\n\n0,1']]}};
const saved = {vendorProductId:0x12340001,macros:['private'],
  layers:[['KC_W','KC_A','KC_S','KC_SPC','KC_NO','KC_D'],['KC_TRNS','KC_F1','KC_F2','MO(1)','KC_NO','KC_F3']]};

test('VIA defaults, matrix order, layer choice, display-only codes and portable export',()=>{
  const first=parseVia(definition,saved);
  assert.deepEqual(first.keys.map(k=>k.code),['KeyA','KeyW','KeyS','Space','KeyD']);
  assert.equal(first.keys[3].w,2);
  assert.equal(first.keys[4].x,2);
  assert.equal(first.macros,undefined);
  const second=parseVia(definition,saved,15,1);
  assert.deepEqual(second.keys.map(k=>k.code),['F1','KeyW','F2','ViaRow1Col0','F3']);
  const {usb,...layout}=second;
  assert.equal(usb.vendorId,0x1234);
  assert.deepEqual(parseVia(JSON.parse(JSON.stringify({format:'Opentility-layout-1',...second}))),layout);
  assert.equal(parseVia(definition).keys[1].label,'0,0');
});
test('Standalone grids retain empty spacing and unique placeholders. QMK uses named layout order.',()=>{
  const map={layout:'LAYOUT_a',layers:[['KC_A','KC_NO','KC_A','KC_ESC']]};
  const grid=parseVia(map,null,2);
  assert.equal(grid.keys.length,3);
  assert.equal(grid.keys[1].code,'ViaRow1Col0');
  const qmk={layouts:{unused:{},LAYOUT_a:{layout:[0,1,2,3].map(i=>({x:i,y:0,matrix:[1,3-i]}))}}};
  const shape=parseVia(qmk,map);
  assert.equal(shape.keys[3].code,'Escape');
  assert.equal(shape.keys[3].col,0);
});
test('Invalid geometry, IDs, dangerous markup, ambiguous matrices and unsupported rotations rejected',()=>{
  const clean=parseVia(definition,saved);
  for (const patch of [{x:Infinity},{y:NaN},{w:-2},{code:'constructor'},{label:'<img>'},{code:'x"'}])
    assert.throws(()=>validateVia({keys:[{...clean.keys[0],...patch}]}));
  assert.throws(()=>parseVia(definition,{...saved,vendorProductId:123}));
  assert.throws(()=>parseVia(definition,{layers:[['KC_A']]}));
  assert.throws(()=>parseVia({...definition,layouts:{keymap:[['0,1','0,1']]}}));
  assert.throws(()=>parseVia({...definition,layouts:{keymap:[[{r:15},'0,1']]}}));
  assert.throws(()=>parseVia({layers:[['<script>']]}));
});
