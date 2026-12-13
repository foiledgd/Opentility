import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {after} from 'vinext/shims/server';
import {runWithExecutionContext} from 'vinext/shims/request-context';
import {createRequestContext,runWithRequestContext} from 'vinext/shims/unified-request-context';
import {Miniflare,Log,LogLevel} from 'miniflare';
import {serveSupport} from '../lib/support.mjs';

const origin='https://opentility.kamiliscool.com';
const migrations=readdirSync(new URL('../drizzle/',import.meta.url)).filter(x=>x.endsWith('.sql')).sort()
  .map(x=>readFileSync(new URL('../drizzle/'+x,import.meta.url),'utf8')).join('\n');
const body=()=>({requestId:randomBytes(16).toString('hex'),category:'bug',subject:'Controlled dispatch fixture',
  message:'This fixture never sends email to an actual provider.',replyEmail:'',diagnostics:{appVersion:'7.1.0'}});
const request=value=>new Request(origin+'/api/support',{method:'POST',headers:{Origin:origin,
  'Content-Type':'application/json','X-Opentility':'1','CF-Connecting-IP':'192.0.2.10'},body:JSON.stringify(value)});
function fixture(t) {
  const sql=new DatabaseSync(':memory:');sql.exec(migrations);t.after(()=>sql.close());
  let reject=()=>false;
  const db={prepare(query){
    if(reject(query))throw Error('controlled database failure');
    const statement=sql.prepare(query);let values=[];
    return {bind(...args){values=args;return this},first(){return statement.get(...values)??null},
      run(){return {meta:statement.run(...values)}}};
  }};
  return {sql,db,reject:fn=>{reject=fn}};
}
function background(notify) {
  const tasks=[];
  return {tasks,options:{emailEnabled:true,notify,waitUntil:task=>tasks.push(task)},
    drain:()=>Promise.all(tasks)};
}

test('durable receipt returns before a slow provider settles and duplicates only poll',async t=>{
  const {db,sql}=fixture(t),value=body();let finish,sends=0;
  const slow=new Promise(resolve=>finish=resolve);
  const jobs=background(async()=>{sends++;await slow;return {delivery:'emailed'}});
  const response=await serveSupport(request(value),db,jobs.options);
  assert.equal(response.status,201);
  assert.deepEqual(await response.json(),{ticket:value.requestId,delivery:'queued',deliveryState:'pending',duplicate:false});
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM support_tickets').get().n,1);
  assert.equal(sends,1);
  const hits=sql.prepare('SELECT SUM(hits) AS n FROM account_limits').get().n;
  const pending=await serveSupport(request(value),db,jobs.options);
  assert.equal((await pending.json()).deliveryState,'pending');
  assert.equal(sql.prepare('SELECT SUM(hits) AS n FROM account_limits').get().n,hits);
  assert.equal(sends,1);
  finish();await jobs.drain();
  const accepted=await serveSupport(request(value),db,jobs.options);
  assert.deepEqual(await accepted.json(),{ticket:value.requestId,delivery:'emailed',deliveryState:'accepted',duplicate:true});
  assert.equal(sends,1);
});

test('concurrent duplicate requests share one durable claim and one notification',async t=>{
  const {db,sql}=fixture(t),value=body();let sends=0;
  const jobs=background(async()=>{sends++;return {delivery:'emailed'}});
  const responses=await Promise.all(Array.from({length:3},()=>serveSupport(request(value),db,jobs.options)));
  await jobs.drain();
  assert.deepEqual(responses.map(x=>x.status).sort(),[200,200,201]);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM support_tickets').get().n,1);
  assert.equal(sends,1);
});

test('webhook acceptance is queued for legacy clients and never sends the ticket twice',async t=>{
  const {db,sql}=fixture(t),value=body();let sends=0;
  const jobs=background(async()=>{sends++;return {delivery:'queued',deliveryState:'forwarded'}});
  const response=await serveSupport(request(value),db,jobs.options);
  assert.equal(response.status,201);
  assert.equal((await response.json()).deliveryState,'pending');
  await jobs.drain();
  assert.equal(sql.prepare('SELECT delivery FROM support_tickets WHERE id=?').get(value.requestId).delivery,'forwarded');
  const replies=await Promise.all(Array.from({length:3},()=>serveSupport(request(value),db,jobs.options)));
  for(const reply of replies){
    assert.equal(reply.status,200);
    assert.deepEqual(await reply.json(),{ticket:value.requestId,delivery:'queued',deliveryState:'unknown',notificationState:'forwarded',duplicate:true});
  }
  await jobs.drain();assert.equal(sends,1);
});

