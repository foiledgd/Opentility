// Offline, deterministic extraction of hardware facts from the VIA v3 registry.
// Run from a source release. See VIA-DEFINITIONS.md for the input revision.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const revision = '9f7d32a0b38325729fea4659f88d59e29a5b3861';
const checksum = 'f07dad3bb06cdeaa07f0c2943cb06bee239afe153e397f2412aece8803c469fd';
if (!process.argv[2]) throw Error('Pass a path to the extracted VIA keyboards v3 directory.');
const dir = path.resolve(process.argv[2]);
const files = fs.readdirSync(dir,{recursive:true})
  .filter(x=>x.endsWith('.json')).map(x=>x.split(path.sep).join('/'))
  .sort((a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b)));
const digest = crypto.createHash('sha256');
const all = files.map(name=>{
  const bytes = fs.readFileSync(path.join(dir,name));
  digest.update(name+'\0').update(bytes).update('\0');
  return JSON.parse(bytes);
});
assert.equal(digest.digest('hex'), checksum, 'VIA registry mismatch. Check the revision and LF endings.');
const context = {action:{}};
context.window=context;
const source = name=>fs.readFileSync(path.join(__dirname,'app',name+'.js'),'utf8');
vm.runInNewContext(source('via-lights')+'\n'+source('via')+'\n'+source('via-hid'),context);
const {ViaLights,parseVia,ViaHID}=context;
const number = (x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;
const id = d=>Number(d.vendorId)*65536+Number(d.productId);
const label = d=>d.name.toLowerCase().trim();
const histogram = (rows,by)=>{
  const h=new Map();
  for (const item of rows) h.set(by(item),(h.get(by(item))||0)+1);
  return h;
};
const idCount=histogram(all,id);
const nameCount=histogram(all.filter(d=>typeof d.name==='string'),label);
const excluded=[];
const defs=[];
const maps=new Map(), geometry=new Map();
const store=(table,values)=>{
  const s=JSON.stringify(values);
  if (!table.has(s)) table.set(s,table.size);
  return table.get(s);
};
const round=n=>Math.round(n*1000)/1000;
function facts(d) {
  const {rows,cols}=d.matrix;
  if (![d.vendorId,d.productId].every(s=>/^0x[0-9a-f]{4}$/i.test(s) && number(+s,1,65534))
      || idCount.get(id(d))!==1) throw Error('USB ID');
  if (typeof d.name!=='string'|| !d.name.trim() || /[<>\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(d.name))
    throw Error('variant or invalid name');
  if (![rows,cols].every(n=>number(n,1,64)) || rows*cols>512) throw Error('matrix size');
  let name=d.name.trim();
  if (nameCount.get(label(d))>1)
    name+=' ('+[d.vendorId,d.productId].map(s=>s.slice(2).toUpperCase()).join(':')+')';
  const points=[];
  let optional=!!d.layouts.labels?.length, y=0;
  for (const line of d.layouts.keymap) {
    if (line===d.layouts.keymap[0] && typeof line?.name==='string') continue;
    if (!Array.isArray(line)) throw Error('unsupported rows');
    let x=0,w=1,h=1,decal=false;
    for (const item of line) {
      if (typeof item==='object') {
        if (item.r || item.rx || item.ry) throw Error('rotation');
        x+=item.x??0; y+=item.y??0; w=item.w??w; h=item.h??h;
        decal=decal||!!item.d;
        continue;
      }
      const parts=item.split('\n').map(s=>s.trim());
      const position=/^(\d+),\s*(\d+)$/.exec(parts[0]);
      const option=parts[3]&&/^(\d+),\s*(\d+)$/.exec(parts[3]);
      if (parts[3]&&!option) throw Error('unsupported option');
      if (option) optional=true;
      if (!decal && (!option || Number(option[2])===0)) {
        if (!position) {
          if (!/^e\d+$/.test(parts[9]||'') && parts[0]) throw Error('non-matrix item');
        } else {
          const r=Number(position[1]), c=Number(position[2]);
          if (r>=rows||c>=cols || ![x,y,w,h].every(Number.isFinite) || w<.25 || h<.25)
            throw Error('key bounds');
          points.push([r*cols+c,x,y,w,h]);
        }
      }
      x+=w; w=h=1; decal=false;
    }
    y++;
  }
  if (!points.length || points.length>256 || new Set(points.map(p=>p[0])).size!==points.length)
    throw Error('duplicate or empty key');
  const left=Math.min(...points.map(p=>p[1])), top=Math.min(...points.map(p=>p[2]));
  const normalized=points.map(([i,x,y,w,h])=>[i,round(x-left),round(y-top),round(w),round(h)])
    .sort((a,b)=>a[2]-b[2]||a[1]-b[1]);
  const rects=[], runs=[];
  let px=0,py=0;
  for (const [index,[matrix,x,y,w,h]] of normalized.entries()) {
    if (x+w>40||y+h>24) throw Error('overall size');
    for (let j=0;j<index;j++) {
      const [,a,b,c,e]=normalized[j];
      if (Math.min(a+c,x+w)-Math.max(a,x)>.01 && Math.min(b+e,y+h)-Math.max(b,y)>.01)
        throw Error('overlap');
    }
    // Omit ordinary adjacent 1u caps. Explicit rectangles restart the cursor.
    if (x!==px||y!==py||w!==1||h!==1) rects.push([index,x,y,w,h]);
    px=round(x+w); py=y;
    // Consecutive matrix indices need just the first and last values.
    const tail=runs.at(-1);
    if (Array.isArray(tail) && tail[1]===matrix-1) tail[1]=matrix;
    else if (tail===matrix-1) runs[runs.length-1]=[tail,matrix];
    else runs.push(matrix);
  }
  const lights=ViaLights.channels(d);
  const flags=lights.reduce((v,n)=>v|(1<<(n-1)),optional?8:0);
  return {name,source:d,points:normalized,lights,
    row:[id(d),name,rows,cols,flags,store(geometry,rects),store(maps,runs)]};
}
for (const d of all) {
  try {defs.push(facts(d));}
  catch (err) {
    if (err.name!=='Error') throw err;
    excluded.push(err.message);
  }
}
defs.sort((a,b)=>a.name.toLowerCase()<b.name.toLowerCase()?-1:1);
const printTable=table=>'[\n    '+[...table.keys()].join(',\n    ')+'\n  ]';
const code=`// Generated with generate-via.cjs. Hardware facts from VIA keyboards v3,
// the-via/keyboards@${revision}. See VIA-DEFINITIONS.md.
// Matching identifies a candidate only. WebHID must verify the protocol and
// read the actual settings before enabling any hardware control.
(() => {
  'use strict';
  const geometry = ${printTable(geometry)};
  const wiring = ${printTable(maps)};
  // Combined VID/PID, name, matrix rows and columns, flags, geometry, wiring.
  const records = [
    ${defs.map(x=>JSON.stringify(x.row)).join(',\n    ')}
  ];
  const devices = new Map(records.map(row=>[row[0],row]));
  const labels = new Map(records.map(row=>[row[1].toLowerCase(),row]));
  const channels = ['qmk_backlight','qmk_rgblight','qmk_rgb_matrix'];
  const round = n => Math.round(n*1000)/1000;
  // Expand one physical layout on demand. No mutable source data escapes.
  function expand(record) {
    if (!record) return null;
    const [usb,name,rows,cols,flags,shape,map] = record;
    const rectangles = geometry[shape];
    const keymap = [];
    let cursor=0, index=0, prevX=0, prevY=-1, line;
    function append(position) {
      const rect = rectangles[cursor];
      let x=prevX, y=prevY, w=1, h=1;
      if (rect?.[0]===index) {
        [,x,y,w,h] = rect;
        cursor++;
      } else if (!line) y=0;
      const offset = {};
      if (!line || y!==prevY) {
        keymap.push(line=[]);
        if (round(y-prevY-1)!==0) offset.y=round(y-prevY-1);
        prevX=0;
      }
      if (x!==prevX) offset.x=round(x-prevX);
      if (w!==1) offset.w=w;
      if (h!==1) offset.h=h;
      if (Object.keys(offset).length) line.push(offset);
      line.push(Math.floor(position/cols)+','+(position%cols));
      prevX=round(x+w);
      prevY=y;
      index++;
    }
    for (const item of wiring[map]) {
      if (Array.isArray(item)) for (let j=item[0];j<=item[1];j++) append(j);
      else append(item);
    }
    return {
      name, vendorId: Math.floor(usb/65536), productId: usb%65536,
      matrix:{rows,cols}, layouts:{keymap}, defaultLayoutOnly:!!(flags&8),
      menus:channels.filter((_,i)=>flags&(1<<i))
    };
  }
  const list=Object.freeze(records.map(row=>row[1]));
  const valid=n=>Number.isInteger(n)&&n>0&&n<65535;
  window.ViaDefinitions=Object.freeze({
    count:list.length,list,
    get(name) {
      return typeof name==='string' ? expand(labels.get(name.trim().toLowerCase())) : null;
    },
    match(device) {
      return valid(device?.vendorId)&&valid(device.productId) ?
        expand(devices.get(device.vendorId*65536+device.productId)) : null;
    }
  });
})();
`;
assert(!code.includes('@@'));
vm.runInNewContext(code,context);
assert.equal(new Set(context.ViaDefinitions.list).size,defs.length);
for (const {name,source:d,points,lights} of defs) {
  const raw=context.ViaDefinitions.get(name);
  const matched=context.ViaDefinitions.match({vendorId:+d.vendorId,productId:+d.productId});
  assert.equal(raw.name,name);
  assert.equal(matched.name,name);
  const layout=parseVia(raw);
  const actual=Array.from(layout.keys,k=>[k.row*d.matrix.cols+k.col,round(k.x),round(k.y),k.w,k.h]);
  assert.deepEqual(actual,points,name);
  assert.deepEqual(ViaLights.channels(raw),lights,name);
  if (layout.usb) assert(ViaHID.supports(layout),name);
}
fs.writeFileSync(path.join(__dirname,'app/via-definitions.js'),code);
console.log({total:defs.length,bytes:Buffer.byteLength(code),geometry:geometry.size,maps:maps.size,
  backlight:defs.filter(d=>d.lights.includes(1)).length,
  rgb:defs.filter(d=>d.lights.some(n=>n>=2)).length,
  anyLighting:defs.filter(d=>d.lights.length).length,
  optional:defs.filter(d=>d.row[4]&8).length,
  keychron:defs.filter(d=>d.source.vendorId==='0x3434').length,
  excluded:Object.fromEntries(histogram(excluded,x=>x))});
