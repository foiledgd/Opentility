// Cryptographic compatibility checks with ephemeral credentials and no requests.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {webcrypto,randomUUID,createHash,pbkdf2Sync,hkdfSync,createDecipheriv,
  createPublicKey,createPrivateKey,verify}=require('node:crypto');
const vault=Function('crypto',readFileSync(join(__dirname,'../app/vault.js'),'utf8')+
  '\nreturn accountVault;')(webcrypto);
const utf=s=>Buffer.from(s,'utf8');
const hex=s=>Buffer.from(s,'hex');
const flip=s=>(s[0]==='A'?'B':'A')+s.slice(1);
const digest=b=>createHash('sha256').update(b).digest('hex');

test('private username lookup is case-insensitive and never returns the name',async()=>{
  const username='Pilot_42';
  const login=await vault.lookup(username);
  assert.equal(login,await vault.lookup('  PILOT_42 '));
  assert.equal(login,digest(utf('opentility-login-v1\0pilot_42')));
  assert.notEqual(login,await vault.lookup('Pilot_43'));
  for(const name of [null,'aa','x'.repeat(33),'player name','demo@my.site','A/B','🎵🎵🎵'])
    await assert.rejects(vault.lookup(name));
});

test('creation validates length in Unicode characters, repeats, weak choices and malformed strings',async()=>{
  const login=await vault.lookup('Pilot_42');
  for(const pass of ['🍏'.repeat(13)+'z','z'.repeat(129),'a'.repeat(30),' '.repeat(25),
    'qwer'.repeat(5),'PASSWORD123456789','abc\uD800'+randomUUID(),null])
    await assert.rejects(vault.create(login,pass));
  const password=' ' + randomUUID().slice(0,12)+'e\u0301'+'🍏';
  assert.equal(Array.from(password.normalize('NFC')).length,15);
  const {record}=await vault.create(login,password);
  const normalized=await vault.derive(login,password.normalize('NFC'),record.salt);
  assert.equal(normalized.proof,record.proof);
  await assert.rejects(vault.derive(login,password.trim(),record.salt));
  await assert.rejects(vault.derive(login,password,'0'.repeat(33)));
  await assert.rejects(vault.derive(login.slice(1),password,record.salt));
});

test('independent native PBKDF2, HKDF, GCM and ECDSA verification',async()=>{
  const login=await vault.lookup('Key_Orbit');
  const password=' '+randomUUID()+' ';
  const {record,keys}=await vault.create(login,password);
  assert.deepEqual(Object.keys(record).sort(),['box','key','login','proof','salt']);
  assert.match(record.salt,/^[a-f0-9]{32}$/);
  assert.match(record.key,/^04[a-f0-9]{128}$/);
  assert.match(record.proof,/^[a-f0-9]{64}$/);
  assert.match(record.box,/^[A-Za-z0-9+/]{264}$/);
  assert.ok(!JSON.stringify(record).includes(password));
  assert.equal(keys.privateKey.extractable,false);
  await assert.rejects(webcrypto.subtle.exportKey('pkcs8',keys.privateKey));

  // No calls to vault.open/derive are used to verify this wire format.
  const root=pbkdf2Sync(utf(password),hex(record.salt),600000,32,'sha256');
  const keyFor=name=>Buffer.from(hkdfSync('sha256',root,hex(login),utf('opentility-account-v1/'+name),32));
  assert.equal(keyFor('proof').toString('hex'),record.proof);
  assert.notEqual(keyFor('wrap').toString('hex'),record.proof);
  const unpack=(box,key,aad)=>{
    const bytes=Buffer.from(box,'base64');
    const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
    decipher.setAAD(utf(JSON.stringify(aad)));
    decipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([decipher.update(bytes.subarray(12,-16)),decipher.final()]);
  };
  const binding=['opentility-vault-v1',login,record.salt,record.key];
  assert.throws(()=>unpack(record.box,hex(record.proof),binding));
  const raw=unpack(record.box,keyFor('wrap'),binding);
  assert.equal(raw.length,170);
  const pub=createPublicKey(createPrivateKey({key:raw.subarray(0,138),type:'pkcs8',format:'der'}));
  assert.equal(pub.export({type:'spki',format:'der'}).subarray(-65).toString('hex'),record.key);
  const action={op:'status',label:'Checks 🎧'};
  const {message,key,signature}=await vault.sign(keys,action);
  const msg=JSON.parse(message);
  assert.equal(key,record.key);
  assert.equal(msg.scope,'opentility-account-v1');
  assert.match(msg.nonce,/^[0-9a-f]{32}$/);
  assert.match(signature,/^[0-9a-f]{128}$/);
  assert.deepEqual(msg.body,action);
  const opts={key:pub,dsaEncoding:'ieee-p1363'};
  assert.ok(verify('SHA256',utf(message),opts,hex(signature)));
  assert.ok(!verify('SHA256',utf(message+' '),opts,hex(signature)));
  assert.notEqual(JSON.parse((await vault.sign(keys,action)).message).nonce,msg.nonce);
  const workspace={profiles:[{name:'Kestrel 🎧'}]};
  const sealed=await vault.seal(keys,workspace,3);
  const plaintext=unpack(sealed.box,raw.subarray(138),['opentility-backup-v1',login,3,1]);
  assert.deepEqual(JSON.parse(plaintext.toString('utf8')),workspace);
});

