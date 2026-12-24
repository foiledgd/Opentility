// Editor regression tests for reported R68 precision and portable profiles.
// The real model runs in memory; timers are inert and no USB is requested.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '../web', name + '.js'), 'utf8');
function fixture(precision = 10, deviceId = 3650) {
  const context = vm.createContext({
    structuredClone, crypto: require('node:crypto').webcrypto,
    matchMedia: () => ({matches:false}), localStorage:{getItem:()=>null,setItem(){}},
    document:{addEventListener(){},querySelector:()=>null}, addEventListener(){},
    setTimeout:()=>1, clearTimeout(){}, action:{}, icon:()=>'', switchDrawing:'',
    macroChanges:()=>[], captureMacros:()=>({}), option:(v,label,selected)=>
      `<option value="${v}"${v===selected?' selected':''}>${label}</option>`,
  });
  context.window = context;
  const run = code => vm.runInContext(code, context);
  for (const name of ['boards','r68-side-light','extras','device','model','advanced','lighting','sync','clonekey','views']) run(source(name));
  run(source('transfer').replace("return () => btn('copy-settings', 'Copy settings', 'copy');", 'return {planCopy, merged};'));
  run(source('studio').split('const switchModels = ')[1].split('function optionEdit')[0].replace(/^/, 'const switchModels = '));
  run(source('actions').split('function capture() {')[1].split('function profileEditor')[0].replace(/^/, 'function capture() {'));
  run(`render=()=>{};base.firmware='V502';base.precision=${precision};dev={deviceId:${deviceId},board:{name:'R68 HE'}};current='device';`);
  return {run, read:code=>structuredClone(run(code))};
}

test('reported 0.01, 0.005 and 0.001 mm steps use decimal-safe quantization',()=>{
  for (const [factor,increment] of [[1,1],[2,.5],[10,.1]]) {
    const {run}=fixture(factor);
    assert.equal(run('step()'),increment);
    assert.equal(run('quantizeDistance(12.300000000000002)'),factor===1?12:factor===2?12.5:12.3);
    assert.equal(run(`distanceOnStep(${factor===10?12.3:12.5},step())`),factor!==1);
  }
  const {run}=fixture();
  assert.equal(run('unit(.1)'),'0.001 mm');
  assert.equal(run('validNum(12.3,0,340)'),true);
  assert.equal(run('validNum(.25,0,340)'),false);
  assert.equal(run('validNum(Infinity,0,340)'),false);
  assert.equal(run('dev=null;step()'),.5);
});

test('R68 edit limits follow the connected precision and preserve untouched native values',()=>{
  const {run,read}=fixture();
  run('base.act[21]=340;active().patch.keys[9]={act:330,rel:100.1,press:.1,lift:.3,dead:12.3,top:25.5};');
  assert.deepEqual(read('[state().act[9],state().press[9],state().lift[9],state().dead[9],state().top[9],state().act[21]]'),[330,.1,.3,12.3,25.5,340]);
  for (const [field,value] of [['act',330.1],['rel',330.1],['top',25.6],['press',0]]) {
    assert.throws(()=>run(`state({keys:{9:{${field}:${value}}}})`),/must be between/);
  }
  assert.deepEqual(read("distanceBounds('top')"),{min:0,max:25.5});
  run('dev.deviceId=2902;base.precision=2;');
  assert.deepEqual(read("distanceBounds('act')"),{min:10,max:340});
  assert.equal(run('state({keys:{9:{press:.1}}}).press[9]'),.5);
});

test('copying a 0.001 mm setting keeps decimal values and creates one reversible edit',()=>{
  const {run,read}=fixture();
  run('active().patch.keys[9]={act:40.3,rel:12.3,rt:true,press:.3,lift:.1,dead:7.3,top:3.3};');
  const before=read('state()');
  const plan=run('planKeyCopy(9,21)');
  assert.equal(plan.ok,true,plan.reason);
  assert.equal(plan.apply(),true);
  assert.deepEqual(read('active().patch.keys[21]'),{act:40.3,rel:12.3,rt:true,press:.3,lift:.1,dead:7.3,top:3.3});
  assert.equal(run('undoStack.length'),1);
  run('replaceDraft(undoStack.pop())');
  assert.deepEqual(read('state()'),before);
});

