const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const source=readFileSync(join(__dirname,'../app/support.js'),'utf8');
const scope=vm.createContext({crypto:require('node:crypto').webcrypto,Uint8Array,paths:{}});
vm.runInContext(source,scope);
const support=vm.runInContext('support',scope);
const draft=()=>({category:'bug',subject:'Cannot save a macro',message:'After assigning a macro, verification fails.',replyEmail:'',includeDiagnostics:false});

test('support accepts guest requests and limits public input',()=>{
  assert.equal(support.validate(draft()).replyEmail,'');
  for(const value of [{category:'admin'},{subject:'bad'},{subject:'a'.repeat(121)},{message:'short'},{message:'a'.repeat(5001)},{replyEmail:'x@example.com\r\nBcc:other@example.com'},{replyEmail:'wrong'},{replyEmail:3}])
    assert.throws(()=>support.validate({...draft(),...value}));
  assert.equal(support.validate({...draft(),replyEmail:' reply@example.com '}).replyEmail,'reply@example.com');
});
test('diagnostics are opt in and allow only bounded device details',()=>{
  const privateData={appVersion:'6.6.0',platform:'Windows desktop',keyboard:'Keyboard',firmware:'V504',token:'secret',profile:'private',macros:['private']};
  const off=support.packet(draft(),privateData,null);
  assert.equal(off.diagnostics,null);
  assert.doesNotMatch(JSON.stringify(off),/secret|private/);
  const on=support.packet({...draft(),includeDiagnostics:true},privateData,null);
  assert.deepEqual(Object.keys(on.diagnostics),['appVersion','platform','keyboard','firmware']);
  assert.equal(support.cleanDiagnostics({keyboard:'A'.repeat(500),firmware:'V504\nnew'}).keyboard.length,100);
  assert.equal(support.cleanDiagnostics({firmware:'V504\nnew'}).firmware,'V504 new');
});
test('an unchanged retry keeps the exact ticket and diagnostic snapshot',()=>{
  const value={...draft(),includeDiagnostics:true};
  const first=support.packet(value,{keyboard:'A'},null);
  assert.match(first.requestId,/^[a-f0-9]{32}$/);
  assert.equal(support.packet(value,{keyboard:'B'},first),first);
  assert.notEqual(support.packet({...value,message:'Here is different information.'},{keyboard:'B'},first).requestId,first.requestId);
  const without=support.packet({...value,includeDiagnostics:false},{},first);
  assert.notEqual(without.requestId,first.requestId);
  assert.equal(without.diagnostics,null);
});
test('only a matching, explicit server receipt reports success',()=>{
  const id='ab'.repeat(16);
  for (const delivery of ['emailed','queued','failed']) assert.equal(support.checkReceipt({ticket:id,delivery,duplicate:false},id).delivery,delivery);
  for (const value of [{ticket:'cd'.repeat(16),delivery:'emailed',duplicate:false},{ticket:id,delivery:'ok',duplicate:false},{ticket:id,delivery:'emailed'}])
    assert.throws(()=>support.checkReceipt(value,id));
  assert.match(support.deliveryMessage({delivery:'queued'}),/Email delivery is not available/);
  assert.match(support.deliveryMessage({delivery:'failed'}),/could not be confirmed/);
});