test('only the explicit queued webhook result adds forwarded receipt detail',async t=>{
  const {db,sql}=fixture(t),value=body();
  await serveSupport(request(value),db);
  for(const result of [{delivery:'forwarded'},{delivery:'queued'},{delivery:'unknown',deliveryState:'forwarded'}]){
    sql.prepare("UPDATE support_tickets SET delivery='pending' WHERE id=?").run(value.requestId);
    const jobs=background(async()=>result);
    await serveSupport(request(value),db,jobs.options);await jobs.drain();
    const receipt=await (await serveSupport(request(value),db)).json();
    assert.equal(receipt.notificationState,undefined);
    assert.notEqual(sql.prepare('SELECT delivery FROM support_tickets WHERE id=?').get(value.requestId).delivery,'forwarded');
  }
});

test('an unchanged retry recovers only a pending ticket after missed scheduling',async t=>{
  const {db,sql}=fixture(t),value=body();let sends=0;
  const jobs=background(async()=>{sends++;return {delivery:'emailed'}});
  const first=await serveSupport(request(value),db,{emailEnabled:true});
  assert.equal((await first.json()).deliveryState,'pending');
  assert.equal(sql.prepare('SELECT delivery FROM support_tickets').get().delivery,'pending');
  const before=sql.prepare('SELECT SUM(hits) AS n FROM account_limits').get().n;
  const polls=await Promise.all([serveSupport(request(value),db,jobs.options),serveSupport(request(value),db,jobs.options)]);
  assert.ok(polls.every(x=>x.status===200));await jobs.drain();
  assert.equal(sends,1);
  assert.equal(sql.prepare('SELECT SUM(hits) AS n FROM account_limits').get().n,before);
});

test('old queued, forwarded, failed, unknown and accepted tickets are never replayed',async t=>{
  const {db,sql}=fixture(t),value=body();let sends=0;
  const jobs=background(async()=>{sends++;return {delivery:'emailed'}});
  await serveSupport(request(value),db);
  for(const [delivery,state,legacy]of [['queued','unconfigured','queued'],['forwarded','unknown','queued'],['failed','failed','failed'],['unknown','unknown','failed'],['emailed','accepted','emailed']]){
    sql.prepare('UPDATE support_tickets SET delivery=? WHERE id=?').run(delivery,value.requestId);
    const result=await (await serveSupport(request(value),db,jobs.options)).json();
    assert.equal(result.deliveryState,state);assert.equal(result.delivery,legacy);assert.equal(result.duplicate,true);
  }
  await jobs.drain();assert.equal(sends,0);
});

test('stale sending is unknown without resending, even when the status write fails',async t=>{
  const {db,sql,reject}=fixture(t),value=body();let sends=0;
  const jobs=background(async()=>{sends++;return {delivery:'emailed'}});
  await serveSupport(request(value),db);
  for(const failWrite of [false,true]){
    sql.prepare("UPDATE support_tickets SET delivery='sending',updated=? WHERE id=?").run(Date.now()-61000,value.requestId);
    reject(query=>failWrite&&query.startsWith('UPDATE support_tickets'));
    const result=await serveSupport(request(value),db,jobs.options);
    assert.equal(result.status,200);assert.equal((await result.json()).deliveryState,'unknown');
  }
  await jobs.drain();assert.equal(sends,0);
});

test('a status-write failure after provider acceptance cannot turn the saved receipt into 503',async t=>{
  const {db,sql,reject}=fixture(t),value=body();let sends=0;
  t.mock.method(console,'error',()=>{});
  reject(query=>query.startsWith('UPDATE support_tickets SET delivery=?'));
  const jobs=background(async()=>{sends++;return {delivery:'emailed'}});
  const response=await serveSupport(request(value),db,jobs.options);
  assert.equal(response.status,201);await jobs.drain();
  assert.equal(sql.prepare('SELECT delivery FROM support_tickets').get().delivery,'sending');
  sql.prepare('UPDATE support_tickets SET updated=?').run(Date.now()-61000);
  const poll=await serveSupport(request(value),db,jobs.options);
  assert.equal(poll.status,200);assert.equal((await poll.json()).deliveryState,'unknown');
  assert.equal(sends,1);
});

test('a missing background context preserves pending without starting an untracked email',async t=>{
  const {db,sql}=fixture(t),value=body();let sends=0;
  t.mock.method(console,'error',()=>{});
  const jobs=background(async()=>{sends++;return {delivery:'emailed'}});
  const response=await serveSupport(request(value),db,{...jobs.options,waitUntil(){throw Error('no context')}});
  assert.equal(response.status,201);await Promise.resolve();
  assert.equal(sql.prepare('SELECT delivery FROM support_tickets').get().delivery,'pending');assert.equal(sends,0);
  await serveSupport(request(value),db,jobs.options);await jobs.drain();assert.equal(sends,1);
});

