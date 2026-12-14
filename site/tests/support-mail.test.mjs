import test from 'node:test';
import assert from 'node:assert/strict';
import {supportEmailEnabled,sendSupportEmail} from '../lib/support-mail.mjs';
const config={SUPPORT_EMAIL_PROVIDER:'resend',SUPPORT_EMAIL_TO:'owner@example.com',SUPPORT_EMAIL_FROM:'support@example.com',SUPPORT_EMAIL_API_KEY:'re_test_for_local_unit_tests_only'};
const ticket={ticket:'ab'.repeat(16),category:'bug',subject:'Macro verification',message:'A macro could not be assigned.',replyEmail:'reply@example.net',diagnostics:{keyboard:'Keyboard',token:'secret'},created:0};
const wixUrl='https://manage.wix.com/_api/webhook-trigger/report/11111111-2222-4333-8444-555555555555/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const wixConfig={SUPPORT_EMAIL_PROVIDER:'wix-webhook',SUPPORT_EMAIL_TO:'owner@example.com',SUPPORT_EMAIL_WEBHOOK_URL:wixUrl};
test('email is unavailable until server-only provider settings are configured',async()=>{
  assert.equal(supportEmailEnabled({}),false);
  assert.deepEqual(await sendSupportEmail(ticket,{}),{delivery:'queued'});
  for (const change of [{SUPPORT_EMAIL_TO:'a@b.com,c@d.com'},{SUPPORT_EMAIL_API_KEY:'bad\r\nkey'},{SUPPORT_EMAIL_PROVIDER:'arbitrary'}])
    assert.equal(supportEmailEnabled({...config,...change}),false);
  assert.equal(supportEmailEnabled(config),true);
});
test('provider receives only fixed recipient, plain text and ticket idempotency',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async(...args)=>{calls.push(args);return Response.json({id:'12345678-abcd-4444-9999-123456789012'});});
  const result=await sendSupportEmail({...ticket,to:'attacker@example.net',from:'other@example.net'},config);
  assert.deepEqual(result,{delivery:'emailed'});
  assert.equal(calls.length,1);
  assert.equal(calls[0][0],'https://api.resend.com/emails');
  const request=calls[0][1],body=JSON.parse(request.body);
  assert.deepEqual(body.to,['owner@example.com']);
  assert.equal(body.from,'Opentility Support <support@example.com>');
  assert.equal(body.reply_to,'reply@example.net');
  assert.equal(body.html,undefined);
  assert.doesNotMatch(body.text,/secret/);
  assert.equal(request.headers['Idempotency-Key'],'opentility-support/'+ticket.ticket);
  assert.equal(request.redirect,'manual');
});
test('provider rejections and unknown delivery are not reported as emailed or retried',async t=>{
  for (const outcome of ['network','reject','malformed']) {
    let calls=0;
    const mock=t.mock.method(globalThis,'fetch',async()=>{calls++;if(outcome==='network')throw Error('network');return outcome==='reject'?new Response('',{status:403}):Response.json({});});
    assert.deepEqual(await sendSupportEmail(ticket,config),{delivery:outcome==='reject'?'failed':'unknown'});
    assert.equal(calls,1);
    mock.mock.restore();
  }
});
test('malformed ticket does not reach the email provider',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('must not send');});
  for (const changed of [{ticket:'bad'},{replyEmail:'reply@example.net\r\nBcc:other@example.com'},{message:'x'.repeat(5001)}])
    assert.deepEqual(await sendSupportEmail({...ticket,...changed},config),{delivery:'failed'});
  assert.equal(fetch.mock.callCount(),0);
});

