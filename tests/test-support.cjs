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
  assert.match(support.deliveryMessage({delivery:'queued'}),/status is unavailable/);
  assert.match(support.deliveryMessage({delivery:'failed'}),/could not be confirmed/);
});
test('receipts separate saved messages, pending forwarding and provider acceptance',()=>{
  const id='ab'.repeat(16);
  for(const deliveryState of ['pending','accepted','failed','unconfigured','unknown'])
    assert.equal(support.checkReceipt({ticket:id,delivery:'queued',deliveryState,duplicate:false},id).deliveryState,deliveryState);
  assert.throws(()=>support.checkReceipt({ticket:id,delivery:'queued',deliveryState:'delivered',duplicate:false},id));
  assert.match(support.deliveryMessage({delivery:'queued',deliveryState:'pending'}),/Saved.*pending/);
  assert.match(support.deliveryMessage({delivery:'emailed',deliveryState:'accepted'}),/provider accepted/);
  assert.doesNotMatch(support.deliveryMessage({delivery:'emailed',deliveryState:'accepted'}),/delivered|Sent to.*email/);
  assert.match(support.deliveryMessage({delivery:'queued',deliveryState:'unconfigured'}),/not configured/);
  assert.equal(support.deliveryState({delivery:'queued'}),'unknown');
});

test('queued webhooks retain the legacy receipt contract without claiming email delivery',()=>{
  const id='ab'.repeat(16),receipt={ticket:id,delivery:'queued',deliveryState:'unknown',notificationState:'forwarded',duplicate:true};
  assert.equal(support.checkReceipt(receipt,id),receipt);
  assert.equal(support.deliveryState(receipt),'unknown');
  assert.equal(support.deliveryMessage(receipt),'Saved to the support inbox. Email notification queued. Delivery is not confirmed.');
  assert.doesNotMatch(support.deliveryMessage(receipt),/provider accepted|Email sent|Email delivered/);
  for(const change of [{notificationState:'delivered'},{delivery:'emailed'},{deliveryState:'accepted'}])
    assert.throws(()=>support.checkReceipt({...receipt,...change},id));
});
function trackerSetup(){
  let now=1000,id=0;const timers=new Map();
  const scope=vm.createContext({crypto:require('node:crypto').webcrypto,Uint8Array,paths:{},Date:class extends Date{static now(){return now;}},
    setTimeout:(fn,ms)=>{timers.set(++id,{fn,at:now+ms});return id;},clearTimeout:id=>timers.delete(id)});
  vm.runInContext(source,scope);const api=vm.runInContext('support',scope);
  return {api,timers,get now(){return now;},elapse(ms){now+=ms;},async next(){const [key,timer]=[...timers].sort((a,b)=>a[1].at-b[1].at)[0]||[];if(!timer)return;timers.delete(key);now=Math.max(now,timer.at);await timer.fn();}};
}
const serverReceipt=(ticket,state='pending')=>({ticket,delivery:state==='accepted'?'emailed':state==='failed'?'failed':'queued',deliveryState:state,duplicate:true});
test('saved receipt returns immediately while checks reuse the exact packet and stop on acceptance',async()=>{
  const t=trackerSetup(),body={requestId:'ab'.repeat(16),message:'Original private message'},calls=[],updates=[];
  const poller=t.api.createReceiptTracker({check:async(value,timeout)=>{calls.push([value,timeout]);return serverReceipt(body.requestId,calls.length===1?'pending':'accepted');},update:(value,active)=>updates.push([value.deliveryState,active])});
  poller.start(body,serverReceipt(body.requestId));assert.deepEqual(updates,[['pending',true]]);assert.equal(calls.length,0);
  await t.next();await t.next();assert.equal(calls.length,2);assert.equal(calls[0][0],body);assert.equal(calls[1][0],body);assert.equal(calls[0][1],8000);
  assert.deepEqual(updates.at(-1),['accepted',false]);assert.equal(t.timers.size,0);
});

test('checking stops when the webhook is queued without waiting for an email-delivery claim',async()=>{
  const t=trackerSetup(),ticket='ab'.repeat(16),updates=[];let calls=0;
  const queued={ticket,delivery:'queued',deliveryState:'unknown',notificationState:'forwarded',duplicate:true};
  const poller=t.api.createReceiptTracker({check:async()=>{calls++;return queued;},update:(value,active)=>updates.push([value.notificationState,active])});
  poller.start({requestId:ticket},serverReceipt(ticket));await t.next();
  assert.equal(calls,1);assert.deepEqual(updates.at(-1),['forwarded',false]);assert.equal(t.timers.size,0);
});
test('background check failures retain the saved receipt and stop within the time budget',async()=>{
  const t=trackerSetup(),ticket='ab'.repeat(16),updates=[],timeouts=[];
  const poller=t.api.createReceiptTracker({check:async(_,timeout)=>{timeouts.push(timeout);t.elapse(timeout);throw Error('Network unavailable');},update:(value,active)=>updates.push([value.ticket,value.deliveryState,active])});
  poller.start({requestId:ticket},serverReceipt(ticket));while(t.timers.size)await t.next();
  assert.ok(t.now<=36000);assert.ok(timeouts.every(value=>value>0&&value<=8000));assert.deepEqual(updates.at(-1),[ticket,'pending',false]);
});
test('new message cancels stale status responses without losing the new receipt',async()=>{
  const t=trackerSetup(),oldId='ab'.repeat(16),newId='cd'.repeat(16),updates=[];let finish;
  const poller=t.api.createReceiptTracker({check:async()=>new Promise(resolve=>finish=resolve),update:(value,active)=>updates.push([value.ticket,value.deliveryState,active])});
  poller.start({requestId:oldId},serverReceipt(oldId));const pending=t.next();
  for(let i=0;i<5;i++)await Promise.resolve();assert.ok(finish);
  poller.start({requestId:newId},serverReceipt(newId,'unconfigured'));finish(serverReceipt(oldId,'accepted'));await pending;
  assert.deepEqual(updates.at(-1),[newId,'unconfigured',false]);assert.equal(t.timers.size,0);
});
test('a mismatched check response cannot replace a saved receipt or report email acceptance',async()=>{
  const t=trackerSetup(),id='ab'.repeat(16),updates=[];
  const poller=t.api.createReceiptTracker({check:async()=>serverReceipt('cd'.repeat(16),'accepted'),update:(value,active)=>updates.push([value.ticket,value.deliveryState,active]),delays:[1]});
  poller.start({requestId:id},serverReceipt(id));await t.next();assert.deepEqual(updates.at(-1),[id,'pending',false]);
});
test('terminal and legacy receipts do not repeatedly submit messages',()=>{
  const t=trackerSetup(),ticket='ab'.repeat(16),states=[];
  const poller=t.api.createReceiptTracker({check:async()=>{throw Error('Must not call');},update:(value,active)=>states.push(active)});
  for(const state of ['accepted','failed','unconfigured','unknown'])poller.start({requestId:ticket},serverReceipt(ticket,state));
  poller.start({requestId:ticket},{ticket,delivery:'queued',duplicate:true});
  assert.deepEqual(states,[false,false,false,false,false]);assert.equal(t.timers.size,0);
});
