// Bounded Logitech HID++ 2.0 mouse adapter. Protocol references: MOUSE-PROTOCOLS.md.
// Exact wired mouse and LIGHTSPEED receiver PIDs are eligible. Discovery is read only.
// Receiver routing requires a paired mouse identity. No pairing, profile-memory or firmware writes.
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
  const receivers = Object.freeze([0xc539,0xc53a,0xc53d,0xc53f,0xc541,0xc545,0xc547,0xc54d]);
  const filters = Object.freeze([...Object.keys(known),...receivers].map(productId =>
    Object.freeze({vendorId:VID,productId:Number(productId)})));
  const owned = new WeakSet();
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const uint = (n,min,max) => Number.isInteger(n) && n>=min && n<=max;
  const unavailable = 'Mouse disconnected. Connect it again to check its settings.';
  const timeoutMessage = 'The mouse did not respond. Close other mouse software and reconnect.';
  const bytesFor = id => id===0x10 ? 6 : id===0x11 ? 19 : 0;

  // Report lengths exclude the report-ID byte, just like WebHID sendReport/data.
  function describe(device) {
    check(device?.vendorId===VID && (known[device.productId] || receivers.includes(device.productId)),
      'This mouse or receiver has no verified HID++ adapter.');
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
    const receiver=receivers.includes(device.productId);
    check(!receiver || found.input.has(0x10),'This receiver does not expose short HID++ error reports.');
    return {reportId,input:found.input,output:found.output,receiver};
  }
  function match(device) { try { describe(device); return true; } catch { return false; } }

  async function connect(device,{signal,onDisconnect,selectReceiverMouse}={}) {
    const descriptor = describe(device);
    check(!device.opened && !owned.has(device),'This mouse interface is already open.');
    check(!signal?.aborted,'Mouse check cancelled.');
    owned.add(device);
    let ended=false, pending=null, softwareId=0, queue=Promise.resolve(), notified=false, cleanup=false;
    let lightingTouched=false, originalControl=null, originalZones=[], zones=[], desiredLighting=new Map();
    const state = {dpi:null,polling:null,battery:null};
    const capabilities = {dpi:null,polling:null,battery:false,lighting:null,buttons:null};
    const features = {}, lightingCheckpoints=new WeakMap();
    let opening, closing, lastSend=Promise.resolve();
    let deviceIndex=0xff, probing=false, selected=null, endpointInvalidated=false, cancelSelection=null;
    let deviceName=known[device.productId] || 'Logitech LIGHTSPEED mouse';

    function stop(error) {
      if (ended) return;
      ended=true;
      cancelSelection?.(error||Error('Mouse selection cancelled.')); cancelSelection=null;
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
            let restorationAllowed=false;
            try {
              await verifyEndpoint();
              restorationAllowed=true;
              // Restore only the effects read before our first change; never flash.
              for (const saved of originalZones) {
                await verifyEndpoint();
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
              if(restorationAllowed && !endpointInvalidated) {
                try { await verifyEndpoint(); await request(features.lighting,0x80,[originalControl]); } catch {}
              }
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
      if ((ended && !cleanup) || !descriptor.input.has(event.reportId) ||
          !event.data || event.data.byteLength!==bytesFor(event.reportId)) return;
      const b = new Uint8Array(event.data.buffer,event.data.byteOffset,event.data.byteLength);
      // No notification-enabling command is sent. If an already-enabled receiver
      // reports a link/pairing change, invalidate the session before further writes.
      const exactReply=pending && b[0]===pending.deviceIndex && b[1]===pending.feature && b[2]===pending.address;
      if(!exactReply && selected && b[0]===deviceIndex && event.reportId===0x10 &&
          (b[1]===0x40 || b[1]===0x41) && [1,2,3,4,0x10].includes(b[2])) {
        endpointInvalidated=true;
        const error=Error('The paired mouse connection changed. Wake the mouse and reconnect.');
        if(pending) {const p=pending;pending=null;clearTimeout(p.timer);p.reject(error);}
        fail(error);
        return;
      }
      const p=pending;
      if(!p || b[0]!==p.deviceIndex) return;
      let error;
      if ((b[1]===0xff || b[1]===0x8f) && b[2]===p.feature && b[3]===p.address) {
        error=Error(descriptor.receiver && [4,8,9].includes(b[4]) ?
          'The paired mouse is asleep or unavailable. Wake the mouse and reconnect.' :
          'The mouse rejected this command (HID++ '+b[4]+'). Its firmware or current mode may not support it.');
        error.hidppCode=b[4];
      } else if (b[1]!==p.feature || b[2]!==p.address ||
          (p.subregister!==undefined && b[3]!==p.subregister)) return;
      pending=null; clearTimeout(p.timer);
      if (error) p.reject(error); else p.resolve(b.slice(3));
    }
    function request(feature,fn,params=[],options={}) {
      check((!ended || cleanup) && device.opened,unavailable);
      check(!descriptor.receiver || !endpointInvalidated,'The paired mouse connection changed. Reconnect before changing settings.');
      check(!pending,'A mouse command is already running.');
      check(params.length<=16,'Mouse command is too large.');
      const reportId=params.length>3 ? 0x11 : descriptor.reportId;
      check(descriptor.output.has(reportId),'This mouse has no long configuration report.');
      softwareId=(softwareId+1)%8;
      const address=options.register ? fn : fn|(softwareId+8);
      const target=options.target??deviceIndex;
      const data=new Uint8Array(bytesFor(reportId));
      data.set([target,feature,address,...params]);
      return new Promise((resolve,reject)=>{
        const p={feature,address,deviceIndex:target,subregister:options.register?params[0]:undefined,resolve,reject,timer:null};
        pending=p;
        p.timer=setTimeout(()=>{
          if (pending!==p) return;
          const error=Error(descriptor.receiver ? 'The paired mouse did not respond. Wake it and reconnect the receiver.' : timeoutMessage);
          if (cleanup || probing) {pending=null;p.reject(error);}
          else fail(error);
        },descriptor.receiver && target!==0xff ? 2000 : 1500);
        lastSend=Promise.resolve().then(()=>{
          // A disconnect/abort may arrive before this send microtask executes.
          if ((!ended || cleanup) && pending===p && !endpointInvalidated) return device.sendReport(reportId,data);
        }).catch(error=>{
          if (pending!==p) return;
          const failure=Error('Could not communicate with the mouse: '+(error?.message||'USB write failed'));
          if (cleanup) {pending=null;clearTimeout(p.timer);p.reject(failure);}
          else fail(failure);
        });
      });
    }
    const receiverRead=subregister=>request(0x83,0xb5,[subregister],{target:0xff,register:true});
    async function pairing(slot) {
      const bytes=await receiverRead(0x20+slot-1);
      check(bytes.length>=8 && bytes[0]===0x20+slot-1,'Invalid receiver pairing information.');
      const wpid=bytes[3]*256+bytes[4];
      check(wpid>0 && wpid<0xffff && (bytes[7]&15)===2,'The paired device is not a supported mouse.');
      return wpid;
    }
    async function protocolCheck() {
      const nonce=1+Math.floor(Math.random()*254);
      const version=await request(0,0x10,[0,0,nonce]);
      check(version[0]>=2 && version[0]<=4 && version[2]===nonce,'This mouse did not confirm HID++ 2.0.');
      const typeIndex=await feature(0x0005);
      check(typeIndex>0,'The mouse did not expose a verifiable device type.');
      const type=await request(typeIndex,0x20);
      check(type[0]===3,'This HID++ device does not identify itself as a mouse.');
      return typeIndex;
    }
    const hex=bytes=>Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();
    async function receiverIdentity(wpid) {
      const index=await feature(0x0003);
      check(index>0,'The paired mouse does not expose a stable device identity.');
      const info=await request(index,0);
      check(info.length>=13 && info.slice(1,5).some(v=>v!==0) && info.slice(1,5).some(v=>v!==255) && (info[6]&4) && !(info[6]&0xf0),
        'The paired mouse returned an incomplete device identity.');
      let offset=7,reported;
      for(const bit of [1,2,4,8]) if(info[6]&bit) {
        check(offset+1<13,'The paired mouse identity contains too many transports.');
        if(bit===4) reported=info[offset]*256+info[offset+1];
        offset+=2;
      }
      check(reported===wpid,'The mouse identity does not match the receiver pairing.');
      return hex(info.slice(1,5))+':'+hex(info.slice(7,13))+':'+info[6];
    }
    async function receiverName(typeIndex,wpid) {
      try {
        const info=await request(typeIndex,0),length=info[0];
        check(uint(length,1,80),'Invalid mouse name length.');
        const bytes=[];
        while(bytes.length<length) {
          const fragment=await request(typeIndex,0x10,[bytes.length]);
          check(fragment.length>0,'Incomplete mouse name.');
          bytes.push(...fragment.slice(0,length-bytes.length));
        }
        const name=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(bytes));
        check(name.trim() && !/[\x00-\x1f\x7f]/.test(name),'Invalid mouse name.');
        return name.trim();
      } catch(error) {
        if(ended) throw error;
        return 'Logitech mouse ('+wpid.toString(16).padStart(4,'0').toUpperCase()+')';
      }
    }
    async function discoverReceiver() {
      probing=true;
      try {
        const info=await receiverRead(3);
        check(info.length>=7 && info[0]===3 && uint(info[6],1,6),'The receiver did not report a valid paired-device capacity.');
        const found=[];
        for(let slot=1;slot<=info[6];slot++) {
          check(!ended && !signal?.aborted,'Mouse check cancelled.');
          try {
            const wpid=await pairing(slot);
            deviceIndex=slot;
            const typeIndex=await protocolCheck();
            const identity=await receiverIdentity(wpid);
            const name=await receiverName(typeIndex,wpid);
            found.push({slot,wpid,identity,name});
          } catch(error) {if(ended || signal?.aborted) throw error;}
        }
        check(found.length>0,'No awake, verified mouse was found on this receiver. Turn on or move the mouse, then reconnect.');
        let choice=found[0].slot;
        if(found.length>1) {
          check(typeof selectReceiverMouse==='function','Multiple paired mice were found. Choose a mouse before configuring this receiver.');
          const candidates=Object.freeze(found.map(item=>Object.freeze({slot:item.slot,name:item.name,
            wirelessProductId:item.wpid.toString(16).padStart(4,'0').toUpperCase()})));
          // Closing/aborting must release the receiver even if a picker never resolves.
          choice=await new Promise((resolve,reject)=>{
            cancelSelection=reject;
            Promise.resolve().then(()=>selectReceiverMouse(candidates)).then(resolve,reject).finally(()=>{
              if(cancelSelection===reject) cancelSelection=null;
            });
          });
        }
        check(!ended && !signal?.aborted,'Mouse check cancelled.');
        const picked=found.find(item=>item.slot===choice);
        check(picked,'Mouse selection cancelled.');
        deviceIndex=picked.slot;
        selected=picked;
        deviceName=picked.name;
        await verifyEndpoint();
      } finally {probing=false;}
    }
    async function verifyEndpoint() {
      if(!descriptor.receiver) return;
      check(selected && !endpointInvalidated,'The paired mouse connection changed. Reconnect before changing settings.');
      const wpid=await pairing(selected.slot);
      check(wpid===selected.wpid,'A different mouse is now paired to this receiver slot. Reconnect before changing settings.');
      await protocolCheck();
      check(await receiverIdentity(wpid)===selected.identity,
        'The mouse in this receiver slot changed. Reconnect before changing settings.');
    }
    async function feature(id) {
      const p=await request(0,0,[id>>8,id&255]);
      check(p[0]<0xff,'The mouse returned an invalid feature index.');
      return p[0]||0;
    }
    const snapshot = () => ({...state,...(state.lighting?{lighting:{...state.lighting,zones:state.lighting.zones.map(zone=>({...zone}))}}:{})});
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
      const p=await request(features.battery,features.batteryUnified?0x10:0);
      if(features.batteryUnified) {
        check(p.length>=4,'The mouse returned incomplete battery status.');
        if(features.batteryPercent) check(uint(p[0],0,100),'The mouse returned an invalid battery percentage.');
        state.battery=features.batteryPercent?p[0]:null;
        state.batteryApproximate=!features.batteryPercent;
        const level=[1,2,4,8].includes(p[1]) && (p[1]&features.batteryLevels) ? p[1] : 0;
        state.batteryLevel=level&8?'full':level&4?'good':level&2?'low':level&1?'critical':null;
        state.batteryStatus=['discharging','charging','slow-charging','complete','error'][p[2]]||'unknown';
      } else {
        check(uint(p[0],0,100),'The mouse returned an invalid battery level.');
        state.battery=p[0];
      }
    }
    async function inspectBattery() {
      features.battery=await feature(0x1000);
      if(features.battery) {
        try {await readBattery();capabilities.battery=true;return;}
        catch(error) {if(ended) throw error;}
      }
      features.battery=await feature(0x1004);
      if(!features.battery) return;
      const info=await request(features.battery,0);
      check(info.length>=2 && (info[0]&0xf || info[1]&2),'The mouse returned invalid battery capabilities.');
      features.batteryUnified=true;
      features.batteryPercent=!!(info[1]&2);
      features.batteryLevels=info[0]&15;
      await readBattery();
      capabilities.battery=true;
    }
    async function readNow() {
      check(!ended && device.opened,unavailable);
      await verifyEndpoint();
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
      const zoneStates=values.map((bytes,i)=>{
        const fixed=bytes[0]===zones[i].fixed && bytes[4]===0,rgb=bytes.slice(1,4),desired=desiredLighting.get(zones[i].index);
        const matches=desired && fixed && scaledRGB(desired).every((v,c)=>v===rgb[c]);
        return {id:zones[i].index,mode:fixed?'static':'device-effect',color:fixed?(matches?desired.color:rgbHex(rgb)):null,
          brightness:matches?desired.brightness:100,verified:true,active:control[0]===1};
      });
      const staticAll=zoneStates.every(zone=>zone.mode==='static'),first=zoneStates[0];
      const uniform=staticAll && zoneStates.every(zone=>zone.color===first.color && zone.brightness===first.brightness);
      state.lighting={mode:staticAll?'static':'device-effect',color:uniform?first.color:null,
        brightness:uniform?first.brightness:100,verified:true,active:control[0]===1,
        brightnessMethod:'rgb-scale',mixed:!uniform,zones:zoneStates};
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
        brightnessMethod:'rgb-scale',zoneCount:zones.length,persistence:'while-connected',readback:true,
        zones:Object.freeze(zones.map(zone=>Object.freeze({id:zone.index,name:'Zone '+(zone.index+1)}))),
        hostEffects:true,minFrameIntervalMs:250,checkpoint:true});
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
      await verifyEndpoint();
      lightingTouched=true;
      let ownedControl=await request(features.lighting,0x70);
      check(ownedControl[0]===0 || ownedControl[0]===1,'The mouse returned invalid lighting ownership.');
      if(ownedControl[0]!==1) {
        await request(features.lighting,0x80,[1]);
        ownedControl=await request(features.lighting,0x70);
      }
      check(ownedControl[0]===1,'The mouse did not grant lighting control.');
      const rgb=scaledRGB(value);
      const selectedZones=zones.filter(zone=>!value.zones || value.zones.includes(zone.index));
      for(const zone of selectedZones) {
        await verifyEndpoint();
        // [zone,effect-index,RGB,ramp=0,padding]. All persistence bytes remain 0.
        const bytes=[zone.index,zone.fixed,...rgb,...Array(7).fill(0)];
        await request(features.lighting,0x30,bytes);
        const actual=await zoneState(zone);
        check(actual[0]===zone.fixed && actual[4]===0 && rgb.every((v,i)=>actual[i+1]===v),
          'Mouse RGB did not verify.');
      }
      for(const zone of selectedZones) desiredLighting.set(zone.index,{color:value.color,brightness:value.brightness});
      await readLighting();
      check(state.lighting.active && selectedZones.every(zone=>state.lighting.zones.some(current=>
        current.id===zone.index && current.mode==='static' && current.color===value.color && current.brightness===value.brightness)),
        'Mouse RGB changed before verification completed.');
    }
    async function captureLighting() {
      check(capabilities.lighting,'Mouse lighting is unavailable.');
      await verifyEndpoint();
      const saved=[];
      for(const zone of zones) saved.push({index:zone.index,bytes:await zoneState(zone)});
      const ownership=await request(features.lighting,0x70);
      check(ownership[0]===0 || ownership[0]===1,'Invalid lighting ownership.');
      const token=Object.freeze({});
      lightingCheckpoints.set(token,{saved,control:ownership[0],desired:new Map([...desiredLighting].map(([id,value])=>[id,{...value}]))});
      return token;
    }
    async function restoreLighting(token) {
      const checkpoint=lightingCheckpoints.get(token);
      check(checkpoint,'This lighting checkpoint belongs to another connection.');
      await verifyEndpoint();
      if(!lightingTouched) return snapshot();
      for(const saved of checkpoint.saved) {
        await verifyEndpoint();
        await request(features.lighting,0x30,[saved.index,...saved.bytes]);
        const actual=await zoneState(zones[saved.index]);
        check(actual.every((v,i)=>v===saved.bytes[i]),'Previous lighting effect did not restore.');
      }
      await verifyEndpoint();
      const control=await request(features.lighting,0x70);
      if(control[0]!==checkpoint.control) await request(features.lighting,0x80,[checkpoint.control]);
      const verified=await request(features.lighting,0x70);
      check(verified[0]===checkpoint.control,'Previous lighting ownership did not restore.');
      desiredLighting=new Map(checkpoint.desired);
      await readLighting();
      return snapshot();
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
      if(descriptor.receiver) await discoverReceiver();
      else await protocolCheck();
      await optional(inspectDpi,'dpi');
      await optional(inspectPolling,'polling');
      await optional(inspectLighting,'lighting');
      await optional(inspectBattery,'battery');
      Object.freeze(capabilities);
      return Object.freeze({
        name:deviceName,kind:'hidpp',capabilities,transport:descriptor.receiver?'lightspeed':'usb',
        receiver:selected?Object.freeze({name:'Logitech LIGHTSPEED receiver',productId:device.productId,
          slot:selected.slot,wirelessProductId:selected.wpid.toString(16).padStart(4,'0').toUpperCase()}):null,
        get state(){return snapshot();},get closed(){return ended;},get connected(){return !ended && device.opened;},
        read:()=>serial(async()=>{try{return await readNow();}catch(error){fail(error);throw error;}}),
        captureLighting:()=>serial(async()=>{try{return await captureLighting();}catch(error){fail(error);throw error;}}),
        restoreLighting:token=>serial(async()=>{try{return await restoreLighting(token);}catch(error){fail(error);throw error;}}),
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
              check(fields.length>=2 && fields.length<=3 && fields.includes('color') && fields.includes('brightness') && fields.every(key=>['color','brightness','zones'].includes(key)),
                'Provide a static RGB colour and brightness.');
              const color=Object.getOwnPropertyDescriptor(value,'color'),brightness=Object.getOwnPropertyDescriptor(value,'brightness');
              check(color && brightness && 'value' in color && 'value' in brightness,
                'Mouse lighting must contain plain values.');
              check(typeof color.value==='string' && /^#[a-fA-F0-9]{6}$/.test(color.value) && uint(brightness.value,0,100),
                'Choose an RGB colour and brightness from 0 to 100%.');
              desired.lighting={color:color.value.toLowerCase(),brightness:brightness.value};
              if(fields.includes('zones')) {
                const property=Object.getOwnPropertyDescriptor(value,'zones');
                check(property && 'value' in property && Array.isArray(property.value),'Choose reported RGB zones.');
                const ids=property.value;
                check(ids.length>0 && ids.length<=zones.length,'Choose at least one reported RGB zone.');
                const copied=[];
                for(let i=0;i<ids.length;i++) {
                  const item=Object.getOwnPropertyDescriptor(ids,String(i));
                  check(item && 'value' in item && zones.some(zone=>zone.index===item.value) && !copied.includes(item.value),
                    'Choose unique reported RGB zones.');
                  copied.push(item.value);
                }
                desired.lighting.zones=copied;
              }
            }
            // Validate every field before sending any setting command.
            if (keys.includes('dpi')) check(supportedDpi(desired.dpi),'Choose a DPI reported by this mouse.');
            if (keys.includes('polling')) check(capabilities.polling?.values.includes(desired.polling),'Choose a polling rate reported by this mouse.');
          } catch (error) { return Promise.reject(error); }
          return serial(async()=>{
          try {
            await verifyEndpoint();
            if (desired.dpi!==undefined) {
              const dpi=desired.dpi;
              await request(features.dpi,0x30,[0,dpi>>8,dpi&255]);
              await readDpi();
              check(state.dpi===dpi,'DPI did not verify. The mouse may require its onboard mode to be changed in the manufacturer app.');
            }
            if (desired.polling!==undefined) {
              if(desired.dpi!==undefined) await verifyEndpoint();
              await request(features.polling,0x20,[1000/desired.polling]);
              await readPolling();
              check(state.polling===desired.polling,'Polling rate did not verify. The mouse may require its onboard mode to be changed in the manufacturer app.');
            }
            if (desired.lighting) { await verifyEndpoint(); await writeLighting(desired.lighting); }
            await verifyEndpoint();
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
