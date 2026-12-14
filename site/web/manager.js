// Manager controls use the account's signed requests. The server owns every role decision.
const managerView=(()=>{
  const text=x=>String(x??'');
  const escape=x=>text(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date=x=>{const d=new Date(x);return Number.isFinite(+d)?d.toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Unknown date'};
  const integer=x=>Number.isSafeInteger(x)&&x>0;
  const button=(label,action,extra='',kind='')=>'<button type="button" class="btn '+kind+'" data-manager="'+action+'" '+extra+'>'+escape(label)+'</button>';
  const chip=(label,kind='')=>'<span class="mg-chip '+kind+'">'+escape(label)+'</span>';
  const by=author=>author?.handle||author?.label||'Guest';
  function mutation(action,item,reason){
    const clean=text(reason).trim();
    if(clean.length<3||clean.length>240)throw Error('Add a reason between 3 and 240 characters.');
    if(['remove','restore','dismiss-reports'].includes(action)&&integer(item?.number))return {action,fields:{number:item.number,reason:clean}};
    if(['ban','unban'].includes(action)&&typeof item?.target==='string'&&item.target.length<=100){
      if(item.protected)throw Error('This manager account is protected.');
      return {action,fields:{target:item.target,reason:clean}};
    }
    if(['ticket-close','ticket-open'].includes(action)&&typeof item?.ticket==='string'&&item.ticket.length<=100)
      return {action,fields:{ticket:item.ticket,reason:clean}};
    throw Error('That item is no longer available. Refresh Manager and try again.');
  }
  function posts(items){
    return items.map((p,i)=>'<article class="mg-row"><div class="mg-row-main"><div class="mg-row-title"><strong>'+escape(p.payload?.name||'Untitled preset')+'</strong>'+chip(p.payload?.kind==='lighting'?'Lighting':'Keyboard')+(p.removed?chip('Removed','warning'):'')+(p.author?.banned?chip('Hidden: author banned','warning'):'')+(p.reports?chip((p.reports>=3?'Hidden by reports · ':'')+p.reports+' reports','warning'):'')+'</div><p>'+escape(by(p.author))+' · '+escape(date(p.created))+'</p>'+(p.payload?.description?'<p class="mg-description">'+escape(p.payload.description)+'</p>':'')+(p.reason?'<p class="mg-reason">'+escape(p.reason)+'</p>':'')+'<details><summary>View preset data</summary><pre>'+escape(JSON.stringify(p.payload,null,2))+'</pre></details></div><div class="mg-row-actions">'+button(p.removed?'Restore preset':'Remove preset',p.removed?'restore':'remove','data-index="'+i+'"',p.removed?'':'mg-danger')+(p.reports?button('Dismiss reports','dismiss-reports','data-index="'+i+'"'):'')+button(p.author?.banned?'Unban author':'Ban author',p.author?.banned?'unban-author':'ban-author','data-index="'+i+'"'+(p.author?.protected?' disabled title="Manager account"':''))+'</div></article>').join('');
  }
  function members(items){
    return items.map((p,i)=>'<article class="mg-row"><div class="mg-row-main"><div class="mg-row-title"><strong>'+escape(by(p))+'</strong>'+(p.protected?chip('Manager'):'')+(p.banned?chip('Banned','warning'):chip('Active'))+'</div><p>'+escape(p.presets||0)+' shared presets · Joined '+escape(date(p.created))+'</p>'+(p.reason?'<p class="mg-reason">'+escape(p.reason)+'</p>':'')+'</div><div class="mg-row-actions">'+button(p.banned?'Unban':'Ban',p.banned?'unban':'ban','data-index="'+i+'"'+(p.protected?' disabled title="Manager account"':''),p.banned?'':'mg-danger')+'</div></article>').join('');
  }
  const delivery=value=>({emailed:'Email sent',queued:'Email pending',forwarded:'Email queued',sent:'Email sent',pending:'Email pending',failed:'Email failed',unconfigured:'Email not configured',disabled:'Email not configured'})[value]||'In support inbox';
  function tickets(items){
    return items.map((p,i)=>'<article class="mg-row"><div class="mg-row-main"><div class="mg-row-title"><strong>'+escape(p.subject)+'</strong>'+chip(p.status==='closed'?'Closed':'Open')+'</div><p>'+escape(p.category)+' · '+escape(date(p.created))+' · '+escape(delivery(p.delivery))+'</p></div><div class="mg-row-actions">'+button('Read request','ticket','data-index="'+i+'"')+'</div></article>').join('');
  }
  function list(view,result){
    if(!result||!Array.isArray(result.items)||result.items.length>30||typeof result.more!=='boolean')throw Error('The manager list could not be read. Refresh and try again.');
    return result.items.length?({posts,members,tickets}[view])(result.items):'<div class="mg-empty">'+({posts:'No shared presets match.',members:'No people match.',tickets:'No support requests here yet.'})[view]+'</div>';
  }
  return {escape,date,button,chip,by,mutation,list,delivery};
})();

const manager=(()=>{
  const V=managerView;
  const labels={posts:'Shared presets',members:'People',tickets:'Support'};
  let host=null,view='posts',page=1,filter='all',query='',items=[],more=false,pending=false,selection=null,detail=null,generation=0;
  const inboxHash='#support-inbox';
  let inboxPending=false,routeGeneration=0,started=false,accountReady=Promise.resolve();
  const active=()=>!!host&&dlg.open&&$('.manager-body')===host;
  const notice=(message,bad=false)=>{
    const el=host?.querySelector('.mg-message');
    if(el){el.textContent=message;el.classList.toggle('bad',bad);}
  };
  function controls(){
    const opts=view==='posts'?[['all','All presets'],['reported','Reported'],['removed','Removed']]:
      view==='members'?[['all','Everyone'],['banned','Banned']]:[['open','Open requests'],['closed','Closed requests'],['all','All requests']];
    return '<div class="mg-toolbar">'+(view!=='tickets'?'<label class="mg-search"><span class="sr-only">Search '+labels[view].toLowerCase()+'</span><input type="search" id="mg-search" placeholder="'+(view==='posts'?'Preset or author':'Community name')+'" maxlength="40" value="'+V.escape(query)+'"></label>'+V.button('Search','search'):'')+'<label class="mg-filter"><span class="sr-only">Filter '+labels[view].toLowerCase()+'</span><select id="mg-filter">'+opts.map(([v,n])=>'<option value="'+v+'"'+(filter===v?' selected':'')+'>'+n+'</option>').join('')+'</select></label>'+V.button('Refresh','refresh')+'</div>';
  }
  function draw(content='',message=''){
    if(!active())return;
    host.innerHTML='<div class="mg-heading"><p>Manage Community posts, people and support.</p>'+V.button('Account','account')+'</div><div class="mg-tabs" role="tablist" aria-label="Manager sections">'+Object.entries(labels).map(([key,label])=>'<button type="button" role="tab" aria-selected="'+(view===key)+'" data-manager="tab" data-view="'+key+'">'+label+'</button>').join('')+'</div>'+controls()+'<p class="mg-message" role="status">'+V.escape(message)+'</p><div class="mg-list" role="region" aria-label="'+labels[view]+'">'+content+'</div><div class="mg-pages">'+V.button('Previous','previous',page===1?'disabled':'')+'<span>Page '+page+'</span>'+V.button('Next','next',more?'':'disabled')+'</div>';
    busyControls();
  }
  function busyControls(){
    if(!active())return;
    host.setAttribute('aria-busy',String(pending));
    host.querySelectorAll('button,input,select,textarea').forEach(el=>{
      if(pending){el.dataset.mgDisabled=String(el.disabled);el.disabled=true;}
      else if('mgDisabled'in el.dataset){el.disabled=el.dataset.mgDisabled==='true';delete el.dataset.mgDisabled;}
    });
  }
  async function load(message=''){
    if(!active()||pending)return;
    selection=null;detail=null;pending=true;
    draw('<div class="mg-empty">Loading…</div>',message);
    const id=++generation;
    try{
      const fields=view==='tickets'?{page,status:filter}:{page,filter,query};
      const result=await accounts.manager(view,fields);
      if(!active()||id!==generation)return;
      const content=V.list(view,result);items=result.items;more=result.more;
      pending=false;draw(content,message);
    }catch(error){
      if(active()&&id===generation){items=[];more=false;pending=false;draw('<div class="mg-empty">'+V.button('Try again','refresh')+'</div>');notice(error.message,true);}
    }finally{if(id===generation){pending=false;busyControls();}}
  }
  function confirm(action,item){
    selection={action,item};
    const names={remove:'Remove preset',restore:'Restore preset','dismiss-reports':'Dismiss reports',ban:'Ban from Community',unban:'Unban from Community','ticket-close':'Close request','ticket-open':'Reopen request'};
    const target=['remove','restore','dismiss-reports'].includes(action)?item.payload?.name:action.startsWith('ticket-')?item.subject:V.by(item);
    const description=action==='remove'?'The preset will be hidden from Community. You can restore it here.':action==='restore'?'Lift the manual removal. Reports or an author ban can still hide the preset.':action==='dismiss-reports'?'Clear the reports after reviewing this preset. Likes are kept. A manual removal or author ban still applies.':action==='ban'?'Their shared presets will be hidden and Community posting will be blocked. Private backups and local keyboard settings stay intact.':action==='unban'?'This restores Community access. Individually removed presets stay hidden.':action==='ticket-close'?'Mark this support request as resolved.':'Move this support request back to the open inbox.';
    host.querySelector('.mg-list').innerHTML='<section class="mg-confirm"><h3>'+names[action]+'</h3><strong>'+V.escape(target)+'</strong><p>'+description+'</p><label for="mg-reason">Reason</label><textarea id="mg-reason" rows="3" minlength="3" maxlength="240" placeholder="Why are you making this change?"></textarea><div class="mg-row-actions">'+V.button('Cancel','cancel')+V.button(names[action],'confirm','',action==='remove'||action==='ban'?'mg-danger':'primary')+'</div></section>';
    host.querySelector('.mg-pages').hidden=true;notice('');host.querySelector('#mg-reason').focus();
  }
  async function mutate(){
    if(!selection||pending)return;
    let change;
    try{change=V.mutation(selection.action,selection.item,host.querySelector('#mg-reason').value);}catch(e){notice(e.message,true);return;}
    const id=++generation;
    pending=true;busyControls();notice('Applying change…');
    try{
      const result=await accounts.manager(change.action,change.fields);
      if(!active()||id!==generation)return;
      if(result?.ok!==true)throw Error('The change was not confirmed. Refresh before trying again.');
      pending=false;await load('Change saved.');
    }catch(e){if(active()&&id===generation)notice(e.message+' Refresh before retrying if the result is uncertain.',true);}
    finally{if(id===generation){pending=false;busyControls();}}
  }
  async function ticket(item){
    if(pending||!item?.ticket)return;
    pending=true;busyControls();notice('Loading request…');const id=++generation;
    try{
      const result=await accounts.manager('ticket',{ticket:item.ticket});
      if(!active()||id!==generation)return;
      const p=result?.item;if(!p||p.ticket!==item.ticket)throw Error('That support request could not be read.');
      detail=p;pending=false;
      host.querySelector('.mg-list').innerHTML='<article class="mg-ticket"><div class="mg-row-title"><h3>'+V.escape(p.subject)+'</h3>'+V.chip(p.status==='closed'?'Closed':'Open')+'</div><p>'+V.escape(p.category)+' · '+V.escape(V.date(p.created))+' · '+V.escape(V.delivery(p.delivery))+'</p>'+(p.replyEmail?'<p class="mg-reply">Reply address: <span>'+V.escape(p.replyEmail)+'</span></p>':'')+'<div class="mg-ticket-message">'+V.escape(p.message)+'</div>'+(p.diagnostics?'<details><summary>Included diagnostics</summary><pre>'+V.escape(typeof p.diagnostics==='string'?p.diagnostics:JSON.stringify(p.diagnostics,null,2))+'</pre></details>':'')+'<div class="mg-row-actions">'+V.button('Back to inbox','cancel')+V.button(p.status==='closed'?'Reopen request':'Close request',p.status==='closed'?'ticket-open':'ticket-close')+'</div></article>';
      host.querySelector('.mg-pages').hidden=true;notice('');
    }catch(e){if(active()&&id===generation)notice(e.message,true);}
    finally{if(id===generation){pending=false;busyControls();}}
  }
  function click(event){
    const control=event.target.closest('[data-manager]');if(!control||pending)return;
    const action=control.dataset.manager;
    if(action==='account'){generation++;accounts.open();return;}
    if(action==='tab'){
      if(!Object.hasOwn(labels,control.dataset.view)||view===control.dataset.view)return;
      view=control.dataset.view;page=1;query='';filter=view==='tickets'?'open':'all';void load();return;
    }
    if(action==='refresh'||action==='cancel'){void load();return;}
    if(action==='search'){query=host.querySelector('#mg-search').value.trim().slice(0,40);page=1;void load();return;}
    if(action==='previous'||action==='next'){
      if((action==='previous'&&page<=1)||(action==='next'&&!more))return;
      page+=action==='next'?1:-1;void load();return;
    }
    if(action==='confirm'){void mutate();return;}
    if(action==='ticket-open'||action==='ticket-close'){if(detail)confirm(action,detail);return;}
    const index=Number(control.dataset.index);if(!Number.isSafeInteger(index)||index<0||index>=items.length)return;
    const item=items[index];
    if(action==='ticket'){void ticket(item);return;}
    if(['remove','restore','dismiss-reports'].includes(action)){confirm(action,item);return;}
    if(action==='ban-author'||action==='unban-author'){
      if(item.author?.protected)return;
      confirm(action==='ban-author'?'ban':'unban',item.author);return;
    }
    if(action==='ban'||action==='unban'){if(!item.protected)confirm(action,item);}
  }
  async function open(section){
    if(busy)return;
    if(!accounts.isManager())return accounts.open();
    if(Object.hasOwn(labels,section)){view=section;page=1;query='';filter=view==='tickets'?'open':'all';}
    generation++;pending=false;selection=null;detail=null;
    modal('Manager','<div class="manager-body"></div>');host=$('.manager-body');
    host.addEventListener('click',click);
    host.addEventListener('change',event=>{
      if(event.target.id==='mg-filter'&&!pending){filter=event.target.value;page=1;void load();}
    });
    for(const type of ['keydown','keyup','keypress','input'])host.addEventListener(type,event=>{
      event.stopPropagation();
      if(type==='keydown'&&event.key==='Enter'&&event.target.id==='mg-search'){
        event.preventDefault();if(!event.repeat&&!pending){query=event.target.value.trim().slice(0,40);page=1;void load();}
      }
    });
    await load();
  }
  function accountChanged(){
    if(active()&&!accounts.isManager()){
      generation++;pending=false;items=[];selection=null;detail=null;
      host.innerHTML='<div class="mg-empty"><h3>Manager access ended</h3><p>Sign in with an authorized account to continue.</p>'+V.button('Account','account')+'</div>';
    }
    if(inboxPending&&accounts.isManager()){
      // Account rendering completes after its role changes; open the inbox after that render.
      const id=routeGeneration;
      queueMicrotask(()=>{
        if(id!==routeGeneration||!inboxPending||location.hash!==inboxHash||!dlg.open||!$('.ac-body')||!accounts.isManager())return;
        inboxPending=false;void open('tickets');
      });
    }
  }
  async function route(){
    const id=++routeGeneration;
    inboxPending=false;
    if(location.hash!==inboxHash)return;
    await accountReady;
    if(id!==routeGeneration||location.hash!==inboxHash)return;
    if(accounts.isManager()){void open('tickets');return;}
    inboxPending=true;
    accounts.open('Sign in with a manager account to open the support inbox.');
  }
  function start(ready){
    if(started)return;
    started=true;accountReady=Promise.resolve(ready).catch(()=>{});
    window.addEventListener('hashchange',()=>void route());
    dlg.addEventListener('close',()=>{
      // modal() closes and reopens the shared dialog; only a real dismissal cancels the route.
      if(dlg.open)return;
      inboxPending=false;routeGeneration++;
      if(location.hash===inboxHash)window.history.replaceState(null,'',location.pathname+location.search);
    });
    void route();
  }
  return {open,accountChanged,start};
})();
