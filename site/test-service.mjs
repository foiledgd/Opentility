// Run with node --test test-service.mjs. Uses the actual migrations and an in-memory DB.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync,readdirSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serve, accountAction } from './lib/presets.mjs';
const text=new TextEncoder();
const sql=new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys = ON');
for (const f of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort()) sql.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(q){
  const p=sql.prepare(q);let args=[];
  return {bind(...a){args=a;return this},first(){return p.get(...args)},all(){return {results:p.all(...args)}},run(){return {meta:p.run(...args)}},exec(){return p.columns().length?this.all():this.run()}};
},batch:arr=>arr.map(p=>p.exec())};
const key=()=>crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
const hex=buf=>Buffer.from(buf).toString('hex');
const sign=async(k,data)=>{
 const message=JSON.stringify({nonce:hex(crypto.getRandomValues(new Uint8Array(16))),time:Date.now(),...data});
 return {key:hex(await crypto.subtle.exportKey('raw',k.publicKey)),message,signature:hex(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},k.privateKey,text.encode(message)))};
};
const base='https://example.test/api/presets';
const get=async()=> (await serve(new Request(base),db)).json();
const send=async(body,expected)=>{
 const r=await serve(new Request(base,{method:'POST',body:JSON.stringify(body),headers:{Origin:'http://127.0.0.1:56868'}}),db);
 assert.equal(r.headers.get('access-control-allow-origin'),'*');
 const d=await r.json();assert.equal(r.status,expected,JSON.stringify(d));return d;
};
const write=async(k,data,expected=200)=>send(await sign(k,data),expected);
test('Anonymous publications, limits and authorizations',async()=>{
 const a=await key(),b=await key();
 const payload={v:1,kind:'lighting',name:'Aurora',description:'Warm',patch:{keys:{},light:{effect:1,speed:2,bright:3,option:0,rainbow:false,rgb:[1,2,3]}}};
 const data={action:'publish',payload};
 const signed=await sign(a,data);
 await send({...signed,message:signed.message.replace('Warm','Cold')},403);
 await write(a,{...data,time:0},400);
 await write(a,{...data,payload:{...payload,serial:'secret'}},422);
 assert.deepEqual((await get()).items,[]);
 const {item}=await send(signed,201);
 assert.match(item.author,/^Guest-[0-9A-F]{8}$/);
 assert.deepEqual((await get()).items,[item]);
 await send(signed,409);await write(b,data,409);
 const number=item.number;
 await write(b,{action:'remove',number},403);
 for(const action of ['like','like','unlike','like']){
   const res=await write(b,{action,number});
   assert.equal(res.stars,action==='like'?1:0);
 }
 await write(a,{action:'like',number},403);
 for(let i=0;i<3;i++)await write(await key(),{action:'report',number});
 assert.equal((await get()).items.length,0);
 await write(a,{action:'remove',number});
 assert.equal(sql.prepare('select count(*) as c from reactions').get().c,0);
 for(let i=1;i<=8;i++){
  await write(a,{action:'publish',payload:{v:1,kind:'keyboard',name:'Key '+i,description:'',patch:{keys:{14:{act:35}}}}},i===8?429:201);
 }
 assert.equal((await get()).items.length,7);
 assert.equal((await serve(new Request(base),null)).status,503);
});

test('Account authors, public handles and guest identities stay separate', async () => {
 const a='member:'+'a'.repeat(64), b='member:'+'b'.repeat(64);
 for(const [owner,handle] of [[a,'Magnet_46'],[b,'Coral']])
  sql.prepare('INSERT INTO members(owner,handle,folded,created) VALUES(?,?,?,?)')
    .run(owner,handle,handle.toLowerCase(),Date.now());
 const payload={v:1,kind:'keyboard',name:'Quick silver',description:'',patch:{keys:{14:{act:75}}}};
 const post=(owner,fields={payload})=>accountAction(db,owner,'publish',fields);
 assert.equal((await post('member:'+'f'.repeat(64))).status,403);
 assert.equal((await post(a.slice(7))).status,403);
 assert.equal((await post(a,{owner:b,payload})).status,400);
 assert.equal((await post(a,{payload:{...payload,handle:'@Coral'}})).status,422);
 const guest=await key();
 await write(guest,{action:'publish',payload,owner:a},400);
 const posted=await post(a);
 assert.equal(posted.status,201);
 const {item}=await posted.json();
 assert.equal(item.handle,'@Magnet_46');
 assert.match(item.author,/^Guest-[0-9A-F]{8}$/);
 assert.doesNotMatch(JSON.stringify(item),/member:|workspace|folded|email/);
 assert.deepEqual((await get()).items.find(x=>x.number===item.number),item);
 const number=item.number;
 assert.equal((await accountAction(db,a,'like',{number})).status,403);
 assert.equal((await accountAction(db,b,'like',{number})).status,200);
 assert.equal((await get()).items.find(x=>x.number===number).stars,1);
 assert.equal((await accountAction(db,b,'remove',{number})).status,403);
 await write(guest,{action:'remove',number},403);
 assert.equal((await accountAction(db,a,'remove',{number})).status,200);
 assert.ok(!(await get()).items.some(x=>x.number===number));
});
