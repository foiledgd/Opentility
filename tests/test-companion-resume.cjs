const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
  const events={},dialogs=[],requests=[],notices=[];let profile='first';
  const context={window:{ATTACKTING_SESSION:'session',addEventListener:(name,fn)=>events[name]=fn},
    active:()=>profile,syncSession:1,prefs:{keyboard:'generic'},mapTrial:false,view:'remap',dlg:{open:false},desktopPad:()=>true,desktopSource:()=>true,
    eq:(a,b)=>JSON.stringify(a)===JSON.stringify(b),clone:value=>JSON.parse(JSON.stringify(value)),esc:String,sourceName:String,remapName:()=> 'Output',chordName:()=>'',
    modal:(title,html,label,callback)=>dialogs.push({title,html,label,callback}),explain:(title,message)=>notices.push({title,message}),toast:(title,message)=>notices.push({title,message}),render(){},
    setInterval:()=>1,clearInterval(){},AbortSignal,
    async fetch(url,options){requests.push(options.headers['X-Actions']);return {ok:true,json:async()=>({ok:true,active:options.headers['X-Actions']!=='stop'})};}};
  vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../app/companion.js'),'utf8')+';globalThis.api=windowsRemap;',context);
  return {context,api:context.api,events,dialogs,requests,notices,profile:id=>profile=id};
}
const rows=()=>[[4,[0,0,6,0]]];
test('keyboard confirmation resumes output before authenticated start',async()=>{
  const f=fixture();let resumes=0;f.context.window.DesktopWorkspace={async resumeManualOutput(){resumes++;assert.equal(f.requests.length,0);}};
  f.api.review(rows());assert.equal(resumes,0);await f.dialogs[0].callback();assert.equal(resumes,1);assert.equal(f.api.running(),true);assert.match(f.requests[0],/^start;/);
});
test('F12 invalidates both waiting and confirmed keyboard starts',async()=>{
  const before=fixture();before.api.review(rows());before.events.keydown({code:'F12'});await before.dialogs[0].callback();assert.equal(before.requests.length,0);
  const f=fixture();let finish;f.context.window.DesktopWorkspace={resumeManualOutput:()=>new Promise(resolve=>finish=resolve)};
  f.api.review(rows());const pending=f.dialogs[0].callback();await settle();f.events.keydown({code:'F12'});finish();await pending;assert.equal(f.requests.length,0);assert.equal(f.api.running(),false);
});
test('changed keyboard profile, device or assignments cancel a delayed resume',async()=>{
  for(const type of ['profile','keyboard','rows']){
    const f=fixture();let finish;f.context.window.DesktopWorkspace={resumeManualOutput:()=>new Promise(resolve=>finish=resolve)};
    f.api.review(rows());const pending=f.dialogs[0].callback();await settle();
    if(type==='profile')f.profile('second');else if(type==='keyboard')f.context.prefs.keyboard='other';else f.api.validate([[4,[0,0,7,0]]]);
    finish();await pending;assert.equal(f.requests.length,0);assert.equal(f.api.running(),false);
  }
});
