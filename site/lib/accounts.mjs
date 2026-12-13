// Native accounts. All privileged operations use a fresh signed envelope.
import { verifyLink } from './link-key.mjs';
import { accountAction } from './presets.mjs';
import {isManager,isBanned,managerAction} from './moderation.mjs';

const desktop = 'http://127.0.0.1:56868';
const utf8 = new TextEncoder();
const object = x => !!x && typeof x === 'object' && !Array.isArray(x);
const ownerKey = async id => {
  const bytes = await crypto.subtle.digest('SHA-256',utf8.encode('opentility-member-v1\0'+id));
  return 'member:'+Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
};
const row = (db,owner) => db.prepare(
  'SELECT handle,revision,updated,quantity,substr(workspace,1,12) AS prefix FROM members WHERE owner=?'
).bind(owner).first();
const validHandle = name => typeof name==='string' && /^[a-zA-Z0-9_]{3,20}$/.test(name) &&
  !/^(?:admin|administrator|support|opentility|official|moderator|guest|system|staff|root)(?:_|$)/i.test(name);
async function parseBody(request,limit) {
  const reader=request.body?.getReader();
  if(!reader) throw Error('body');
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let json='';
  try {
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      limit-=value.byteLength;
      if(limit<0) {reader.cancel().catch(()=>{});throw Error('size');}
      json+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(json+decoder.decode(),(k,v)=>{
      if(['__proto__','prototype','constructor'].includes(k)) throw Error('bad key');
      return v;
    });
  }finally{reader.releaseLock();}
}

