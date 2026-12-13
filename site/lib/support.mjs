// Public support submissions are stored before notification. Only a durable
// pending -> sending claim permits an email attempt; uncertain attempts are
// never replayed. An unchanged retry polls the same durable receipt.
const desktop='http://127.0.0.1:56868';
const utf8=new TextEncoder();
const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const plain=(s,min,max)=>typeof s==='string'&&s.trim().length>=min&&s.trim().length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s);
const hash=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(text))),n=>n.toString(16).padStart(2,'0')).join('');
async function readBody(request) {
  if(!request.body || +(request.headers.get('content-length')||0)>24576)throw Error('size');
  const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let text='',size=0;
  try {
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>24576){reader.cancel().catch(()=>{});throw Error('size');}text+=decoder.decode(value,{stream:true});}
    return JSON.parse(text+decoder.decode(),(key,value)=>{if(['__proto__','constructor','prototype'].includes(key))throw Error('invalid');return value;});
  }finally{reader.releaseLock();}
}
function clean(value) {
  if(!object(value)||Object.keys(value).some(k=>!['requestId','category','subject','message','replyEmail','diagnostics'].includes(k))||
    (typeof value.requestId!=='string'||!/^[a-f0-9]{32}$/.test(value.requestId))||!['bug','device','account','feature','other'].includes(value.category)||
    !plain(value.subject,4,120)||/[\r\n]/.test(value.subject)||!plain(value.message,10,5000))throw Error('invalid');
  const replyEmail=value.replyEmail||'';
  if(typeof replyEmail!=='string'||replyEmail.length>254||(replyEmail&&!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,63}$/.test(replyEmail)))throw Error('email');
  let diagnostics=null;
  if(value.diagnostics!==null&&value.diagnostics!==undefined){
    if(!object(value.diagnostics)||Object.keys(value.diagnostics).some(k=>!['appVersion','platform','keyboard','firmware'].includes(k)))throw Error('diagnostics');
    diagnostics={};
    for(const key of ['appVersion','platform','keyboard','firmware']){
      const field=value.diagnostics[key];if(field===undefined)continue;
      if(!plain(field,0,key==='keyboard'?100:64)||/[\r\n]/.test(field))throw Error('diagnostics');diagnostics[key]=field.trim();
    }
  }
  return {requestId:value.requestId,category:value.category,subject:value.subject.trim(),message:value.message.trim(),replyEmail,diagnostics};
}
async function limited(db,scope,max,now) {
  const period=Math.floor(now/600000),id=await hash('support\0'+period+'\0'+scope);
  return !await db.prepare('INSERT INTO account_limits(id,hits,until) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET hits=hits+1 WHERE hits<? RETURNING hits').bind(id,(period+1)*600000,max).first();
}
function receipt(ticket,delivery,duplicate) {
  // Webhook acceptance queues an automation, not a confirmed email. Keep the
  // known deliveryState for installed clients and add optional detail for new UI.
  if(delivery==='forwarded')return {ticket,delivery:'queued',deliveryState:'unknown',notificationState:'forwarded',duplicate};
  const deliveryState=delivery==='emailed'?'accepted':delivery==='failed'?'failed':delivery==='unknown'?'unknown':
    ['pending','sending'].includes(delivery)?'pending':'unconfigured';
  // Keep old installed clients working while newer clients show the precise
  // state. "emailed" means provider acceptance, not confirmed inbox delivery.
  return {ticket,delivery:deliveryState==='accepted'?'emailed':['failed','unknown'].includes(deliveryState)?'failed':'queued',deliveryState,duplicate};
}
async function dispatch(db,ticket,notify) {
  let claimed;
  try {
    claimed=await db.prepare("UPDATE support_tickets SET delivery='sending',updated=? WHERE id=? AND delivery='pending' RETURNING id AS ticket,category,subject,message,reply_email AS replyEmail,diagnostics,created").bind(Date.now(),ticket).first();
  } catch {
    console.error('Opentility support dispatch failed',{stage:'claim'});
    return; // Still pending: an unchanged retry may recover it safely.
  }
  if(!claimed)return;
  let delivery='unknown';
  try {
    claimed.diagnostics=claimed.diagnostics?JSON.parse(claimed.diagnostics):null;
    const result=await notify(claimed);
    if(result?.delivery==='queued'&&result.deliveryState==='forwarded')delivery='forwarded';
    else if(['emailed','failed','unknown','queued'].includes(result?.delivery))delivery=result.delivery;
  } catch {
    // The provider may already have accepted the request. Never send again.
    delivery='unknown';
  }
  try {
    await db.prepare("UPDATE support_tickets SET delivery=?,updated=? WHERE id=? AND delivery='sending'").bind(delivery,Date.now(),ticket).run();
  } catch {
    // The durable sending claim still prevents another email. A later poll
    // exposes a stale claim as unknown instead of presenting the save as failed.
    console.error('Opentility support dispatch failed',{stage:'status'});
  }
}
function schedule(db,ticket,options) {
  if(typeof options.notify!=='function'||typeof options.waitUntil!=='function'||options.emailEnabled!==true)return;
  let registered=false;
  const task=Promise.resolve().then(()=>registered?dispatch(db,ticket,options.notify):undefined);
  try {
    options.waitUntil(task);
    registered=true;
  } catch {
    // Do not start an untracked provider request if the hosting context is gone.
    // The pending ticket can be claimed by the next identical POST.
    console.error('Opentility support dispatch failed',{stage:'schedule'});
  }
}
async function existingReceipt(db,ticket,previous,options) {
  let delivery=previous.delivery;
  if(delivery==='sending'&&previous.updated<=Date.now()-60000){
    delivery='unknown';
    try {
      await db.prepare("UPDATE support_tickets SET delivery='unknown',updated=? WHERE id=? AND delivery='sending' AND updated<=?").bind(Date.now(),ticket,Date.now()-60000).run();
    } catch { /* The response can still report the uncertain, stale attempt. */ }
  }
  if(delivery==='pending')schedule(db,ticket,options);
  return receipt(ticket,delivery,true);
}
export async function serveSupport(request,db,options={}) {
  const origin=request.headers.get('Origin'),local=origin===desktop,site=new URL(request.url);
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff','Vary':'Origin',...(local?{'Access-Control-Allow-Origin':desktop,'Access-Control-Allow-Methods':'GET, POST, OPTIONS','Access-Control-Allow-Headers':'Content-Type, X-Opentility','Access-Control-Max-Age':'600'}:{})};
  const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers});
  const fail=(error,status=400)=>reply({error},status);
  const same=origin===site.origin||(!origin&&request.headers.get('Sec-Fetch-Site')==='same-origin');
  if(!same&&!local)return fail('origin',403);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method==='GET')return reply({emailEnabled:options.emailEnabled===true});
  if(request.method!=='POST')return fail('method',405);
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||'')||request.headers.get('X-Opentility')!=='1')return fail('format',415);
  if(!db)return fail('offline',503);
  let input;
  try {input=clean(await readBody(request));}catch(e){return fail(['size','email','diagnostics'].includes(e.message)?e.message:'invalid',e.message==='size'?413:400);}
  try {
    const fingerprint=await hash(JSON.stringify(input)),now=Date.now();
    const previous=await db.prepare('SELECT fingerprint,delivery,updated FROM support_tickets WHERE id=?').bind(input.requestId).first();
    if(previous)return previous.fingerprint===fingerprint?reply(await existingReceipt(db,input.requestId,previous,options)):fail('conflict',409);
    // Rate buckets retain only a short-lived hash, never the source IP itself.
    const ip=request.headers.get('CF-Connecting-IP')||'unknown';
    if(await limited(db,'ip:'+ip,3,now)||await limited(db,'global',100,now))return fail('limit',429);
    await db.prepare('DELETE FROM account_limits WHERE until<=?').bind(now).run();
    const delivery=options.emailEnabled===true?'pending':'queued';
    const created=await db.prepare('INSERT OR IGNORE INTO support_tickets(id,fingerprint,category,subject,message,reply_email,diagnostics,created,updated,status,delivery) VALUES(?,?,?,?,?,?,?,?,?,\'open\',?)').bind(input.requestId,fingerprint,input.category,input.subject,input.message,input.replyEmail,input.diagnostics?JSON.stringify(input.diagnostics):null,now,now,delivery).run();
    if(!created.meta.changes){
      const duplicate=await db.prepare('SELECT fingerprint,delivery,updated FROM support_tickets WHERE id=?').bind(input.requestId).first();
      return duplicate?.fingerprint===fingerprint?reply(await existingReceipt(db,input.requestId,duplicate,options)):fail('conflict',409);
    }
    if(delivery==='pending')schedule(db,input.requestId,options);
    return reply(receipt(input.requestId,delivery,false),201);
  }catch{return fail('offline',503);}
}
