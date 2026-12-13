// Exact-model Razer feature-report adapter. See MOUSE-RAZER.md for protocol sources.
// The browser must expose an unprotected 90-byte feature report. No collection bypass,
// firmware command, device-mode switch, factory reset or button assignment is performed.
(() => {
  'use strict';
  const VID=0x1532, REPORT=0, LENGTH=90, TRANSACTION=0x3f;
  const products=Object.freeze({
    0x005c:{name:'Razer DeathAdder Elite',max:16000,zones:[[1,'Wheel'],[4,'Logo']]},
    0x0060:{name:'Razer Lancehead Tournament Edition',max:16000,zones:[[1,'Wheel'],[4,'Logo'],[16,'Right side'],[17,'Left side']]},
    0x0064:{name:'Razer Basilisk',max:16000,zones:[[1,'Wheel'],[4,'Logo']]},
    0x0084:{name:'Razer DeathAdder V2',max:20000,zones:[[1,'Wheel'],[4,'Logo']]},
    0x008c:{name:'Razer DeathAdder V2 Mini',max:8500,zones:[[4,'Logo']]},
  });
  const filters=Object.freeze(Object.keys(products).map(productId=>Object.freeze({vendorId:VID,productId:Number(productId)})));
  const owned=new WeakSet();
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
  const disconnectedMessage='Mouse disconnected. Connect it again to read its settings.';
  const timeoutMessage='The Razer mouse did not respond. Close other mouse software and reconnect.';
  const clone=value=>JSON.parse(JSON.stringify(value));
  function describe(device) {
    check(device?.vendorId===VID && products[device.productId], 'This Razer model has no supported configuration adapter.');
    let found=false;
    for(const top of device.collections||[]) {
      const vendor=integer(top.usagePage,0xff00,0xffff);
      function walk(collection) {
        for(const report of collection.featureReports||[]) {
          if(report.reportId!==REPORT)continue;
          check(vendor,'This Razer control report is in a protected collection. This connection cannot edit the mouse.');
          check(Array.isArray(report.items)&&report.items.length>0,'Missing Razer feature-report descriptor.');
          let bits=0;
          for(const item of report.items) {
            check(integer(item.reportSize,1,64)&&integer(item.reportCount,1,1024),'Invalid Razer feature-report descriptor.');
            bits+=item.reportSize*item.reportCount;
          }
          check(bits===LENGTH*8,'This Razer control report has an unsupported size.');
          found=true;
        }
        for(const child of collection.children||[])walk(child);
      }
      walk(top);
    }
    check(found,'This connection does not expose an accessible Razer configuration report.');
    return products[device.productId];
  }
  const match=device=>{try{describe(device);return true;}catch{return false;}};
  const crc=bytes=>{let value=0;for(let i=2;i<88;i++)value^=bytes[i];return value;};
  function packet(commandClass,commandId,size,args) {
    const bytes=new Uint8Array(LENGTH);
    bytes.set([0,TRANSACTION,0,0,0,size,commandClass,commandId]);
    bytes.set(args,8);bytes[88]=crc(bytes);return bytes;
  }
  async function connect(device,{signal,onDisconnect}={}) {
    const product=describe(device);
    check(!device.opened&&!owned.has(device),'This mouse interface is already open.');
    check(!signal?.aborted,'Mouse check cancelled.');
    owned.add(device);
    let ended=false,opening,closing,queue=Promise.resolve(),abortReject=null,notified=false;
    const capabilities={dpi:null,polling:null,lighting:null,battery:false,buttons:null};
    const state={dpi:null,polling:null,lighting:null,battery:null};
    const zoneBrightness=new Map(),zoneColors=new Map();
    function stop(error) {
      if(ended)return;
      ended=true;
      const reject=abortReject;abortReject=null;reject?.(error||Error(disconnectedMessage));
      navigator.hid?.removeEventListener?.('disconnect',disconnect);
      signal?.removeEventListener?.('abort',abort);
      if(error&&!notified){notified=true;try{onDisconnect?.(error);}catch{}}
    }
    async function close() {
      stop();
      if(!closing)closing=(opening||Promise.resolve()).then(()=>device.opened?device.close():undefined).catch(()=>{}).finally(()=>owned.delete(device));
      let timer;try{await Promise.race([closing,new Promise(resolve=>{timer=setTimeout(resolve,2000);})]);}finally{clearTimeout(timer);}
    }
    function fail(error){stop(error);close().catch(()=>{});}
    function disconnect(event){if(event.device===device)fail(Error(disconnectedMessage));}
    function abort(){fail(Error('Mouse check cancelled.'));}
    const requireOpen=()=>check(!ended&&device.opened,disconnectedMessage);
    async function bounded(work,ms=1800) {
      requireOpen();
      let timer;
      try {
        return await Promise.race([Promise.resolve().then(()=>{requireOpen();return work();}),new Promise((_,reject)=>{
          abortReject=reject;timer=setTimeout(()=>reject(Error(timeoutMessage)),ms);
        })]);
      } finally {clearTimeout(timer);abortReject=null;}
    }
    const delay=()=>bounded(()=>new Promise(resolve=>setTimeout(resolve,50)));
    async function request(commandClass,commandId,size,args=[]) {
      requireOpen();
      try {
        await bounded(()=>device.sendFeatureReport(REPORT,packet(commandClass,commandId,size,args)));
        for(let attempt=0;attempt<4;attempt++) {
          await delay();
          const view=await bounded(()=>device.receiveFeatureReport(REPORT));
          check(view && typeof view.byteLength==='number','The mouse returned an invalid response.');
          let b=new Uint8Array(view.buffer,view.byteOffset,view.byteLength);
          if(b.length===LENGTH+1&&b[0]===REPORT)b=b.subarray(1);
          check(b.length===LENGTH&&b[88]===crc(b),'The mouse returned a damaged response.');
          check(b[1]===TRANSACTION&&b[2]===0&&b[3]===0&&b[4]===0&&b[6]===commandClass&&b[7]===commandId&&b[89]===0,
            'The mouse response did not match this command.');
          check(b[5]===size,'The mouse returned an unexpected response size.');
          if(b[0]===1)continue; // Busy: reread, never replay a setting command.
          if(b[0]!==2) {
            const error=Error(b[0]===5?'This mouse firmware does not support that setting.':'The mouse rejected the command (status '+b[0]+').');
            error.razerStatus=b[0];throw error;
          }
          return b.slice(8,8+size);
        }
        throw Error('The mouse stayed busy. Reconnect to read its current settings.');
      } catch(error) {
        // Explicit firmware rejection can disable one capability during discovery.
        // Uncertain transport/protocol state closes the session, including pending writes.
        if(!error.razerStatus)fail(error);
        throw error;
      }
    }
    const snapshot=()=>clone(state);
    async function readDpi() {
      const p=await request(4,0x85,7,[0]),x=p[1]*256+p[2],y=p[3]*256+p[4];
      check(integer(x,100,product.max)&&integer(y,100,product.max),'The mouse returned an invalid DPI.');
      // One shared control explicitly applies the same DPI to X and Y when edited.
      state.dpi=x;state.dpiY=y;
    }
    async function readPolling(){const p=await request(0,0x85,1);check([1,2,8].includes(p[0]),'The mouse returned an unsupported polling rate.');state.polling=1000/p[0];}
    async function readLighting() {
      const levels=[];
      for(const [id] of product.zones) {
        const p=await request(0x0f,0x84,3,[1,id]);
        check(p[0]===1&&p[1]===id,'The mouse returned the wrong lighting zone.');
        zoneBrightness.set(id,p[2]);levels.push(p[2]);
      }
      state.lighting={color:state.lighting?.color??null,brightness:Math.round(levels[0]*100/255),
        mode:state.lighting?.mode||'unknown',verified:false,brightnessVerified:true,
        mixedBrightness:levels.some(level=>level!==levels[0]),active:true,
        zones:product.zones.map(([id])=>({id,color:zoneColors.get(id)??null,brightness:Math.round(zoneBrightness.get(id)*100/255),
          mode:zoneColors.has(id)?'static':'unknown',verified:false,brightnessVerified:true}))};
      const colors=state.lighting.zones.map(zone=>zone.color);
      state.lighting.color=colors.every(value=>value===colors[0])?colors[0]:null;
      state.lighting.mixed=colors.some(value=>value!==colors[0]);
    }
    async function optional(fn,key,value) {
      try{await fn();capabilities[key]=Object.freeze(value);}
      catch(error){if(ended||error.razerStatus!==5)throw error;state[key]=null;}
    }
    const serial=fn=>{
      const task=queue.then(()=>{requireOpen();return fn();});queue=task.catch(()=>{});return task;
    };
    try {
      navigator.hid?.addEventListener?.('disconnect',disconnect);
      signal?.addEventListener?.('abort',abort,{once:true});
      opening=Promise.resolve().then(()=>device.open());
      let timer;
      try{await Promise.race([opening,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(timeoutMessage)),4000);})]);}
      finally{clearTimeout(timer);}
      opening=null;requireOpen();check(!signal?.aborted,'Mouse check cancelled.');
      const firmware=await request(0,0x81,2);
      check((firmware[0]!==0||firmware[1]!==0)&&firmware[0]!==255,'The mouse did not confirm a valid firmware version.');
      state.firmware=firmware[0]+'.'+firmware[1];
      await optional(readDpi,'dpi',{min:100,max:product.max,step:1});
      await optional(readPolling,'polling',{values:Object.freeze([125,500,1000])});
      await optional(readLighting,'lighting',{modes:Object.freeze(['static']),color:true,brightness:true,
        readback:false,brightnessReadback:true,persistence:'device',zoneCount:product.zones.length,
        zoneNames:Object.freeze(product.zones.map(z=>z[1])),
        zones:Object.freeze(product.zones.map(([id,name])=>Object.freeze({id,name}))),hostEffects:false});
      check(capabilities.dpi||capabilities.polling||capabilities.lighting,'No editable mouse settings were confirmed.');
      Object.freeze(capabilities);
      async function readNow(){if(capabilities.dpi)await readDpi();if(capabilities.polling)await readPolling();if(capabilities.lighting)await readLighting();return snapshot();}
      return Object.freeze({
        name:product.name,kind:'razer-feature',capabilities,
        get state(){return snapshot();},get connected(){return !ended&&device.opened;},get closed(){return ended;},
        read:()=>serial(async()=>{try{return await readNow();}catch(error){fail(error);throw error;}}),
        write:changes=>{
          let desired={};
          try {
            check(changes&&typeof changes==='object'&&!Array.isArray(changes),'Provide mouse settings to change.');
            const keys=Reflect.ownKeys(changes);
            check(keys.length>0&&keys.every(key=>['dpi','polling','lighting'].includes(key)),'Unsupported mouse setting.');
            for(const key of keys) {
              const field=Object.getOwnPropertyDescriptor(changes,key);
              check(field&&Object.prototype.hasOwnProperty.call(field,'value'),'Mouse settings must contain plain values.');
              desired[key]=field.value;
            }
            if(keys.includes('dpi'))check(capabilities.dpi&&integer(desired.dpi,100,product.max),'Choose a DPI within this model’s range.');
            if(keys.includes('polling'))check(capabilities.polling?.values.includes(desired.polling),'Choose 125, 500 or 1000 Hz.');
            if(keys.includes('lighting')) {
              const light=desired.lighting;
              check(capabilities.lighting&&light&&typeof light==='object'&&!Array.isArray(light)&&Reflect.ownKeys(light).length>=2&&Reflect.ownKeys(light).length<=3&&
                Reflect.ownKeys(light).every(key=>['color','brightness','zones'].includes(key)),'Provide a static RGB colour and brightness.');
              const color=Object.getOwnPropertyDescriptor(light,'color'),brightness=Object.getOwnPropertyDescriptor(light,'brightness');
              check(color&&brightness&&Object.prototype.hasOwnProperty.call(color,'value')&&Object.prototype.hasOwnProperty.call(brightness,'value'),
                'Lighting settings must contain plain values.');
              check(typeof color.value==='string'&&/^#[a-fA-F0-9]{6}$/.test(color.value)&&integer(brightness.value,0,100),'Choose a valid RGB colour and brightness from 0 to 100%.');
              desired.lighting={color:color.value.toLowerCase(),brightness:brightness.value};
              if(Object.prototype.hasOwnProperty.call(light,'zones')) {
                const field=Object.getOwnPropertyDescriptor(light,'zones');
                check(field&&'value' in field&&Array.isArray(field.value)&&field.value.length>0&&field.value.length<=product.zones.length,'Choose reported RGB zones.');
                const ids=[];
                for(let i=0;i<field.value.length;i++) {
                  const item=Object.getOwnPropertyDescriptor(field.value,String(i));
                  check(item&&'value' in item&&product.zones.some(zone=>zone[0]===item.value)&&!ids.includes(item.value),'Choose unique reported RGB zones.');
                  ids.push(item.value);
                }
                desired.lighting.zones=ids;
              }
            }
          }catch(error){return Promise.reject(error);}
          return serial(async()=>{
            try {
              if(desired.dpi!==undefined) {
                const dpi=desired.dpi;
                await request(4,5,7,[1,dpi>>8,dpi&255,dpi>>8,dpi&255,0,0]);
                await readDpi();check(state.dpi===dpi&&state.dpiY===dpi,'DPI did not verify.');
              }
              if(desired.polling!==undefined) {
                await request(0,5,1,[1000/desired.polling]);await readPolling();check(state.polling===desired.polling,'Polling rate did not verify.');
              }
              if(desired.lighting) {
                const {color,brightness}=desired.lighting,level=Math.round(brightness*255/100),rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
                const selected=product.zones.filter(([id])=>!desired.lighting.zones||desired.lighting.zones.includes(id));
                for(const [id] of selected) {
                  await request(0x0f,2,9,[1,id,1,0,0,1,...rgb]);
                  await request(0x0f,4,3,[1,id,level]);
                }
                await readLighting();
                check(selected.every(([id])=>zoneBrightness.get(id)===level),'Mouse brightness did not verify.');
                for(const [id] of selected)zoneColors.set(id,color);
                state.lighting.zones=state.lighting.zones.map(zone=>({...zone,color:zoneColors.get(zone.id)??null,mode:zoneColors.has(zone.id)?'static':'unknown'}));
                const colors=state.lighting.zones.map(zone=>zone.color),uniform=colors.every(value=>value===colors[0]);
                state.lighting={...state.lighting,color:uniform?colors[0]:null,mode:colors.every(Boolean)?'static':'unknown',mixed:!uniform,verified:false};
              }
              return snapshot();
            }catch(error){fail(error);throw Error(error.message+' Changes may be partial; reconnect to read the mouse again.');}
          });
        },close,
      });
    }catch(error){stop(error);await close();throw error;}
  }
  window.MouseRazer=Object.freeze({filters,match,connect});
})();
