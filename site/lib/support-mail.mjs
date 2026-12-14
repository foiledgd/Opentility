// Server-only mail adapters. Never derive the destination or credentials from a
// public request. Configure them in hosting secrets, never in frontend files.
const email=value=>typeof value==='string'&&value.length<=254&&/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,63}$/.test(value);
const site='https://opentility.kamiliscool.com/';
const uuid='[A-Fa-f0-9]{8}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{4}-[A-Fa-f0-9]{12}';
const wixWebhook=new RegExp('^https://manage\\.wix\\.com/_api/webhook-trigger/report/'+uuid+'/'+uuid+'$');
function config(env) {
  if (!email(env?.SUPPORT_EMAIL_TO)) return null;
  if (env.SUPPORT_EMAIL_PROVIDER==='wix-webhook') {
    // Treat the webhook address as a server secret. An exact URL allowlist also
    // rejects credentials, redirects, query strings and normalization tricks.
    const url=env.SUPPORT_EMAIL_WEBHOOK_URL;
    return typeof url==='string'&&wixWebhook.exec(url)?.[0]===url?{provider:'wix-webhook',to:env.SUPPORT_EMAIL_TO,url}:null;
  }
  if (env.SUPPORT_EMAIL_PROVIDER==='formsubmit') return {provider:'formsubmit',to:env.SUPPORT_EMAIL_TO,verified:env.SUPPORT_EMAIL_FORM_VERIFIED==='true'};
  if (env.SUPPORT_EMAIL_PROVIDER!=='resend' || !email(env.SUPPORT_EMAIL_FROM) ||
      typeof env.SUPPORT_EMAIL_API_KEY!=='string' || !/^[A-Za-z0-9_-]{12,256}$/.test(env.SUPPORT_EMAIL_API_KEY)) return null;
  return {provider:'resend',to:env.SUPPORT_EMAIL_TO,from:env.SUPPORT_EMAIL_FROM,key:env.SUPPORT_EMAIL_API_KEY};
}
export function supportEmailEnabled(env) {
  const settings=config(env);
  return !!settings && (settings.provider!=='formsubmit' || settings.verified);
}
const line=value=>String(value).replace(/[\u0000-\u001f\u007f]/g,' ');
function formFailure(value) {
  // Never log the destination, request, response body, or arbitrary exception text.
  const diagnostic={reason:value.reason};
  if (Number.isInteger(value.status) && value.status>=100 && value.status<=599) diagnostic.status=value.status;
  if (typeof value.code==='string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(value.code)) diagnostic.code=value.code;
  console.error('Opentility support FormSubmit failed',diagnostic);
  return {accepted:false,...diagnostic};
}
async function formSubmit(settings,fields,timeoutMs=25000) {
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),timeoutMs);
  try {
    const response=await fetch('https://formsubmit.co/ajax/'+encodeURIComponent(settings.to),{
      method:'POST',redirect:'manual',signal:controller.signal,
      headers:{'Content-Type':'application/json',Accept:'application/json',Referer:site},
      body:JSON.stringify({...fields,_url:site,_captcha:'false',_template:'table'}),
    });
    if (!response.ok) return formFailure({reason:'http',status:response.status});
    let result;
    try {result=await response.json();}
    catch {return formFailure({reason:'unexpected-response',status:response.status});}
    const accepted=result?.success===true||result?.success==='true';
    if (!accepted) return formFailure({reason:'provider-rejected',status:response.status});
    return {accepted:true,activation:/activat|confirm|verif/i.test(typeof result?.message==='string'?result.message:'')};
  } catch(error) {
    const timedOut=controller.signal.aborted||['AbortError','TimeoutError'].includes(error?.name);
    const code=typeof error?.cause?.code==='string'&&/^[A-Z][A-Z0-9_]{1,63}$/.test(error.cause.code)?error.cause.code:null;
    return formFailure({reason:timedOut?'timeout':'network',...(!timedOut&&code?{code}:{})});
  } finally {clearTimeout(timeout);}
}
async function forwardToWix(settings,fields) {
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);
  try {
    const response=await fetch(settings.url,{
      method:'POST',redirect:'manual',signal:controller.signal,
      headers:{'Content-Type':'application/json',Accept:'application/json'},
      body:JSON.stringify(fields),
    });
    if (!response.ok) {
      console.error('Opentility support Wix webhook failed',{reason:'http',status:response.status});
      return {delivery:'failed'};
    }
    // Wix acknowledges receipt of the automation event, not email acceptance
    // or inbox delivery. The caller persists this distinct state without retry.
    return {delivery:'queued',deliveryState:'forwarded'};
  } catch(error) {
    const timedOut=controller.signal.aborted||['AbortError','TimeoutError'].includes(error?.name);
    console.error('Opentility support Wix webhook failed',{reason:timedOut?'timeout':'network'});
    return {delivery:'unknown'};
  } finally {clearTimeout(timeout);}
}
// Setup-only action. This export is intentionally not mounted on a public route.
// Run once, have the owner click the activation email, then set VERIFIED=true.
// Ordinary support submissions NEVER trigger activation emails while unverified.
export async function requestSupportEmailActivation(env) {
  const settings=config(env);
  if (!settings || settings.provider!=='formsubmit') return {activation:'unconfigured'};
  if (settings.verified) return {activation:'already-verified'};
  const result=await formSubmit(settings,{name:'Opentility Support',_subject:'Activate Opentility support email',
    message:'This is the requested setup test for Opentility support. Use the FormSubmit activation email to approve receiving support messages. No user support request is included.'},15000);
  if (result.accepted) return {activation:'requested'};
  // Setup diagnostics expose only bounded categories/codes, never the recipient,
  // provider response text, request body, or credentials. Public tickets do not
  // return these internal diagnostics. An uncertain result must not auto-retry.
  return {activation:'failed',reason:result.reason,...(result.status?{status:result.status}:{}),...(result.code?{code:result.code}:{})};
}
export async function sendSupportEmail(ticket,env) {
  const settings=config(env);
  if (!settings || (settings.provider==='formsubmit' && !settings.verified)) return {delivery:'queued'};
  if (!ticket || !/^[a-f0-9]{32}$/.test(ticket.ticket||'') || !['bug','device','account','feature','other'].includes(ticket.category) ||
      typeof ticket.subject!=='string' || ticket.subject.length<4 || ticket.subject.length>120 ||
      typeof ticket.message!=='string' || ticket.message.length<10 || ticket.message.length>5000 ||
      (ticket.replyEmail && !email(ticket.replyEmail))) {
    console.error('Opentility support mail failed',{reason:'ticket-validation'});
    return {delivery:'failed'};
  }
  const details=[];
  for (const field of ['appVersion','platform','keyboard','firmware']) {
    if (typeof ticket.diagnostics?.[field]==='string') details.push(field+': '+line(ticket.diagnostics[field]).slice(0,field==='keyboard'?100:64));
  }
  if (settings.provider==='wix-webhook') {
    // Recipient selection is pinned to the configured contact inside Wix, not
    // supplied by this payload. Do not send arbitrary ticket fields or secrets.
    return forwardToWix(settings,{
      ticket:ticket.ticket,category:ticket.category,subject:line(ticket.subject),
      message:ticket.message,replyEmail:ticket.replyEmail||'',
      diagnosticsText:details.join('\n'),managerUrl:site+'#support-inbox',
    });
  }
  const text=['Opentility support request '+ticket.ticket,'Category: '+ticket.category,
    'Reply email: '+(ticket.replyEmail||'Not provided'),'',ticket.message,
    ...(details.length?['','Included device details',...details]:[]),
    '','Submitted through the public Support form. The reply email has not been verified.'].join('\n');
  if (settings.provider==='formsubmit') {
    // FormSubmit does not document provider idempotency. The caller persists
    // each ticket before invoking this once, and never retries unknown delivery.
    const result=await formSubmit(settings,{name:'Opentility Support',ticket:ticket.ticket,
      _subject:'[Opentility] '+line(ticket.subject),message:text,...(ticket.replyEmail?{email:ticket.replyEmail}:{})});
    // A lost/late response does not prove rejection: the provider may already
    // have accepted the email. Keep that outcome distinct and never resend it.
    return {delivery:!result.accepted?(['timeout','network','unexpected-response'].includes(result.reason)?'unknown':'failed'):result.activation?'queued':'emailed'};
  }
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);
  try {
    const response=await fetch('https://api.resend.com/emails',{
      method:'POST',redirect:'manual',signal:controller.signal,
      headers:{Authorization:'Bearer '+settings.key,'Content-Type':'application/json','Idempotency-Key':'opentility-support/'+ticket.ticket},
      body:JSON.stringify({from:'Opentility Support <'+settings.from+'>',to:[settings.to],
        subject:'[Opentility] '+line(ticket.subject),text,...(ticket.replyEmail?{reply_to:ticket.replyEmail}:{})}),
    });
    if (!response.ok) return {delivery:'failed'};
    const result=await response.json();
    if (typeof result?.id!=='string' || !/^[a-zA-Z0-9-]{10,128}$/.test(result.id)) return {delivery:'unknown'};
    return {delivery:'emailed'};
  } catch {
    // A timeout may follow provider acceptance. Persist the unknown outcome;
    // the manager inbox retains the ticket and no automatic resend occurs.
    return {delivery:'unknown'};
  } finally {clearTimeout(timeout);}
}
