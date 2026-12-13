const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../web/manager.js'),'utf8');
const V=Function(source+'\nreturn managerView;')();
const post={number:7,author:{target:'opaque-author',handle:'@Writer',label:'Guest',banned:false,protected:false},created:1797000000000,payload:{name:'Neon',kind:'lighting',description:'Custom palette'},removed:false,reports:0};
test('manager views escape user-controlled content and do not make links from preset text',()=>{
 const hostile='<img src=x onerror=alert(1)><script>bad()</script>';
 const p={...post,author:{...post.author,handle:hostile},payload:{name:hostile,description:hostile,kind:'keyboard'},reason:hostile};
 const html=V.list('posts',{items:[p],more:false});
 assert.ok(!html.includes('<img'));assert.ok(!html.includes('<script'));assert.ok(!html.includes('<a '));
 assert.match(html,/&lt;img/);assert.match(html,/Remove preset/);assert.match(html,/Ban author/);
 const people=V.list('members',{items:[{...p.author,created:p.created,reason:hostile,presets:1}],more:false});
 assert.ok(!people.includes('<img'));assert.ok(!people.includes('<script'));
 const tickets=V.list('tickets',{items:[{ticket:'case-1',subject:hostile,category:hostile,created:p.created,status:'open',delivery:'pending'}],more:false});
 assert.ok(!tickets.includes('<img'));assert.ok(!tickets.includes('<script'));assert.match(tickets,/Email pending/);
});
test('manager protected accounts cannot produce ban requests and have disabled controls',()=>{
 const member={target:'manager-owner',handle:'@Manager',protected:true,banned:false};
 assert.throws(()=>V.mutation('ban',member,'Bad content'),/protected/);
 assert.throws(()=>V.mutation('unban',member,'Appeal accepted'),/protected/);
 const html=V.list('members',{items:[member],more:false});assert.match(html,/disabled title="Manager account"/);
 const preset=V.list('posts',{items:[{...post,author:member}],more:false});assert.match(preset,/disabled title="Manager account"/);
});
test('only supported explicit manager mutations are constructed with bounded reasons',()=>{
 assert.deepEqual(V.mutation('remove',post,'  Spam content  '),{action:'remove',fields:{number:7,reason:'Spam content'}});
 assert.deepEqual(V.mutation('dismiss-reports',post,'Reports reviewed'),{action:'dismiss-reports',fields:{number:7,reason:'Reports reviewed'}});
 assert.deepEqual(V.mutation('restore',post,'Reviewed appeal'),{action:'restore',fields:{number:7,reason:'Reviewed appeal'}});
 assert.deepEqual(V.mutation('ban',post.author,'Spam repeats'),{action:'ban',fields:{target:'opaque-author',reason:'Spam repeats'}});
 assert.deepEqual(V.mutation('ticket-close',{ticket:'case-1'},'Resolved'),{action:'ticket-close',fields:{ticket:'case-1',reason:'Resolved'}});
 for(const reason of ['', ' x ', 'a'.repeat(241)])assert.throws(()=>V.mutation('remove',post,reason),/reason/);
 for(const name of ['delete-account','grant-manager','remove-all','fetch'])assert.throws(()=>V.mutation(name,post,'Do this'),/no longer available/);
 assert.throws(()=>V.mutation('remove',{number:-1},'Do this'),/no longer available/);
 assert.throws(()=>V.mutation('ban',{target:123},'Do this'),/no longer available/);
});
test('manager lists fail visibly on malformed or unbounded responses',()=>{
 for(const payload of [null,{}, {items:[],more:'true'},{items:Array(31).fill(post),more:true}])assert.throws(()=>V.list('posts',payload),/could not be read/);
 assert.match(V.list('posts',{items:[],more:false}),/No shared presets match/);
 assert.match(V.list('members',{items:[],more:false}),/No people match/);
 assert.match(V.list('tickets',{items:[],more:false}),/No support requests/);
});


test('reported or banned presets remain visibly hidden until their own restriction is cleared',()=>{
 const html=V.list('posts',{items:[{...post,reports:3,removed:true,author:{...post.author,banned:true}}],more:false});
 assert.match(html,/Hidden by reports/);assert.match(html,/Hidden: author banned/);
 assert.match(html,/Restore preset/);assert.match(html,/Dismiss reports/);assert.match(html,/Unban author/);
});


test('support delivery labels match the backend queue states',()=>{
 assert.equal(V.delivery('emailed'),'Email sent');
 assert.equal(V.delivery('queued'),'Email pending');
 assert.equal(V.delivery('forwarded'),'Email queued');
 assert.equal(V.delivery('failed'),'Email failed');
 assert.equal(V.delivery('unconfigured'),'Email not configured');
 assert.equal(V.delivery('unknown'),'In support inbox');
});