test('unverified FormSubmit saves requests without sending activation emails',async t=>{
  const env={SUPPORT_EMAIL_PROVIDER:'formsubmit',SUPPORT_EMAIL_TO:'owner@example.com'};
  const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('must not send');});
  for (const flag of [undefined,false,'false','TRUE','1']) {
    const settings={...env,SUPPORT_EMAIL_FORM_VERIFIED:flag};
    assert.equal(supportEmailEnabled(settings),false);
    assert.deepEqual(await sendSupportEmail(ticket,settings),{delivery:'queued'});
  }
  assert.equal(fetch.mock.callCount(),0);
});
test('setup activation is explicit, fixed recipient, and contains no user request',async t=>{
  const {requestSupportEmailActivation}=await import('../lib/support-mail.mjs');
  const calls=[];
  t.mock.method(globalThis,'fetch',async(...args)=>{calls.push(args);return Response.json({success:'true',message:'Please activate your form.'});});
  const env={SUPPORT_EMAIL_PROVIDER:'formsubmit',SUPPORT_EMAIL_TO:'owner@example.com'};
  assert.deepEqual(await requestSupportEmailActivation(env),{activation:'requested'});
  assert.equal(calls.length,1);
  assert.equal(calls[0][0],'https://formsubmit.co/ajax/owner%40example.com');
  const body=JSON.parse(calls[0][1].body);
  assert.equal(body._subject,'Activate Opentility support email');
  assert.equal(body._url,'https://opentility.kamiliscool.com/');
  assert.equal(body._cc,undefined);
  assert.equal(body._webhook,undefined);
  assert.equal(body.email,undefined);
  assert.doesNotMatch(body.message,/Macro|verification fails|reply@example/);
  assert.equal(supportEmailEnabled(env),false);
  assert.deepEqual(await requestSupportEmailActivation({...env,SUPPORT_EMAIL_FORM_VERIFIED:'true'}),{activation:'already-verified'});
  assert.equal(calls.length,1);
});
test('verified FormSubmit sends only to configured owner and checks provider acceptance',async t=>{
  const env={SUPPORT_EMAIL_PROVIDER:'formsubmit',SUPPORT_EMAIL_TO:'owner@example.com',SUPPORT_EMAIL_FORM_VERIFIED:'true'};
  assert.equal(supportEmailEnabled(env),true);
  const calls=[];
  t.mock.method(globalThis,'fetch',async(...args)=>{calls.push(args);return Response.json({success:true,message:'Thanks! Form submitted successfully.'});});
  assert.deepEqual(await sendSupportEmail({...ticket,_cc:'attacker@example.net',_webhook:'https://example.net'},env),{delivery:'emailed'});
  const body=JSON.parse(calls[0][1].body);
  assert.equal(calls[0][0],'https://formsubmit.co/ajax/owner%40example.com');
  assert.equal(calls[0][1].redirect,'manual');
  assert.equal(body.email,'reply@example.net');
  assert.equal(body._cc,undefined);
  assert.equal(body._webhook,undefined);
  assert.equal(body._autoresponse,undefined);
  assert.equal(body._captcha,'false');
  assert.equal(body.ticket,ticket.ticket);
  assert.doesNotMatch(body.message,/secret/);
});
test('FormSubmit activation, failure and malformed receipts never claim emailed',async t=>{
  const env={SUPPORT_EMAIL_PROVIDER:'formsubmit',SUPPORT_EMAIL_TO:'owner@example.com',SUPPORT_EMAIL_FORM_VERIFIED:'true'};
  for (const [response,delivery] of [[{success:true,message:'Please confirm your email'},'queued'],[{success:false},'failed'],[{},'failed'],[{success:'false'},'failed']]) {
    const mock=t.mock.method(globalThis,'fetch',async()=>Response.json(response));
    assert.deepEqual(await sendSupportEmail(ticket,env),{delivery});
    assert.equal(mock.mock.callCount(),1);
    mock.mock.restore();
  }
  const mock=t.mock.method(globalThis,'fetch',async()=>{throw Error('network');});
  assert.deepEqual(await sendSupportEmail(ticket,env),{delivery:'unknown'});
  assert.equal(mock.mock.callCount(),1);
});

test('setup failures expose safe diagnostics without recipient or provider text',async t=>{
  const {requestSupportEmailActivation}=await import('../lib/support-mail.mjs');
  const env={SUPPORT_EMAIL_PROVIDER:'formsubmit',SUPPORT_EMAIL_TO:'private-owner@example.com'};
  const cases=[
    [()=>new Response('private-owner@example.com credentials secret',{status:403}),{activation:'failed',reason:'http',status:403}],
    [()=>new Response('<html>private-owner@example.com</html>',{status:200}),{activation:'failed',reason:'unexpected-response',status:200}],
    [()=>Response.json({success:false,message:'private-owner@example.com'}),{activation:'failed',reason:'provider-rejected',status:200}],
    [()=>{throw new DOMException('private-owner@example.com','AbortError');},{activation:'failed',reason:'timeout'}],
    [()=>{throw new TypeError('private-owner@example.com',{cause:{code:'ECONNRESET'}});},{activation:'failed',reason:'network',code:'ECONNRESET'}],
    [()=>{throw new TypeError('private-owner@example.com',{cause:{code:'private-owner@example.com'}});},{activation:'failed',reason:'network'}],
  ];
  for (const [reply,expected] of cases) {
    const mock=t.mock.method(globalThis,'fetch',async()=>reply());
    const result=await requestSupportEmailActivation(env);
    assert.deepEqual(result,expected);
    assert.doesNotMatch(JSON.stringify(result),/private-owner|secret|credentials/);
    assert.equal(mock.mock.callCount(),1);
    mock.mock.restore();
  }
});

