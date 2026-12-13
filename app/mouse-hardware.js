// Mouse configuration routes by descriptor/protocol evidence, never a brand label.
// LampArray colours are host-controlled and cannot be read back from the device.
(() => {
  'use strict';
  const check = (ok,message) => { if(!ok) throw Error(message); };
  const copy = value => value === null ? null : JSON.parse(JSON.stringify(value));
  const own = (obj,key) => Object.prototype.hasOwnProperty.call(obj,key);
  const record = value => value!==null && typeof value==='object' && !Array.isArray(value);
  const exact = (value,keys) => record(value) && Object.keys(value).length===keys.length &&
    keys.every(key=>own(value,key));
  const available = () => ({hid:window.MouseHID,razer:window.MouseRazer,lamp:window.LampArray});
  const match = device => {
    const {hid,razer,lamp}=available();
    return !!(lamp?.match(device) || hid?.match(device) || razer?.match(device));
  };
  const filters = () => {
    const {hid,razer,lamp}=available();
    const seen=new Set();
    return [...(hid?.filters||[]),...(razer?.filters||[]),...(lamp?.filters||[])].filter(filter=>{
      const key=JSON.stringify(filter);
      if(seen.has(key)) return false;
      seen.add(key); return true;
    }).map(filter=>({...filter}));
  };
  async function connect(device,options={}) {
    const {hid,razer,lamp}=available();
    if(lamp?.match(device)) {
      const raw=await lamp.connect(device,{...options,expectedKind:2});
      return wrapLamp(raw);
    }
    if(hid?.match(device)) return hid.connect(device,options);
    check(razer?.match(device),'This mouse has no supported configuration interface. You can still test it and use local profiles.');
    return razer.connect(device,options);
  }
  function wrapLamp(raw) {
    let lighting=null, closed=false, queue=Promise.resolve(), closing, frame=new Map();
    const checkpoints=new WeakMap();
    const lampZones=Array.isArray(raw.lights)?raw.lights.filter(lamp=>lamp.rgb).map(lamp=>({id:lamp.id,name:'Lamp '+(lamp.id+1)})):[];
    const snapshot=()=>({lighting:lighting && {...copy(lighting),active:raw.active && raw.connected}});
    const connected=()=>!closed && raw.connected;
    const requireConnected=()=>check(connected(),'Mouse lighting disconnected. Connect the mouse again.');
    const capabilities=Object.freeze({
      dpi:null,polling:null,battery:false,buttons:null,
      lighting:Object.freeze({modes:Object.freeze(['static']),color:true,brightness:true,
        lampCount:raw.rgbCount,persistence:'while-connected',readback:false,
        zones:Object.freeze(lampZones.map(zone=>Object.freeze(zone))),zoneCount:lampZones.length,
        hostEffects:true,minFrameIntervalMs:Math.max(250,raw.minimumUpdateInterval||0),checkpoint:typeof raw.reset==='function' && typeof raw.setFrame==='function'}),
    });
    async function read() {
      requireConnected();
      // This is the last successfully sent colour, not a hardware readback.
      await queue;
      requireConnected();
      return snapshot();
    }
    function write(changes) {
      try {
        requireConnected();
        check(exact(changes,['lighting']),'This interface supports only RGB lighting.');
        const property=Object.getOwnPropertyDescriptor(changes,'lighting');
        check(property && 'value' in property && record(property.value),'Lighting settings must contain plain values.');
        const light=property.value,fields=Reflect.ownKeys(light);
        check(fields.length>=2 && fields.length<=3 && fields.every(key=>['color','brightness','zones'].includes(key)),
          'Provide a static RGB colour, brightness and optional reported zones.');
        const colorField=Object.getOwnPropertyDescriptor(light,'color'),brightnessField=Object.getOwnPropertyDescriptor(light,'brightness');
        check(colorField && brightnessField && 'value' in colorField && 'value' in brightnessField,'Lighting settings must contain plain values.');
        const color=colorField.value,brightness=brightnessField.value;
        let selected;
        if(fields.includes('zones')) {
          const zoneField=Object.getOwnPropertyDescriptor(light,'zones');
          check(zoneField && 'value' in zoneField && Array.isArray(zoneField.value) && zoneField.value.length>0 && zoneField.value.length<=lampZones.length,'Choose reported RGB lamps.');
          selected=[];
          for(let i=0;i<zoneField.value.length;i++) {
            const item=Object.getOwnPropertyDescriptor(zoneField.value,String(i));
            check(item && 'value' in item && lampZones.some(zone=>zone.id===item.value) && !selected.includes(item.value),'Choose unique reported RGB lamps.');
            selected.push(item.value);
          }
        }
        check(typeof color==='string' && /^#[a-fA-F0-9]{6}$/.test(color) &&
          Number.isInteger(brightness) && brightness>=0 && brightness<=100,
          'Choose an RGB colour and a whole-number brightness from 0 to 100%.');
        // Copy before queueing, so subsequent edits cannot change this USB write.
        const next={color:color.toLowerCase(),brightness,mode:'static',verified:false,active:true};
        const rgb=[1,3,5].map(start=>parseInt(color.slice(start,start+2),16));
        const job=queue.then(async()=>{
          requireConnected();
          if(selected) await raw.setColor(...rgb,brightness,selected);
          else await raw.setColor(...rgb,brightness);
          requireConnected();
          for(const id of selected??lampZones.map(zone=>zone.id))frame.set(id,rgb.map(value=>Math.round(value*brightness/100)));
          const previous=new Map((lighting?.zones||[]).map(zone=>[zone.id,zone]));
          lighting=next;
          if(lampZones.length) {
            lighting.zones=lampZones.map(zone=>(selected??lampZones.map(z=>z.id)).includes(zone.id)?
              {id:zone.id,color:next.color,brightness,mode:'static',verified:false}:previous.get(zone.id)||{id:zone.id,color:null,brightness:null,mode:'unknown',verified:false});
            const first=lighting.zones[0],uniform=lighting.zones.every(zone=>zone.color===first.color&&zone.brightness===first.brightness);
            lighting.color=uniform?first.color:null;lighting.mixed=!uniform;
          }
          return snapshot();
        });
        queue=job.catch(()=>{});
        return job;
      } catch(error) { return Promise.reject(error); }
    }
    function captureLighting() {
      const job=queue.then(()=>{
        requireConnected();check(capabilities.lighting.checkpoint,'Lighting checkpoints are unavailable.');
        const token=Object.freeze({});
        checkpoints.set(token,{lighting:copy(lighting),frame:new Map([...frame].map(([id,color])=>[id,color.slice()])),active:raw.active});
        return token;
      });queue=job.catch(()=>{});return job;
    }
    function restoreLighting(token) {
      const job=queue.then(async()=>{
        requireConnected();const saved=checkpoints.get(token);check(saved,'This lighting checkpoint belongs to another connection.');
        await raw.reset();requireConnected();
        if(saved.active && saved.frame.size)await raw.setFrame(saved.frame);
        requireConnected();frame=new Map([...saved.frame].map(([id,color])=>[id,color.slice()]));lighting=copy(saved.lighting);
        return snapshot();
      });queue=job.catch(()=>{});return job;
    }
    function close() {
      if(closing) return closing;
      closed=true;
      // Closing the underlying session cancels queued output and restores
      // autonomous control after an in-flight write, even if that write failed.
      closing=Promise.resolve(raw.close());
      return closing;
    }
    return Object.freeze({
      name:raw.name,kind:'lamp-array',capabilities,
      get connected(){ return connected(); },
      get state(){ return copy(snapshot()); },
      read,write,close,captureLighting,restoreLighting,
    });
  }
  window.MouseHardware=Object.freeze({get filters(){return filters();},match,connect});
})();