test('the wrong password, swapped keys, altered envelopes and wrong login are rejected',async()=>{
  const login=await vault.lookup('Key_Orbit');
  const password=randomUUID();
  const {record}=await vault.create(login,password);
  const {proof,...publicRecord}=record;
  const derived=await vault.derive(login,password,record.salt);
  const signedIn=await vault.open(publicRecord,derived);
  assert.equal(derived.proof,proof);
  assert.equal(signedIn.key,record.key);
  assert.equal(signedIn.privateKey.extractable,false);
  const wrong=await vault.derive(login,randomUUID(),record.salt);
  await assert.rejects(vault.open(publicRecord,wrong));
  const other=await vault.create(login,password);
  for(const changed of [{key:other.keys.key},{key:'04'+'0'.repeat(128)},{key:record.key.slice(1)},
      {salt:other.record.salt},{login:await vault.lookup('Orbit_42')},{box:''},{box:flip(record.box)},
      {box:record.box.slice(0,-4)},{box:record.box+'===='}])
    await assert.rejects(vault.open({...publicRecord,...changed},derived));
  await assert.rejects(vault.create(await vault.lookup('Different'),password,signedIn));
  await assert.rejects(vault.sign({...signedIn},{op:'status'}));
});

test('backup binding prevents replay across versions, accounts and counts, preserves rotation',async()=>{
  const login=await vault.lookup('Pilot_42');
  const pass=randomUUID();
  const {record,keys}=await vault.create(login,pass);
  const opened=await vault.open(record,await vault.derive(login,pass,record.salt));
  const workspace={profiles:[{name:'Private profile 🎧',macros:['Example macro']}]};
  const sealed=await vault.seal(keys,workspace,2);
  assert.deepEqual(Object.keys(sealed).sort(),['box','count','v']);
  assert.notEqual((await vault.seal(keys,workspace,2)).box,sealed.box);
  assert.deepEqual(await vault.unseal(opened,sealed,2),workspace);
  for(const changed of [{v:2},{count:2},{box:flip(sealed.box)},{box:sealed.box+'='},{extra:true}])
    await assert.rejects(vault.unseal(opened,{...sealed,...changed},2));
  await assert.rejects(vault.unseal(opened,sealed,3));
  const other=await vault.create(await vault.lookup('Other_42'),pass);
  await assert.rejects(vault.unseal(other.keys,sealed,2));
  const fresh=randomUUID();
  const next=await vault.create(login,fresh,opened);
  assert.notEqual(next.record.key,record.key);
  assert.notEqual(next.record.salt,record.salt);
  const backIn=await vault.open(next.record,await vault.derive(login,fresh,next.record.salt));
  assert.deepEqual(await vault.unseal(backIn,sealed,2),workspace);
  await assert.rejects(vault.open(next.record,await vault.derive(login,pass,next.record.salt)));
});

test('the 1.5 MB ceiling applies to bytes and malformed metadata fails closed',async()=>{
  const {keys}=await vault.create(await vault.lookup('Pilot_42'),randomUUID());
  const workspace={profiles:[{name:'Sample'}],description:''};
  for(const version of [0,-1,0.5,'2',Number.MAX_SAFE_INTEGER+1])
    await assert.rejects(vault.seal(keys,workspace,version));
  for(const profiles of [null,[],new Array(151).fill({})])
    await assert.rejects(vault.seal(keys,{profiles},1));
  workspace.description='x'.repeat(1500000-Buffer.byteLength(JSON.stringify(workspace)));
  const sealed=await vault.seal(keys,workspace,1);
  assert.equal(sealed.box.length,2000040);
  assert.deepEqual(await vault.unseal(keys,sealed,1),workspace);
  workspace.description+='🎧';
  await assert.rejects(vault.seal(keys,workspace,1));
});
