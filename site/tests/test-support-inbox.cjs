const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');

const source=readFileSync(join(__dirname,'../web/manager.js'),'utf8');
const signInMessage='Sign in with a manager account to open the support inbox.';
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done});return {promise,resolve}};

function eventTarget(){
  const listeners=new Map();
  return {
    addEventListener(name,handler){
      if(!listeners.has(name))listeners.set(name,[]);
      listeners.get(name).push(handler);
    },
    dispatch(name,event={}){for(const handler of listeners.get(name)||[])handler(event)},
  };
}

function element(){
  const nodes=new Map();
  return {...eventTarget(),innerHTML:'',dataset:{},isConnected:true,hidden:false,
    setAttribute(){},querySelectorAll(){return []},
    querySelector(selector){
      if(!nodes.has(selector))nodes.set(selector,{innerHTML:'',textContent:'',value:'',hidden:false,
        classList:{toggle(){}},focus(){}});
      return nodes.get(selector);
    },
  };
}

function app({hash='#support-inbox',role='manager',more=false}={}){
  const jobs=[],requests=[],signIns=[],modals=[],replacements=[];
  const location={hash,pathname:'/editor',search:'?theme=dark'};
  const history={state:null,replaceState(state,_title,url){
    this.state=state;replacements.push(url);
    const parsed=new URL(url,'https://opentility.example'+location.pathname+location.search+location.hash);
    location.pathname=parsed.pathname;location.search=parsed.search;location.hash=parsed.hash;
  }};
  const window={...eventTarget(),location,history};
  let current=null,body=null;
  const dlg={...eventTarget(),open:false,close(){
    this.open=false;
    // Native dialog close events arrive after modal() has reopened its replacement.
    jobs.push(()=>this.dispatch('close'));
  }};
  function modal(title,content){
    if(dlg.open)dlg.close();
    if(body)body.isConnected=false;
    current=content.includes('manager-body')?'manager':content.includes('ac-body')?'account':'other';
    body=element();body.innerHTML=content;dlg.open=true;modals.push(title);
  }
  const accounts={
    isManager:()=>role==='manager',
    open(message){signIns.push(message);modal('Account','<div class="ac-body"></div>')},
    async manager(action,fields){requests.push({action,fields:structuredClone(fields)});return {items:[],more}},
  };
  const context=vm.createContext({accounts,window,location,history,dlg,modal,busy:false,
    $:selector=>selector==='.manager-body'&&current==='manager'?body:
      selector==='.ac-body'&&current==='account'?body:null,
    queueMicrotask:callback=>jobs.push(callback),console,
  });
  vm.runInContext(source+'\nglobalThis.testManager=manager;',context,{filename:'web/manager.js'});
  return {manager:context.testManager,location,dlg,requests,signIns,modals,replacements,jobs,
    setRole(value){role=value},
    changeHash(value){location.hash=value;window.dispatch('hashchange')},
    replaceDialog(){modal('Other settings','<div class="other-body"></div>')},
    click(action,extra={}){
      body.dispatch('click',{target:{closest:()=>({dataset:{manager:action,...extra}})}});
    },
    changeFilter(value){body.dispatch('change',{target:{id:'mg-filter',value}})},
    get html(){return body?.innerHTML||''},
    async flush(){
      for(let turn=0;turn<5;turn++){
        await new Promise(setImmediate);
        while(jobs.length)jobs.shift()();
      }
    },
  };
}

test('support inbox link opens the authenticated manager directly on open requests',async()=>{
  const instance=app();
  instance.manager.start(Promise.resolve());
  await instance.flush();
  assert.deepEqual(instance.requests,[{action:'tickets',fields:{page:1,status:'open'}}]);
  assert.deepEqual(instance.signIns,[]);
  assert.deepEqual(instance.modals,['Manager']);
  assert.match(instance.html,/aria-selected="true" data-manager="tab" data-view="tickets"/);
  assert.match(instance.html,/<option value="open" selected>/);
  assert.match(instance.html,/Page 1/);
});

test('inbox startup waits for saved-account validation before deciding how to open',async()=>{
  const restore=deferred(),instance=app({role:'signed-out'});
  instance.manager.start(restore.promise);
  await instance.flush();
  assert.deepEqual(instance.requests,[]);
  assert.deepEqual(instance.signIns,[]);
  assert.deepEqual(instance.modals,[]);
  instance.setRole('manager');restore.resolve();
  await instance.flush();
  assert.deepEqual(instance.requests,[{action:'tickets',fields:{page:1,status:'open'}}]);
  assert.deepEqual(instance.signIns,[]);
});

test('a failed saved-account restore still gives an actionable sign-in prompt without loading private data',async()=>{
  const instance=app({role:'signed-out'});
  instance.manager.start(Promise.reject(Error('Saved session unavailable')));
  await instance.flush();
  assert.deepEqual(instance.signIns,[signInMessage]);
  assert.deepEqual(instance.requests,[]);
  assert.equal(instance.dlg.open,true);
});

