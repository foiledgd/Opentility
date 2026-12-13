// Real preference handlers and renderers, with local storage and DOM doubles.
// No USB, network, account or installer state is changed.
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync,existsSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const frontend = existsSync(join(__dirname,'../app/model.js')) ? 'app' : 'web';
const src = name => readFileSync(join(__dirname,'..',frontend,name+'.js'),'utf8');
function fixture(saved=new Map()) {
  const records=new Map(saved), nodes=new Map(), listeners={};
  const node=selector=>{if(!nodes.has(selector))nodes.set(selector,{});return nodes.get(selector)};
  const document={
    title:'',body:{classList:{toggle(){}}},documentElement:{style:{setProperty(){}},hasAttribute:()=>false},
    addEventListener(name,fn){(listeners[name] ||= []).push(fn)},querySelector:node,querySelectorAll:()=>[],
  };
  let approval, exported;
  const scope=vm.createContext({
    document,structuredClone,TextEncoder,crypto:require('node:crypto').webcrypto,action:{},
    localStorage:{getItem:key=>records.get(key)??null,setItem:(key,value)=>records.set(key,value),removeItem:key=>records.delete(key)},
    matchMedia:()=>({matches:false}),navigator:{},addEventListener(){},icon:()=>'',MARK:'',
    location:{origin:'https://opentility.kamiliscool.com',hostname:'opentility.kamiliscool.com'},
    APP_VERSION:'6.6.0',AbortController,AbortSignal,accounts:{card:()=>'',rail:()=>''},changelogButton:()=>'',
    keyboardCapabilities:{button:()=>'',currentReport:()=>({mode:'Digital',editing:false,available:{},reason:()=>''})},
    modal(_title,_body,_label,fn){approval=fn},stopPad(){},padPersist(){},toast(){},
    restoreGlobalRemap(){},explain(title,message){throw Error(title+': '+message)},
  });
  scope.window=scope;
  const run=code=>vm.runInContext(code,scope);
  for(const name of ['boards','catalog','model','padmath','extras','presets','mouse-core','universal','views','shell'])run(src(name));
  run(src('gamepad').split('const canReadTravel')[0]);
  // File workspace handlers use the same real validation and transactional
  // import pipeline as private backups; keep these dependencies in the fixture.
  run(src('remap').split('function remapOnly')[0]);
  run(src('macros').split('function applyMacros')[0]);
  run(src('sync').split('function syncReset')[0]);
  run(src('cloud-profiles'));
  if(frontend==='app')run(src('updates'));
  else run(src('browser').split('// Gamepad assets')[0]);
  scope.captureExport=(name,data)=>{exported={name,data:structuredClone(data)}};
  run('render=()=>{applyAppearance();sidebar()}; jsonDownload=captureExport');
  const choose=value=>{
    const event={target:{dataset:{pref:'appName'},value}};
    listeners.change.forEach(fn=>fn(event));
  };
  return {run,records,nodes,document,choose,node,get exported(){return exported},approve:()=>approval()};
}

test('App name choice changes the visible identity immediately and survives reopening',()=>{
  const f=fixture();
  f.run('render()');
  assert.equal(f.run('prefs.appName'),'opentility');
  assert.equal(f.document.title,'Opentility');
  assert.match(f.run("settingCards('')"),/aria-label="App name"[\s\S]*value="auratility"/);
  f.choose('auratility');
  assert.equal(f.document.title,'Auratility');
  assert.match(f.nodes.get('#rail').innerHTML,/aria-label="Auratility"/);
  assert.match(f.nodes.get('#sidebar').innerHTML,/AURA<span>TILITY<\/span>/);
  assert.match(f.nodes.get('#sidebar').innerHTML,/Auratility (?:Web · v|v)6\.6/);
  assert.equal(JSON.parse(f.records.get(f.run('storeName'))).prefs.appName,'auratility');
  const reopened=fixture(f.records);
  reopened.run('initProfiles();render()');
  assert.equal(reopened.run('storageOK'),true);
  assert.equal(reopened.document.title,'Auratility');
  reopened.choose('opentility');
  assert.equal(reopened.document.title,'Opentility');
  assert.match(reopened.nodes.get('#sidebar').innerHTML,/OPEN<span>TILITY<\/span>/);
});

test('workspace files round-trip the name without changing the storage or update identity',async()=>{
  const f=fixture();
  f.choose('auratility');
  f.run("action['export-workspace']()");
  assert.equal(f.exported.name,'Opentility-Settings.json');
  assert.equal(f.exported.data.prefs.appName,'auratility');
  assert.equal(f.exported.data.format,'attackting-workspace-3');
  assert.equal(f.exported.data.mouse.version,1);
  assert.equal(f.exported.data.mouse.profiles.length,1);
  const restored=fixture();
  const data=f.exported.data;
  await restored.node('#workspace-file').onchange({target:{files:[{size:1000,text:async()=>JSON.stringify(data)}]}});
  restored.approve();
  assert.equal(restored.run('prefs.appName'),'auratility');
  assert.equal(restored.document.title,'Auratility');
  assert.equal(restored.run('storeName'),f.run('storeName'));
  if(frontend==='app')assert.match(src('updates'),/https:\/\/api\.github\.com\/repos\/foiledgd\/Opentility\/releases\/latest/);
  else assert.match(src('browser'),/https:\/\/opentility\.kamiliscool\.com\//);
});

test('unknown names cannot enter through preferences, imports or rendered HTML',()=>{
  const f=fixture();
  f.choose('auratility');
  f.choose('<img src=x onerror=alert(1)>');
  f.run("restorePrefs({appName:'unknown'});render()");
  assert.equal(f.run('prefs.appName'),'auratility');
  assert.equal(f.document.title,'Auratility');
  f.run("prefs.appName='<img>';render()");
  assert.equal(f.document.title,'Opentility');
  assert.doesNotMatch(f.nodes.get('#sidebar').innerHTML,/<img>/);
  f.run("action['reset-appearance']()");
  assert.equal(f.run('prefs.appName'),'opentility');
  assert.equal(JSON.parse(f.records.get(f.run('storeName'))).prefs.appName,'opentility');
});