export async function serveAccount(request,db,identity={}) {
  const origin=request.headers.get('Origin'), local=origin===desktop, site=new URL(request.url);
  const headers = {
  'X-Robots-Tag':'noindex, nofollow',
    'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff', 'Vary':'Origin, Cookie',
    ...(local?{'Access-Control-Allow-Origin':desktop,'Access-Control-Allow-Methods':'POST, OPTIONS',
      'Access-Control-Allow-Headers':'X-Opentility, Content-Type','Access-Control-Max-Age':'600'}:{}),
  };
  const reply=(payload,status=200)=>new Response(JSON.stringify(payload),{status,headers});
  const fail=(error,status=400)=>reply({error},status);
  const sameSite=origin===site.origin || ((!origin||origin==='null')&&request.headers.get('Sec-Fetch-Site')==='same-origin');
  if(!local && !sameSite) return fail('origin',403);
  if(request.method==='OPTIONS')return new Response(null,{headers,status:204});
  if(request.method!=='POST')return fail('method',405);
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||'') ||
     request.headers.get('X-Opentility')!=='1')return fail('format',415);
  if(!db)return fail('offline',503);
  let body;
  try {body=await parseBody(request,2050000);}
  catch(e){return e.message==='size'?fail('size',413):fail('invalid');}
  const now=Date.now();
  const inactive=()=>reply({authenticated:false,handle:'',backup:null,devices:[]});
  const limited=()=>fail('limit',429);
  const status=async owner=>{
    const m=await row(db,owner);
    if(!m)return fail('login',401);
    return reply({authenticated:true,handle:'@'+m.handle,version:m.revision,devices:[],
      role:isManager(owner,identity.managerOwner)?'manager':'member', communityBanned:await isBanned(db,owner),
      backup:m.updated?{version:m.revision,count:m.quantity,updated:m.updated,legacy:!m.prefix?.startsWith('{"v":1,')}:null});
  };
  try{
    if(!object(body))return fail('invalid');
    if(body.op==='status')return inactive();
    const ip=request.headers.get('CF-Connecting-IP');
    if (ip && !await allowed(db,'ip:'+ip,180,now))return limited();
    if(body.op==='legacy'||body.op==='upgrade'){
      // An already authenticated 6.2 member can claim their own existing profile
      // once. Never use ambient identity for new accounts or backup access.
      const oldOwner=!local&&identity.userId?await ownerKey(identity.userId):null;
      const old=oldOwner?await db.prepare('SELECT handle FROM members WHERE owner=? AND NOT EXISTS (SELECT 1 FROM vaults WHERE owner=?)').bind(oldOwner,oldOwner).first():null;
      if(body.op==='legacy')return reply({legacy:old?'@'+old.handle:''});
      if(!old||body.handle!=='@'+old.handle)return fail('changed',403);
      if(!await validRecord(body.record))return fail('invalid');
      const {login,key,salt,proof,box}=body.record;
      const [added]=await db.batch([
        db.prepare('INSERT OR IGNORE INTO vaults(owner,login,key,salt,verifier,box) SELECT owner,?,?,?,?,? FROM members WHERE owner=? AND handle=?')
          .bind(login,key,salt,await verifier(proof),box,oldOwner,old.handle),
        db.prepare('DELETE FROM member_links WHERE owner=? AND EXISTS(SELECT 1 FROM vaults WHERE owner=?)').bind(oldOwner,oldOwner)
      ]);
      return added.meta.changes?await status(oldOwner):fail('taken',409);
    }
    if(body.op==='salt'||body.op==='unlock'){
      const {login,proof}=body;
      if(!hex64(login))return fail('invalid');
      if(body.op==='salt'){
        let seed=await db.prepare("SELECT seed FROM account_metadata WHERE id='decoy'").first('seed');
        if(!seed){
          await db.prepare("INSERT OR IGNORE INTO account_metadata(id,seed) VALUES('decoy',?)").bind(random()).run();
          seed=await db.prepare("SELECT seed FROM account_metadata WHERE id='decoy'").first('seed');
        }
        const fallback=(await digest('decoy\0'+seed+'\0'+login)).slice(0,32);
        const salt=await db.prepare('SELECT salt FROM vaults WHERE login=?').bind(login).first('salt');
        return reply({salt:salt||fallback});
      }
      if(!hex64(proof))return fail('credentials',401);
      if(!await allowed(db,'unlock:'+login,12,now) || (ip&&!await allowed(db,'unlock-ip:'+ip,40,now)))return limited();
      const result=await db.prepare('SELECT login,salt,key,box FROM vaults WHERE login=? AND verifier=?').bind(login,await verifier(proof)).first();
      return result?reply(result):fail('credentials',401);
    }
    if(body.op==='signup'){
      if(!validHandle(body.handle))return fail('name');
      if(!await validRecord(body.record))return fail('invalid');
      if(ip&&!await allowed(db,'new:'+ip,8,now))return limited();
      if(!await allowed(db,'create',300,now))return limited();
      const {login,key,salt,proof,box}=body.record;
      const owner='member:'+random();
      // One transaction. A duplicate login, handle or signing key creates no orphan.
      const [,added]=await db.batch([
        db.prepare('INSERT OR IGNORE INTO members(owner,handle,folded,created) SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM vaults WHERE login=? OR key=?)')
          .bind(owner,body.handle,body.handle.toLowerCase(),now,login,key),
        db.prepare('INSERT INTO vaults(owner,login,key,salt,verifier,box) SELECT owner,?,?,?,?,? FROM members WHERE owner=?')
          .bind(login,key,salt,await verifier(proof),box,owner)
      ]);
      return added.meta.changes?await status(owner):fail('taken',409);
    }
    let verified;
    try {verified=await verifyLink(body,'opentility-account-v1');}catch{return fail('signature',401);}
    const key=body.key;
    const vault=await db.prepare('SELECT owner,login,salt,verifier FROM vaults WHERE key=?').bind(key).first();
    if(!vault)return fail('login',401);
    const {owner}=vault;
    const [,consumed]=await db.batch([
      db.prepare('DELETE FROM member_requests WHERE created<?').bind(now-420000),
      db.prepare('INSERT OR IGNORE INTO member_requests(operation,created) VALUES(?,?)').bind(owner+':'+verified.nonce,now),
    ]);
    if(!consumed.meta.changes)return fail('replay',409);
    body=verified.body;
    const {op,handle,version}=body;
    if(op==='status')return await status(owner);
    const member=await row(db,owner);
    if(!member||'@'+member.handle!==handle)return fail('changed',403);
    if(op==='manager'){
      if(!isManager(owner,identity.managerOwner))return fail('forbidden',403);
      if(!await allowed(db,'manager:'+owner,90,now))return limited();
      try{return reply(await managerAction(db,owner,identity.managerOwner,body.action,body.fields));}
      catch(e){return fail(e.code||'offline',e.status||503);}
    }
    if(op==='community'){
      if(!object(body.fields))return fail('invalid');
      const res=await accountAction(db,owner,body.action,body.fields);
      return new Response(res.body,{headers,status:res.status});
    }
    if(op==='load'){
      const saved=await db.prepare('SELECT revision,workspace FROM members JOIN vaults USING(owner) WHERE owner=? AND key=? AND updated IS NOT NULL').bind(owner,key).first();
      return saved?reply({version:saved.revision,workspace:JSON.parse(saved.workspace)}):fail('missing',404);
    }
    if(op==='save'||op==='erase'){
      if(!Number.isSafeInteger(version)||version!==member.revision)return fail('conflict',409);
      let data=null;
      if(op==='save'){
        const w=body.workspace;
        if(!object(w)||Object.keys(w).length!==3||w.v!==1||!Number.isSafeInteger(w.count)||w.count<1||w.count>150||
          typeof w.box!=='string'||w.box.length<40||w.box.length>2000040||w.box.length%4!==0||!/^[a-zA-Z0-9+/]+={0,2}$/.test(w.box))return fail('workspace',422);
        data=JSON.stringify({v:1,count:w.count,box:w.box});
      }else if(!member.updated)return fail('missing',404);
      const saved=await db.prepare(
        'UPDATE members SET workspace=?,updated=?,quantity=?,revision=revision+1 WHERE owner=? AND revision=? AND EXISTS(SELECT 1 FROM vaults WHERE owner=? AND key=?)'
      ).bind(data,data?now:null,data?body.workspace.count:null,owner,version,owner,key).run();
      return saved.meta.changes?await status(owner):fail('conflict',409);
    }
    if(op==='rotate'||op==='delete'){
      if(!hex64(body.proof)||await verifier(body.proof)!==vault.verifier)return fail('credentials',401);
      if(op==='rotate'){
        const r=body.record;
        if(!await validRecord(r)||r.login!==vault.login||r.key===key||r.salt===vault.salt||r.proof===body.proof)return fail('invalid');
        const changed=await db.prepare('UPDATE OR IGNORE vaults SET key=?,salt=?,verifier=?,box=? WHERE owner=? AND key=?')
          .bind(r.key,r.salt,await verifier(r.proof),r.box,owner,key).run();
        return changed.meta.changes?await status(owner):fail('changed',403);
      }
      const gone=await db.batch(['presets','reactions','activity','member_links','members'].map(table=>
        db.prepare('DELETE FROM '+table+' WHERE owner=? AND EXISTS(SELECT 1 FROM vaults WHERE owner=? AND key=?)').bind(owner,owner,key)));
      return gone.at(-1).meta.changes?inactive():fail('changed',403);
    }
    return fail('invalid');
  }catch{return fail('offline',503);}
}

