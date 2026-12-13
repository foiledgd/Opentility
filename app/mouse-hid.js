// Bounded Logitech HID++ 2.0 mouse adapter. Protocol references: MOUSE-PROTOCOLS.md.
// Only known wired mouse PIDs are eligible. Discovery never changes a setting.
// No receiver routing, profile-memory writes, mode switches or firmware commands.
(() => {
  'use strict';
  const VID = 0x046d;
  const known = Object.freeze({
    0xc084:'Logitech G102 / G103 / G203', 0xc092:'Logitech G102 / G203',
    0xc09d:'Logitech G102 / G203', 0xc085:'Logitech G Pro', 0xc08c:'Logitech G Pro',
    0xc080:'Logitech G303', 0xc083:'Logitech G403', 0xc08f:'Logitech G403 Hero',
    0xc08b:'Logitech G502 Hero', 0xc332:'Logitech G502 Proteus Spectrum',
    0xc08e:'Logitech MX518',
  });
  const filters = Object.freeze(Object.keys(known).map(productId =>
    Object.freeze({vendorId:VID,productId:Number(productId)})));
  const owned = new WeakSet();
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const uint = (n,min,max) => Number.isInteger(n) && n>=min && n<=max;
  const unavailable = 'Mouse disconnected. Connect it again to check its settings.';
  const timeoutMessage = 'The mouse did not respond. Close other mouse software and reconnect.';
  const bytesFor = id => id===0x10 ? 6 : id===0x11 ? 19 : 0;

  // Report lengths exclude the report-ID byte, just like WebHID sendReport/data.
  function describe(device) {
    check(device?.vendorId===VID && known[device.productId],
      'This mouse has no verified HID++ adapter. Receivers and unknown devices are not configured.');
    const found = {input:new Set(),output:new Set()};
    for (const top of device.collections || []) {
      const vendor = uint(top.usagePage,0xff00,0xffff);
      function walk(c) {
        for (const [key,type] of [['inputReports','input'],['outputReports','output']]) {
          for (const r of c[key] || []) {
            const n = bytesFor(r.reportId);
            if (!n) continue;
            check(vendor,'HID++ reports overlap a protected mouse or keyboard collection.');
            check(Array.isArray(r.items) && r.items.length>0,'Missing mouse report descriptor.');
            const bits = r.items.reduce((sum,i) => {
              check(uint(i.reportSize,1,64) && uint(i.reportCount,1,1024),
                'Invalid mouse report descriptor.');
              return sum+i.reportSize*i.reportCount;
            },0);
            check(bits===n*8,'This mouse exposes an unsupported HID++ report length.');
            found[type].add(r.reportId);
          }
        }
        for (const child of c.children || []) walk(child);
      }
      walk(top);
    }
    check(found.input.has(0x11) && found.output.size>0,
      'This mouse does not expose the HID++ vendor input and output reports.');
    const reportId = found.output.has(0x10) ? 0x10 : 0x11;
    return {reportId,input:found.input};
  }
  function match(device) { try { describe(device); return true; } catch { return false; } }

  async function connect(device,{signal,onDisconnect}={}) {
    const descriptor = describe(device);
    check(!device.opened && !owned.has(device),'This mouse interface is already open.');
    check(!signal?.aborted,'Mouse check cancelled.');
    owned.add(device);
    let ended=false, pending=null, softwareId=0, queue=Promise.resolve(), notified=false;
    const state = {dpi:null,polling:null,battery:null};
    const capabilities = {dpi:null,polling:null,battery:false,lighting:null,buttons:null};
    const features = {};
    let opening, closing;

    function stop(error) {
      if (ended) return;
      ended=true;
      if (pending) { const p=pending; pending=null; clearTimeout(p.timer); p.reject(error||Error(unavailable)); }
      device.removeEventListener?.('inputreport',input);
      navigator.hid?.removeEventListener?.('disconnect',disconnected);
      signal?.removeEventListener('abort',aborted);
      if (error && !notified) { notified=true; try { onDisconnect?.(error); } catch {} }
    }
    async function close() {
      stop();
      // Do not free ownership while an unfinished open/close can still acquire it.
      if (!closing) {
        closing=(opening||Promise.resolve()).then(()=>device.opened?device.close():undefined)
          .catch(()=>{}).finally(()=>owned.delete(device));
      }
      let timer;
      try { await Promise.race([closing,new Promise(resolve=>{timer=setTimeout(resolve,2000);})]); }
      finally { clearTimeout(timer); }
    }
    function fail(error) { stop(error); close().catch(()=>{}); }
    function disconnected(event) { if (event.device===device) fail(Error(unavailable)); }
    function aborted() { fail(Error('Mouse check cancelled.')); }
    function input(event) {
      const p = pending;
      if (!p || ended || !descriptor.input.has(event.reportId) ||
          !event.data || event.data.byteLength!==bytesFor(event.reportId)) return;
      const b = new Uint8Array(event.data.buffer,event.data.byteOffset,event.data.byteLength);
      if (b[0]!==0xff) return;
      let error;
      if ((b[1]===0xff || b[1]===0x8f) && b[2]===p.feature && b[3]===p.address) {
        error=Error('The mouse rejected this command (HID++ '+b[4]+'). Its firmware or current mode may not support it.');
        error.hidppCode=b[4];
      } else if (b[1]!==p.feature || b[2]!==p.address) return;
      pending=null; clearTimeout(p.timer);
      if (error) p.reject(error); else p.resolve(b.slice(3));
    }
    function request(feature,fn,params=[]) {
      check(!ended && device.opened,unavailable);
      check(!pending,'A mouse command is already running.');
      softwareId=softwareId%15+1;
      const address=fn|softwareId;
      const data=new Uint8Array(bytesFor(descriptor.reportId));
      data.set([0xff,feature,address,...params]);
      return new Promise((resolve,reject)=>{
        const p={feature,address,resolve,reject,timer:null};
        pending=p;
        p.timer=setTimeout(()=>{
          if (pending===p) fail(Error(timeoutMessage));
        },1500);
        Promise.resolve().then(()=>{
          // A disconnect/abort may arrive before this send microtask executes.
          if (!ended && pending===p) return device.sendReport(descriptor.reportId,data);
        }).catch(error=>{
          if (pending===p) fail(Error('Could not communicate with the mouse: '+(error?.message||'USB write failed')));
        });
      });
    }
    async function feature(id) {
      const p=await request(0,0,[id>>8,id&255]);
      check(p[0]<0xff,'The mouse returned an invalid feature index.');
      return p[0]||0;
    }
    const snapshot = () => ({...state});
    function supportedDpi(value) {
      const c=capabilities.dpi;
      return c && uint(value,c.min,c.max) && (c.values ? c.values.includes(value) : (value-c.min)%c.step===0);
    }
    async function readDpi() {
      const p=await request(features.dpi,0x20,[0]);
      check(p.length>=5 && p[0]===0,'Unexpected mouse sensor response.');
      // HID++ uses zero for "use default"; the following word is that DPI.
      const dpi=p[1]*256+p[2] || p[3]*256+p[4];
      check(supportedDpi(dpi),'The mouse returned a DPI outside its reported range.');
      state.dpi=dpi;
    }
    async function readPolling() {
      const p=await request(features.polling,0x10);
      const hz=1000/p[0];
      check(capabilities.polling.values.includes(hz),'The mouse returned an unsupported polling rate.');
      state.polling=hz;
    }
    async function readBattery() {
      const p=await request(features.battery,0);
      check(uint(p[0],0,100),'The mouse returned an invalid battery level.');
      state.battery=p[0];
    }
    async function readNow() {
      check(!ended && device.opened,unavailable);
      if (capabilities.dpi) await readDpi();
      if (capabilities.polling) await readPolling();
      if (capabilities.battery) await readBattery();
      return snapshot();
    }
    function serial(fn) {
      const next=queue.then(()=>{ check(!ended,unavailable); return fn(); });
      queue=next.catch(()=>{});
      return next;
    }
    async function inspectDpi() {
      features.dpi=await feature(0x2201);
      if (!features.dpi) return;
      const count=await request(features.dpi,0);
      check(count[0]===1,'This adapter requires a single mouse sensor.');
      const p=await request(features.dpi,0x10,[0]);
      check(p.length>=15 && p[0]===0,'Unexpected mouse DPI list.');
      const values=[]; let step=0,zero=false;
      for (let i=1;i+1<p.length;i+=2) {
        const v=p[i]*256+p[i+1];
        if (!v) { zero=true; continue; }
        check(!zero,'The mouse returned a malformed DPI list.');
        if (v>=0xe000) {
          check(v>0xe000 && !step && values.length===1,'The mouse returned an invalid DPI step marker.');
          step=v-0xe000;
        } else {
          check((!values.length || v>values.at(-1)) && (!step || values.length===1),'The mouse returned an invalid DPI range.');
          values.push(v);
        }
      }
      check(values.length>0 && (!step || values.length===2),'The mouse returned an unsupported DPI range.');
      const min=values[0], max=values.at(-1);
      check(!step || ((max-min)%step===0 && step<=max-min),'The mouse returned an invalid DPI increment.');
      capabilities.dpi=Object.freeze(step?{min,max,step}:{min,max,step:0,values:Object.freeze(values)});
      await readDpi();
    }
    async function inspectPolling() {
      features.polling=await feature(0x8060);
      if (!features.polling) return;
      const p=await request(features.polling,0);
      const values=[1,2,4,8].filter(ms=>p[0]&(1<<(ms-1))).map(ms=>1000/ms);
      check(values.length>0,'No supported mouse polling rates were reported.');
      capabilities.polling=Object.freeze({values:Object.freeze(values)});
      await readPolling();
    }
    async function optional(inspect,key) {
      try { await inspect(); }
      catch (error) {
        if (ended) throw error;
        capabilities[key]=key==='battery'?false:null;
        state[key]=null;
      }
    }

    try {
      opening=Promise.resolve().then(()=>device.open());
      let timer;
      try { await Promise.race([opening,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(timeoutMessage)),4000);})]); }
      finally { clearTimeout(timer); }
      opening=null;
      check(!ended && !signal?.aborted,'Mouse check cancelled.');
      device.addEventListener('inputreport',input);
      navigator.hid?.addEventListener?.('disconnect',disconnected);
      signal?.addEventListener('abort',aborted,{once:true});
      // Root GetProtocolVersion echoes a nonce in its third parameter.
      const nonce=1+Math.floor(Math.random()*254);
      const version=await request(0,0x10,[0,0,nonce]);
      check(version[0]>=2 && version[0]<=4 && version[2]===nonce,'This mouse did not confirm HID++ 2.0.');
      const typeIndex=await feature(0x0005);
      check(typeIndex>0,'The mouse did not expose a verifiable device type.');
      const type=await request(typeIndex,0x20);
      check(type[0]===3,'This HID++ device does not identify itself as a mouse.');
      await optional(inspectDpi,'dpi');
      await optional(inspectPolling,'polling');
      await optional(async()=>{
        features.battery=await feature(0x1000);
        if (features.battery) { await readBattery(); capabilities.battery=true; }
      },'battery');
      Object.freeze(capabilities);
      return Object.freeze({
        name:known[device.productId],kind:'hidpp',capabilities,
        get state(){return snapshot();},get closed(){return ended;},
        read:()=>serial(readNow),
        write:changes=>{
          // Snapshot own data properties at call time, before waiting in the queue.
          // Editing an object after scheduling must not change what gets written.
          const desired={};
          try {
            check(changes && typeof changes==='object' && !Array.isArray(changes),'Provide mouse settings to change.');
            const keys=Reflect.ownKeys(changes);
            check(keys.length>0 && keys.every(k=>k==='dpi'||k==='polling'),'This mouse adapter only changes DPI and polling rate.');
            for (const key of keys) {
              const prop=Object.getOwnPropertyDescriptor(changes,key);
              check(prop && Object.prototype.hasOwnProperty.call(prop,'value'),'Mouse settings must contain plain values.');
              desired[key]=prop.value;
            }
            // Validate every field before sending any setting command.
            if (keys.includes('dpi')) check(supportedDpi(desired.dpi),'Choose a DPI reported by this mouse.');
            if (keys.includes('polling')) check(capabilities.polling?.values.includes(desired.polling),'Choose a polling rate reported by this mouse.');
          } catch (error) { return Promise.reject(error); }
          return serial(async()=>{
          try {
            if (desired.dpi!==undefined) {
              const dpi=desired.dpi;
              await request(features.dpi,0x30,[0,dpi>>8,dpi&255]);
              await readDpi();
              check(state.dpi===dpi,'DPI did not verify. The mouse may require its onboard mode to be changed in the manufacturer app.');
            }
            if (desired.polling!==undefined) {
              await request(features.polling,0x20,[1000/desired.polling]);
              await readPolling();
              check(state.polling===desired.polling,'Polling rate did not verify. The mouse may require its onboard mode to be changed in the manufacturer app.');
            }
            return snapshot();
          } catch (error) {
            fail(error);
            throw Error(error.message+' Changes may be partial; reconnect to read the mouse again.');
          }
          });
        },close,
      });
    } catch (error) {
      stop(error);
      await close().catch(()=>{});
      throw error;
    }
  }
  window.MouseHID=Object.freeze({filters,match,connect});
})();
