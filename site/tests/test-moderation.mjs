import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {serveAccount} from '../lib/accounts.mjs';
import {serve as servePresets} from '../lib/presets.mjs';
import {managerAction} from '../lib/moderation.mjs';
import {serveSupport} from '../lib/support.mjs';
const origin='https://opentility.kamiliscool.com';
const manager='member:'+'a'.repeat(64),member='member:'+'b'.repeat(64),guest='c'.repeat(64);
const payload={v:1,kind:'lighting',name:'Mint',description:'A lighting preset',patch:{keys:{},light:{effect:1,speed:2,bright:3,option:0,rainbow:false,rgb:[15,240,180]}}};
function fixture(t){
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());sql.exec('PRAGMA foreign_keys=ON');
 const folder=new URL('../drizzle/',import.meta.url);for(const file of readdirSync(folder).filter(x=>x.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(file,folder),'utf8'));
 const db={prepare(q){const s=sql.prepare(q);let a=[];return{bind(...v){a=v;return this},first(k){const row=s.get(...a);return k?row?.[k]??null:row??null},all(){return{results:s.all(...a)}},run(){return{meta:s.run(...a)}},exec(){return s.columns().length?this.all():this.run()}}},batch(q){sql.exec('BEGIN');try{const values=q.map(s=>s.exec());sql.exec('COMMIT');return values}catch(e){sql.exec('ROLLBACK');throw e}}};
 const now=Date.now();
 for(const [owner,handle]of [[manager,'FoiledGD'],[member,'PlayerOne']])sql.prepare('INSERT INTO members(owner,handle,folded,created,workspace)VALUES(?,?,?,?,?)').run(owner,handle,handle.toLowerCase(),now,JSON.stringify({private:'PRIVATE_BACKUP_CANARY'}));
 for(const [id,owner]of [[1,member],[2,guest],[3,manager]])sql.prepare('INSERT INTO presets(id,owner,fingerprint,payload,created)VALUES(?,?,?,?,?)').run(id,owner,'fp'+id,JSON.stringify({...payload,name:payload.name+id}),now);
 const list=async()=>{const response=await servePresets(new Request(origin+'/api/presets'),db);assert.equal(response.status,200);return response.json()};
 const action=(name,fields,actor=manager,configured=manager)=>managerAction(db,actor,configured,name,fields);
 return {db,sql,list,action};
}
async function signing(){
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);const key=Buffer.from(await crypto.subtle.exportKey('raw',keys.publicKey)).toString('hex');
 return {key,async packet(body){const message=JSON.stringify({scope:'opentility-account-v1',time:Date.now(),nonce:randomBytes(16).toString('hex'),body});return{message,key,signature:Buffer.from(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,new TextEncoder().encode(message))).toString('hex')}}};
}
async function account(db,keys,body,configured=manager){const wire=await keys.packet(body);return serveAccount(new Request(origin+'/api/account',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Opentility':'1'},body:JSON.stringify(wire)}),db,{managerOwner:configured});}

test('manager privileges require the configured immutable owner and a verified signed account',async t=>{
 const {db,sql}=fixture(t);const admin=await signing(),ordinary=await signing();
 for(const[owner,signer]of [[manager,admin],[member,ordinary]])sql.prepare('INSERT INTO vaults(owner,login,key,salt,verifier,box)VALUES(?,?,?,?,?,?)').run(owner,randomBytes(32).toString('hex'),signer.key,'salt','verifier','encrypted');
 let response=await account(db,admin,{op:'status'});assert.equal((await response.json()).role,'manager');
 response=await account(db,ordinary,{op:'status',managerOwner:member,role:'manager'});assert.equal((await response.json()).role,'member');
 response=await account(db,ordinary,{op:'manager',handle:'@PlayerOne',action:'members',fields:{}});assert.equal(response.status,403);
 response=await account(db,admin,{op:'manager',handle:'@FoiledGD',action:'members',fields:{}},'');assert.equal(response.status,403);
 response=await account(db,admin,{op:'manager',handle:'@FoiledGD',action:'members',fields:{}});assert.equal(response.status,200);assert.doesNotMatch(await response.text(),/PRIVATE_BACKUP_CANARY|verifier|workspace|salt|encrypted/);
 // Renaming the configured account does not remove its role; a replacement name does not grant it.
 sql.prepare("UPDATE members SET handle='Renamed',folded='renamed' WHERE owner=?").run(manager);
 response=await account(db,admin,{op:'status'});assert.equal((await response.json()).role,'manager');
});

test('preset removal is reversible and does not delete private profiles or public payloads',async t=>{
 const {sql,list,action}=fixture(t);assert.equal((await list()).items.length,3);
 await action('remove',{number:1,reason:'Spam content'});assert.deepEqual((await list()).items.map(p=>p.number),[3,2]);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM presets').get().n,3);
 const removed=await action('posts',{filter:'removed'});assert.equal(removed.items.length,1);assert.equal(removed.items[0].removed,true);
 await action('restore',{number:1,reason:'Reviewed and restored'});assert.equal((await list()).items.length,3);
 assert.match(sql.prepare('SELECT workspace FROM members WHERE owner=?').get(member).workspace,/PRIVATE_BACKUP_CANARY/);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM moderation_audit').get().n,2);
 await assert.rejects(action('remove',{number:1,reason:'No',role:'manager'}),{code:'invalid'});
 await assert.rejects(action('remove',{number:1,reason:'Untrusted request'},member),{code:'forbidden'});
});

test('community bans hide account and guest posts and prevent every community write',async t=>{
 const {sql,db,list,action}=fixture(t);
 const memberSigner=await signing();sql.prepare('INSERT INTO vaults(owner,login,key,salt,verifier,box)VALUES(?,?,?,?,?,?)').run(member,randomBytes(32).toString('hex'),memberSigner.key,'salt','verifier','box');
 await action('ban',{target:member,reason:'Repeated abuse'});await action('ban',{target:guest,reason:'Spam posts'});
 assert.deepEqual((await list()).items.map(p=>p.number),[3]);
 for(const name of ['publish','remove','like','unlike','report']){
  const fields=name==='publish'?{payload}:{number:3};
  const response=await account(db,memberSigner,{op:'community',handle:'@PlayerOne',action:name,fields});assert.equal(response.status,403);assert.equal((await response.json()).error,'banned');
 }
 let response=await account(db,memberSigner,{op:'status'});const state=await response.json();assert.equal(state.authenticated,true);assert.equal(state.communityBanned,true);
 await assert.rejects(action('ban',{target:manager,reason:'Cannot ban manager'}),{code:'protected'});
 await action('unban',{target:member,reason:'Appeal accepted'});assert.equal((await list()).items.length,2);
 const banned=await action('members',{filter:'banned'});assert.equal(banned.items.length,1);assert.equal(banned.items[0].target,guest);
});

test('hidden or banned posts cannot receive reactions from another account',async t=>{
 const {sql,db,action}=fixture(t);const signer=await signing();sql.prepare('INSERT INTO vaults(owner,login,key,salt,verifier,box)VALUES(?,?,?,?,?,?)').run(manager,randomBytes(32).toString('hex'),signer.key,'salt','verifier','box');
 await action('remove',{number:1,reason:'Under review'});
 const response=await account(db,signer,{op:'community',handle:'@FoiledGD',action:'like',fields:{number:1}});assert.equal(response.status,404);
});
const supportBody=()=>({requestId:randomBytes(16).toString('hex'),category:'bug',subject:'A useful bug report',message:'The application does not open this setting.',replyEmail:'reporter@example.test',diagnostics:{appVersion:'6.6.0',platform:'Windows',keyboard:'Example',firmware:'1'}});
const supportRequest=(body,options={})=>new Request(origin+'/api/support',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Opentility':'1','CF-Connecting-IP':'192.0.2.10',...options.headers},body:JSON.stringify(body)});

test('support saves first, reports real delivery and deduplicates retries without another email',async t=>{
 const {db,sql,action}=fixture(t);const body=supportBody();let sends=0;const tasks=[];
 const notify=async ticket=>{sends++;assert.equal(sql.prepare('SELECT count(*) AS n FROM support_tickets').get().n,1);assert.equal(ticket.ticket,body.requestId);return{delivery:'emailed'}};
 let result=await serveSupport(supportRequest(body),db,{notify,emailEnabled:true,waitUntil:task=>tasks.push(task)});assert.equal(result.status,201);assert.equal((await result.json()).deliveryState,'pending');
 await Promise.all(tasks);
 result=await serveSupport(supportRequest(body),db,{notify});assert.equal(result.status,200);assert.equal((await result.json()).duplicate,true);assert.equal(sends,1);
 result=await serveSupport(supportRequest({...body,message:'A different message with same request id'}),db,{notify});assert.equal(result.status,409);
 const list=await action('tickets',{});assert.equal(list.items.length,1);assert.equal(list.items[0].delivery,'emailed');assert.equal(list.items[0].replyEmail,undefined);
 const detail=await action('ticket',{ticket:body.requestId});assert.equal(detail.item.replyEmail,'reporter@example.test');
 await action('ticket-close',{ticket:body.requestId,reason:'Issue fixed in next release'});assert.equal((await action('tickets',{})).items.length,0);
 await action('ticket-open',{ticket:body.requestId,reason:'Reporter supplied new details'});assert.equal((await action('tickets',{})).items.length,1);
 await assert.rejects(action('ticket',{ticket:body.requestId},member),{code:'forbidden'});
});

test('support never claims email delivery when unconfigured, failed or thrown',async t=>{
 const {db}=fixture(t);
 for(const notify of [undefined,async()=>({delivery:'failed'}),async()=>{throw Error('network')}]){
  const body=supportBody(),tasks=[];
  const response=await serveSupport(supportRequest(body),db,{notify,emailEnabled:!!notify,waitUntil:task=>tasks.push(task)});assert.equal(response.status,201);assert.equal((await response.json()).delivery,'queued');
  await Promise.all(tasks);
  const poll=await serveSupport(supportRequest(body),db);
  assert.equal((await poll.json()).delivery,notify?'failed':'queued');
 }
});

test('support rate-limits new requests, protects origin and rejects injection or oversized data',async t=>{
 const {db,sql}=fixture(t);
 for(const alteration of [{subject:'Subject\r\nBcc: evil@example.test'},{replyEmail:'x@example.test\r\nBcc: evil@example.test'},{recipient:'evil@example.test'},{requestId:['a'.repeat(32)]},{diagnostics:{password:'secret'}},{message:'x'.repeat(25000)}]){
  const response=await serveSupport(supportRequest({...supportBody(),...alteration}),db);assert.ok([400,413].includes(response.status));
 }
 let response=await serveSupport(supportRequest(supportBody(),{headers:{Origin:'https://evil.example'}}),db);assert.equal(response.status,403);
 for(let i=0;i<3;i++)assert.equal((await serveSupport(supportRequest(supportBody()),db)).status,201);
 assert.equal((await serveSupport(supportRequest(supportBody()),db)).status,429);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM support_tickets').get().n,3);
 assert.doesNotMatch(JSON.stringify(sql.prepare('SELECT * FROM account_limits').all()),/192\.0\.2\.10/);
});


test('reported presets stay held until explicit report dismissal; likes are preserved',async t=>{
 const {sql,list,action}=fixture(t);
 for(const owner of ['reporter1','reporter2','reporter3'])sql.prepare('INSERT INTO reactions(post,owner,action)VALUES(1,?,?)').run(owner,'report');
 sql.prepare("INSERT INTO reactions(post,owner,action)VALUES(1,'fan','like')").run();
 await action('remove',{number:1,reason:'Review reported preset'});
 await action('restore',{number:1,reason:'Lift manual hold'});
 assert.equal((await list()).items.some(x=>x.number===1),false);
 const result=await action('dismiss-reports',{number:1,reason:'Reports were not substantiated'});assert.equal(result.reportsCleared,3);
 const post=(await list()).items.find(x=>x.number===1);assert.equal(post.stars,1);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM moderation_audit WHERE action='dismiss-reports'").get().n,1);
});

test('guest signatures cannot evade a community ban or grant a manager role',async t=>{
 const {db,sql,action}=fixture(t),signer=await signing();
 const raw=Buffer.from(signer.key,'hex'),owner=Buffer.from(await crypto.subtle.digest('SHA-256',raw)).toString('hex');
 sql.prepare('INSERT INTO presets(owner,fingerprint,payload,created)VALUES(?,?,?,?)').run(owner,'realguest',JSON.stringify(payload),Date.now());
 await action('ban',{target:owner,reason:'Guest spamming presets'});
 // Guest community uses the same P-256 key but its own signed message shape.
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
 const pk=Buffer.from(await crypto.subtle.exportKey('raw',keys.publicKey));
 const guestOwner=Buffer.from(await crypto.subtle.digest('SHA-256',pk)).toString('hex');
 sql.prepare('INSERT INTO community_bans(owner,active,reason,actor,updated)VALUES(?,1,?,?,?)').run(guestOwner,'Blocked guest',manager,Date.now());
 for(const actionName of ['publish','remove','like','unlike','report']){
   const msg={time:Date.now(),action:actionName,nonce:randomBytes(16).toString('hex'),...(actionName==='publish'?{payload}:{number:3})};
   const message=JSON.stringify(msg),signature=Buffer.from(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,new TextEncoder().encode(message))).toString('hex');
   const response=await servePresets(new Request(origin+'/api/presets',{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({key:pk.toString('hex'),message,signature})}),db);
   assert.equal(response.status,403);assert.equal((await response.json()).error,'banned');
 }
 const forged=await serveAccount(new Request(origin+'/api/account',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','X-Opentility':'1'},body:JSON.stringify({op:'manager',role:'manager',owner:manager,handle:'@FoiledGD',action:'members',fields:{}})}),db,{managerOwner:manager});
 assert.equal(forged.status,401);
});
