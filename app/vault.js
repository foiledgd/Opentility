// Browser/desktop account cryptography. Passwords and access proofs never
// enter browser storage. A remembered sign-in stores its encrypted vault and
// a non-extractable Web Crypto key in origin-scoped IndexedDB for 30 days.
const accountVault = (() => {
  const utf8 = new TextEncoder();
  const text = s => utf8.encode(s);
  const ec = {name: 'ECDSA', namedCurve: 'P-256'};
  const signing = {name: 'ECDSA', hash: 'SHA-256'};
  const aes = {name: 'AES-GCM', length: 256};
  const maxWorkspace = 1500000;
  const privateSize = 138; // P-256 PKCS#8 with the uncompressed public point.
  const materialSize = privateSize + 32;
  const backups = new WeakMap();
  const random = n => crypto.getRandomValues(new Uint8Array(n));
  const hex = bytes => Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const unhex = s => Uint8Array.from(s.match(/../g),n=>parseInt(n,16));
  const matches = (s,re) => typeof s === 'string' && re.test(s);
  const validLogin = x => matches(x,/^[a-f0-9]{64}$/);
  const validSalt = x => matches(x,/^[a-f0-9]{32}$/);
  const validCount = n => Number.isInteger(n) && n >= 1 && n <= 150;
  const validVersion = n => Number.isSafeInteger(n) && n > 0;
  const invalid = () => Error('Could not unlock this account. Check your username and password.');
  const damaged = () => Error('Could not verify this backup. Refresh your account and try again.');
  const tooLarge = () => Error('This workspace exceeds the 1.5 MB cloud limit.');
  const unavailable = () => Error('Account encryption requires a secure browser with Web Crypto.');
  function subtle() {
    if (typeof crypto === 'undefined' || !crypto?.subtle) throw unavailable();
    return crypto.subtle;
  }
  function base64(bytes) {
    const chars = [];
    for (let p=0;p<bytes.length;p+=16384)
      chars.push(String.fromCharCode(...bytes.subarray(p,p+16384)));
    return btoa(chars.join(''));
  }
  function unpack(box,max) {
    if (typeof box!=='string' || box.length%4 || box.length>4*Math.ceil((max+28)/3) ||
        box.length<40 || /[^A-Za-z0-9+/=]/.test(box)) throw damaged();
    const binary=atob(box);
    if (binary.length>max+28 || btoa(binary)!==box) throw damaged();
    return Uint8Array.from(binary,c=>c.charCodeAt(0));
  }
  function validatePassword(password,creating) {
    const rule='Use 15–128 characters for your password.';
    if (typeof password!=='string' || password.length>1024 ||
        /[\uD800-\uDFFF]/u.test(password)) throw creating?Error(rule):invalid();
    const normalized=password.normalize('NFC');
    const size=Array.from(normalized).length;
    if (size<15 || size>128) throw creating?Error(rule):invalid();
    if (creating) {
      const common = new Set(['123456789012345','1234567890123456','12345678901234567890',
        'qwertyuiopasdfghjkl','password1234567','password12345678','password123456789',
        'iloveyou123456789','letmein123456789','opentility12345','opentility123456']);
      if (/^\s+$/u.test(normalized) || /^(.{1,8})\1+$/su.test(normalized) ||
          common.has(normalized.toLowerCase()))
        throw Error('Choose a less common password with more variety.');
    }
    return normalized; // Preserve spaces and case.
  }
  async function lookup(username) {
    if (typeof username!=='string' || !/^[a-zA-Z0-9_]{3,32}$/.test(username.trim()))
      throw Error('Use 3–32 letters, numbers or underscores for your username.');
    const name=username.trim().toLowerCase();
    return hex(new Uint8Array(await subtle().digest('SHA-256',text('opentility-login-v1\0'+name))));
  }
  async function derive(login,password,salt) {
    if (!validLogin(login) || !validSalt(salt)) throw invalid();
    const api=subtle();
    const raw=text(validatePassword(password,false));
    let root;
    try {
      const pass=await api.importKey('raw',raw,'PBKDF2',false,['deriveBits']);
      root=new Uint8Array(await api.deriveBits({
        name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:unhex(salt),
      },pass,256));
      const source=await api.importKey('raw',root,'HKDF',false,['deriveBits','deriveKey']);
      const context=use=>({name:'HKDF',hash:'SHA-256',salt:unhex(login),
        info:text('opentility-account-v1/'+use)});
      // The access proof and the local decryption key are independent HKDF
      // outputs. A proof alone cannot decrypt the box or sign a request.
      const wrap=await api.deriveKey(context('wrap'),source,aes,false,['encrypt','decrypt']);
      const proof=hex(new Uint8Array(await api.deriveBits(context('proof'),source,256)));
      return Object.freeze({login,salt,proof,wrap});
    } finally {
      raw.fill(0);
      root?.fill(0);
    }
  }
  async function encrypt(key,data,context) {
    const iv=random(12);
    const cipher=await subtle().encrypt({
      name:'AES-GCM',iv,additionalData:text(JSON.stringify(context)),tagLength:128,
    },key,data);
    const result=new Uint8Array(cipher.byteLength+iv.length);
    result.set(iv);
    result.set(new Uint8Array(cipher),iv.length);
    return base64(result);
  }
  async function decrypt(key,box,context,max) {
    const packet=unpack(box,max);
    return new Uint8Array(await subtle().decrypt({
      name:'AES-GCM',iv:packet.subarray(0,12),additionalData:text(JSON.stringify(context)),tagLength:128,
    },key,packet.subarray(12)));
  }
  const wrapContext = (login,salt,key) => ['opentility-vault-v1',login,salt,key];
  // Keep the live signing key non-extractable. Recover the backup key bytes
  // for a password change only by opening the previous authenticated box.
  async function importKeys(login,salt,key,box,wrap,material) {
    if (material.length!==materialSize) throw invalid();
    const api=subtle();
    const privateKey=await api.importKey('pkcs8',material.subarray(0,privateSize),ec,false,['sign']);
    const publicKey=await api.importKey('raw',unhex(key),ec,false,['verify']);
    const challenge=random(32);
    const proof=await api.sign(signing,privateKey,challenge);
    if (!(await api.verify(signing,publicKey,proof,challenge))) throw invalid();
    const backup=await api.importKey('raw',material.subarray(privateSize),aes,false,['encrypt','decrypt']);
    const keys=Object.freeze({login,key,privateKey,publicKey});
    backups.set(keys,{backup,salt,box,wrap});
    return keys;
  }
  async function create(login,password,existingKey=null) {
    if (!validLogin(login)) throw invalid();
    const normalized=validatePassword(password,true);
    const api=subtle();
    const material=new Uint8Array(materialSize);
    let raw,old;
    try {
      if (existingKey!==null) {
        const previous=backups.get(existingKey);
        if (!previous || existingKey.login!==login) throw invalid();
        old=await decrypt(previous.wrap,previous.box,
          wrapContext(login,previous.salt,existingKey.key),materialSize);
        if (old.length!==materialSize) throw invalid();
        material.set(old.subarray(privateSize),privateSize);
      } else crypto.getRandomValues(material.subarray(privateSize));
      const salt=hex(random(16));
      const {proof,wrap}=await derive(login,normalized,salt);
      const pair=await api.generateKey(ec,true,['sign','verify']);
      const key=hex(new Uint8Array(await api.exportKey('raw',pair.publicKey)));
      raw=new Uint8Array(await api.exportKey('pkcs8',pair.privateKey));
      if (raw.length!==privateSize || !matches(key,/^04[a-f0-9]{128}$/)) throw unavailable();
      material.set(raw);
      const box=await encrypt(wrap,material,wrapContext(login,salt,key));
      const keys=await importKeys(login,salt,key,box,wrap,material);
      return {record:{login,salt,proof,key,box},keys};
    } finally {
      material.fill(0);
      old?.fill(0);
      raw?.fill(0);
    }
  }
  async function open(record,derived) {
    let material;
    try {
      const {login,salt,key,box}=record;
      if (!validLogin(login) || !validSalt(salt) || !matches(key,/^04[a-f0-9]{128}$/) ||
          typeof box!=='string' || box.length!==264 || derived.login!==login ||
          derived.salt!==salt) throw invalid();
      material=await decrypt(derived.wrap,box,wrapContext(login,salt,key),materialSize);
      return await importKeys(login,salt,key,box,derived.wrap,material);
    } catch {throw invalid();}
    finally {material?.fill(0);}
  }
  async function sign(keys,body) {
    if (!backups.has(keys) || !body || typeof body!=='object' || Array.isArray(body))
      throw Error('Invalid account request.');
    const message=JSON.stringify({
      scope:'opentility-account-v1',time:Date.now(),nonce:hex(random(16)),body,
    });
    const bytes=text(message);
    const signature=await subtle().sign(signing,keys.privateKey,bytes);
    if (signature.byteLength!==64 || !await subtle().verify(signing,keys.publicKey,signature,bytes))
      throw invalid();
    return {message,key:keys.key,signature:hex(new Uint8Array(signature))};
  }
  const dataContext=(keys,version,count)=>['opentility-backup-v1',keys.login,version,count];
  async function seal(keys,workspace,version) {
    const count=workspace?.profiles?.length;
    if (!backups.has(keys) || !Array.isArray(workspace?.profiles) ||
        !validCount(count) || !validVersion(version)) throw damaged();
    const data=text(JSON.stringify(workspace));
    try {
      if (data.length>maxWorkspace) throw tooLarge();
      const box=await encrypt(backups.get(keys).backup,data,dataContext(keys,version,count));
      return {v:1,box,count};
    } finally {data.fill(0);}
  }
  async function unseal(keys,sealed,version) {
    let bytes;
    try {
      if (!backups.has(keys) || !sealed || sealed.v!==1 || !validCount(sealed.count) ||
          !validVersion(version) || Object.keys(sealed).length!==3) throw damaged();
      const count=sealed.count;
      bytes=await decrypt(backups.get(keys).backup,sealed.box,dataContext(keys,version,count),maxWorkspace);
      const result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes), (k,v)=>{
        if (k==='__proto__' || k==='constructor' || k==='prototype') throw damaged();
        return v;
      });
      if (!Array.isArray(result?.profiles) || result.profiles.length!==count) throw damaged();
      return result;
    } catch {throw damaged();}
    finally {bytes?.fill(0);}
  }
  const rememberedDays=30*24*60*60*1000;
  const storageError=()=>Error('Could not remember this sign-in. Allow site storage to stay signed in after closing Opentility.');
  let storageQueue=Promise.resolve();
  function stored(operation,value) {
    // Serialize writes and removal so a slower earlier save cannot undo logout.
    const work=storageQueue.then(()=>new Promise((resolve,reject)=>{
      let db,settled=false;
      const finish=(error,result)=>{
        if(settled)return;
        settled=true;clearTimeout(timer);db?.close();
        error?reject(storageError()):resolve(result);
      };
      const timer=setTimeout(()=>finish(true),4000);
      try {
        const opening=indexedDB.open('opentility-account',1);
        opening.onupgradeneeded=()=>opening.result.createObjectStore('session');
        opening.onerror=()=>finish(true);
        opening.onblocked=()=>finish(true);
        opening.onsuccess=()=>{
          db=opening.result;
          if(settled){db.close();return;}
          db.onversionchange=()=>db.close();
          try {
            const transaction=db.transaction('session',operation==='get'?'readonly':'readwrite');
            const store=transaction.objectStore('session');
            const request=operation==='get'||(operation==='delete'&&value)?store.get('current'):
              operation==='put'?store.put(value,'current'):store.delete('current');
            if(operation==='delete'&&value)request.onsuccess=()=>{
              const current=request.result;
              if(current?.id===value.id && current?.key===value.key && current?.expires===value.expires)
                store.delete('current');
            };
            transaction.oncomplete=()=>finish(false,request.result);
            transaction.onerror=transaction.onabort=()=>finish(true);
          } catch {finish(true);}
        };
      } catch {finish(true);}
    }));
    storageQueue=work.catch(()=>{});
    return work;
  }
  async function remember(keys,handle) {
    const previous=backups.get(keys);
    if(!previous || typeof handle!=='string' || !/^@[a-z0-9_]{3,20}$/i.test(handle))throw invalid();
    const expires=Date.now()+rememberedDays;
    // The password, PBKDF proof and raw private/backup key bytes are absent.
    // CryptoKey structured cloning preserves its non-extractable attribute.
    await stored('put',{v:1,id:hex(random(16)),expires,handle,login:keys.login,key:keys.key,
      salt:previous.salt,box:previous.box,wrap:previous.wrap});
    return expires;
  }
  const forget=()=>stored('delete');
  async function restore() {
    const saved=await stored('get');
    if(saved===undefined)return null;
    try {
      if(!saved || saved.v!==1 || !Number.isSafeInteger(saved.expires) ||
          saved.expires<=Date.now() || saved.expires>Date.now()+rememberedDays+60000 ||
          typeof saved.handle!=='string' || !/^@[a-z0-9_]{3,20}$/i.test(saved.handle) ||
          saved.wrap?.type!=='secret' || saved.wrap.extractable!==false ||
          saved.wrap.algorithm?.name!=='AES-GCM' || saved.wrap.algorithm.length!==256 ||
          saved.wrap.usages?.length!==2 || !saved.wrap.usages.includes('decrypt') ||
          !saved.wrap.usages.includes('encrypt'))throw invalid();
      const keys=await open(saved,{login:saved.login,salt:saved.salt,wrap:saved.wrap});
      return {keys,salt:saved.salt,handle:saved.handle,expires:saved.expires};
    } catch {
      await stored('delete',{id:saved?.id,key:saved?.key,expires:saved?.expires});
      return null;
    }
  }
  return Object.freeze({lookup,create,derive,open,sign,seal,unseal,remember,restore,forget});
})();
