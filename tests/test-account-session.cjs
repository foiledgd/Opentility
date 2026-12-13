// Real Web Crypto keys are structured-cloned between fresh app instances.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {webcrypto,randomUUID}=require('node:crypto');
const vaultSource=readFileSync(join(__dirname,'../app/vault.js'),'utf8');
const accountSource=readFileSync(join(__dirname,'../app/accounts.js'),'utf8');
function database(){
  let row,fail=false;
  return {
    get row(){return row},set row(v){row=v},set fail(v){fail=v},
    open(){
      const request={};
      queueMicrotask(()=>{
        if(fail){request.onerror?.();return;}
        request.result={close(){},transaction(){
          const tx={},pending=[];
          const operation=fn=>{const r={};pending.push(()=>{r.result=fn();r.onsuccess?.()});return r};
          tx.objectStore=()=>({
            get:()=>operation(()=>structuredClone(row)),
            put:value=>operation(()=>{row=structuredClone(value);return 'current'}),
            delete:()=>operation(()=>{row=undefined}),
          });
          queueMicrotask(()=>{
            while(pending.length)pending.shift()();
            tx.oncomplete?.();
          });
          return tx;
        }};
        request.onsuccess?.();
      });
      return request;
    },
  };
}
const vault=db=>Function('crypto','indexedDB',vaultSource+'\nreturn accountVault;')(webcrypto,db);
const pause=()=>new Promise(resolve=>setTimeout(resolve,5));
async function waitUntil(check){for(let n=0;n<400;n++){if(check())return;await pause()}assert.ok(check(),'condition eventually becomes true')}
async function saved(db){
  const v=vault(db),password=randomUUID(),login=await v.lookup('Persistence_Test');
  const {keys,record}=await v.create(login,password);
  await v.remember(keys,'@SessionTester');
  return {v,keys,record,password};
}
test('remembered sign-in restores after a real key clone and new app instance',async()=>{
  const db=database();
  const {v,keys,password,record}=await saved(db);
  const sealed=await v.seal(keys,{profiles:[{name:'Private profile'}]},2);
  const raw=JSON.stringify(db.row);
  assert.ok(!raw.includes(password));assert.ok(!raw.includes(record.proof));
  assert.equal(db.row.wrap.extractable,false);
  await assert.rejects(webcrypto.subtle.exportKey('raw',db.row.wrap));
  const fresh=vault(db),restored=await fresh.restore();
  assert.equal(restored.handle,'@SessionTester');
  assert.equal(restored.keys.privateKey.extractable,false);
  assert.deepEqual(await fresh.unseal(restored.keys,sealed,2),{profiles:[{name:'Private profile'}]});
  const packet=await fresh.sign(restored.keys,{op:'status'});
  assert.ok(await webcrypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},restored.keys.publicKey,
    Buffer.from(packet.signature,'hex'),Buffer.from(packet.message)));
  const rotated=await fresh.create(restored.keys.login,randomUUID(),restored.keys);
  assert.deepEqual(await fresh.unseal(rotated.keys,sealed,2),{profiles:[{name:'Private profile'}]});
  await fresh.forget();assert.equal(await vault(db).restore(),null);
});
test('expired, damaged and exportable remembered credentials fail closed and are removed',async()=>{
  const db=database();await saved(db);const original=structuredClone(db.row);
  for(const change of [{expires:Date.now()-1},{box:'broken'},
    {wrap:await webcrypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt'])}]){
    db.row={...structuredClone(original),...change};
    assert.equal(await vault(db).restore(),null);assert.equal(db.row,undefined);
  }
});
test('logout queued behind a save wins and unavailable storage is reported',async()=>{
  const db=database(),{v,keys}=await saved(db);
  await Promise.all([v.remember(keys,'@SessionTester'),v.forget()]);
  assert.equal(await vault(db).restore(),null);
  db.fail=true;
  await assert.rejects(v.remember(keys,'@SessionTester'),/Could not remember/);
  await assert.rejects(v.restore(),/Could not remember/);
  await assert.rejects(v.forget(),/Could not remember/);
});
function app(db,server,managerObserver){
  const events={},win={addEventListener:(name,handler)=>events[name]=handler,history:{replaceState(){}}};
  let box=null,html='';
  const dialog={open:false,addEventListener(){},replaceChildren(){},close(){this.open=false}};
  const bindings={crypto:webcrypto,indexedDB:db,fetch:server,window:win,dlg:dialog,BroadcastChannel:undefined,
    GALLERY_ONLY:false,manager:managerObserver,location:{search:'',pathname:'/',hash:''},action:{},$:(selector)=>selector==='.ac-body'?box:null,
    modal(_caption,content){html=content;dialog.open=true;box={dataset:{},isConnected:true,handlers:{},
      addEventListener(name,handler){this.handlers[name]=handler},querySelector(){return null}}},
    document:{body:{classList:{remove(){}}}},macSession:null,mapTrial:null,padSession:{listen:-1},icon:()=>'',
    community:{kind:()=>false},busy:false,esc:s=>s,btn:()=>'',desktopPad:()=>true};
  return {...Function(...Object.keys(bindings),vaultSource+'\n'+accountSource+
    '\nreturn {accounts,accountVault};')(...Object.values(bindings)),events,
    click:id=>box.handlers.click({target:{closest:()=>({dataset:{ac:id}})}}),get html(){return html}};
}
test('startup validates the remembered account; temporary outages retain it; revocation removes it',async()=>{
  const db=database();await saved(db);
  let mode='online',calls=0;
  const server=async(_url,options)=>{
    calls++;
    if(mode==='offline')throw Error('network');
    const packet=JSON.parse(options.body),body=JSON.parse(packet.message).body;
    const status=mode==='revoked'?401:200;
    return {ok:status===200,status,json:async()=>status===401?{error:'login'}:
      body.op==='status'?{authenticated:true,handle:'@SessionTester',version:3,backup:{updated:1,count:2}}:{ok:true}};
  };
  const one=app(db,server);one.accounts.start();
  await waitUntil(()=>one.accounts.handle()==='@SessionTester'&&calls===1);
  await one.accounts.community('list',{});
  assert.ok(db.row);
  mode='offline';const two=app(db,server);two.accounts.start();
  await waitUntil(()=>two.accounts.handle()==='@SessionTester'&&calls>=3);
  await assert.rejects(two.accounts.community('list',{}),/unavailable/);
  assert.equal(two.accounts.handle(),'@SessionTester');assert.ok(db.row);
  mode='online';await two.accounts.community('list',{});
  mode='revoked';await assert.rejects(two.accounts.community('list',{}),/Sign in/);
  assert.equal(two.accounts.handle(),'');assert.equal(await vault(db).restore(),null);
});
test('pagehide does not sign out and BFCache restore revalidates the account',async()=>{
  const db=database();await saved(db);let calls=0;
  const instance=app(db,async()=>({ok:true,status:200,json:async()=>{calls++;return {authenticated:true,handle:'@SessionTester',version:0}}}));
  instance.accounts.start();await waitUntil(()=>calls===1);await pause();
  instance.events.pagehide();assert.ok(db.row);assert.equal(instance.accounts.handle(),'@SessionTester');
  instance.events.pageshow({persisted:true});await waitUntil(()=>calls===2);
  assert.equal(instance.accounts.handle(),'@SessionTester');
});

test('Sign out removes the remembered session; a failed removal keeps a retryable account',async()=>{
  const db=database();await saved(db);
  const instance=app(db,async()=>({ok:true,status:200,json:async()=>({authenticated:true,handle:'@SessionTester',version:0})}));
  instance.accounts.start();await waitUntil(()=>instance.accounts.handle()==='@SessionTester');await pause();
  instance.accounts.open();
  await waitUntil(()=>instance.html.includes('data-ac="logout"'));
  db.fail=true;instance.click('logout');
  await waitUntil(()=>instance.html.includes('Could not remove the saved sign-in'));
  assert.equal(instance.accounts.handle(),'@SessionTester');
  assert.match(instance.html,/Could not remove the saved sign-in/);
  db.fail=false;instance.click('logout');await waitUntil(()=>instance.accounts.handle()==='');
  assert.equal(await vault(db).restore(),null);
});


test('Manager entry requires a freshly authenticated server role and is never cached',async()=>{
  const db=database();await saved(db);
  let managerRole=true,offline=false;
  const server=async()=>{
    if(offline)throw Error('network');
    return {ok:true,status:200,json:async()=>({authenticated:true,handle:'@SessionTester',version:0,role:managerRole?'manager':'member'})};
  };
  const instance=app(db,server);instance.accounts.start();
  await waitUntil(()=>instance.accounts.isManager());
  instance.accounts.open();assert.match(instance.html,/Open Manager/);
  assert.ok(!JSON.stringify(db.row).includes('"role":"manager"'));
  offline=true;
  const reopened=app(db,server);reopened.accounts.start();
  await waitUntil(()=>reopened.accounts.handle()==='@SessionTester');
  assert.equal(reopened.accounts.isManager(),false);
  reopened.accounts.open();assert.ok(!reopened.html.includes('Open Manager'));
  offline=false;managerRole=false;
  const ordinary=app(db,server);ordinary.accounts.start();
  await waitUntil(()=>ordinary.accounts.handle()==='@SessionTester');
  await pause();assert.equal(ordinary.accounts.isManager(),false);
  ordinary.accounts.open();assert.ok(!ordinary.html.includes('Open Manager'));
});


test('revoked Manager access immediately notifies the open inbox to discard private content',async()=>{
  const db=database();await saved(db);let roleChanges=0;
  const instance=app(db,async(_url,options)=>{
    const body=JSON.parse(JSON.parse(options.body).message).body;
    return body.op==='manager'?{ok:false,status:403,json:async()=>({error:'forbidden'})}:
      {ok:true,status:200,json:async()=>({authenticated:true,handle:'@SessionTester',version:0,role:'manager'})};
  },{accountChanged(){roleChanges++}});
  instance.accounts.start();await waitUntil(()=>instance.accounts.isManager());
  const before=roleChanges;
  await assert.rejects(instance.accounts.manager('tickets',{page:1,status:'open'}),/Manager access/);
  assert.equal(instance.accounts.isManager(),false);assert.ok(roleChanges>before);
  assert.equal(instance.accounts.handle(),'@SessionTester');
});
