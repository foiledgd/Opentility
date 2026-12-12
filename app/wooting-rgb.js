// Temporary RGB overrides through Wooting's separate configuration collection.
// The analogue reader never sends a command. See WOOTING-RGB.md for sources.
(() => {
  'use strict';
  const VID=0x31e3;
  // Only model IDs with the SDK's six-row, v2 matrix addressing.
  const boards=new Map([
    [0x1220,['Two HE',21]], [0x1230,['Two HE',21]],
    [0x1300,['60HE',14]], [0x1310,['60HE',14]], [0x1320,['60HE+',14]],
    [0x1340,['60HE v2',14]], [0x1400,['80HE',17]], [0x1410,['80HE+',17]],
  ]);
  const filters=Object.freeze([0x1337,0xff55].map(usagePage=>Object.freeze({vendorId:VID,usagePage})));
  const layouts=['ANSI','ISO','JIS','ANSI split','ISO split'];
  const pending=new WeakSet();
  const requireValue=(ok,text)=>{if(!ok)throw Error(text);};
  const unavailable='No compatible Wooting HE lighting interface. Use USB and close other keyboard utilities.';
  const disconnected='Wooting lighting disconnected.';
  const range=(value,max)=>Number.isInteger(value)&&value>=0&&value<=max;
  function reports(c,kind) {
    return [...(c[kind]||[]),...(c.children||[]).flatMap(child=>reports(child,kind))];
  }
  function length(report) {
    let bits=0;
    for(const item of report.items||[]) {
      if (!range(item.reportSize,16384)||!range(item.reportCount,2048)||!item.reportSize||!item.reportCount) return 0;
      if (item.isConstant && !item.usages?.length) continue;
      bits+=item.reportSize*item.reportCount;
    }
    return bits/8;
  }
  function describe(device) {
    const model=boards.get(device?.productId&0xfff0);
    if (!model||device.vendorId!==VID||(device.productId&15)>2) return null;
    const collections=(device.collections||[]).filter(c=>filters.some(f=>f.usagePage===c.usagePage));
    if (collections.length!==1) return null;
    const c=collections[0],multi=c.usagePage===0xff55;
    const id=multi?1:0, magic=multi?0xd1:0xd0;
    const features=reports(c,'featureReports').filter(r=>r.reportId===id);
    if (!features.length||features.some(r=>![7,8,30,32,64,256].includes(length(r)))) return null;
    if (device.collections.some(other=>other!==c && reports(other,'featureReports').some(r=>r.reportId===id))) return null;
    const inputs=new Map();
    for(const r of reports(c,'inputReports')) {
      const n=length(r);
      if (multi ? range(r.reportId,7)&&r.reportId>0&&[14,16,30,32,62,64,126,128,254,256,510,512,1022,2046].includes(n)
                : r.reportId===0&&[64,256].includes(n)) {
        if (inputs.has(r.reportId)&&inputs.get(r.reportId)!==n) return null;
        inputs.set(r.reportId,n);
      }
    }
    return inputs.size?{model,id,magic,multi,inputs}:null;
  }

  // Physical locations from the SDK's keyboard matrix diagram. The user
  // sees a compact sequence of IDs. The protocol packs row and column.
  function matrix(cols,layout) {
    const iso=layout===1 || layout===4;
    const rows=[
      [41,null,58,59,60,61,62,63,64,65,66,67,68,69,70,72,71,0,0,0,0],
      [cols===14?41:53,30,31,32,33,34,35,36,37,38,39,45,46,42,73,74,75,83,84,85,86],
      [43,20,26,8,21,23,28,24,12,18,19,47,48,iso?null:49,76,77,78,95,96,97,87],
      [57,4,22,7,9,10,11,13,14,15,51,52,iso?50:null,40,null,null,null,92,93,94,null],
      [225,iso?100:null,29,27,6,25,5,17,16,54,55,56,null,229,null,82,null,89,90,91,88],
      [224,227,226,null,null,null,44,null,null,null,230,231,0,228,80,81,79,null,98,99,null],
    ];
    const lights=[],addresses=[];
    rows.forEach((row,y)=>{
      if(cols===14&&y===0)return;
      row.slice(0,cols).forEach((key,x)=>{
        if(key===null)return;
        addresses.push((y<<5)|x);
        lights.push(Object.freeze({id:lights.length,x:x*19000,y:y*19000,key,rgb:true}));
      });
    });
    return {lights:Object.freeze(lights),addresses};
  }
  function timeout(operation,signal) {
    let timer, cancel;
    return Promise.race([operation,new Promise((_,reject)=>{
      cancel=()=>reject(Error('Lighting check cancelled.'));
      timer=setTimeout(()=>reject(Error('No Wooting lighting reply. Close Wootility and try again.')),1500);
      signal?.addEventListener('abort',cancel,{once:true});
      if(signal?.aborted)cancel();
    })]).finally(()=>{clearTimeout(timer);signal?.removeEventListener('abort',cancel);});
  }

  // Only configuration/RGB reads, SDK init, direct colour and reset colour
  // overrides are used. Feature reports receive asynchronous input replies.
  function transport(device,spec) {
    return async function command(code,address=0,color=[0,0,0],signal) {
      requireValue(device.opened && !signal?.aborted,disconnected);
      requireValue([19,30,32,33,50].includes(code),'Unsupported RGB operation.');
      const [r,g,b]=color;
      const packet=Uint8Array.of(spec.magic,0xda,code,b,g,r,address);
      let receive, offset=0;
      const response=new Uint8Array(256);
      const input=new Promise((resolve,reject)=>{
        receive=event=>{
          if(event.device!==device || !spec.inputs.has(event.reportId))return;
          const data=event.data,n=spec.inputs.get(event.reportId);
          if(!data||data.byteLength<n||data.byteLength>2046)return;
          const bytes=new Uint8Array(data.buffer,data.byteOffset,n);
          if(!offset && (bytes[0]!==spec.magic||bytes[1]!==0xda||bytes[2]!==code))return;
          if(spec.multi)response.set(bytes.subarray(0,256));
          else {
            if(offset+n>256)return;
            response.set(bytes,offset);
            offset+=n;
            if(offset<256)return;
          }
          if(response[3]!==0x88)reject(Error('The keyboard declined this lighting request. Check RGB SDK access in Wootility.'));
          else resolve(spec.multi?bytes.slice():response);
        };
        device.addEventListener('inputreport',receive);
      });
      try {
        const [,result]=await timeout(Promise.all([device.sendFeatureReport(spec.id,packet),input]),signal);
        return result;
      } finally {
        device.removeEventListener('inputreport',receive);
      }
    };
  }

  async function connect(device,{onProgress,onDisconnect,signal}={}) {
    const spec=describe(device);
    requireValue(spec,unavailable);
    requireValue(!pending.has(device)&&!device.opened,'Wooting lighting is already open.');
    requireValue(!signal?.aborted,'Lighting check cancelled.');
    pending.add(device);
    const release=async()=>{
      try { if(device.opened)await timeout(device.close()); }
      finally {pending.delete(device);}
    };
    let opening;
    try {
      opening=device.open();
      await timeout(opening,signal);
      opening=null;
      const command=transport(device,spec);
      // The SDK reads offset 10 in hidapi's response. WebHID separates out
      // the report ID on numbered interfaces, leaving offset 9 there.
      const config=await command(19,0,[0,0,0],signal);
      const layout=config[spec.multi?9:10];
      requireValue(layouts[layout] && config.some((b,i)=>i>=4&&b!==0),'Unknown or empty Wooting device configuration.');
      requireValue(device.opened&&!signal?.aborted,disconnected);
      // ARM exposes the RGB core of slot zero through feature 0x32.
      // Read only the envelope, discarding all profile content.
      if(spec.multi) {
        const rgb=await command(50,0,[0,0,0],signal);
        const size=rgb[4]+256*rgb[5];
        requireValue(size>0 && size<=rgb.length-6 && rgb[6]!==0,
          'This firmware did not return a supported Wooting RGB profile.');
      }
      const [model,cols]=spec.model;
      const {lights,addresses}=matrix(cols,layout);
      onProgress?.(lights.length,lights.length);
      const hid=globalThis.navigator?.hid;
      let active=false,closing=false,closed,queue=Promise.resolve();
      const available=()=>!closing&&device.opened;
      async function reset() {
        if(!active)return;
        if(device.opened)await command(32);
        active=false;
      }
      function enqueue(run) {
        const job=queue.then(async()=>{
          requireValue(available(),disconnected);
          try {await run();}
          catch(error){await reset().catch(()=>{});throw error;}
        });
        queue=job.catch(()=>{});
        return job;
      }
      function close() {
        if(closed)return closed;
        closing=true;
        hid?.removeEventListener?.('disconnect',lost);
        window.removeEventListener?.('pagehide',hide);
        closed=queue.then(async()=>{
          try {await reset();}finally{await release();}
        });
        return closed;
      }
      function hide(){close().catch(()=>{});}
      function lost(event){
        if(event.device!==device||closing)return;
        hide();
        onDisconnect?.();
      }
      async function setFrame(frame) {
        requireValue(frame?.size>0 && frame.size<=lights.length,'Choose at least one Wooting key.');
        const changes=Array.from(frame,([id,color])=>{
          requireValue(range(id,lights.length-1) && Array.isArray(color) && color.length===3 &&
            [0,1,2].every(i=>range(color[i],255)),'Invalid Wooting key or colour.');
          return [addresses[id],color.slice()];
        });
        return enqueue(async()=>{
          if(!active){active=true;await command(33);}
          for(const [address,color] of changes){
            requireValue(available(),disconnected);
            await command(30,address,color);
          }
        });
      }
      async function setColor(r,g,b,brightness=100,ids=null) {
        requireValue([r,g,b].every(v=>range(v,255))&&Number.isFinite(brightness)&&brightness>=0&&brightness<=100,
          'Use RGB values between 0 and 255 and brightness from 0 to 100%.');
        const color=[r,g,b].map(v=>Math.round(v*brightness/100));
        return setFrame(new Map(Array.from(ids??lights.map(l=>l.id),id=>[id,color])));
      }
      hid?.addEventListener?.('disconnect',lost);
      window.addEventListener?.('pagehide',hide);
      return Object.freeze({
        device,name:'Wooting '+model,protocol:spec.multi?'RGB SDK v3':'RGB SDK v2',
        layout:layouts[layout],lights,count:lights.length,rgbCount:lights.length,
        get connected(){return available();},get active(){return active;},
        setColor,setFrame,reset:()=>enqueue(reset),close,
      });
    } catch(error) {
      if(opening)opening.then(release,()=>pending.delete(device)).catch(()=>{});
      else await release().catch(()=>{});
      throw error;
    }
  }
  window.WootingRGB=Object.freeze({filters,match:device=>!!describe(device),connect});
})();
