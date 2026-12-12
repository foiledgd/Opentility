// In-memory account UI fixture, for tests only. Bind an ephemeral localhost port.
import app from '../site/dist/worker.mjs';
import {readFile,readdir} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
const root=new URL('../site/',import.meta.url);
const sql=new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for(const f of (await readdir(new URL('drizzle/',root))).filter(n=>n.endsWith('.sql')).sort())
  sql.exec(await readFile(new URL('drizzle/'+f,root),'utf8'));
const DB={prepare(q){
  const p=sql.prepare(q);let args=[];
  return {bind(...a){args=a;return this},first(k){const row=p.get(...args);return k?row?.[k]??null:row??null},all(){return {results:p.all(...args)}},run(){return {meta:p.run(...args)}},exec(){return p.columns().length?this.all():this.run()}};
},batch:arr=>arr.map(p=>p.exec())};
const ASSETS={async fetch(req){
  const p=new URL(req.url).pathname;
  if(!/^\/(?:attackting\/)?[a-z0-9._-]+$/i.test(p))return new Response('',{status:404});
  const mime=({js:'application/javascript',css:'text/css',glb:'model/gltf-binary',woff2:'font/woff2',svg:'image/svg+xml'})[p.split('.').pop()];
  if(!mime)return new Response('',{status:404});
  return new Response(await readFile(new URL('public'+p,root)),{headers:{'Content-Type':mime}});
}};
const server=createServer(async (req,res)=>{
  try{
    const base='http://127.0.0.1:'+server.address().port;
    const data=[];for await(const chunk of req)data.push(chunk);
    const resp=await app.fetch(new Request(base+req.url,{method:req.method,headers:req.headers,body:data.length?Buffer.concat(data):undefined}),{ASSETS,DB});
    res.writeHead(resp.status,Object.fromEntries(resp.headers));
    res.end(Buffer.from(await resp.arrayBuffer()));
  }catch(e){console.error(e);res.writeHead(500);res.end();}
}).listen(0,'127.0.0.1',()=>console.log(server.address().port));