test('profile transfer rounds to destination precision and excludes unsupported ranges',()=>{
  const {run,read}=fixture();
  run('const offer=transferButton.planCopy({keys:{9:{act:340,top:26,press:.3,lift:.1}}});');
  assert.equal(run('offer.jobs.length'),2);
  assert.equal(run('offer.skipped.length'),2);
  assert.match(read('offer.skipped.join(" ")'),/3.30 mm/);
  assert.match(read('offer.skipped.join(" ")'),/0.255 mm/);
  run('const copied={keys:{}};for(const job of offer.jobs)job.set(copied);');
  assert.deepEqual(read('copied.keys[9]'),{press:.3,lift:.1});
  run('dev=null; const coarse=transferButton.planCopy({keys:{9:{press:.1,lift:12.3}}});const target={keys:{}};for(const job of coarse.jobs)job.set(target);');
  assert.deepEqual(read('target.keys[9]'),{press:.5,lift:12.5});
});

test('advanced thresholds and ordinary controls expose precise steps and model bounds',()=>{
  const {run}=fixture();
  run("active().patch.advanced={9:{kind:2,first:10.1,second:310.3,actions:[1,0,0,0],maps:[[0,0,4,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]]}};");
  assert.equal(run('state().dks[9]'),10.1);
  assert.equal(run('state().act[9]'),310.3);
  assert.match(run("slider(state(),'top','Top')"),/max="25.5" step="0.1"/);
  assert.match(run("slider(state(),'top','Top')"),/max="0.255" step="0.001"/);
  assert.match(run("slider(state(),'act','Actuation')"),/max="330" step="0.1"/);
  assert.match(run('advPairTuning(state())'),/max="330" step="0.1"/);
  assert.match(run('advDks(state(),advSpec(state(),9))'),/max="310.2" step="0.1"/);
});

test('side-light profiles keep semantic fields only and require a verified destination',()=>{
  const {run,read}=fixture();
  run('base.sideLight=R68SideLight.decode([4,2,3,7,11,22,33]);const side={...base.sideLight,bright:4};const patch=sanitizePatch({keys:{},sideLight:side});');
  assert.deepEqual(read('Object.keys(patch.sideLight).sort()'),['bright','effect','option','rainbow','rgb','speed']);
  assert.equal(run('state(patch).sideLight.bright'),4);
  assert.equal(run('base.sideLight.bright'),3);
  assert.equal(run("changes(state(patch)).filter(c=>c.label==='Side lighting').length"),1);
  assert.equal(run("'raw' in capture().sideLight"),false);
  assert.throws(()=>run('sanitizePatch({keys:{},sideLight:{...side,speed:4}})'),/Unsupported/);
  run('base.sideLight=null');
  assert.throws(()=>run('state(patch)'),/not been verified/);
});

test('Li Yu switch is limited to R68 and Red Sky remains limited to known models',()=>{
  const {run}=fixture();
  assert.equal(run('switchAllowed(70)'),true);
  assert.equal(run('switchAllowed(46)'),true);
  assert.match(run('performancePanel(state())'),/Li Yu/);
  for (const id of [2901,2902,2370,2270]) {
    run(`dev.deviceId=${id}`);
    assert.equal(run('switchAllowed(70)'),false);
    assert.equal(run('switchAllowed(46)'),[2901,2902].includes(id));
  }
});

test('captured 125 percent stabilization survives profile sanitization without widening invalid values',()=>{
  const {run}=fixture();
  run('base.options.stab=5;');
  assert.equal(run('capture().options.stab'),5);
  assert.equal(run('sanitizePatch({keys:{},options:capture().options}).options.stab'),5);
  for (const invalid of ['6','5.1','"5"','true'])
    assert.throws(()=>run(`sanitizePatch({keys:{},options:{stab:${invalid}}})`),/unsupported setting/);
});

test('shared lighting applies the main and side effects together as one reversible edit',()=>{
  const {run,read}=fixture();
  run('base.sideLight=R68SideLight.decode([4,2,3,7,11,22,33]);');
  const before=read('state()');
  run('const shared={keys:{},light:{...base.light,effect:1,rainbow:false,rgb:[60,70,80]},sideLight:{...base.sideLight,effect:2,bright:4}};applySharedLight(shared);');
  assert.equal(run('state().light.effect'),1);
  assert.equal(run('state().sideLight.effect'),2);
  assert.deepEqual(read('state().light.rgb'),[60,70,80]);
  assert.equal(run("'raw' in active().patch.sideLight"),false);
  assert.equal(run('undoStack.length'),1);
  run('replaceDraft(undoStack.pop())');
  assert.deepEqual(read('state()'),before);
  run('applySharedLight({keys:{},light:{...base.light,bright:2}});');
  assert.deepEqual(read('state().sideLight'),before.sideLight);
});
