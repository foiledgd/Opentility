'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
function load(folder) {
  const saved=new Map();
  const ctx={document:{addEventListener(){}},addEventListener(){},prefs:{motion:true},
    localStorage:{getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)},
    esc:value=>String(value),displayModel:model=>model.name,icon:()=>'',btn:()=>'',
    option:(id,label,selected)=>'<option value="'+id+'"'+(id===selected?' selected':'')+'>'+label+'</option>',
    padSource:()=>null,clamp:(value,min,max)=>Math.max(min,Math.min(value,max))};
  ctx.window=ctx;
  vm.createContext(ctx);
  for(const name of ['aula-layouts','universal','budget'])
    vm.runInContext(fs.readFileSync(path.join(root,folder,name+'.js'),'utf8'),ctx);
  return {ctx,run:code=>vm.runInContext(code,ctx)};
}
for(const folder of [fs.existsSync(path.join(root,'web'))?'web':'app']) {
  test(folder+': AULA catalog separates seven verified WIN edition labels',()=>{
    const {run}=load(folder);
    const names=JSON.parse(run("JSON.stringify(budgetBoards.filter(([brand])=>brand==='AULA').flatMap(([,url,models])=>models.filter(([label])=>label.startsWith('WIN')).map(([label,layout])=>({label,layout,url}))))"));
    assert.equal(names.length,7);
    assert.equal(new Set(names.map(m=>m.label)).size,7);
    assert.ok(names.every(m=>m.url==='https://www.aulastar.com/aula-hub/'));
    assert.deepEqual(names.filter(m=>m.layout==='60').map(m=>m.label),['WIN60 HE','WIN60 HE Pro','WIN60 HE Max']);
  });
  test(folder+': model layouts preserve the actual navigation and bottom-row keys',()=>{
    const {run}=load(folder);
    for(const family of [60,68])for(const suffix of ['', ' Pro', ' Max']) {
      const name='AULA WIN'+family+' HE'+suffix;
      const rows=JSON.parse(run('JSON.stringify(AulaLayouts.get('+JSON.stringify(name)+').rows)'));
      const keys=rows.flat();
      assert.equal(keys.length,family===60?61:68);
      assert.equal(new Set(keys).size,keys.length);
      if(family===60) {
        assert.deepEqual(rows[4],['ControlLeft','MetaLeft','AltLeft','Space','AltRight','ContextMenu','ControlRight','Fn']);
        assert.ok(!keys.includes('MetaRight'));
      } else {
        assert.deepEqual(rows.slice(0,4).map(row=>row.at(-1)),['Insert','Delete','PageUp','PageDown']);
        assert.ok(!keys.includes('End'));
        assert.deepEqual(rows[4].slice(-3),['ArrowLeft','ArrowDown','ArrowRight']);
      }
      const markup=run('universalPanel({name:'+JSON.stringify(name)+',layout:'+(family===60?'"60"':'"65"')+'})');
      assert.equal((markup.match(/data-ut-key=/g)||[]).length,keys.length);
      assert.match(markup,/Model test layout/);
    }
    assert.equal(run("AulaLayouts.get('Not AULA WIN68 HE')"),null);
    // Ultra is a real catalogue model, but its exact physical map has not
    // been independently checked. It retains the approximate tester layout.
    assert.equal(run("AulaLayouts.get('AULA WIN68 HE Ultra')"),null);
  });
  test(folder+': explicit layout choices and connected maps take precedence',()=>{
    const {run}=load(folder);
    run("const testModel={name:'AULA WIN68 HE',layout:'65'}; saveDigitalLayout(testModel,'full');");
    assert.equal(run('digitalLayout(testModel).id'),'full');
    const alternate=run('universalPanel(testModel)');
    assert.equal((alternate.match(/data-ut-key=/g)||[]).length,104);
    const connected=run("universalPanel(testModel,{rows:[['KeyA','KeyB']]})");
    assert.equal((connected.match(/data-ut-key=/g)||[]).length,2);
    assert.match(connected,/Model key map/);
  });
}