for(const role of ['signed-out','member']){
  test(`${role} inbox visitors are prompted to sign in without requesting manager data`,async()=>{
    const instance=app({role});
    instance.manager.start(Promise.resolve());
    await instance.flush();
    assert.deepEqual(instance.signIns,[signInMessage]);
    assert.deepEqual(instance.requests,[]);
    assert.deepEqual(instance.modals,['Account']);
    instance.manager.accountChanged();
    await instance.flush();
    assert.deepEqual(instance.requests,[]);
  });
}

test('manager sign-in resumes the pending inbox in a microtask and survives modal replacement',async()=>{
  const instance=app({role:'signed-out'});
  instance.manager.start(Promise.resolve());
  await instance.flush();
  instance.setRole('manager');
  instance.manager.accountChanged();
  assert.deepEqual(instance.requests,[],'account rendering finishes before inbox navigation');
  assert.ok(instance.jobs.length>0,'inbox continuation is queued');
  await instance.flush();
  assert.deepEqual(instance.requests,[{action:'tickets',fields:{page:1,status:'open'}}]);
  assert.deepEqual(instance.modals,['Account','Manager']);
  assert.equal(instance.dlg.open,true);
  assert.equal(instance.location.hash,'#support-inbox');
  instance.manager.accountChanged();
  await instance.flush();
  assert.equal(instance.requests.length,1,'later account notifications do not reopen the inbox');
});

test('cancelling sign-in clears the inbox route and prevents a later account change reopening it',async()=>{
  const instance=app({role:'signed-out'});
  instance.manager.start(Promise.resolve());
  await instance.flush();
  instance.dlg.close();
  await instance.flush();
  assert.equal(instance.location.hash,'');
  assert.equal(instance.location.pathname,'/editor');
  assert.equal(instance.location.search,'?theme=dark');
  instance.setRole('manager');instance.manager.accountChanged();
  await instance.flush();
  assert.deepEqual(instance.requests,[]);
  assert.equal(instance.dlg.open,false);
});

test('changing the hash cancels a queued sign-in continuation and preserves the new route',async()=>{
  const instance=app({role:'signed-out'});
  instance.manager.start(Promise.resolve());
  await instance.flush();
  instance.setRole('manager');instance.manager.accountChanged();
  instance.changeHash('#preset=shared-lighting');
  await instance.flush();
  assert.deepEqual(instance.requests,[]);
  assert.equal(instance.location.hash,'#preset=shared-lighting');
  instance.dlg.close();
  await instance.flush();
  assert.equal(instance.location.hash,'#preset=shared-lighting');
  instance.changeHash('#support-inbox');
  await instance.flush();
  assert.deepEqual(instance.requests,[{action:'tickets',fields:{page:1,status:'open'}}]);
});

test('leaving the inbox route while account restore is pending prevents an unwanted modal',async()=>{
  const restore=deferred(),instance=app();
  instance.manager.start(restore.promise);
  instance.changeHash('#preset=shared-lighting');
  restore.resolve();
  await instance.flush();
  assert.deepEqual(instance.requests,[]);
  assert.deepEqual(instance.modals,[]);
  assert.equal(instance.location.hash,'#preset=shared-lighting');
});

test('sign-in continuation requires the account dialog to remain visible and open',async()=>{
  for(const leave of ['replace','closed']){
    const instance=app({role:'signed-out'});
    instance.manager.start(Promise.resolve());
    await instance.flush();
    instance.setRole('manager');instance.manager.accountChanged();
    if(leave==='replace')instance.replaceDialog();
    else instance.dlg.open=false;
    await instance.flush();
    assert.deepEqual(instance.requests,[],leave);
  }
});

test('only the exact support inbox hash is handled; existing preset routes are untouched',async()=>{
  for(const hash of ['', '#support-inbox-extra','#support-inbox/','#Support-inbox','#preset=shared-lighting']){
    const instance=app({hash,role:'signed-out'});
    instance.manager.start(Promise.resolve());
    await instance.flush();
    assert.deepEqual(instance.requests,[],hash);
    assert.deepEqual(instance.signIns,[],hash);
    assert.deepEqual(instance.modals,[],hash);
    assert.equal(instance.location.hash,hash);
    assert.deepEqual(instance.replacements,[]);
  }
});

test('hash navigation opens the inbox and resets its previous filter and page',async()=>{
  const instance=app({hash:'#preset=shared-lighting',more:true});
  instance.manager.start(Promise.resolve());
  await instance.flush();
  instance.changeHash('#support-inbox');
  await instance.flush();
  instance.changeFilter('closed');
  await instance.flush();
  instance.click('next');
  await instance.flush();
  assert.deepEqual(instance.requests.at(-1),{action:'tickets',fields:{page:2,status:'closed'}});
  instance.changeHash('#other');
  instance.changeHash('#support-inbox');
  await instance.flush();
  assert.deepEqual(instance.requests.at(-1),{action:'tickets',fields:{page:1,status:'open'}});
});
