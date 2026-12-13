// Bounded Logitech HID++ 2.0 mouse adapter. Protocol references: MOUSE-PROTOCOLS.md.
// Only known wired mouse PIDs are eligible. Discovery never changes a setting.
// No receiver routing, profile-memory writes, onboard-mode switches or firmware commands.
// RGB control is claimed only after an explicit lighting write, then restored on close.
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
    return {reportId,input:found.input,output:found.output};
  }
  function match(device) { try { describe(device); return true; } catch { return false; } }

  async function connect(device,{signal,onDisconnect}={}) {
    const descriptor = describe(device);
    check(!device.opened && !owned.has(device),'This mouse interface is already open.');
    check(!signal?.aborted,'Mouse check cancelled.');
    owned.add(device);
    let ended=false, pending=null, softwareId=0, queue=Promise.resolve(), notified=false, cleanup=false;
    let lightingTouched=false, originalControl=null, originalZones=[], zones=[], desiredLighting=null;
    const state = {dpi:null,polling:null,battery:null};
    const capabilities = {dpi:null,polling:null,battery:false,lighting:null,buttons:null};
    const features = {};
    let opening, closing, lastSend=Promise.resolve();

    function stop(error) {
      if (ended) return;
      ended=true;
      if (pending) { const p=pending; pending=null; clearTimeout(p.timer); p.reject(error||Error(unavailable)); }
      navigator.hid?.removeEventListener?.('disconnect',disconnected);
      signal?.removeEventListener('abort',aborted);
      window.removeEventListener?.('pagehide',pageHidden);
      if (error && !notified) { notified=true; try { onDisconnect?.(error); } catch {} }
    }
    async function close() {
      stop();
      // Keep the input listener and ownership while restoring volatile lighting.
      // Marking ended first prevents queued user writes from racing this cleanup.
      if (!closing) {
        const draining=lastSend;
        closing=(opening||Promise.resolve()).then(()=>draining).then(async()=>{
          let restorationError;
          if (lightingTouched && device.opened) {
            cleanup=true;
            try {
              // Restore only the effects read before our first change; never flash.
              for (const saved of originalZones) {
                await request(features.lighting,0x30,[saved.index,...saved.bytes]);
                const actual=await zoneState(zones[saved.index]);
                check(actual.every((v,i)=>v===saved.bytes[i]),'Original lighting effect did not restore.');
              }
              let control=await request(features.lighting,0x70);
              if(control[0]!==originalControl) {
                await request(features.lighting,0x80,[originalControl]);
                control=await request(features.lighting,0x70);
              }
              check(control[0]===originalControl,'Lighting ownership did not restore.');
            } catch(error) {
              restorationError=Error('Could not restore the mouse lighting. Reconnect or power-cycle the mouse. '+error.message);
              // Even if an effect restore failed, still try to return ownership.
              try { await request(features.lighting,0x80,[originalControl]); } catch {}
            } finally { cleanup=false; }
          }
          device.removeEventListener?.('inputreport',input);
          try { if(device.opened) await device.close(); } catch(error) {
            restorationError ||= error;
          }
          if (restorationError) {
            try { onDisconnect?.(restorationError); } catch {}
            throw restorationError;
          }
        }).finally(()=>owned.delete(device));
      }
      let timer;
      try { await Promise.race([closing,new Promise((resolve,reject)=>{timer=setTimeout(()=>{
        if(lightingTouched) reject(Error('Mouse lighting cleanup timed out. Reconnect or power-cycle the mouse.'));
        else resolve();
      },6000);})]); }
      finally { clearTimeout(timer); }
    }
    function fail(error) { stop(error); close().catch(()=>{}); }
    function disconnected(event) { if (event.device===device) fail(Error(unavailable)); }
    function aborted() { fail(Error('Mouse check cancelled.')); }
    // Browsers may terminate USB work during shutdown. Attempt restoration while
    // the page still runs; explicit Disconnect remains the reliable cleanup path.
    function pageHidden() { close().catch(error=>{try {onDisconnect?.(error);} catch {}}); }
    function input(event) {
      const p = pending;
      if (!p || (ended && !cleanup) || !descriptor.input.has(event.reportId) ||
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
      check((!ended || cleanup) && device.opened,unavailable);
      check(!pending,'A mouse command is already running.');
      check(params.length<=16,'Mouse command is too large.');
      const reportId=params.length>3 ? 0x11 : descriptor.reportId;
      check(descriptor.output.has(reportId),'This mouse has no long configuration report.');
      softwareId=softwareId%15+1;
      const address=fn|softwareId;
      const data=new Uint8Array(bytesFor(reportId));
      data.set([0xff,feature,address,...params]);
      return new Promise((resolve,reject)=>{
        const p={feature,address,resolve,reject,timer:null};
        pending=p;
        p.timer=setTimeout(()=>{
          if (pending!==p) return;
          if (cleanup) {pending=null;p.reject(Error(timeoutMessage));}
          else fail(Error(timeoutMessage));
        },1500);
        lastSend=Promise.resolve().then(()=>{
          // A disconnect/abort may arrive before this send microtask executes.
          if ((!ended || cleanup) && pending===p) return device.sendReport(reportId,data);
        }).catch(error=>{
          if (pending!==p) return;
          const failure=Error('Could not communicate with the mouse: '+(error?.message||'USB write failed'));
          if (cleanup) {pending=null;clearTimeout(p.timer);p.reject(failure);}
          else fail(failure);
        });
      });
    }
    async function feature(id) {
      const p=await request(0,0,[id>>8,id&255]);
      check(p[0]<0xff,'The mouse returned an invalid feature index.');
      return p[0]||0;
    }
    const snapshot = () => ({...state,...(state.lighting?{lighting:{...state.lighting}}:{})});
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
      if (capabilities.lighting) await readLighting();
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
    const rgbHex = rgb => '#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join('');
    const scaledRGB = lighting => [1,3,5].map(i=>Math.round(parseInt(lighting.color.slice(i,i+2),16)*lighting.brightness/100));
    async function zoneState(zone) {
      const p=await request(features.lighting,0xe0,[zone.index]);
      check(p.length>=12 && p[0]===zone.index && p[1]<zone.count,
        'The mouse returned an invalid lighting effect.');
      return Array.from(p.slice(1,12));
    }
    async function readLighting() {
      const values=[];
      for(const zone of zones) values.push(await zoneState(zone));
      const control=await request(features.lighting,0x70);
      check(control[0]===0 || control[0]===1,'The mouse returned invalid lighting ownership.');
      const staticAll=values.every((bytes,i)=>bytes[0]===zones[i].fixed && bytes[4]===0);
      const rgb=values[0].slice(1,4),uniform=values.every(bytes=>bytes.slice(1,4).every((v,i)=>v===rgb[i]));
      const desired=desiredLighting && staticAll && uniform && scaledRGB(desiredLighting).every((v,i)=>v===rgb[i]);
      state.lighting={mode:staticAll?'static':'device-effect',
        color:staticAll && uniform ? (desired?desiredLighting.color:rgbHex(rgb)):null,
        brightness:desired?desiredLighting.brightness:100,verified:true,active:control[0]===1,
        brightnessMethod:'rgb-scale',mixed:staticAll && !uniform};
      return values;
    }
    async function inspectLighting() {
      // Colour effects need a long OUT report, and readable RGB zones. No
      // software ownership, effect or persistence command is sent in discovery.
      if(!descriptor.output.has(0x11)) return;
      features.lighting=await feature(0x8070);
      if(!features.lighting) return;
      const info=await request(features.lighting,0);
      const flags=info[3]*256+info[4];
      check(info.length>=5 && uint(info[0],1,4) && (flags&1) && !(flags&10),
        'This mouse does not expose readable RGB lighting zones.');
      const found=[];
      for(let index=0;index<info[0];index++) {
        const zone=await request(features.lighting,0x10,[index,0xff,0]);
        check(zone.length>=5 && zone[0]===index && uint(zone[3],1,16),
          'The mouse returned invalid lighting zone details.');
        let fixed=-1;
        for(let effect=0;effect<zone[3];effect++) {
          const p=await request(features.lighting,0x20,[index,effect,0]);
          check(p.length>=8 && p[0]===index && p[1]===effect,
            'The mouse returned invalid lighting effect details.');
          if(p[2]===0 && p[3]===1) { check(fixed===-1,'Duplicate static lighting effect.'); fixed=effect; }
        }
        check(fixed>=0,'A mouse lighting zone does not support a fixed colour.');
        found.push({index,count:zone[3],fixed});
      }
      zones=found;
      await readLighting();
      capabilities.lighting=Object.freeze({modes:Object.freeze(['static']),color:true,brightness:true,
        brightnessMethod:'rgb-scale',zoneCount:zones.length,persistence:'while-connected',readback:true});
    }
    async function writeLighting(value) {
      // Save the current effects immediately before the first mutation, so a
      // long-lived connection does not restore obsolete discovery-time values.
      if(!lightingTouched) {
        originalZones=[];
        for(const zone of zones) originalZones.push({index:zone.index,bytes:await zoneState(zone)});
        const current=await request(features.lighting,0x70);
        check(current[0]===0 || current[0]===1,'The mouse returned invalid lighting ownership.');
        originalControl=current[0];
      }
      // Set before sending: a cancelled/failed reply may still have changed USB.
      lightingTouched=true;
      let ownedControl=await request(features.lighting,0x70);
      check(ownedControl[0]===0 || ownedControl[0]===1,'The mouse returned invalid lighting ownership.');
      if(ownedControl[0]!==1) {
        await request(features.lighting,0x80,[1]);
        ownedControl=await request(features.lighting,0x70);
      }
      check(ownedControl[0]===1,'The mouse did not grant lighting control.');
      const rgb=scaledRGB(value);
      for(const zone of zones) {
        // [zone,effect-index,RGB,ramp=0,padding]. All persistence bytes remain 0.
        const bytes=[zone.index,zone.fixed,...rgb,...Array(7).fill(0)];
        await request(features.lighting,0x30,bytes);
        const actual=await zoneState(zone);
        check(actual[0]===zone.fixed && actual[4]===0 && rgb.every((v,i)=>actual[i+1]===v),
          'Mouse RGB did not verify.');
      }
      desiredLighting={...value};
      await readLighting();
      check(state.lighting.active && state.lighting.mode==='static' && !state.lighting.mixed &&
        state.lighting.color===value.color && state.lighting.brightness===value.brightness,
        'Mouse RGB changed before verification completed.');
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
      window.addEventListener?.('pagehide',pageHidden);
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
      await optional(inspectLighting,'lighting');
      await optional(async()=>{
        features.battery=await feature(0x1000);
        if (features.battery) { await readBattery(); capabilities.battery=true; }
      },'battery');
      Object.freeze(capabilities);
      return Object.freeze({
        name:known[device.productId],kind:'hidpp',capabilities,
        get state(){return snapshot();},get closed(){return ended;},get connected(){return !ended && device.opened;},
        read:()=>serial(readNow),
        write:changes=>{
          // Snapshot own data properties at call time, before waiting in the queue.
          // Editing an object after scheduling must not change what gets written.
          const desired={};
          try {
            check(changes && typeof changes==='object' && !Array.isArray(changes),'Provide mouse settings to change.');
            const keys=Reflect.ownKeys(changes);
            check(keys.length>0 && keys.every(k=>k==='dpi'||k==='polling'||k==='lighting'),'This mouse adapter only changes DPI, polling rate and supported lighting.');
            for (const key of keys) {
              const prop=Object.getOwnPropertyDescriptor(changes,key);
              check(prop && Object.prototype.hasOwnProperty.call(prop,'value'),'Mouse settings must contain plain values.');
              desired[key]=prop.value;
            }
            if (keys.includes('lighting')) {
              const value=desired.lighting;
              check(capabilities.lighting && value && typeof value==='object' && !Array.isArray(value),
                'This mouse does not expose supported RGB settings.');
              const fields=Reflect.ownKeys(value);
              check(fields.length===2 && fields.includes('color') && fields.includes('brightness'),
                'Provide a static RGB colour and brightness.');
              const color=Object.getOwnPropertyDescriptor(value,'color'),brightness=Object.getOwnPropertyDescriptor(value,'brightness');
              check(color && brightness && 'value' in color && 'value' in brightness,
                'Mouse lighting must contain plain values.');
              check(typeof color.value==='string' && /^#[a-fA-F0-9]{6}$/.test(color.value) && uint(brightness.value,0,100),
                'Choose an RGB colour and brightness from 0 to 100%.');
              desired.lighting={color:color.value.toLowerCase(),brightness:brightness.value};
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
            if (desired.lighting) await writeLighting(desired.lighting);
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
