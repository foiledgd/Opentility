// Exercise the actual fallback RGB editor callbacks without a browser or USB.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function editor(effect, bright=4) {
  const nodes=new Map();
  function node() {
    const result={value:'',textContent:'',dataset:{},style:{setProperty(){}},
      classList:{toggle(){},add(){}},disabled:false,checked:false};
    Object.defineProperty(result,'innerHTML',{set(html){
      const options=[...html.matchAll(/<option value="([^"]*)"([^>]*)>/g)];
      if(options.length)result.value=(options.find(m=>m[2].includes('selected'))||options[0])[1];
    },configurable:true});
    return result;
  }
  const panel=node(), heading=node();
  Object.defineProperty(panel,'innerHTML',{set(html){
    nodes.clear();
    for(const match of html.matchAll(/<(input|select|button|output|strong|div|label)\b([^>]*\bid="([^"]+)"[^>]*)>/g)){
      const item=node(), attrs=match[2];
      item.value=attrs.match(/\bvalue="([^"]*)"/)?.[1]||'';
      item.checked=/\bchecked\b/.test(attrs);
      if(match[1]==='select'){
        const end=html.indexOf('</select>',match.index);
        item.innerHTML=html.slice(match.index,end);
      }
      nodes.set('#'+match[3],item);
    }
  },configurable:true});
  panel.querySelector=selector=>nodes.get(selector)||null;
  panel.querySelectorAll=selector=>selector==='[data-hw-paint]'?[]:[...nodes.values()];
  const writes=[];
  const device={deviceId:2270,board:{name:'Test RGB keyboard'},rgbEffects:[0,1,2,3,4],rgbUndo:false,
    rgbLight:{effect,speed:2,bright,option:0,rainbow:effect===3,rgb:[12,34,56]},
    async applyRGB(light){writes.push(structuredClone(light));this.rgbLight=structuredClone(light);}};
  const context=vm.createContext({
    window:{},LampArray:{filters:[]},WootingRGB:{filters:[]},ViaHID:{},
    AttackRGB:{maxOption:(id,n)=>n===4?3:0},
    $:selector=>selector==='#panel'?panel:selector==='#heading'?heading:nodes.get(selector),
    btn:()=>'',icon:()=>'',esc:String,effects:{0:'Off',1:'Static',2:'Breathing',3:'Neon',4:'Wave'},lightOptions:{4:['Left','Right','Up','Down']},
    option:(value,label,current)=>'<option value="'+value+'"'+(value===current?' selected':'')+'>'+label+'</option>',
    colorHex:color=>'#'+color.map(x=>x.toString(16).padStart(2,'0')).join(''),
    rgb:hex=>hex.slice(1).match(/../g).map(x=>parseInt(x,16)),
    padSource:()=>device,view:'rgb',universalPanel:()=>'',modelInfo:()=>({}),
    document:{createElement:()=>({content:{querySelector:()=>null}})},
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../app/hardware.js'),'utf8')+';globalThis.mountLighting=hardwareTools.mount;',context);
  context.mountLighting(device);
  return {device,writes,nodes};
}

test('a color selection leaves Neon and Off, restores visibility and writes literal RGB',async()=>{
  for(const [effect,expected] of [[3,2],[0,1],[4,4]]) {
    const {writes,nodes}=editor(effect,0);
    const color=nodes.get('#hw-colour');
    assert.equal(color.disabled,false,'custom colors remain reachable');
    color.value='#32acfa';color.onchange();
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(writes.length,1);
    assert.equal(writes[0].effect,expected);
    assert.equal(writes[0].rainbow,false);
    assert.equal(writes[0].bright,4);
    assert.deepEqual(writes[0].rgb,[50,172,250]);
    assert.equal(nodes.get('#hw-result').textContent,'Saved and verified');
  }
});

test('hex colors retain a visible brightness and the chosen direction',async()=>{
  const {writes,nodes}=editor(4,2);
  nodes.get('#hw-option').value='3';
  const hex=nodes.get('#hw-hex');
  hex.value='abcdef';hex.onchange();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(writes.length,1);
  assert.equal(writes[0].bright,2);
  assert.equal(writes[0].option,3);
  assert.deepEqual(writes[0].rgb,[171,205,239]);
});
