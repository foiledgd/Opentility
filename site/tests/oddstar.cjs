const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict')
const context=vm.createContext({assert,console,document:{querySelector:()=>({}),addEventListener(){}},localStorage:{getItem:()=>null}})
for(const source of ['decks','library','game']){
  const script=fs.readFileSync(__dirname+'/../public/oddstar-assets/'+source+'.js','utf8').split("document.addEventListener('click'")[0]
  vm.runInContext(script,context)
}
vm.runInContext(`{
assert.equal(decks.length,96)
assert.equal(catalog.length,4656)
assert.equal(indexed.size,catalog.length)
const unique=new Set()
let total=0,forms=0
for(let pack of catalog){
  let p=materialize(pack)
  let names=p.questions.map(q=>q[0]).sort()
  assert.equal(names.length,7)
  assert.equal(new Set(names).size,7)
  assert(!unique.has(names.join('/')))
  unique.add(names.join('/'))
  assert.deepEqual(materialize(pack).questions,p.questions)
  assert.deepEqual(validatePack(JSON.parse(JSON.stringify(p))).questions,p.questions)
  if(p.pair)continue
  for(let [q,raw] of p.questions){
    const ans=gradedAnswers(raw)
    assert(ans.length>=6,q);total+=ans.length
    assert.equal(ans[0].rank,0)
    assert.equal(ans[ans.length-1].rank,4)
    for(let option of ans)for(let key of option.keys){
      assert.equal(match(key,ans),option,q+' '+key)
      forms++
    }
  }
}
assert.equal(new Set(allPrompts.map(p=>p.q[0])).size,672)
assert.deepEqual(mixed(true).questions,mixed(true).questions)
for(let i=0;i<100;i++){
  let m=mixed(false)
  assert.equal(m.questions.length,7)
  assert.equal(new Set(m.names).size,7)
}
assert.throws(()=>validatePack({title:' ',questions:[['a','b']]}))
assert.throws(()=>validatePack({title:'abc',questions:[['a','b,B']]}))
assert.equal(match('b',gradedAnswers('a,bee|b'),true).rank,4)
assert.equal(match('chesse',gradedAnswers('Apple,Cheese')).name,'Cheese')
assert.equal(match('92',gradedAnswers('20,91,19')),undefined)
const levels=gradedAnswers(decks[0].questions[0][1])
for(const [guess,expected] of [['streo madnes','Stereo Madness'],['geometrcal dominatr','Geometrical Dominator'],['Cluterfunk','Clutterfunk'],['toe 2','Theory of Everything 2'],['TheOry of Everythng 2','Theory of Everything 2'],['Cant Let Go',"Can't Let Go"],['deadlokced','Deadlocked']]){
  assert.equal(match(guess,levels)?.name,expected,guess)
}
for(const [input,options,want] of [['bananna','Banana','Banana'],['the oranges','Apple,Orange','Orange'],['strawberries','Strawberry','Strawberry'],['FRAÑCE','France','France'],['waterflmae','Waterflame','Waterflame'],['Germnay','Germany','Germany'],['strawbrry','Strawberry','Strawberry'],['elephnat','Elephant','Elephant']]){
  assert.equal(match(input,gradedAnswers(options))?.name,want,input)
}
for(const [input,options] of [['lemon','Demon'],['tiger','Niger'],['mouse','House'],['monkey','Donkey'],['night','8|Eight'],['phone','Apple|iPhone'],['toe 3','Theory of Everything 2|toe 2'],['theory of everything 3','Theory of Everything 2'],['water','Wafer'],['catle','Castle,Cattle'],['123','124'],['zzzz','Blue,Green']]){
  assert.deepEqual(classify(input,gradedAnswers(options)),{},input)
}
assert.equal(classify('cude',gradedAnswers('Cube')).suggestion?.name,'Cube')
assert.equal(classify('cbe',gradedAnswers('Cube')).suggestion?.name,'Cube')
assert.equal(classify('elefant',gradedAnswers('Elephant')).suggestion?.name,'Elephant')
assert.equal(match('graay',gradedAnswers('grey|gray'),true),undefined)
assert.equal(classify('greey',gradedAnswers('green,greed')).answer,undefined)
assert.equal(classify('greey',gradedAnswers('green,greed')).suggestion,undefined)
assert.equal(spellingPrompt('Change the first letter of CAKE'),true)
assert.equal(spellingPrompt('Name a country starting with M.'),false)
console.log('Autocorrect checks passed')
console.log({distinctPacks:unique.size,prompts:allPrompts.length,answers:total,forms})
}`,context)