const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
const hex64=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const digest=async s=>hex(await crypto.subtle.digest('SHA-256',utf8.encode(s)));
const verifier=proof=>digest('opentility-proof-v1\0'+proof);
async function validRecord(r){
  if(!object(r)||Object.keys(r).length!==5||!hex64(r.login)||!hex64(r.proof)||
    typeof r.key!=='string'||!/^04[0-9a-f]{128}$/.test(r.key)||
    typeof r.salt!=='string'||!/^[a-f0-9]{32}$/.test(r.salt)||
    typeof r.box!=='string'||!/^[a-zA-Z0-9+/]{264}$/.test(r.box))return false;
  try{
    await crypto.subtle.importKey('raw',Uint8Array.from(r.key.match(/../g),v=>parseInt(v,16)),
      {name:'ECDSA',namedCurve:'P-256'},false,['verify']);
    return true;
  }catch{return false;}
}
async function allowed(db,bucket,max,now){
  const span=300000,period=Math.floor(now/span);
  const id=await digest(period+'\0'+bucket);
  const until=(period+1)*span;
  if(crypto.getRandomValues(new Uint8Array(1))[0]<8)
    await db.prepare('DELETE FROM account_limits WHERE until<=?').bind(now).run();
  return !!await db.prepare('INSERT INTO account_limits(id,hits,until) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits')
    .bind(id,until,max).first();
}
