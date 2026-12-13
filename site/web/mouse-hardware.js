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
    let lighting=null, closed=false, queue=Promise.resolve(), closing;
    const snapshot=()=>({lighting:lighting && {...lighting,active:raw.active && raw.connected}});
    const connected=()=>!closed && raw.connected;
    const requireConnected=()=>check(connected(),'Mouse lighting disconnected. Connect the mouse again.');
    const capabilities=Object.freeze({
      dpi:null,polling:null,battery:false,buttons:null,
      lighting:Object.freeze({modes:Object.freeze(['static']),color:true,brightness:true,
        lampCount:raw.rgbCount,persistence:'while-connected',readback:false}),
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
        check(exact(changes,['lighting']) && exact(changes.lighting,['color','brightness']),
          'This interface supports only a static RGB colour and brightness.');
        const {color,brightness}=changes.lighting;
        check(typeof color==='string' && /^#[a-fA-F0-9]{6}$/.test(color) &&
          Number.isInteger(brightness) && brightness>=0 && brightness<=100,
          'Choose an RGB colour and a whole-number brightness from 0 to 100%.');
        // Copy before queueing, so subsequent edits cannot change this USB write.
        const next={color:color.toLowerCase(),brightness,mode:'static',verified:false,active:true};
        const rgb=[1,3,5].map(start=>parseInt(color.slice(start,start+2),16));
        const job=queue.then(async()=>{
          requireConnected();
          await raw.setColor(...rgb,brightness);
          requireConnected();
          lighting=next;
          return snapshot();
        });
        queue=job.catch(()=>{});
        return job;
      } catch(error) { return Promise.reject(error); }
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
      read,write,close,
    });
  }
  window.MouseHardware=Object.freeze({get filters(){return filters();},match,connect});
})();
