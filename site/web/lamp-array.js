// HID Lighting and Illumination (0x59). See LAMP-ARRAY.md.
// No device-specific report IDs, colour writes or mode changes during inspection.
(() => {
  'use strict';
  const PAGE = 0x59;
  const filters = Object.freeze([Object.freeze({usagePage: PAGE, usage: 1})]);
  const match = device => !!device?.collections?.some(c => c.usagePage === PAGE && c.usage === 1);
  const valid = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const check = (ok, message) => { if (!ok) throw Error(message); };
  const badShape = 'This device does not expose a supported USB LampArray report layout.';
  const gone = 'USB lighting disconnected. Connect the device again.';
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const access = new WeakSet();

  // Logical collection usage, payload byte length and field order (usage, bit width).
  // Only the standard packed representation is supported. Read and write
  // report IDs are discovered from the descriptor independently.
  const layouts = {
    array: [0x02, 22, [[3,16],[4,32],[5,32],[6,32],[7,32],[8,32]]],
    lamp: [0x22, 28, [[0x21,16],[0x23,32],[0x24,32],[0x25,32],[0x27,32],[0x26,32],
      [0x28,8],[0x29,8],[0x2a,8],[0x2b,8],[0x2c,8],[0x2d,8]]],
    range: [0x60, 9, [[0x55,8],[0x61,16],[0x62,16],[0x51,8],[0x52,8],[0x53,8],[0x54,8]]],
    control: [0x70, 1, [[0x71,8]]],
  };

  function describe(device) {
    const roots = (device.collections || []).filter(c => c.usagePage === PAGE && c.usage === 1);
    check(roots.length === 1, badShape);
    const found = {}, ids = new Set();
    let largest = 0;
    function inspect(collection, logical = 0) {
      if (collection !== roots[0]) {
        if (collection.usagePage !== PAGE) return;
        logical = collection.usage;
      }
      for (const type of ['featureReports','outputReports']) {
        for (const {reportId:id,items} of collection[type] || []) {
          const output = type === 'outputReports';
          if (!items?.length) continue;
          let bits = 0, pad = 0;
          const fields = [];
          for (const item of items) {
            const {reportSize:size,reportCount:count} = item;
            // Chromium on Windows flattens the collections and appends
            // an anonymous constant to reach the longest report length.
            if (item === items.at(-1) && item.isConstant && !item.usages?.length &&
                !item.isRange && count===1 && valid(size,8,8192) && size%8===0) {
              pad = size;
              continue;
            }
            check(valid(size,1,64) && valid(count,1,1024),badShape);
            bits += size * count;
            check(bits <= 8192, badShape);
            const uses = item.usages || [];
            for (let i=0; i<count; ++i) {
              const u = item.isRange ? item.usageMinimum + i : uses[Math.min(i,uses.length-1)];
              fields.push([u, size, item.isConstant]);
            }
          }
          check(bits+pad<=8192,badShape);
          if (!output) largest = Math.max(largest,Math.ceil((bits+pad)/8));
          for (const [key,[usage,length,expected]] of Object.entries(layouts)) {
            if (logical && usage !== logical) continue;
            if (bits !== length*8 || fields.length !== expected.length) continue;
            if (output && key !== 'range') continue;
            if (!valid(id,1,255)) continue;
            // Some OSes flatten logical collections. In that case require
            // every usage including the page, not just a matching byte count.
            const matches = fields.every(([u,size,constant],i) => {
              const [code,width] = expected[i];
              if (size !== width || ((key==='range'||key==='control') && constant)) return false;
              return u === PAGE * 65536 + code || (logical && (u == null || u === code));
            });
            if (!matches) continue;
            // Chromium can repeat a child report on the root collection.
            if (found[key]?.id === id && found[key].output === output) continue;
            check(!found[key] && !ids.has(id),badShape);
            ids.add(id);
            found[key] = {id,length,output,wireLength:length+pad/8};
          }
        }
      }
      for (const child of collection.children || []) inspect(child,logical);
    }
    inspect(roots[0]);
    check(Object.keys(layouts).every(k => found[k]),badShape);
    // Avoid addressing a report ID shared with an unrelated top-level collection.
    function conflicts(c) {
      return ['featureReports','outputReports'].some(type =>
        c[type]?.some(r=>Object.values(found).some(item=>item.id===r.reportId && item.output===(type==='outputReports'))))
        || c.children?.some(conflicts);
    }
    check(!device.collections.some(c=>c!==roots[0] && conflicts(c)),badShape);
    return {...found,largest};
  }

  // WebHID returns the operating system's raw GET_FEATURE bytes. Numbered
  // devices may include an ID prefix and zero padding to the feature maximum.
  function payload(raw,{id,length},largest) {
    const bad = 'Unexpected USB lighting response. Check that no other lighting app is using this device.';
    check(typeof raw?.getUint8 === 'function',bad);
    if (raw.byteLength === length) return raw;
    check((raw.byteLength===length+1 || raw.byteLength===largest+1) && raw.getUint8(0)===id,bad);
    for (let i=length+1; i<raw.byteLength; ++i) check(raw.getUint8(i)===0,bad);
    return new DataView(raw.buffer,raw.byteOffset+1,length);
  }

  async function bounded(operation,ms=1500,signal) {
    if (signal?.aborted) throw Error('Lighting check cancelled.');
    let timer, cancel;
    try {
      return await Promise.race([operation,new Promise((_,reject)=>{
        cancel = () => reject(Error('Lighting check cancelled.'));
        signal?.addEventListener('abort',cancel,{once:true});
        timer = setTimeout(()=>reject(Error('Lighting did not respond. Reconnect the device and try again.')),ms);
      })]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort',cancel);
    }
  }

  async function connect(device,{signal,onProgress,onDisconnect,expectedKind=1}={}) {
    check(expectedKind===1 || expectedKind===2,'Choose a supported LampArray device kind.');
    const noun=expectedKind===2?'mouse':'keyboard';
    const reports = describe(device);
    check(!access.has(device) && !device.opened,'This lighting interface is already in use.');
    check(!signal?.aborted,'Lighting check cancelled.');
    access.add(device);
    const release = async () => {
      try { if (device.opened) await bounded(device.close()); }
      finally { access.delete(device); }
    };
    const get = async report => {
      check(device.opened && !signal?.aborted,gone);
      const raw = await bounded(device.receiveFeatureReport(report.id),1500,signal);
      return payload(raw,report,reports.largest);
    };
    let opening;
    try {
      opening = device.open();
      await bounded(opening,4000,signal);
      opening = null;
      const array = await get(reports.array);
      const count = array.getUint16(0,true);
      const kind = array.getUint32(14,true);
      const minTime = Math.ceil(array.getUint32(18,true)/1000);
      check(kind===expectedKind,'This LampArray device does not identify itself as a '+noun+'.');
      check(valid(count,1,512) && minTime<=1000,'Unsupported '+noun+' lighting size or update interval.');

      // The device advances the lamp pointer after GET_FEATURE. Inspect one
      // full cycle, even if it starts midway through the array. Never SET
      // the pointer or enter host mode during this capability check.
      const lights = Array(count), levels = Array(count);
      let first, rgbCount = 0;
      const start = Date.now();
      for (let i=0; i<count; ++i) {
        check(Date.now()-start<8000,'Lighting inspection timed out. Close other lighting apps and try again.');
        const lamp = await get(reports.lamp);
        const id = lamp.getUint16(0,true);
        if (!i) first = id;
        check(id<count && id===(first+i)%count,
          'The '+noun+' did not return a consistent lamp list. Close other lighting apps and try again.');
        const programmable = lamp.getUint8(26);
        check(programmable<=1,'Unexpected lamp attributes.');
        const channels = [22,23,24,25].map(j=>lamp.getUint8(j));
        const rgb = programmable===1 && channels.every(v=>v>0);
        if (rgb) ++rgbCount;
        levels[id] = channels;
        lights[id] = Object.freeze({
          id, key:lamp.getUint8(27), x:lamp.getUint32(2,true), y:lamp.getUint32(6,true), rgb,
        });
        if (!((i+1)%16) || i+1===count) onProgress?.(i+1,count);
      }
      check(rgbCount>0,'The '+noun+' reported no programmable lamps with red, green and blue channels.');
      check(!signal?.aborted && device.opened,gone);
      return session(device,reports,Object.freeze(lights),levels,rgbCount,minTime,release,onDisconnect,noun,kind);
    } catch (error) {
      if (opening) opening.then(release,()=>access.delete(device)).catch(()=>{});
      else await release().catch(()=>{});
      throw error;
    }
  }

  function session(device,reports,lights,levels,rgbCount,minTime,release,onDisconnect,noun,kind) {
    let active=false, closing=false, next=0, queue=Promise.resolve(), closed;
    const hid=globalThis.navigator?.hid;
    const available = () => !closing && device.opened;
    const send = (report,bytes) => {
      const wire = new Uint8Array(report.wireLength);
      wire.set(bytes);
      return bounded(report.output ?
        device.sendReport(report.id,wire) : device.sendFeatureReport(report.id,wire));
    };
    async function restore() {
      if (!active) return;
      if (device.opened) await send(reports.control,Uint8Array.of(1));
      active=false;
    }
    function close() {
      if (closed) return closed;
      closing = true;
      hid?.removeEventListener?.('disconnect',onLost);
      window.removeEventListener?.('pagehide',onHide);
      closed = queue.then(async()=>{
        try { await restore(); }
        finally { await release(); }
      });
      return closed;
    }
    function onHide() { close().catch(()=>{}); }
    function onLost(e) {
      if (e.device!==device || closing) return;
      onHide();
      onDisconnect?.();
    }
    function enqueue(fn) {
      const job = queue.then(async()=>{
        check(available(),gone);
        try { await fn(); }
        catch (error) {
          await restore().catch(()=>{});
          throw error;
        }
      });
      queue = job.catch(()=>{});
      return job;
    }

    // Encode each lamp using the hardware's actual number of levels. Only
    // coalesce adjacent IDs with exactly the same four channel values.
    async function setFrame(frame) {
      check(available(),gone);
      check(frame?.size>0 && frame.size<=rgbCount,'Select at least one programmable RGB lamp.');
      const ranges = [];
      for (const [id,color] of [...frame].sort((a,b)=>a[0]-b[0])) {
        check(valid(id,0,lights.length-1) && lights[id].rgb,'This lamp cannot display RGB colours.');
        check(Array.isArray(color) && color.length===3 && [0,1,2].every(i=>valid(color[i],0,255)),
          'Use RGB values between 0 and 255.');
        const values = color.map((v,i)=>Math.round(v*levels[id][i]/255));
        values.push(values.some(Boolean) ? levels[id][3] : 0);
        const previous = ranges.at(-1);
        if (previous && previous.end+1===id && values.every((v,i)=>v===previous.values[i])) previous.end=id;
        else ranges.push({first:id,end:id,values});
      }
      check(ranges.length,'Choose a colour first.');
      return enqueue(async()=>{
        if (!active) {
          active = true;
          await send(reports.control,Uint8Array.of(0));
          next = Date.now()+minTime;
        }
        const delay = next-Date.now();
        if (delay>0) await wait(delay);
        for (const [i,{first,end,values}] of ranges.entries()) {
          check(available(),gone);
          const bytes = new Uint8Array(9);
          const data = new DataView(bytes.buffer);
          data.setUint8(0, Number(i===ranges.length-1));
          data.setUint16(1,first,true);
          data.setUint16(3,end,true);
          bytes.set(values,5);
          await send(reports.range,bytes);
        }
        next = Date.now()+minTime;
      });
    }
    async function setColor(r,g,b,brightness=100,ids=null) {
      check([r,g,b].every(v=>valid(v,0,255)) && Number.isFinite(brightness) &&
        brightness>=0 && brightness<=100,'Choose an RGB colour and brightness from 0 to 100%.');
      const color = [r,g,b].map(v=>Math.round(v*brightness/100));
      const selected = ids ?? lights.filter(l=>l.rgb).map(l=>l.id);
      return setFrame(new Map(Array.from(selected,id=>[id,color])));
    }
    hid?.addEventListener?.('disconnect',onLost);
    window.addEventListener?.('pagehide',onHide);
    return Object.freeze({
      device, name:device.productName || 'RGB '+noun, kind, count:lights.length, rgbCount, lights,
      minimumUpdateInterval: minTime,
      get connected() { return available(); },
      get active() { return active; },
      setColor, setFrame, reset:()=>enqueue(restore), close,
    });
  }

  window.LampArray = Object.freeze({filters,match,connect});
})();
