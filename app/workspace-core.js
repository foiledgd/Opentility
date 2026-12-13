// Desktop game-profile data and a serialized, reversible activation lifecycle.
(function(root,factory){const api=factory();root.DesktopWorkspaceCore=api;if(typeof module==='object'&&module.exports)module.exports=api;})(typeof window!=='undefined'?window:globalThis,()=>{
  'use strict';
  const copy=v=>JSON.parse(JSON.stringify(v));
  const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
  const str=(v,max,label)=>{if(typeof v!=='string'||!v.trim()||v.length>max||/[<>\u0000-\u001f\u007f]/.test(v))throw Error('Check '+label+'.');return v.trim();};
  const ident=v=>{if(typeof v!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(v))throw Error('Invalid profile identifier.');return v;};
  function executable(v){const s=str(v,100,'the executable name').toLowerCase();if(!/^[a-z0-9][a-z0-9 ._()-]*\.exe$/.test(s)||s.includes('..'))throw Error('Enter just the game executable, such as game.exe.');return s;}
  function overlay(v={}){const n=(key,def,min,max)=>{const x=v[key]??def;if(!Number.isInteger(x)||x<min||x>max)throw Error('Invalid overlay '+key+'.');return x;};return {scale:n('scale',100,60,160),opacity:n('opacity',85,20,100),corner:n('corner',3,0,3)};}
  function rule(v){if(!plain(v))throw Error('Invalid game profile.');for(const k of Object.keys(v))if(!['id','name','exe','profileId','dpi','polling','bindings','lighting'].includes(k))throw Error('Unknown game-profile option.');let lighting=null;if(v.lighting!=null){if(!plain(v.lighting)||Object.keys(v.lighting).some(k=>!['color','brightness'].includes(k))||!/^#[0-9a-f]{6}$/i.test(v.lighting.color)||!Number.isInteger(v.lighting.brightness)||v.lighting.brightness<0||v.lighting.brightness>100)throw Error('Check the game lighting.');lighting={color:v.lighting.color.toLowerCase(),brightness:v.lighting.brightness};}for(const k of ['dpi','polling','bindings'])if(typeof v[k]!=='boolean')throw Error('Choose the game profile options.');return {id:ident(v.id),name:str(v.name,48,'the game name'),exe:executable(v.exe),profileId:ident(v.profileId),dpi:v.dpi,polling:v.polling,bindings:v.bindings,lighting};}
  function config(v){if(!plain(v)||v.version!==1||!Array.isArray(v.rules)||v.rules.length>30||Object.keys(v).some(k=>!['version','rules','overlay'].includes(k)))throw Error('Invalid Windows tools settings.');const rules=v.rules.map(rule);if(new Set(rules.map(r=>r.id)).size!==rules.length||new Set(rules.map(r=>r.exe)).size!==rules.length)throw Error('Each game executable can have one profile.');return {version:1,rules,overlay:overlay(v.overlay)};}
  function defaults(){return {version:1,rules:[],overlay:overlay()};}
  // Adapter operations run one at a time. A stop received during a device write
  // waits for that write and restores the original same-session snapshot.
  function createEngine(adapter){
    let enabled=false,rules=[],active=null,baseline=null,chain=Promise.resolve(),epoch=0,candidate='',candidateAt=0,lastError='';
    const changed=()=>adapter.changed?.(state());
    const state=()=>({enabled,active:active?copy(active):null,error:lastError,busy:!!pending});
    let pending=0;
    function enqueue(job){pending++;const next=chain.then(job);chain=next.catch(()=>{}).finally(()=>{pending--;changed();});return next;}
    async function restore(){let stopError;try{await adapter.stopBindings();}catch(e){stopError=e;}const previous=baseline;baseline=null;active=null;if(previous)await adapter.restore(previous);if(stopError)throw stopError;}
    function enable(input){rules=input.map(rule);if(!rules.length)throw Error('Add a game profile first.');if(enabled)throw Error('Pause game profiles before changing them.');enabled=true;lastError='';candidate='';epoch++;changed();}
    function stop({restoreSettings=true}={}){enabled=false;epoch++;candidate='';changed();return enqueue(async()=>{try{if(restoreSettings)await restore();else{await adapter.stopBindings();baseline=null;active=null;}}catch(e){lastError=e.message;throw e;}});}
    function tick(foreground,now=Date.now()){
      if(!enabled||!foreground||pending)return Promise.resolve();
      const exe=!foreground.self&&typeof foreground.exe==='string'?foreground.exe.toLowerCase():'';
      const wanted=rules.find(r=>r.exe===exe)||null;
      const key=wanted?.id||'';
      if(key===(active?.id||'')){candidate='';candidateAt=0;return Promise.resolve();}
      if(candidate!==key||!candidateAt){candidate=key;candidateAt=now;return Promise.resolve();}
      if(now-candidateAt<650)return Promise.resolve();
      const generation=epoch;candidateAt=0;
      return enqueue(async()=>{
        if(!enabled||generation!==epoch)return;
        try{
          if(!wanted){await restore();changed();return;}
          await adapter.validate(wanted);
          if(!baseline)baseline=await adapter.capture(wanted);
          await adapter.stopBindings();
          if(active&&baseline)await adapter.restore(baseline);
          if(!enabled||generation!==epoch)return;
          await adapter.apply(wanted,baseline);
          if(!enabled||generation!==epoch)return;
          active=wanted;lastError='';changed();
        }catch(e){lastError=e.message;enabled=false;epoch++;try{await restore();}catch(recovery){lastError+=' '+recovery.message;}changed();throw Error(lastError);}
      });
    }
    return Object.freeze({enable,stop,tick,state});
  }
  return Object.freeze({config,rule,overlay,executable,defaults,createEngine});
});
