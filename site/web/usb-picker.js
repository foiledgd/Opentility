// This in-app dialog is independent of the browser's permission bubble.
// No enumeration of unapproved devices and no writes while listing devices.
const usbPicker=(()=>{
  const describe=d=>window.AulaHID?.matches(d)?'AULA WIN settings':X68Device.accepts(d)?'Analog keyboard':
    ViaHID.matches(d)?'VIA': LampArray.match(d)?'USB LampArray':
    window.WootingRGB?.match(d)?'Wooting lighting':'';
  const hex=x=>Number(x||0).toString(16).toUpperCase().padStart(4,'0');
  function open(message='', showAll=false) {
    if(busy || typeof GALLERY_ONLY!=='undefined'&&GALLERY_ONLY)return;
    if(padSource()) return deviceDialog();
    const issue=X68Device.usbIssue();
    let embedded=window!==window.top;
    const heading='Connect a keyboard';
    const help='In Chrome, open Settings → Privacy and security → Site settings → Additional permissions → HID devices. In Edge, open Site permissions. Allow this site to ask for HID devices. Close other keyboard editors and use a data cable in wired mode.';
    modal(heading,'<div id="usb-picker"><div class="usb-intro">'+icon('usb',23)+
      '<div><strong>USB keyboard check</strong><p>Choose your keyboard to check its lighting, remapping and analog controls. Connecting won’t apply settings.</p></div></div>'+
      '<div class="usb-subhead"><strong>Previously allowed</strong><button type="button" class="btn" id="usb-refresh">'+icon('refresh',14)+'Refresh</button></div>'+
      '<div id="usb-allowed" role="status"></div>'+
      '<div id="usb-alert" role="alert"'+(issue||message||embedded?'':' hidden')+'>'+esc(issue||message||'Open the app in a normal browser tab to request USB access.')+'</div>'+
      '<div class="usb-buttons"><button type="button" id="usb-choose" class="btn primary">'+icon('usb',17)+'Choose USB device</button>'+
      '<button id="usb-all" class="btn" type="button">Show all HID devices</button></div>'+
      '<small>Only select your keyboard. The full list can include mice and other accessories.</small>'+
      '<details'+(showAll||issue?' open':'')+'><summary>No browser popup or keyboard missing?</summary><p>'+help+'</p>'+
      '<p>The browser can hide standard typing interfaces. Some boards control RGB only through Fn shortcuts or their manufacturer’s software.</p>'+
      '<p class="usb-checks">'+esc(location.hostname||'Local file')+' · '+(window.isSecureContext?'Secure page':'Secure page required')+' · '+(navigator.hid?.requestDevice?'WebHID detected':'WebHID unavailable')+'</p></details>'+
      '<div class="dlgfoot">'+btn('via-hardware','Edit VIA','keyboard')+btn('cap-digital','Use any keyboard','test')+'</div></div>');
    const box=$('#usb-picker'), allowed=$('#usb-allowed'), alert=$('#usb-alert');
    const active=()=>dlg.open && box.isConnected;
    function say(s) {
      if(!active())return;
      alert.hidden=false;alert.textContent=s;
      box.querySelector('details').open=true;
    }
    let revision=0;
    async function refresh(){
      const seq=++revision;
      allowed.textContent='Looking for previously allowed keyboards…';
      if(issue || !navigator.hid?.getDevices){allowed.textContent=issue?'USB access unavailable.':'Use the browser chooser below.';return;}
      try{
        const all=await navigator.hid.getDevices();
        if(!active()||seq!==revision)return;
        const devices=all.filter(describe);
        allowed.replaceChildren();
        if(!devices.length)allowed.textContent=all.length?'No previously allowed keyboard exposes a supported interface.':'No keyboard permission found for this site.';
        for(const d of devices){
          const row=document.createElement('button');
          row.type='button';row.className='usb-device';
          row.innerHTML=icon('keyboard',22)+'<span><b>'+esc(d.productName||'USB keyboard')+'</b><small>'+
            esc(describe(d))+' · '+hex(d.vendorId)+':'+hex(d.productId)+'</small></span>'+icon('right',18);
          row.onclick=()=>{if(active())connect(false,false,Promise.resolve([d]));};
          allowed.append(row);
        }
      }catch(e){if(active()&&revision===seq){allowed.textContent='Previously allowed keyboards unavailable.';say(e.message);}}
    }
    function pick(unfiltered){
      if(issue || !active())return;
      if(navigator.userActivation?.isActive===false)return say('Use a mouse click or press Enter on the button to open the USB chooser.');
      // Run the privileged call directly inside the click event. There is no
      // timer, async discovery, dialog close or focus change before it.
      try{
        const filters=unfiltered?[]:X68Device.filters(hardwareTools);
        const request=navigator.hid.requestDevice({filters});
        connect(false,false,request);
      }catch(e){say(e.message);}
    }
    $('#usb-refresh').onclick=refresh;
    $('#usb-choose').onclick=()=>pick(false);
    $('#usb-all').onclick=()=>pick(true);
    $('#usb-choose').disabled=$('#usb-all').disabled=!!issue;
    void refresh();
  }
  function retry(error){
    const blocked=['SecurityError','NotAllowedError'].includes(error.name);
    const empty=['AbortError','NotFoundError'].includes(error.name);
    const reason=blocked?'The browser blocked USB access. Check the HID permission for this site.':
      empty?'The browser returned no device. If no popup appeared, try Show all HID devices or select a previously allowed keyboard.':error.message;
    open(reason,true);
  }
  return {open,retry};
})();
action['usb-picker']=()=>usbPicker.open();
// The native API needs an active click. Ask *before* closing dialogs,
// changing focus, looking up previous permissions, or starting any await.
action.connect=()=>{
  if (busy || typeof GALLERY_ONLY!=='undefined' && GALLERY_ONLY) return;
  if (padSource() || padSession.active || padSession.starting) return connect();
  if (X68Device.usbIssue()) return usbPicker.open();
  try {
    const permission=navigator.hid.requestDevice({filters:X68Device.filters(hardwareTools)});
    return connect(false,false,permission);
  } catch(error) { usbPicker.retry(error); }
};
