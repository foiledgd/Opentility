// Verify backup target preparation without USB or a browser.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const clone=value=>JSON.parse(JSON.stringify(value));
function restoreTarget(currentSide,oldSide,includeOld=true) {
  const base={slot:1,rate:1000,light:{effect:1},sideLight:currentSide};
  const old={slot:1,rate:1000,light:{effect:1}};
  if(includeOld)old.sideLight=oldSide;
  let target,confirmation;
  const context={
    base,history:[{time:0,id:3650,snapshot:old}],dev:{},busy:false,
    window:{addEventListener(){}},document:{addEventListener(){}},
    DIST:[],ids:[],matches:()=>true,clone,eq:(a,b)=>JSON.stringify(a)===JSON.stringify(b),
    changes:value=>{target=value;return [];},esc:String,toast(){},
    modal:(...args)=>{confirmation=args;},
  };
  runInNewContext(readFileSync(join(__dirname,'../web/sync.js'),'utf8')+'\nbackupRestore(0);',context);
  return {target,confirmation,old,base};
}
const side=(bright,raw)=>({effect:4,speed:2,bright,option:0,rainbow:false,rgb:[255,128,0],raw});
test('backup restoration includes exact side LED bytes independently of main lighting',()=>{
  const current=side(3,[4,2,3,7,255,128,0]);
  const prior=side(1,[4,2,1,1,88,99,11]);
  const f=restoreTarget(current,prior);
  assert.deepEqual(f.target.sideLight,prior);
  assert.notEqual(f.target.sideLight,prior);assert.notEqual(f.target.sideLight.raw,prior.raw);
  assert.deepEqual(f.target.light,{effect:1});assert.equal(f.confirmation[0],'Restore keyboard backup');
  f.target.sideLight.raw[0]=99;assert.equal(prior.raw[0],4);assert.deepEqual(f.base.sideLight,current);
});
test('legacy backups keep the current side LED setting',()=>{
  const current=side(3,[4,2,3,7,255,128,0]);
  for(const includeOld of [false,true]) {
    const f=restoreTarget(current,null,includeOld);
    assert.deepEqual(f.target.sideLight,current);assert.equal(f.confirmation,undefined);
  }
});
test('restoring a backup cannot enable an unverified side LED capability',()=>{
  const f=restoreTarget(null,side(1,[4,2,1,1,88,99,11]));
  assert.equal(f.target.sideLight,null);assert.equal(f.confirmation,undefined);
});
