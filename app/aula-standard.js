/* AULA WIN60/WIN68 Standard, W669 controller.
 * Original WebHID implementation of the public protocol observations at
 * https://github.com/MrWhosNexus/Aether-HE/tree/main/docs/context/hed-aulacn-raw
 * Report 1 carries a 63-byte body; no feature report or firmware command.
 * Model identity, limits and existing settings are read before enabling edits.
 */
(() => {
  'use strict';
  const filters = [{vendorId:0x2e3c,productId:0xc365,usagePage:0xff1b,usage:0x91}];
  const supportsName = name => /^AULA WIN(?:60|68) HE$/.test(name);
  const names = {0:'Static',1:'Breathing',2:'Wave',3:'Spectrum',4:'Radar',6:'Reactive',
    7:'Aurora',8:'Ripple',9:'Twinkle',11:'Cross',12:'Speed response',14:'Auto ripple',15:'Stripes',16:'Fireworks'};
  const common = [
    'Escape:22 Digit1:23 Digit2:24 Digit3:25 Digit4:26 Digit5:27 Digit6:28 Digit7:29 Digit8:30 Digit9:31 Digit0:32 Minus:33 Equal:34 Backspace:36',
    'Tab:44 KeyQ:45 KeyW:46 KeyE:47 KeyR:48 KeyT:49 KeyY:50 KeyU:51 KeyI:52 KeyO:53 KeyP:54 BracketLeft:55 BracketRight:56 Backslash:58',
    'CapsLock:66 KeyA:68 KeyS:69 KeyD:70 KeyF:71 KeyG:72 KeyH:73 KeyJ:74 KeyK:75 KeyL:76 Semicolon:77 Quote:78 Enter:80',
    'ShiftLeft:88 KeyZ:90 KeyX:91 KeyC:92 KeyV:93 KeyB:94 KeyN:95 KeyM:96 Comma:97 Period:98 Slash:99',
    'ControlLeft:110 MetaLeft:111 AltLeft:112 Space:116 AltRight:119'
  ];
  const assert = (ok,message) => {if(!ok)throw Error(message);};
  const clone = x => JSON.parse(JSON.stringify(x));
  const integer = (n,min,max) => Number.isInteger(n) && n>=min && n<=max;
  const equal = (a,b) => a.length===b.length && a.every((v,i)=>v===b[i]);
  const packet = (...bytes) => {const p=new Uint8Array(63);p.set(bytes);return p;};
  function matchReport(reports) {
    return reports?.some(r=>r.reportId===1 && r.items?.length &&
      r.items.every(i=>integer(i.reportSize,1,64)&&integer(i.reportCount,1,504)) &&
      r.items.reduce((n,i)=>n+i.reportCount*i.reportSize,0)===504);
  }
  function matchingCollection(list,inside=false) {
    return (list||[]).some(c=>{
      const valid=inside || c.usagePage===0xff1b&&c.usage===0x91;
      return valid&&matchReport(c.inputReports)&&matchReport(c.outputReports) || matchingCollection(c.children,valid);
    });
  }
  function matches(device) {
    return !!(device && device.vendorId===0x2e3c && device.productId===0xc365 && matchingCollection(device.collections));
  }
  function layout(model) {
    const is68=model==='68',rows=common.map(x=>x.split(' '));
    if(is68) {
      rows[0].push('Insert:38');rows[1].push('Delete:60');rows[2].push('PageUp:82');
      rows[3].push('ShiftRight:101','ArrowUp:103','PageDown:104');
      rows[4].push('Fn:121','ControlRight:122','ArrowLeft:124','ArrowDown:125','ArrowRight:126');
    } else {rows[3].push('ShiftRight:100');rows[4].push('ContextMenu:120','ControlRight:121','Fn:122');}
    const codes=Object.fromEntries(rows.flat().map(x=>{const [code,id]=x.split(':');return [code,Number(id)];}));
    return {name:'AULA WIN'+model+' HE',brand:'AULA',layout:is68?'65':'60',codes,rows:rows.map(r=>r.map(x=>x.split(':')[0])),writable:false};
  }
  class Connection {
    constructor(device) {
      this.device=device;this.deviceId=device.productId;this.travelAvailable=false;this.connected=true;
      this._pending=null;this._closed=false;this._fault=false;this._queue=Promise.resolve();
      this._state={keys:[],lighting:null,pollingHz:null,pollingRates:[],limits:{}};
      this._caps={act:false,rapid:false,rgb:false,dead:false,top:false,remap:false,fn:false,rate:false,snap:false};
      this._receive=e=>{
        if(e.device && e.device!==this.device || e.reportId!==1 || e.data?.byteLength!==63)return;
        const b=new Uint8Array(e.data.buffer,e.data.byteOffset,e.data.byteLength);
        const pending=this._pending;
        if(pending && pending.match(b))pending.finish(null,Array.from(b));
      };
      device.addEventListener('inputreport',this._receive);
      const self=this;
      this.aula={
        get snapshot(){return clone(self._state);},get capabilities(){return Object.fromEntries(Object.entries(self._caps).map(([k,v])=>[k,v&&!self._fault&&!self._closed]));},
        setKeys:(ids,patch)=>self._run(()=>self._setKeys(ids,patch)),
        setLighting:patch=>self._run(()=>self._setLighting(patch)),
        refresh:()=>self._run(()=>self._readSettings()),
      };
    }
    _run(fn) {
      const result=this._queue.then(()=>{assert(!this._closed&&this.device.opened,'Keyboard disconnected.');
        assert(!this._fault,'Reconnect the keyboard before making more changes.');return fn();});
      this._queue=result.catch(()=>{});return result;
    }
    _request(bytes,match) {
      assert(!this._closed&&this.device.opened&&!this._fault&&!this._pending,'Keyboard request is unavailable.');
      return new Promise((resolve,reject)=>{
        const finish=(error,result)=>{if(this._pending!==pending)return;clearTimeout(timer);this._pending=null;
          if(error){this._fault=true;reject(error);}else resolve(result);};
        const pending={match,finish};this._pending=pending;
        const timer=setTimeout(()=>finish(Error('The keyboard did not answer. Reconnect and try again.')),1200);
        Promise.resolve().then(()=>{
          assert(!this._closed&&this.device.opened&&this._pending===pending,'Keyboard disconnected.');
          return this.device.sendReport(1,bytes);
        }).catch(e=>finish(e));
      });
    }
    async _write(bytes) {
      assert(!this._closed&&this.device.opened&&!this._fault,'Keyboard disconnected.');
      try{await this.device.sendReport(1,bytes);}catch(e){this._fault=true;throw e;}
    }
    async initialize() {
      const info=await this._request(packet(13),b=>b[0]===13&&b[3]===0&&b[4]>=10&&b[4]<=58);
      const text=String.fromCharCode(...info.slice(5,5+info[4])).split('\0')[0];
      const match=/^W669,\d+,KB,SI,(SI282[58](?:KZ)?HEARGB),(V\d+\.\d+\.\d+)$/.exec(text);
      assert(match,'This controller revision is not a verified AULA WIN Standard model.');
      this.board=layout(match[1].startsWith('SI2825')?'60':'68');this.firmware=match[2];
      this._state.model=this.board.name;this._state.firmware=this.firmware;this._state.protocol='AULA W669';
      const flags=await this._request(packet(1),b=>b[0]===1&&b[4]===17);
      this._highPrecision=!!(flags[18]&1);this._musicSupported=!!(flags[17]&0x20);
      await this._readSettings();this._firstInspection=true;return this;
    }
    async _readLight() {
      const r=await this._request(packet(7,1),b=>b[0]===7&&b[1]===0&&b[2]===0&&b[3]===0&&b[4]===12);
      const payload=r.slice(5,17);
      assert(integer(payload[1],0,this._maxBrightness)&&integer(payload[2],0,this._maxSpeed)&&
        integer(payload[9],0,5)&&integer(payload[10],0,1)&&integer(payload[11],0,1),'Unsupported lighting settings.');
      return payload;
    }
    _lightingState(p) {
      return {effect:p[0],brightness:p[1],speed:p[2],rgb:p.slice(3,6),secondary:p.slice(6,9),direction:p[9],
        rainbow:!!p[10],on:p[11]===0,effects:this._effects,maxBrightness:this._maxBrightness,maxSpeed:this._maxSpeed};
    }
    async _readKey(id) {
      const row=Math.floor(id/22),col=id%22;
      const b=await this._request(packet(33,0,0,0,24,5,row,col),r=>
        r[0]===33&&r[4]===12&&r[5]===5&&r[15]===row&&r[16]===col);
      return {mode:b[6],travel:b[7]+256*b[11],release:b[8]+256*b[12],press:b[9]+256*b[13],lift:b[10]+256*b[14]};
    }
    _keyState(code,id,r) {
      const allowed=code!=='Fn' && [0,12,13].includes(r.mode) && r.travel===r.release &&
        integer(r.travel,this._minRaw,this._maxRaw) && integer(r.press,1,this._maxRaw)&&integer(r.lift,1,this._maxRaw);
      const mm=n=>Math.round(n*this._unit*10000)/10000;
      return {id,code,editable:allowed,actuation:allowed?mm(r.travel):null,
        rt:allowed?{enabled:r.mode!==0,press:mm(r.press),release:mm(r.lift)}:null};
    }
    async _readSettings() {
      const mode=await this._request(packet(10),b=>b[0]===10&&b[4]>=4&&b[4]<=58);
      const end=5+mode[4];
      assert(mode[end-4]===0xa5&&mode[end-3]===0x5a,'Unrecognized lighting capability response.');
      this._maxSpeed=mode[end-2];this._maxBrightness=mode[end-1];
      assert(integer(this._maxSpeed,1,16)&&integer(this._maxBrightness,1,16),'Unsupported lighting range.');
      this._effects=[...new Set(mode.slice(5,end-4))].filter(id=>Object.hasOwn(names,id)).map(id=>({id,name:names[id]}));
      const light=await this._readLight();
      const range=await this._request(packet(33,0,0,0,24,4),b=>b[0]===33&&b[4]===6&&b[5]===4);
      this._unit=(range[7]||10)/(this._highPrecision?1000:100);
      this._minRaw=range[10];this._maxRaw=range[6]+256*range[9];
      assert(this._unit>0&&this._unit<=0.1&&this._minRaw>0&&this._maxRaw>this._minRaw&&
        this._maxRaw*this._unit<=5,'Unsupported magnetic travel range.');
      const limits={min:this._minRaw*this._unit,max:this._maxRaw*this._unit,step:this._unit};
      const state=[];this._rawKeys=new Map();
      for(const [code,id] of Object.entries(this.board.codes)) {
        if(code==='Fn'){state.push({id,code,editable:false,actuation:null,rt:null});continue;}
        const raw=await this._readKey(id);this._rawKeys.set(id,raw);state.push(this._keyState(code,id,raw));
      }
      this._state={...this._state,keys:state,lighting:this._lightingState(light),
        limits:{actuation:limits,rapid:{min:this._unit,max:limits.max,step:this._unit}}};
      this._caps.rgb=this._effects.length>0;this._caps.act=state.some(k=>k.editable);this._caps.rapid=this._caps.act;
      return clone(this._state);
    }
    async _setLighting(patch) {
      assert(this._caps.rgb,'Lighting is unavailable.');
      assert(patch&&typeof patch==='object'&&!Array.isArray(patch)&&
        Object.keys(patch).every(k=>['effect','brightness','speed','rgb','rainbow','direction'].includes(k)),'Invalid lighting change.');
      // Read immediately before a write so unrelated colours/direction survive.
      const before=await this._readLight(),next=this._lightingState(before);
      Object.assign(next,patch);
      assert(this._effects.some(e=>e.id===next.effect),'Choose a supported firmware lighting effect.');
      assert(integer(next.brightness,0,this._maxBrightness)&&integer(next.speed,0,this._maxSpeed)&&
        Array.isArray(next.rgb)&&next.rgb.length===3&&next.rgb.every(v=>integer(v,0,255))&&
        integer(next.direction,0,5)&&typeof next.rainbow==='boolean'&&typeof next.on==='boolean','Invalid lighting value.');
      const expected=[next.effect,next.brightness,next.speed,...next.rgb,...next.secondary,next.direction,+next.rainbow,+!next.on];
      if(!equal(before,expected)) {
        if(this._musicSupported)await this._request(packet(23,0,0,0,2,0,0),b=>b[0]===23&&b[1]===0&&b[4]===0);
        const p=packet(7,0,0,0,14);p.set(expected,5);await this._write(p);
        const checked=await this._readLight();
        if(!equal(checked,expected)){this._fault=true;throw Error('Lighting could not be verified. Reconnect before making more changes.');}
      }
      this._state.lighting=this._lightingState(expected);return clone(this._state);
    }
    _rawDistance(value,min,max) {
      assert(typeof value==='number'&&Number.isFinite(value),'Enter a distance in millimetres.');
      const raw=Math.round(value/this._unit);
      assert(Math.abs(raw*this._unit-value)<0.000001&&integer(raw,min,max),'Distance is outside the keyboard range.');return raw;
    }
    async _setKeys(ids,patch) {
      assert(this._caps.act && Array.isArray(ids)&&ids.length>0&&ids.length<=68,'Select editable keys.');
      assert(patch&&typeof patch==='object'&&!Array.isArray(patch)&&Object.keys(patch).length>0&&
        Object.keys(patch).every(k=>['actuation','rt'].includes(k)),'Unsupported key setting.');
      if(patch.rt!==undefined)assert(patch.rt&&typeof patch.rt==='object'&&!Array.isArray(patch.rt)&&
        Object.keys(patch.rt).every(k=>['enabled','press','release'].includes(k)),'Invalid Rapid Trigger setting.');
      const changes=[];
      for(const id of [...new Set(ids)]) {
        const key=this._state.keys.find(k=>k.id===id);assert(key?.editable,'This key cannot be edited.');
        const raw=await this._readKey(id),current=this._keyState(key.code,id,raw);assert(current.editable,'This key uses an unsupported mode.');
        const rt={...current.rt,...patch.rt};assert(typeof rt.enabled==='boolean','Invalid Rapid Trigger setting.');
        changes.push({id,code:key.code,mode:rt.enabled?(rt.press===rt.release?12:13):0,
          travel:patch.actuation===undefined?raw.travel:this._rawDistance(patch.actuation,this._minRaw,this._maxRaw),
          press:this._rawDistance(rt.press,1,this._maxRaw),lift:this._rawDistance(rt.release,1,this._maxRaw)});
      }
      for(const v of changes) {
        const p=packet(33,0,0,0,24,v.mode);p[6+v.id%22]=1<<Math.floor(v.id/22);
        p.set([v.travel&255,v.travel&255,v.press&255,v.lift&255,v.travel>>8,v.travel>>8,v.press>>8,v.lift>>8],28);
        await this._write(p);
        const read=await this._readKey(v.id);
        if(read.mode!==v.mode||read.travel!==v.travel||read.release!==v.travel||read.press!==v.press||read.lift!==v.lift){
          this._fault=true;throw Error('Key settings could not be verified. Some changes may have applied. Reconnect to read the keyboard.');
        }
        this._rawKeys.set(v.id,read);
        this._state.keys=this._state.keys.map(k=>k.id===v.id?this._keyState(v.code,v.id,read):k);
      }
      return clone(this._state);
    }
    async inspect(progress=()=>{}){
      if(this._firstInspection){this._firstInspection=false;progress(100);return null;}
      await this._run(async()=>{
        this._caps=Object.fromEntries(Object.keys(this._caps).map(k=>[k,false]));
        await this._readSettings();
      });
      progress(100);return null;
    }
    async close() {
      if(this._closed)return;this._closed=true;this.connected=false;
      this._pending?.finish(Error('Keyboard disconnected.'));
      this.device.removeEventListener('inputreport',this._receive);
      if(this.device.opened)await this.device.close();
    }
  }
  async function open(device) {
    assert(matches(device),'This interface is not a supported AULA WIN Standard keyboard.');
    if(!device.opened)await device.open();
    const source=new Connection(device);
    try{return await source.initialize();}catch(e){await source.close().catch(()=>{});throw e;}
  }
  window.AulaStandard=Object.freeze({filters,matches,supportsName,open});
})();