test('failure before durable insertion returns an error and never calls the mail adapter',async t=>{
  const {db,reject}=fixture(t);let sends=0;
  reject(query=>query.startsWith('INSERT OR IGNORE INTO support_tickets'));
  const jobs=background(async()=>{sends++;return {delivery:'emailed'}});
  assert.equal((await serveSupport(request(body()),db,jobs.options)).status,503);
  await jobs.drain();assert.equal(sends,0);
});

test('thrown and invalid provider receipts are unknown, explicit failure remains failed',async t=>{
  const {db}=fixture(t);
  for(const [notify,state]of [[async()=>{throw Error('uncertain')},'unknown'],[async()=>({delivery:'unexpected'}),'unknown'],[async()=>({delivery:'failed'}),'failed']]){
    const value=body(),jobs=background(notify);
    assert.equal((await serveSupport(request(value),db,jobs.options)).status,201);await jobs.drain();
    const result=await (await serveSupport(request(value),db,jobs.options)).json();
    assert.equal(result.deliveryState,state);assert.equal(result.delivery,'failed');
  }
});

test('the deployed Vinext after shim registers support jobs in Worker and local request scopes',async t=>{
  const route=readFileSync(new URL('../app/api/support/route.ts',import.meta.url),'utf8');
  assert.match(route,/import\s*\{after\}\s*from\s*'next\/server'/);assert.match(route,/waitUntil:after/);
  const {db}=fixture(t);
  for(const unified of [false,true]){
    const value=body(),tasks=[];let finish,sends=0;
    const slow=new Promise(resolve=>finish=resolve),ctx={waitUntil:task=>tasks.push(task)};
    const serve=()=>serveSupport(request(value),db,{emailEnabled:true,waitUntil:after,notify:async()=>{sends++;await slow;return {delivery:'emailed'}}});
    const result=await (unified?runWithRequestContext(createRequestContext({executionContext:ctx}),serve):runWithExecutionContext(ctx,serve));
    assert.equal(result.status,201);assert.equal((await result.json()).deliveryState,'pending');
    assert.equal(tasks.length,1);assert.equal(sends,1);finish();await Promise.all(tasks);
    assert.equal((await (await serveSupport(request(value),db)).json()).deliveryState,'accepted');
  }
});

test('Workerd returns a durable receipt while its notification continues under waitUntil',async()=>{
  let finish,started;const pending=new Promise(resolve=>finish=resolve),entered=new Promise(resolve=>started=resolve);let sends=0;
  const source=readFileSync(new URL('../lib/support.mjs',import.meta.url),'utf8');
  const worker=new Miniflare({modules:true,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],
    log:new Log(LogLevel.NONE),d1Databases:{DB:'support-dispatch-test'},
    script:source+`\nexport default {fetch(request,env,ctx){return serveSupport(request,env.DB,{emailEnabled:true,waitUntil:task=>ctx.waitUntil(task),notify:async()=>{await fetch('https://mail-fixture.invalid/accept',{method:'POST'});return {delivery:'emailed'}}});}};`,
    outboundService:async()=>{sends++;started();await pending;return Response.json({accepted:true})},
  });
  try {
    const db=await worker.getD1Database('DB');
    await db.exec('CREATE TABLE account_limits(id TEXT PRIMARY KEY,hits INTEGER NOT NULL,until INTEGER NOT NULL); CREATE TABLE support_tickets(id TEXT PRIMARY KEY,fingerprint TEXT NOT NULL,category TEXT NOT NULL,subject TEXT NOT NULL,message TEXT NOT NULL,reply_email TEXT NOT NULL,diagnostics TEXT,created INTEGER NOT NULL,updated INTEGER NOT NULL,status TEXT NOT NULL,delivery TEXT NOT NULL);');
    const value=body();
    const send=()=>worker.dispatchFetch(origin+'/api/support',{method:'POST',headers:Object.fromEntries(request(value).headers),body:JSON.stringify(value)});
    const response=await send();
    assert.equal(response.status,201);assert.equal((await response.json()).deliveryState,'pending');
    await entered;assert.equal(sends,1);
    assert.equal((await db.prepare('SELECT delivery FROM support_tickets WHERE id=?').bind(value.requestId).first()).delivery,'sending');
    const poll=await send();assert.equal((await poll.json()).deliveryState,'pending');assert.equal(sends,1);
    finish();
    // Await the durable result without assuming a particular isolate schedule.
    let state='pending';
    for(let i=0;i<50&&state==='pending';i++){
      state=(await (await send()).json()).deliveryState;
      if(state==='pending')await new Promise(resolve=>setTimeout(resolve,10));
    }
    assert.equal(state,'accepted');assert.equal(sends,1);
  }finally{finish();await worker.dispose();}
});