test('Worker-compatible manual redirects never follow or accept provider redirects',async t=>{
  const {requestSupportEmailActivation}=await import('../lib/support-mail.mjs');
  const form={SUPPORT_EMAIL_PROVIDER:'formsubmit',SUPPORT_EMAIL_TO:'owner@example.com',SUPPORT_EMAIL_FORM_VERIFIED:'true'};
  for (const settings of [config,form]) {
    for (const status of [301,302,303,307,308]) {
      const calls=[];
      const mock=t.mock.method(globalThis,'fetch',async(url,options)=>{
        calls.push({url,options});
        assert.equal(options.redirect,'manual');
        return new Response('',{status,headers:{Location:'https://untrusted.example/collect'}});
      });
      assert.deepEqual(await sendSupportEmail(ticket,settings),{delivery:'failed'});
      assert.equal(calls.length,1);
      assert.doesNotMatch(calls[0].url,/untrusted/);
      mock.mock.restore();
    }
  }
  const mock=t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(options.redirect,'manual');
    return new Response('',{status:302,headers:{Location:'https://untrusted.example/collect'}});
  });
  assert.deepEqual(await requestSupportEmailActivation({...form,SUPPORT_EMAIL_FORM_VERIFIED:'false'}),{activation:'failed',reason:'http',status:302});
  assert.equal(mock.mock.callCount(),1);
});

test('FormSubmit server failure logs contain only safe categories and codes',async t=>{
  const errors=[];
  t.mock.method(console,'error',(...args)=>errors.push(args));
  const env={SUPPORT_EMAIL_PROVIDER:'formsubmit',SUPPORT_EMAIL_TO:'private-owner@example.com',SUPPORT_EMAIL_FORM_VERIFIED:'true'};
  const mock=t.mock.method(globalThis,'fetch',async()=>Response.json({success:false,message:'private-owner@example.com secret private support text'}));
  assert.deepEqual(await sendSupportEmail({...ticket,message:'private support text'},env),{delivery:'failed'});
  assert.deepEqual(errors,[['Opentility support FormSubmit failed',{reason:'provider-rejected',status:200}]]);
  assert.doesNotMatch(JSON.stringify(errors),/private-owner|secret|private support text/);
  mock.mock.restore();
  errors.length=0;
  assert.deepEqual(await sendSupportEmail({...ticket,ticket:'bad'},env),{delivery:'failed'});
  assert.deepEqual(errors,[['Opentility support mail failed',{reason:'ticket-validation'}]]);
});

test('FormSubmit gets a bounded background window and timeout stays unknown without resend',async t=>{
  const env={SUPPORT_EMAIL_PROVIDER:'formsubmit',SUPPORT_EMAIL_TO:'owner@example.com',SUPPORT_EMAIL_FORM_VERIFIED:'true'};
  let expire,delay,calls=0;
  t.mock.method(globalThis,'setTimeout',(fn,ms)=>{expire=fn;delay=ms;return 1;});
  t.mock.method(globalThis,'clearTimeout',()=>{});
  t.mock.method(console,'error',()=>{});
  t.mock.method(globalThis,'fetch',async(url,{signal})=>{
    calls++;
    return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new DOMException('Timed out','AbortError')),{once:true}));
  });
  const pending=sendSupportEmail(ticket,env);
  assert.equal(delay,25000);
  expire();
  assert.deepEqual(await pending,{delivery:'unknown'});
  assert.equal(calls,1);
});

test('Wix forwarding requires an exact server-only webhook URL and fixed recipient configuration',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('must not send');});
  const badUrls=[undefined,null,{},'',wixUrl+'/',wixUrl+'?to=other@example.com',wixUrl+'#secret',wixUrl+'\n',
    ' '+wixUrl,wixUrl.replace('https:','http:'),wixUrl.replace('manage.wix.com','other.example'),
    wixUrl.replace('manage.wix.com','manage.wix.com.other.example'),wixUrl.replace('manage.wix.com','user:pass@manage.wix.com'),
    wixUrl.replace('manage.wix.com','manage.wix.com:443'),wixUrl.replace('/_api/','/_api/../_api/'),
    wixUrl.replace('/report/','/report%2F'),wixUrl.replace('11111111-2222-4333-8444-555555555555','not-a-uuid')];
  for (const url of badUrls) {
    const env={...wixConfig,SUPPORT_EMAIL_WEBHOOK_URL:url};
    assert.equal(supportEmailEnabled(env),false);
    assert.deepEqual(await sendSupportEmail(ticket,env),{delivery:'queued'});
  }
  assert.equal(supportEmailEnabled({...wixConfig,SUPPORT_EMAIL_TO:'owner@example.com,other@example.com'}),false);
  assert.equal(supportEmailEnabled(wixConfig),true);
  assert.equal(fetch.mock.callCount(),0);
});

