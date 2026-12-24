// Render shared performance controls with validated snapshots, without USB.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const rates=[8000,4000,2000,1000,500,250,125];
function fixture() {
  const context={
    action:{},rates,dev:{deviceId:3650},current:'device',selected:new Set(),
    base:{rate:1000},first:()=>17,someMixed:()=>false,listKeys:()=>'',
    $:()=>({addEventListener(){}}),
    esc:String,icon:()=>'',hz:n=>n+' Hz',
    document:{addEventListener(){},createElement:()=>({}),body:{append(){}}},
    window:{addEventListener(){}},
  };
  const source=['views.js','studio.js','capabilities.js']
    .map(name=>readFileSync(join(__dirname,'../web',name),'utf8')).join('\n');
  runInNewContext(source+'\nglobalThis.testUI={performancePanel,rateCard,inspect:keyboardCapabilities.inspect};',context);
  return context.testUI;
}
test('Performance exposes the existing polling controls even when keyboard options and switch types are unavailable',()=>{
  const ui=fixture();
  for(const rate of rates) {
    const html=ui.performancePanel({rate,options:null,switches:null});
    assert.match(html,/<h2>Polling Rate/);
    assert.equal((html.match(/id="rate"/g)||[]).length,1);
    assert.equal((html.match(/id="rate-state"/g)||[]).length,1);
    assert.equal((html.match(/data-do="fast"/g)||[]).length,1);
    assert.match(html,new RegExp('<option value="'+rate+'" selected>'));
    assert.match(html,/<select disabled id="stab">/);
    assert.match(html,/<select id="switch-type" disabled>/);
    assert.ok(html.startsWith(ui.rateCard({rate})),'reuse the same controls and event IDs as Quick Settings');
  }
});
test('Performance does not create polling controls for missing or unrecognized rates',()=>{
  const ui=fixture();
  for(const rate of [undefined,null,0,16000,'8000',NaN])
    assert.doesNotMatch(ui.performancePanel({rate,options:null,switches:null}),/id="rate"|data-do="fast"/);
});
test('a verified polling-only snapshot unlocks Performance independently of unavailable options',()=>{
  const ui=fixture(),source={deviceId:3650};
  for(const rate of rates) {
    const result=ui.inspect(source,true,{rate,options:null,switches:null},false);
    assert.equal(result.available.rate,true);assert.equal(result.available.performance,true);
    assert.equal(result.available.options,false);assert.equal(result.available.switches,false);
    assert.equal(result.reason('performance'),'');
  }
  for(const rate of [undefined,null,0,16000,'8000',NaN]) {
    const result=ui.inspect(source,true,{rate,options:null,switches:null},false);
    assert.equal(result.available.rate,false);assert.equal(result.available.performance,false);
  }
  const unverified=ui.inspect(source,false,{rate:8000},false);
  assert.equal(unverified.available.rate,false);assert.equal(unverified.available.performance,false);
});
test('an inherited 125 percent stabilization value stays selected without offering it on ordinary snapshots',()=>{
  const ui=fixture();
  const inherited=ui.performancePanel({rate:1000,options:{stab:5,anti:0,swap:0},switches:null});
  const select=inherited.match(/<select[^>]*id="stab">([\s\S]*?)<\/select>/)[1];
  assert.match(select,/<option value="5" selected>125% \(onboard\)<\/option>/);
  assert.equal((select.match(/selected/g)||[]).length,1);
  for(const stab of [0,1,2,3,4]) {
    const html=ui.performancePanel({rate:1000,options:{stab,anti:0,swap:0},switches:null});
    const options=html.match(/<select[^>]*id="stab">([\s\S]*?)<\/select>/)[1];
    assert.doesNotMatch(options,/125%|value="5"/);
    assert.equal((options.match(/<option /g)||[]).length,5);
    assert.match(options,new RegExp('<option value="'+stab+'" selected>'));
  }
});
