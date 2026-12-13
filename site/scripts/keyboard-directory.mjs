// Use the same catalogues and model tests as the editor. Only evaluate
// checked-in modules at build time. No visitor data or USB access is used.
import { readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const src = name => readFileSync(new URL('../web/'+name+'.js',import.meta.url),'utf8');
const ctx = { action:{}, document:{addEventListener(){}}, localStorage:{getItem:()=>null} };
ctx.window=ctx;
const data=runInNewContext([
  ...['aula-layouts','aula-standard','aula-pro','aula','boards','attack-rgb','via-definitions','wooting','catalog'].map(src),
  src('shell').split('function modelRows()')[0],
  ...['mainstream','budget','enthusiast','brands'].map(src),
  `catalogItems.filter(m=>m.name!=='Other keyboard').map(m=>{
    const boards=m.brand?[]:boardsFor(m.name);
    return {
      name:displayModel(m), brand:brandOf(m), layout:m.size, tier:modelTier(m),
      onboardLight:boards.some(b=>AttackRGB.supports(b.id)) || !!window.AulaHID?.supportsName(m.name),
      aula:!!window.AulaHID?.supportsName(m.name),
      edit:boards.filter(b=>b.writable).map(b=>b.id)
    }
  })`
].join('\n;\n'),ctx,{timeout:4000});
if(!data.length || !data.some(x=>x.edit.length) || !data.every(x=>x.name&&x.brand&&x.tier))
  throw new Error('Bad directory data');
data.sort((a,b)=>a.name.localeCompare(b.name,'en',{numeric:true}));
writeFileSync(new URL('../web/generated-directory.ts',import.meta.url),'export default '+JSON.stringify(data)+';\n');

// Generate the public 2D preview from the same 66 physical key positions as the editor.
const model=src('model');
const positions=runInNewContext(model.slice(model.indexOf('const keyRows ='),model.indexOf('const ids = keys'))+'\nkeys;',
  {},{timeout:1000});
if(positions.length!==66||!positions.every(({x,y,w})=>x>=0&&x+w<=16&&y>=0&&y<5))
  throw new Error('Unexpected X68 HE layout');
writeFileSync(new URL('../web/generated-layout.ts',import.meta.url),'export default '+JSON.stringify(positions)+';\n');
