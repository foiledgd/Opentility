// Exercise native Workerd fetch validation. All outbound requests are mocked;
// this test cannot send email, activate a recipient, or contact a provider.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Miniflare,Log,LogLevel} from 'miniflare';
const moduleSource=readFileSync(new URL('../lib/support-mail.mjs',import.meta.url),'utf8');
const testTicket={ticket:'ab'.repeat(16),category:'bug',subject:'Worker test message',message:'This is controlled test fixture data.',replyEmail:'reply@example.net',diagnostics:{appVersion:'6.6.0',token:'excluded'}};
const providers={
  formsubmit:{SUPPORT_EMAIL_PROVIDER:'formsubmit',SUPPORT_EMAIL_TO:'owner@example.com',SUPPORT_EMAIL_FORM_VERIFIED:'true'},
  resend:{SUPPORT_EMAIL_PROVIDER:'resend',SUPPORT_EMAIL_TO:'owner@example.com',SUPPORT_EMAIL_FROM:'support@example.com',SUPPORT_EMAIL_API_KEY:'re_test_for_local_unit_tests_only'},
  'wix-webhook':{SUPPORT_EMAIL_PROVIDER:'wix-webhook',SUPPORT_EMAIL_TO:'owner@example.com',SUPPORT_EMAIL_WEBHOOK_URL:'https://manage.wix.com/_api/webhook-trigger/report/11111111-2222-4333-8444-555555555555/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee'},
};
const script=moduleSource+'\nconst testTicket='+JSON.stringify(testTicket)+';\nconst providers='+JSON.stringify(providers)+`;\nexport default {async fetch(request) {
  const query=new URL(request.url).searchParams;
  const env={...providers[query.get('provider')||'formsubmit']};
  if (query.has('unverified')) env.SUPPORT_EMAIL_FORM_VERIFIED='false';
  if (query.has('badWebhook')) env.SUPPORT_EMAIL_WEBHOOK_URL='https://untrusted.example/';
  const value=await sendSupportEmail(testTicket,env);
  return Response.json(value);
}};`;

test('Support mail runs in Workerd for every provider with bounded, fixed requests',async()=>{
  const calls=[];
  const worker=new Miniflare({modules:true,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],script,log:new Log(LogLevel.NONE),
    outboundService:async request=>{
      const body=await request.json();
      calls.push({url:request.url,method:request.method,headers:Object.fromEntries(request.headers),body});
      return Response.json(request.url.startsWith('https://formsubmit.co/')?{success:'true',message:'Form submitted successfully.'}:{id:'12345678-abcd-4444-9999-123456789012'});
    },
  });
  try {
    for (const provider of ['formsubmit','resend','wix-webhook']) {
      const result=await worker.dispatchFetch('http://localhost/support-test?provider='+provider);
      assert.deepEqual(await result.json(),provider==='wix-webhook'?{delivery:'queued',deliveryState:'forwarded'}:{delivery:'emailed'});
    }
    assert.equal(calls.length,3);
    assert.equal(calls[0].url,'https://formsubmit.co/ajax/owner%40example.com');
    assert.equal(calls[0].method,'POST');
    assert.equal(calls[0].headers['content-type'],'application/json');
    assert.equal(calls[0].headers.accept,'application/json');
    assert.equal(calls[0].headers.referer,'https://opentility.kamiliscool.com/');
    assert.equal(calls[0].body._url,'https://opentility.kamiliscool.com/');
    assert.equal(calls[0].body._cc,undefined);
    assert.equal(calls[0].body._autoresponse,undefined);
    assert.doesNotMatch(calls[0].body.message,/excluded/);
    assert.equal(calls[1].url,'https://api.resend.com/emails');
    assert.deepEqual(calls[1].body.to,['owner@example.com']);
    assert.equal(calls[1].headers['idempotency-key'],'opentility-support/'+testTicket.ticket);
    assert.equal(calls[2].url,providers['wix-webhook'].SUPPORT_EMAIL_WEBHOOK_URL);
    assert.deepEqual(calls[2].body,{ticket:testTicket.ticket,category:'bug',subject:testTicket.subject,message:testTicket.message,
      replyEmail:'reply@example.net',diagnosticsText:'appVersion: 6.6.0',managerUrl:'https://opentility.kamiliscool.com/#support-inbox'});
    assert.equal(calls[2].headers.authorization,undefined);
    assert.doesNotMatch(JSON.stringify(calls[2].body),/owner@example|excluded|webhook-trigger/);
    const queued=await worker.dispatchFetch('http://localhost/support-test?provider=formsubmit&unverified=1');
    assert.deepEqual(await queued.json(),{delivery:'queued'});
    const invalid=await worker.dispatchFetch('http://localhost/support-test?provider=wix-webhook&badWebhook=1');
    assert.deepEqual(await invalid.json(),{delivery:'queued'});
    assert.equal(calls.length,3);
  } finally {await worker.dispose();}
});

test('Workerd mail adapters reject redirects and malformed responses without retrying',async()=>{
  let responseStatus=302,responseBody='',calls=0;
  const worker=new Miniflare({modules:true,compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],script,log:new Log(LogLevel.NONE),
    outboundService:async request=>{
      calls++;
      assert.doesNotMatch(request.url,/untrusted/);
      return new Response(responseBody,{status:responseStatus,headers:{Location:'https://untrusted.example/collect','Content-Type':'application/json'}});
    },
  });
  try {
    for (const provider of ['formsubmit','resend','wix-webhook']) {
      responseStatus=302;responseBody='';
      const before=calls;
      assert.deepEqual(await (await worker.dispatchFetch('http://localhost/support-test?provider='+provider)).json(),{delivery:'failed'});
      assert.equal(calls,before+1);
      responseStatus=200;responseBody='<html>unexpected provider response</html>';
      assert.deepEqual(await (await worker.dispatchFetch('http://localhost/support-test?provider='+provider)).json(),provider==='wix-webhook'?{delivery:'queued',deliveryState:'forwarded'}:{delivery:'unknown'});
      assert.equal(calls,before+2);
    }
  } finally {await worker.dispose();}
});
