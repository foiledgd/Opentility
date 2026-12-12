'use strict'
const $=s=>document.querySelector(s), app=$('#app'), modal=$('#modal'), notice=$('#notice')
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const fmt=x=>x.toLocaleString('en-US')
const norm=x=>x.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g,'').replace(/ø/g,'o').replace(/ł/g,'l').replace(/ß/g,'ss').replace(/&/g,'and').replace(/[^\p{L}\p{N}]/gu,'')
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8)
const getDate=(d=new Date())=>[d.getFullYear(),d.getMonth()+1,d.getDate()].join('-')
function rng(seed){
  let x=2166136261
  for(let c of String(seed)) x=Math.imul(x^c.charCodeAt(0),16777619)
  return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296}
}
function shuffle(a,rand=Math.random){
  let b=[...a]
  for(let i=b.length-1;i>0;i--){let j=Math.floor(rand()*(i+1));[b[i],b[j]]=[b[j],b[i]]}
  return b
}
function loadData(){
  try{return JSON.parse(localStorage.getItem('oddstar-v1'))||{}}catch{return {}}
}
const state={custom:[],favorites:[],sound:true,best:{},days:{},played:0,correct:0,cosmic:0,history:[],...loadData()}
let toastTimer
function toast(s){
  notice.textContent=s;notice.classList.add('show');clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>notice.classList.remove('show'),3000)
}
function persist(){
  try{localStorage.setItem('oddstar-v1',JSON.stringify(state));return true}
  catch{toast('Couldn’t save on this device. Export your packs to keep them.');return false}
}
let soundContext
function tone(tones=[460],length=.055){
  if(!state.sound)return
  try{
    soundContext ||= new (window.AudioContext||window.webkitAudioContext)()
    if(soundContext.state==='suspended')soundContext.resume()
    tones.forEach((hz,i)=>{
      const o=soundContext.createOscillator(),g=soundContext.createGain(),t=soundContext.currentTime+.075*i
      o.type='triangle';o.frequency.value=hz;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.109,t+.009);g.gain.exponentialRampToValueAtTime(.0001,t+length+.04)
      o.connect(g);g.connect(soundContext.destination);o.start(t);o.stop(t+length+.05)
    })
  }catch{}
}
function stars(){
  let r=rng('starlight'),s=''
  for(let i=0;i<96;i++){
    let x=r()*100,y=r()*82,w=Math.floor(r()*2)+1
    if(x>32&&x<68&&y>15&&y<78)continue
    s+=`<i style="left:${x}%;top:${y}%;width:${w}px;height:${w}px;animation-delay:-${r()*5}s;animation-duration:${2.5+r()*4}s"></i>`
  }
  $('#stars').innerHTML=s
}
function tool(action,ic,label,txt=''){
  return `<button class="tool" data-act="${action}" title="${label}" aria-label="${label}">${icon(ic,22)}${txt?`<span>${txt}</span>`:''}</button>`
}
const soundBtn=()=>tool('sound',state.sound?'sound':'mute',state.sound?'Mute sound':'Enable sound')
function bar(home=false){
  return `<header class="bar">${home?tool('stats','trophy','My stats','Stats'):`<button class="smalllogo" data-act="home" aria-label="Main menu"><img alt="Oddstar" src="/oddstar-assets/oddstar.svg"></button>`}<div class="row">${soundBtn()}${tool('help','help','How to play')}</div></header>`
}
function show(title,html,wide=false){
  modal.className=wide?'wide':''
  modal.innerHTML=`<div class="modal-head"><h2 id="modal-title">${esc(title)}</h2><button class="x" data-act="close" aria-label="Close">${icon('close',17)}</button></div>${html}`
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
function closePop(){
  if(modal.open)modal.close()
  if(run?.phase==='paused')resume()
}
function page(cls,html){
  if(modal.open)modal.close()
  document.body.className=cls
  app.innerHTML=html
  scrollTo(0,0)
}
function home(){
  clearInterval(ticker);run=null;editing=null
  page('home',`${bar(true)}<section class="menu">
    <h1 class="wordmark"><img src="/oddstar-assets/oddstar.svg" alt="Oddstar">${[1,2,3,4].map(n=>icon('sparkle',28,'glint g'+n)).join('')}</h1>
    <p class="tagline">The rarer your answer, the higher you score.</p>
    <div class="menu-buttons">
      <button class="big" data-act="quick">${icon('play',26)}Quick Play</button>
      <button class="big violet" data-act="daily">${icon('calendar',29)}Daily Challenge${getDate() in state.days?icon('check',18,'gold'):''}</button>
      <button class="big blue" data-act="packs">${icon('cards',30)}Pack Library <span class="count">${fmt(catalog.length+state.custom.length)}</span></button>
    </div>
    <button class="make" data-act="create">${icon('plus',17)}Create a pack</button>
  </section>`)
}
const ranks=['Common','Uncommon','Rare','Epic','Cosmic'],points=[100,200,350,600,1000],rankColors=['#dbd7f7','#60e7c6','#67cfff','#ce96ff','#ffdc57']
function help(){
  show('How to play',`<div class="flow">
    <p>Type <b>one answer</b> that fits the prompt. Your first match locks in. Think past the obvious to earn more points!</p>
    <p>Quick Play and the daily challenge give you <b>25 seconds</b> per prompt across seven rounds. Clear typos are fixed automatically. Tap a suggested answer to confirm a close match, or keep typing. Spelling rounds require an exact match.</p>
    <div class="list">${ranks.map((n,i)=>`<div style="color:${rankColors[i]}"><span>${icon('star',17)} ${n}</span> <span>${fmt(points[i])} pts</span></div>`).join('')}</div>
    <p class="muted">Rarity is set by the order of each answer list. Some valid answers may be missing. You can remix a pack to change the list or turn off its timer.</p>
    <button class="primary" data-act="close">Got it</button></div>`)
}
function streak(){
  const d=new Date()
  if(!(getDate(d) in state.days))d.setDate(d.getDate()-1)
  let n=0
  while(getDate(d) in state.days){n++;d.setDate(d.getDate()-1)}
  return n
}
function stats(){
  const entries=[['Games played',state.played],['Best Quick Play',state.best.quick||0],['Correct answers',state.correct],['Cosmic answers',state.cosmic],['Daily streak',streak()+' days'],['Packs finished',Object.keys(state.best).filter(x=>x!=='daily'&&x!=='quick').length]]
  show('My stats',`<div class="flow"><div class="metrics">${entries.map(([n,x])=>`<div><strong>${fmt(x)}</strong><small>${n}</small></div>`).join('')}</div>
    <h3>Recent games</h3>${state.history.length?`<div class="list">${state.history.slice(0,5).map(a=>`<div><span>${esc(a.title)}</span><b>${fmt(a.score)}</b></div>`).join('')}</div>`:'<p class="muted">Finish your first game to see it here.</p>'}
    <small>Progress and packs are saved in this browser.</small></div>`)
}
const allPrompts=decks.flatMap(d=>d.questions.map(q=>({q,name:d.title,cat:d.category})))
function mixed(daily){
  const day=getDate(),rand=daily?rng('odd-day-'+day):Math.random, selection=[],seen=new Set()
  const pool=shuffle(allPrompts,rand)
  // Let the player settle in with a broad opening prompt.
  const first=pool.find(p=>['Geography','Everyday','Food','Animals'].includes(p.cat)&&p.q[1].split(',').length>=22&&p.q[0].length<49)||pool[0]
  for(const p of [first,...pool]){
    if(seen.has(p.cat))continue
    if(selection.length<4&&p.q[1].split(',').length<12)continue
    selection.push(p);seen.add(p.cat)
    if(selection.length===7)break
  }
  return {id:daily?'daily':'quick',title:daily?'Daily Challenge':'Quick Play',day,questions:selection.map(p=>p.q),names:selection.map(p=>p.name)}
}
const parseAnswers=raw=>raw.split(',').map(a=>a.split('|').map(b=>b.trim()).filter(Boolean)).filter(a=>a.length)
// An exact spelling in a different category is usually a deliberate guess.
// Keep it out of the approximate path, e.g. Tiger should never become Niger.
const vocabulary=new Set()
for(const {q} of allPrompts){
  for(const group of parseAnswers(q[1]))for(const alias of group){
    vocabulary.add(norm(alias))
    for(const w of alias.split(/\s+/))if(w.length>=4)vocabulary.add(norm(w))
  }
}
for(const w of 'tiger lemon monkey phone night water apple orange grape plane stone light bread train heart mouse horse black white table chair tiger hello world'.split(' '))vocabulary.add(w)

function gradedAnswers(raw){
  const a=parseAnswers(raw)
  return a.map((forms,i)=>({name:forms[0],forms,keys:forms.map(norm).filter(Boolean),rank:a.length===1?0:Math.round(4*i/(a.length-1))}))
}
// Bounded optimal string alignment distance. An adjacent swap is a single typo.
function distance(s,t,limit){
  let n=s.length,m=t.length
  if(Math.abs(n-m)>limit)return limit+1
  if(s===t)return 0
  let a=new Uint16Array(m+1),b=new Uint16Array(m+1),c=new Uint16Array(m+1)
  for(let j=0;j<=m;j++)b[j]=j
  for(let i=1;i<=n;i++){
    c[0]=i
    let low=Math.max(1,i-limit),high=Math.min(m,i+limit)
    if(low>1)c[low-1]=limit+1
    if(high<m)c[high+1]=limit+1
    let best=limit+1
    for(let j=low;j<=high;j++){
      let cost=Math.min(b[j]+1,c[j-1]+1,b[j-1]+Number(s[i-1]!==t[j-1]))
      if(i>1&&j>1&&s[i-1]===t[j-2]&&s[i-2]===t[j-1])cost=Math.min(cost,a[j-2]+1)
      c[j]=cost
      best=Math.min(best,cost)
    }
    if(best>limit)return limit+1
    ;[a,b,c]=[b,c,a]
  }
  return b[m]
}
function pluralWord(s){
  if(s.length<3||/[^a-z]|(?:ss|us|is|news|ies)$/.test(s))return ''
  if(/[^aeiou]y$/.test(s))return s.slice(0,-1)+'ies'
  if(/(?:s|x|z|ch|sh)$/.test(s))return s+'es'
  return s+'s'
}
function withoutArticle(s){
  return norm(s.trim().replace(/^(?:the|an?)\s+/i,''))
}
function spellingPrompt(q){
  return /\b(?:rhymes?|letters?|spell|anagrams?|abbreviation)\b|^make a word/i.test(q)
}
function classify(raw,answers,strict=false){
  const v=norm(raw)
  if(!v)return {}
  const exact=answers.find(a=>a.keys.includes(v))
  if(exact||strict)return {answer:exact}
  const u=withoutArticle(raw)
  const also=pluralWord(u)
  const variants=answers.filter(a=>a.forms.some(form=>{
    const k=withoutArticle(form)
    return k.length>=3&&(k===u||pluralWord(k)===u||k===also)
  }))
  if(variants.length)return variants.length===1?{answer:variants[0],corrected:true}:{}
  if(u.length<3||vocabulary.has(v)||vocabulary.has(u)||/^\d+$/.test(u))return {}
  // Never silently change a number, or apply fuzzy matching to an acronym.
  const digits=u.match(/\d+/g)?.join('/')||''
  const ranked=[]
  for(const a of answers){
    if(/^\d+$/.test(norm(a.name)))continue
    let best=Infinity,confident=false
    for(const form of a.forms){
      const k=withoutArticle(form)
      const n=Math.min(u.length,k.length),long=Math.max(u.length,k.length)
      if(n<3||long<4||/^[A-Z\d]{2,5}$/.test(form))continue
      if((k.match(/\d+/g)?.join('/')||'')!==digits)continue
      const limit=long>=13?3:long>=8?2:1
      if(long-n>limit)continue
      const d=distance(u,k,limit)
      if(d>limit||d>best)continue
      const swapped=d===1&&n===long&&u.split('').sort().join('')===k.split('').sort().join('')
      if(n===3 && (long!==4 || u[0]!==k[0] || u.at(-1)!==k.at(-1)))continue
      const certain=swapped||(d===1&&n>=5&&(u[0]===k[0]||long>=7))||
        (d===1&&long>=5&&u[0]===k[0]&&u.length!==k.length)||
        (d>1&&long>=d*5&&u[0]===k[0])
      if(d<best)confident=false
      best=d;confident||=certain
    }
    if(Number.isFinite(best))ranked.push({a,best,confident})
  }
  ranked.sort((a,b)=>a.best-b.best)
  const top=ranked[0]
  if(!top||top.best===ranked[1]?.best)return {}
  if(top.confident)return {answer:top.a,corrected:true}
  return {suggestion:top.a}
}
function match(raw,answers,strict=false){
  return classify(raw,answers,strict).answer
}
let run=null,ticker
function start(pack,seconds=25){
  clearInterval(ticker)
  run={pack,seconds,results:[],score:0,phase:'starting'}
  tone([392,659,784],.12)
  question()
}
function playBar(){
  return `<header class="bar"><button class="action" data-act="leave">${icon('close',14)}Quit</button>
    <div class="row">${soundBtn()}${run.phase==='guess'&&run.seconds?tool('pause','pause','Pause game'):''}</div></header>`
}
function question(){
  const n=run.results.length,pack=run.pack,q=pack.questions[n],len=pack.questions.length
  run.answers=gradedAnswers(q[1]);run.attempts=0;run.suggestion=null;run.corrected=false;run.phase='guess'
  page('playing',`${playBar()}<section class="stage">
    <div class="hud"><span>${esc(pack.title)}</span><b>${icon('star',19)} ${fmt(run.score)}</b></div>
    <div class="panel challenge">
      <div class="hud"><span class="eyebrow">Round ${n+1} / ${len}</span><span id="clock">${icon('clock',18)} <span id="time">${run.seconds?run.seconds+'s':'No timer'}</span></span></div>
      <div class="track"><div id="timebar"></div></div>
      <h1 class="prompt">${esc(q[0])}</h1>
      <div id="answer-area">
        <form id="guessform"><input id="answer" aria-label="Your answer" type="text" maxlength="150" placeholder="Your answer…" autocomplete="off" spellcheck="false" enterkeyhint="send"><button class="primary" type="submit">Submit</button></form>
        <div class="under"><span id="feedback" role="status">Rarer answers score more.</span><button class="textbtn" data-act="skip">Skip</button></div>
      </div>
    </div>
    <div class="dots">${pack.questions.map((_,i)=>`<i style="--dot:${i===n?'white':i<n?(rankColors[run.results[i].rank]||'#f18294'):'#4b4480'}"></i>`).join('')}</div>
    </section>`)
  $('#guessform').onsubmit=e=>{e.preventDefault();guess()}
  $('#answer').oninput=()=>{
    if(!run.suggestion)return
    run.suggestion=null
    $('#feedback').textContent='Rarer answers score more.'
  }
  $('#answer').focus({preventScroll:true})
  run.end=performance.now()+run.seconds*1000
  if(run.seconds)ticker=setInterval(tick,60)
}
function tick(){
  if(run?.phase!=='guess'||!run.seconds)return
  const left=Math.max(0,run.end-performance.now())
  $('#time').textContent=Math.ceil(left/1000)+'s'
  $('#timebar').style.transform=`scaleX(${left/run.seconds/1000})`
  $('.challenge').classList.toggle('warning',left<=5000)
  if(left<=0)finishGuess(null,'Time’s up')
}
function guess(){
  if(run?.phase!=='guess')return
  if(run.seconds&&performance.now()>=run.end)return tick()
  const field=$('#answer')
  if(!norm(field.value)){run.suggestion=null;field.focus();$('#feedback').textContent='Enter an answer first.';return}
  const prompt=run.pack.questions[run.results.length][0]
  const check=classify(field.value,run.answers,spellingPrompt(prompt))
  if(check.answer){
    run.corrected=check.corrected||false
    return finishGuess(check.answer)
  }
  if(check.suggestion){
    run.suggestion=check.suggestion
    $('#feedback').className=''
    $('#feedback').innerHTML='Did you mean <button type="button" class="suggest" data-act="accept">'+esc(run.suggestion.name)+'?</button>'
    field.select()
    tone([440,523])
    return
  }
  run.attempts++
  const suggestion=run.answers[0].name
  $('#feedback').textContent=run.attempts<2?'Not on the list. Try again!':`Try again! One answer starts with “${suggestion[0].toUpperCase()}”.`
  $('#feedback').className='wrong'
  field.select()
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches) field.animate([{translate:'-6px'},{translate:'6px'},{translate:'-4px'},{translate:'0'}],{duration:190})
  tone([185,154])
}
function finishGuess(answer,msg){
  if(run?.phase!=='guess')return
  clearInterval(ticker);run.phase='review'
  const rank=answer?.rank??-1,add=points[rank]||0,index=run.results.length
  run.results.push({name:answer?.name||msg,rank,add,question:run.pack.questions[index][0]})
  run.score+=add
  const examples=[...run.answers].reverse().filter(a=>a!==answer)
  const ex=examples[0]
  $('.bar').outerHTML=playBar()
  $('.hud b').innerHTML=`${icon('star',19)} ${fmt(run.score)}`
  $('.dots').children[index].style.setProperty('--dot',rankColors[rank]||'#f18294')
  $('.challenge').classList.remove('warning')
  $('#answer-area').innerHTML=`<div class="reveal" style="--rank:${rankColors[rank]||'#ff9baf'}">
    <div class="grade">${icon(rank<0?'close':'star',24)} ${ranks[rank]||msg} <span>+${fmt(add)}</span></div>
    ${answer?`<h3>${run.corrected?'<small>Corrected to </small>':''}${esc(answer.name)}</h3>`:''}
    ${ex?`<p class="muted">${!answer?'One possible answer':ex.rank>rank?'A rarer answer':'Another answer'} · <span style="color:${rankColors[ex.rank]}">${esc(ex.name)}</span></p>`:''}
    <button class="primary" id="next" data-act="next">${index+1<run.pack.questions.length?'Next round':'See results'}</button></div>`
  tone(rank>=0?[523,659,784,1047,1319,1568].slice(0,rank+2):[262,175],.15)
  $('#next').focus({preventScroll:true})
  if(rank>=2)sparkle()
}
function sparkle(){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return
  for(let i=0;i<15;i++){
    const dot=document.createElement('div')
    dot.innerHTML=icon('sparkle',10+Math.random()*18)
    dot.className='particle';dot.style.color=rankColors[i%5]
    document.body.append(dot)
    const a=i*2.4,r=90+Math.random()*180
    const anim=dot.animate([{opacity:1},{transform:`translate(${Math.sin(a)*r}px,${Math.cos(a)*r}px) rotate(95deg)`,opacity:0}],{duration:830,easing:'ease-out'})
    anim.onfinish=()=>dot.remove()
  }
}
function pause(quit=false){
  if(!run)return
  if(run.phase==='guess'){
    clearInterval(ticker);run.remaining=Math.max(0,run.end-performance.now());run.phase='paused'
  }
  if(quit)show('Quit game?',`<div class="flow"><p>This game won’t count toward your stats.</p><button class="primary" data-act="close">Keep playing</button><button class="action" data-act="quit">Quit game</button></div>`)
  else show('Paused',`<div class="flow"><button class="primary" data-act="close">${icon('play')}Resume</button><button class="action" data-act="leave">Quit game</button></div>`)
}
function resume(){
  run.phase='guess'
  if(run.seconds){run.end=performance.now()+run.remaining;ticker=setInterval(tick,60)}
  $('#answer')?.focus()
}
function results(){
  if(run.phase!=='review')return
  run.phase='done'
  let {pack,score,results:a}=run,previous=state.best[pack.id]||0
  const n=a.filter(x=>x.rank>=0).length
  state.best[pack.id]=Math.max(score,previous);state.correct+=n;state.played++
  state.cosmic+=a.filter(x=>x.rank===4).length
  if(pack.id==='daily')state.days[pack.day]=Math.max(score,state.days[pack.day]||0)
  state.history.unshift({title:pack.title,score})
  state.history=state.history.slice(0,8);persist()
  const more=pack.id==='quick'?'Play again':pack.id==='daily'?'Try again':'Replay pack'
  page('results',`${bar()}<section class="panel report flow">
    <div class="center">${icon('trophy',52)}<h1>${n===a.length?'Perfect run!':'Game complete'}</h1><p>${esc(pack.title)} · ${n} of ${a.length} correct</p>
    <p class="total">${fmt(score)} <span>pts</span></p><small>${score>previous?'New personal best!':'Personal best · '+fmt(state.best[pack.id])}</small></div>
    <div class="row wrap"><button class="primary" data-act="again">${more}</button><button class="action" data-act="packs">Pack library</button><button class="action" data-act="home">Main menu</button></div>
    <div class="list scores">${a.map(r=>`<div><span><small>${esc(r.question)}</small><span style="color:${rankColors[r.rank]||'#ff99aa'}">${esc(r.name)}${r.rank<0?'':' · '+ranks[r.rank]}</span></span><b>+${fmt(r.add)}</b></div>`).join('')}</div>
    <button class="action" data-act="scorecopy">Copy score</button></section>`)
  tone([392,523,659,784,1047],.2)
  if(n)sparkle()
}
function dailyIntro(){
  const day=getDate()
  const daystr=new Date().toLocaleDateString('en-US',{month:'long',day:'numeric',weekday:'long'})
  show('Daily challenge',`<div class="flow">
  <div class="center">${icon('calendar',56)}<h3>${daystr}</h3><p class="muted">7 prompts · 25 seconds each</p></div>
  <p>Try today’s mix. Come back tomorrow for seven new prompts and keep your streak going.</p>
  <div class="hud"><b>${streak()}-day streak</b><span>${day in state.days?'Best today · '+fmt(state.days[day]):'Resets at midnight'}</span></div>
  <button class="primary" data-act="startdaily">${day in state.days?'Play again':'Start challenge'}</button></div>`)
}
async function copyScore(){
  const {pack,score,results}=run
  let s=`Oddstar · ${pack.title}${pack.id==='daily'?' '+pack.day:''}\n${fmt(score)} pts · ${results.filter(x=>x.rank>=0).length}/${results.length} correct\n${results.map(x=>['⬜','🟩','🟦','🟪','⭐'][x.rank]||'⬛').join('')}`
  try{await navigator.clipboard.writeText(s);toast('Score copied')}
  catch{show('Your score',`<textarea id="scoreText" rows="4" readonly>${esc(s)}</textarea>`);$('#scoreText').select()}
}
function act(action,val,button){
  if(!['quick','playpack','startdaily','again','sound','skip'].includes(action))tone()
  switch(action){
    case 'sound':state.sound=!state.sound;button.outerHTML=soundBtn();persist();tone([523,784]);break
    case 'help':help();break
    case 'stats':stats();break
    case 'close':closePop();break
    case 'home':editing?cancelEdit('home'):home();break
    case 'quick':start(mixed(false));break
    case 'daily':dailyIntro();break
    case 'startdaily':start(mixed(true));break
    case 'pause':pause();break
    case 'leave':pause(true);break
    case 'quit':if(findPack(run.pack.id))library();else home();break
    case 'next':if(run.phase==='review')run.results.length===run.pack.questions.length?results():question();break
    case 'accept':
      if(run?.phase==='guess'&&run.suggestion){
        if(run.seconds&&performance.now()>=run.end)return tick()
        run.corrected=true;finishGuess(run.suggestion)
      }
      break
    case 'skip':finishGuess(null,'Skipped');break
    case 'again':if(run.pack.id==='daily'||run.pack.id==='quick')start(mixed(run.pack.id==='daily'));else start(run.pack,run.seconds);break
    case 'scorecopy':copyScore();break
    case 'packs':library(!run||!findPack(run.pack.id));break
    case 'filter':filter.type=val;filter.page=0;if(val==='My packs'){filter.cat='';filter.q='';$('#cat').value='';$('#search').value=''}renderList();break
    case 'page':filter.page+=Number(val);renderList();scrollTo(0,0);break
    case 'random':{let a=filtered();if(a.length)detail(a[Math.floor(Math.random()*a.length)]);break}
    case 'detail':detail(findPack(val));break
    case 'fav':favorite(val);break
    case 'playpack':start(selected,Number($('#seconds').value));break
    case 'create':editor();break
    case 'choose':chooseThemes();break
    case 'theme':chooseOne(button,val);break
    case 'build':buildMix();break
    case 'remix':editor(selected);break
    case 'add':readDraft();editing.questions.push(['','']);drawQuestions();$('fieldset:last-child .newq').focus();break
    case 'remove':readDraft();editing.questions.splice(Number(val),1);drawQuestions();break
    case 'save':saveDraft(false);break
    case 'saveplay':saveDraft(true);break
    case 'delete':show('Delete pack?',`<div class="flow"><p>Delete “${esc(selected.title)}” from this browser?</p><button class="action" data-act="reallydelete">Delete pack</button><button class="primary" data-act="close">Keep pack</button></div>`);break
    case 'reallydelete':state.custom=state.custom.filter(p=>p.id!==selected.id);state.favorites=state.favorites.filter(id=>id!==selected.id);delete state.best[selected.id];persist();library();break
    case 'export':exportPack();break
    case 'import':$('#file').click();break
    case 'cancel':cancelEdit('library');break
    case 'discard':val==='home'?home():library();break
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]')
  if(!b)return
  act(b.dataset.act,b.dataset.val,b)
})
modal.addEventListener('cancel',e=>{e.preventDefault();closePop()})
modal.addEventListener('click',e=>{
  if(e.target===modal){
    const r=modal.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closePop()
  }
})
document.addEventListener('keydown',e=>{
  if(modal.open||e.repeat||e.isComposing)return
  if(e.key==='Escape'){
    e.preventDefault()
    if(editing)cancelEdit('library')
    else if(run?.phase==='guess'&&run.seconds)pause()
    else if(run&&run.phase!=='done')pause(true)
    else home()
  }
  if(e.key==='Enter'&&run?.phase==='review'&&!e.target.closest('button')){
    e.preventDefault();$('#next').click()
  }
})
$('#file').onchange=importFile
stars();home()