test('Wix receives only ticket fields and never receives a recipient or client-supplied destination',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async(...args)=>{calls.push(args);return new Response(null,{status:204});});
  const result=await sendSupportEmail({...ticket,to:'attacker@example.net',recipientEmail:'attacker@example.net',
    managerUrl:'https://untrusted.example/',webhookUrl:'https://untrusted.example/',SUPPORT_EMAIL_WEBHOOK_URL:'https://untrusted.example/'},wixConfig);
  assert.deepEqual(result,{delivery:'queued',deliveryState:'forwarded'});
  assert.equal(calls.length,1);
  assert.equal(calls[0][0],wixUrl);
  const request=calls[0][1],body=JSON.parse(request.body);
  assert.equal(request.method,'POST');
  assert.equal(request.redirect,'manual');
  assert.deepEqual(request.headers,{'Content-Type':'application/json',Accept:'application/json'});
  assert.deepEqual(body,{ticket:ticket.ticket,category:'bug',subject:ticket.subject,message:ticket.message,
    replyEmail:'reply@example.net',diagnosticsText:'keyboard: Keyboard',managerUrl:'https://opentility.kamiliscool.com/#support-inbox'});
  assert.doesNotMatch(JSON.stringify(body),/owner@example|attacker|untrusted|secret|webhook-trigger/);
});

test('Wix acknowledges forwarding only; redirects and errors are never accepted or retried',async t=>{
  t.mock.method(console,'error',()=>{});
  for (const status of [200,202,204,301,302,303,307,308,400,403,429,500]) {
    const mock=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status,headers:{Location:'https://untrusted.example/'}}));
    assert.deepEqual(await sendSupportEmail(ticket,wixConfig),status<300?{delivery:'queued',deliveryState:'forwarded'}:{delivery:'failed'});
    assert.equal(mock.mock.callCount(),1);
    mock.mock.restore();
  }
});

test('Wix timeout is bounded to eight seconds and failure diagnostics reveal no ticket or webhook secret',async t=>{
  let expire,delay,calls=0,cleared;
  const errors=[];
  t.mock.method(console,'error',(...args)=>errors.push(args));
  t.mock.method(globalThis,'setTimeout',(fn,ms)=>{expire=fn;delay=ms;return 77;});
  t.mock.method(globalThis,'clearTimeout',value=>{cleared=value;});
  const fetch=t.mock.method(globalThis,'fetch',async(url,{signal})=>{
    calls++;
    return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error(wixUrl+' '+ticket.message)),{once:true}));
  });
  const pending=sendSupportEmail(ticket,wixConfig);
  assert.equal(delay,8000);
  expire();
  assert.deepEqual(await pending,{delivery:'unknown'});
  assert.equal(calls,1);
  assert.equal(cleared,77);
  assert.deepEqual(errors,[['Opentility support Wix webhook failed',{reason:'timeout'}]]);
  fetch.mock.restore();
  t.mock.method(globalThis,'fetch',async()=>{throw Error(wixUrl+' '+ticket.message);});
  assert.deepEqual(await sendSupportEmail(ticket,wixConfig),{delivery:'unknown'});
  assert.deepEqual(errors[1],['Opentility support Wix webhook failed',{reason:'network'}]);
  assert.doesNotMatch(JSON.stringify(errors),/webhook-trigger|aaaaaaaa|assigned|owner@example/);
});

test('Wix ticket validation prevents malformed content from reaching the webhook',async t=>{
  t.mock.method(console,'error',()=>{});
  const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('must not send');});
  for (const invalid of [{ticket:'bad'},{replyEmail:'reply@example.net\r\nBcc:other@example.com'},{message:'x'.repeat(5001)}])
    assert.deepEqual(await sendSupportEmail({...ticket,...invalid},wixConfig),{delivery:'failed'});
  assert.equal(fetch.mock.callCount(),0);
});
