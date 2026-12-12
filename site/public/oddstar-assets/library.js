'use strict'
const cats=[...new Set(decks.map(p=>p.category))]
const catalog=[...decks]
// Each unordered pair has a stable, reproducible seven-question selection.
for(let gap=1;gap<decks.length;gap++){
  for(let i=0;i+gap<decks.length;i++){
    let j=i+gap,a=decks[i],b=decks[j]
    catalog.push({id:`m${i}-${j}`,title:a.title+' + '+b.title,category:a.category,other:b.category,pair:[i,j]})
  }
}
const indexed=new Map(catalog.map(p=>[p.id,p]))
function materialize(p){
  if(!p.pair)return p
  let r=rng(p.id),[a,b]=shuffle(p.pair,r).map(i=>shuffle(decks[i].questions,r))
  return {...p,questions:Array.from({length:7},(_,i)=>i%2?a[i>>1]:b[i>>1])}
}
function findPack(id){return indexed.get(id)||state.custom.find(p=>p.id===id)}
let filter={type:'All',cat:'',q:'',page:0},selected,editing
const PAGE=24
const palettes=['#ae90ff','#ffac7f','#5cdab9','#76c5ff','#f49ad3','#ffdf80','#ff926c','#ffb0cb','#9adb8a','#96aaff','#bb92ff','#68d4ef']
function packColor(cat){return palettes[cats.indexOf(cat)]||'#ffcd6b'}
function favorite(id){
  const i=state.favorites.indexOf(id)
  if(i>=0)state.favorites.splice(i,1)
  else state.favorites.push(id)
  persist();renderList()
}
function library(reset=false){
  run=null;editing=null
  if(reset)filter={type:'All',cat:'',q:'',page:0}
  page('library',`${bar()}<section class="collection">
    <div class="lib-title"><h1>Pack Library</h1><div class="row"><button class="action" data-act="import">Import</button><button class="primary" data-act="create">${icon('plus',16)}Create pack</button></div></div>
    <div class="tools"><div class="find">${icon('search',18)}<input aria-label="Search packs" type="search" autocomplete="off" id="search" maxlength="130" placeholder="Search packs or topics" value="${esc(filter.q)}"></div>
     <div class="select"><select aria-label="Category" id="cat"><option value="">All categories</option>${cats.map(c=>`<option ${filter.cat===c?'selected':''}>${c}</option>`).join('')}</select></div></div>
    <div class="filters">${['All','Themes','Mixes','Favorites','My packs'].map(t=>`<button class="chip" data-act="filter" data-val="${t}" aria-pressed="${filter.type===t}">${t==='Favorites'?icon('heart',14):''}${t}</button>`).join('')}</div>
    <div id="list"></div></section>`)
  $('#search').oninput=e=>{filter.q=e.target.value;filter.page=0;renderList()}
  $('#cat').onchange=e=>{filter.cat=e.target.value;filter.page=0;renderList()}
  renderList()
}
function filtered(){
  const words=filter.q.toLowerCase().trim().split(/\s+/).map(norm).filter(Boolean)
  const pool=filter.type==='My packs'?state.custom:filter.type==='Favorites'?state.favorites.map(findPack).filter(Boolean):filter.type==='Themes'?decks:filter.type==='Mixes'?catalog.slice(decks.length):[...state.custom,...catalog]
  return pool.filter(p=>{
    if(filter.cat&&p.category!==filter.cat&&p.other!==filter.cat)return false
    if(!words.length)return true
    const hay=norm([p.title,p.category,p.other||''].join(' '))
    return words.every(q=>hay.includes(q))
  })
}
function renderList(){
  let data=filtered(),pages=Math.ceil(data.length/PAGE)
  filter.page=Math.min(Math.max(pages-1,0),Math.max(0,filter.page))
  const start=filter.page*PAGE
  document.querySelectorAll('.chip').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.val===filter.type)))
  $('#list').innerHTML=`<div class="hud"><span class="muted">${fmt(data.length)} ${data.length===1?'pack':'packs'}</span>${!data.length?'':'<button class="textbtn gold" data-act="random">Surprise me</button>'}</div>
    <div class="grid">${data.slice(start,start+PAGE).map(p=>{
      const saved=state.favorites.includes(p.id)
      return `<div class="pack" style="--a:${packColor(p.category)};--b:${packColor(p.other||p.category)}">
        <button class="pick" data-act="detail" data-val="${p.id}">
          <span class="packcat">${esc(p.category)}${p.other&&p.other!==p.category?' + '+esc(p.other):p.pair?' mix':''}</span>
          <span class="packname">${esc(p.title)}</span>
          <span class="meta">${icon('cards',20)} ${(p.questions?.length||7)} ${(p.questions?.length===1?'prompt':'prompts')}${p.id in state.best?`<b>${icon('star',14)} ${fmt(state.best[p.id])}</b>`:''}</span>
        </button>
        <button class="heart" aria-pressed="${saved}" title="${saved?'Remove favorite':'Favorite pack'}" aria-label="${saved?'Unfavorite':'Favorite'} ${esc(p.title)}" data-act="fav" data-val="${p.id}">${icon('heart',18)}</button>
      </div>`}).join('')}</div>
    ${!data.length?`<div class="center empty"><h2>${filter.q||filter.cat?'No matches':filter.type==='Favorites'?'No favorites yet':'Start your collection'}</h2><p class="muted">${filter.q||filter.cat?'Try a different search.':filter.type==='Favorites'?'Select the heart on any pack to save it here.':'Make a pack or import one from a friend.'}</p><button class="action" data-act="${!filter.q&&!filter.cat&&filter.type==='My packs'?'create':'packs'}">${!filter.q&&!filter.cat&&filter.type==='My packs'?'Create a pack':'See all packs'}</button></div>`:''}
    ${pages>1?`<div class="row pager"><button class="action" data-act="page" data-val="-1" ${!filter.page?'disabled':''}>Previous</button><label>Page <input type="number" aria-label="Go to page" id="pageN" min="1" max="${pages}" value="${filter.page+1}"> of ${pages}</label><button class="action" data-act="page" data-val="1" ${filter.page+1===pages?'disabled':''}>Next</button></div>`:''}`
  if($('#pageN'))$('#pageN').onchange=e=>{filter.page=Math.floor(+e.target.value||1)-1;renderList();scrollTo(0,0)}
}
function detail(p){
  selected=materialize(p)
  const len=selected.questions.length
  show(p.title,`<div class="flow"><div class="hud"><span class="muted">${esc(p.category)}${p.other?' + '+esc(p.other):''}</span><span>${len} ${len===1?'prompt':'prompts'}</span></div>
    ${p.pair?'<p>Seven prompts drawn from both themes.</p>':''}
    ${p.id in state.best?`<b>Best score · ${fmt(state.best[p.id])}</b>`:''}
    <label class="field">Time per prompt<div class="select"><select id="seconds"><option value="25">25 seconds</option><option value="15">15 seconds</option><option value="45">45 seconds</option><option value="0">No timer</option></select></div></label>
    <button class="primary" data-act="playpack">${icon('play',18)} Play pack</button>
    <div class="row wrap"><button class="action" data-act="remix">${p.custom?'Edit':'Remix'}</button><button class="action" data-act="export">Export JSON</button>${p.custom?'<button class="textbtn danger" data-act="delete">Delete</button>':''}</div>
    <small>${p.custom?'Changes are saved on this device.':'Remix to view or edit the questions and answers.'} Share the exported file with another player to import.</small></div>`)
}
function editor(p){
  editing=p?{title:p.title+(p.custom?'':' remix'),id:p.custom?p.id:null,questions:p.questions.map(x=>[x[0],x[1].split(',').join(', ')])}:{title:'',id:null,questions:[['','']]}
  const label=editing.id?'Edit pack':'Create a pack'
  page('editing',`${bar()}<section class="panel edit flow"><div class="hud"><h1>${label}</h1><button data-act="cancel" class="textbtn">Cancel</button></div>
    <label class="field">Pack name<input id="packTitle" placeholder="Name your pack" maxlength="100" value="${esc(editing.title)}"></label>
    <p class="muted">Add 1–30 prompts. List answers from common to rare, separated by commas or new lines. Use | for alternate spellings.</p>
    <button class="action mix-btn" data-act="choose">${icon('cards',23)} Mix prompts from other packs</button>
    <div id="questions"></div>
    <button class="action" data-act="add">${icon('plus',15)} Add prompt</button>
    <p id="editor-error" role="alert"></p>
    <div class="row wrap"><button class="primary" data-act="save">Save pack</button><button class="action" data-act="saveplay">Save &amp; play</button></div></section>`)
  drawQuestions()
}
function drawQuestions(){
  $('#questions').innerHTML=editing.questions.map(([q,a],i)=>`<fieldset><div class="hud"><span class="eyebrow">Prompt ${i+1}</span><button data-act="remove" data-val="${i}" class="textbtn danger" ${editing.questions.length===1?'disabled':''}>Remove</button></div>
    <textarea rows="2" aria-label="Prompt ${i+1}" class="newq" maxlength="220" placeholder="Name a fruit…">${esc(q)}</textarea>
    <label class="field">Answers · common to rare<textarea rows="3" class="newa" maxlength="12000" placeholder="Apple, banana, orange, kiwi | kiwifruit, lychee">${esc(a)}</textarea></label></fieldset>`).join('')
  $('[data-act=add]').disabled=editing.questions.length>=30
}
function readDraft(){
  editing.title=$('#packTitle').value.trim()
  editing.questions=Array.from(document.querySelectorAll('fieldset'),f=>[f.querySelector('.newq').value.trim(),f.querySelector('.newa').value.trim()])
}
function validatePack(data){
  if(!data||typeof data.title!=='string'||!data.title.trim()||data.title.length>100)throw Error('Give the pack a name of up to 100 characters.')
  if(!Array.isArray(data.questions)||!data.questions.length||data.questions.length>30)throw Error('A pack needs 1 to 30 prompts.')
  let questions=data.questions.map((q,i)=>{
    const label='Prompt '+(i+1)
    if(!Array.isArray(q)||typeof q[0]!=='string'||!q[0].trim()||q[0].length>220)throw Error(label+' needs a question of up to 220 characters.')
    if(typeof q[1]!=='string'||q[1].length>12000)throw Error(label+' needs an answer list of up to 12,000 characters.')
    let forms=parseAnswers(q[1].replace(/\r?\n/g,','))
    const seen=new Map()
    if(!forms.length)throw Error('Add answers for prompt '+(i+1)+'.')
    forms.forEach((a,n)=>a.forEach(v=>{
      let k=norm(v)
      if(!k||v.length>150)throw Error(label+' needs answers of 1 to 150 characters with letters or numbers.')
      if(seen.has(k)&&seen.get(k)!==n)throw Error(label+' repeats “'+v+'”. Keep it in one position.')
      seen.set(k,n)
    }))
    return [q[0].trim(),forms.map(x=>x.join('|')).join(',')]
  })
  return {title:data.title.trim(),questions,custom:true,category:'Custom'}
}
function saveDraft(play){
  readDraft()
  let p
  try{p=validatePack(editing)}catch(e){$('#editor-error').textContent=e.message;return}
  p.id=editing.id||'u'+uid()
  if(editing.id){delete state.best[p.id];state.custom=state.custom.map(a=>a.id===p.id?p:a)}
  else state.custom.unshift(p)
  const ok=persist()
  filter={type:'My packs',q:'',cat:'',page:0}
  editing=null
  if(play)start(p)
  else {library();if(ok)toast('Pack saved')}
}
function exportPack(){
  const {title,questions}=selected
  const url=URL.createObjectURL(new Blob([JSON.stringify({title,questions},null,2)],{type:'application/json'}))
  let a=document.createElement('a');a.href=url;a.download=(title.replace(/[^\p{L}\p{N}_-]+/gu,'-').slice(0,80)||'pack')+'.json'
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000)
}
async function importFile(e){
  let file=e.target.files[0];e.target.value=''
  if(!file)return
  try{
    if(file.size>2000000)throw Error('Choose a JSON file under 2 MB.')
    const p=validatePack(JSON.parse(await file.text()));p.id='u'+uid();state.custom.unshift(p)
    const ok=persist();filter={type:'My packs',q:'',cat:'',page:0};library()
    if(ok)toast('Pack imported')
  }catch(err){toast(err instanceof SyntaxError?'Select an Oddstar JSON pack.':err.message)}
}
function cancelEdit(dest){
  readDraft()
  if(!editing.title&&!editing.questions.some(q=>q[0]||q[1]))return dest==='home'?home():library()
  show('Discard changes?',`<div class="flow"><p>Unsaved changes to this pack will be lost.</p><button class="primary" data-act="close">Keep editing</button><button class="action" data-act="discard" data-val="${dest}">Discard changes</button></div>`)
}
let choices=[]
function chooseThemes(){
  readDraft()
  choices=[]
  editing.questions=editing.questions.filter(q=>q.some(Boolean))
  let room=30-editing.questions.length
  if(room<=0)return toast('You can have up to 30 prompts per pack.')
  show('Mix themes',`<div class="flow"><p class="muted">Pick up to ${Math.min(7,room)} themes. We’ll add up to seven new prompts that you can edit.</p>
    <div class="theme-options">${cats.map(c=>`<div><h3 style="color:${packColor(c)}">${c}</h3><div class="filters">${decks.filter(d=>d.category===c).map(p=>`<button data-act="theme" data-val="${p.id}" class="chip" aria-pressed="false">${esc(p.title)}</button>`).join('')}</div></div>`).join('')}</div>
    <button disabled data-act="build" class="primary" id="buildmix">Choose themes</button></div>`,true)
}
function availablePicks(){
  const used=new Set(editing.questions.map(q=>norm(q[0])))
  return choices.map(id=>findPack(id).questions.filter(([q])=>!used.has(norm(q))))
}
function chooseOne(button,id){
  if(choices.includes(id))choices=choices.filter(i=>i!==id)
  else if(choices.length<Math.min(7,30-editing.questions.length))choices.push(id)
  button.setAttribute('aria-pressed',String(choices.includes(id)))
  const full=choices.length>=Math.min(7,30-editing.questions.length)
  document.querySelectorAll('[data-act=theme]').forEach(b=>b.disabled=full&&!choices.includes(b.dataset.val))
  const count=Math.min(7,30-editing.questions.length,availablePicks().flat().length)
  $('#buildmix').disabled=!count
  $('#buildmix').textContent=count?'Add '+count+(count===1?' prompt':' prompts'):choices.length?'Already in pack':'Choose themes'
}
function buildMix(){
  const rows=shuffle(availablePicks().map(q=>shuffle(q)))
  let left=Math.min(7,30-editing.questions.length,rows.flat().length)
  while(left>0)for(let choices of rows){
    if(!choices.length||!left)continue
    const [q,a]=choices.pop()
    editing.questions.push([q,a.split(',').join(', ')]);left--
  }
  if(!editing.title)$('#packTitle').value=choices.slice(0,3).map(x=>findPack(x).title).join(' + ')+(choices.length>3?' mix':'')
  closePop();drawQuestions();toast('Prompts added. Edit any answer list before saving.')
}
