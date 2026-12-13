// Support is available without sign-in. Only explicitly included diagnostics leave this device.
const support = (() => {
  const web = typeof GALLERY_ONLY !== 'undefined';
  const endpoint = (web ? '' : 'https://opentility.kamiliscool.com') + '/api/support';
  const categories = {bug:'Something is broken',device:'Keyboard or controller',account:'Account or sign-in',feature:'Feature request',other:'Other'};
  const empty = () => ({category:'bug',subject:'',message:'',replyEmail:'',includeDiagnostics:false});
  let draft=empty(), status='', statusKind='', sending=false, receipt=null, emailEnabled=null, readinessAt=0;
  let pendingPacket=null;
  const plain = (s,min,max) => typeof s==='string' && s.trim().length>=min && s.trim().length<=max && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s);
  function validate(value) {
    if (!value || !Object.hasOwn(categories,value.category)) throw Error('Choose a category.');
    if (!plain(value.subject,4,120) || /[\r\n]/.test(value.subject)) throw Error('Use 4–120 characters for the subject.');
    if (!plain(value.message,10,5000)) throw Error('Describe the issue in 10–5,000 characters.');
    if (typeof value.replyEmail!=='string') throw Error('Enter a valid reply email, or leave it empty.');
    const replyEmail=value.replyEmail.trim();
    if (replyEmail.length>254 || (replyEmail && !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?\.[A-Za-z]{2,63}$/.test(replyEmail)))
      throw Error('Enter a valid reply email, or leave it empty.');
    return {category:value.category,subject:value.subject.trim(),message:value.message.trim(),replyEmail};
  }
  function cleanDiagnostics(value) {
    const output={};
    for (const name of ['appVersion','platform','keyboard','firmware']) {
      const text=value?.[name];
      if (typeof text==='string') output[name]=text.replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,name==='keyboard'?100:64).trim();
    }
    return output;
  }
  function diagnostics() {
    const keyboard=typeof padSource==='function'?padSource():null;
    return cleanDiagnostics({appVersion:typeof APP_VERSION==='string'?APP_VERSION:'Unknown',platform:web?'Web browser':'Windows desktop',
      keyboard:keyboard?(keyboard.board?.name || 'Connected keyboard'):'Not connected',firmware:keyboard?.firmware || 'Unknown'});
  }
  function packet(value,details,previous) {
    const fields=validate(value);
    if (previous) {
      const {requestId,diagnostics,...old}=previous;
      // An unchanged retry uses the original diagnostic snapshot too.
      if (/^[a-f0-9]{32}$/.test(requestId) && JSON.stringify(old)===JSON.stringify(fields) &&
          !!value.includeDiagnostics===(diagnostics!==null)) return previous;
    }
    fields.diagnostics=value.includeDiagnostics?cleanDiagnostics(details):null;
    const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
    return {requestId,...fields};
  }
  function checkReceipt(value,requestId) {
    if (!value || value.ticket!==requestId || !/^[a-f0-9]{32}$/.test(value.ticket) ||
        !['emailed','queued','failed'].includes(value.delivery) || typeof value.duplicate!=='boolean')
      throw Error('Could not confirm delivery. Retry to check this request.');
    return value;
  }
  async function request(body) {
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),18000);
    try {
      const response=await fetch(endpoint,{method:body?'POST':'GET',credentials:'omit',mode:web?'same-origin':'cors',redirect:'error',cache:'no-store',signal:controller.signal,
        ...(body?{headers:{'Content-Type':'application/json','X-Opentility':'1'},body:JSON.stringify(body)}:{})});
      const value=await response.json();
      if (!response.ok) {
        const errors={limit:'Too many requests. Wait ten minutes and try again.',email:'Check your reply email.',invalid:'Check the subject and message.',size:'This message is too long.',origin:'Open Opentility directly to contact support.',offline:'Support is unavailable right now. Your message is still here.',conflict:'This request changed. Edit the message before trying again.'};
        throw Error(errors[value?.error]||'Support is unavailable right now. Your message is still here.');
      }
      return value;
    } catch(error) {
      if (error.name==='AbortError' || error instanceof TypeError || error instanceof SyntaxError)
        throw Error('Could not confirm delivery. Your message is still here; retry to check this request.');
      throw error;
    } finally {clearTimeout(timeout);}
  }
  function deliveryMessage(result) {
    if (result.delivery==='emailed') return 'Sent to Opentility support by email.';
    if (result.delivery==='failed') return 'Saved to the support inbox. Email delivery could not be confirmed.';
    return 'Saved to the support inbox. Email delivery is not available yet.';
  }
  function page() {
    return '<article class="support-card"><div class="support-intro"><h2>How can we help?</h2><p>Report a problem or suggest an improvement. No sign-in required.</p></div>'+
      '<form id="support-form"><fieldset '+(sending||receipt?'disabled':'')+'><div class="support-row"><label>Category<select name="category">'+
      Object.entries(categories).map(([value,name])=>'<option value="'+value+'" '+(draft.category===value?'selected':'')+'>'+esc(name)+'</option>').join('')+
      '</select></label><label>Reply email <span>Optional</span><input name="replyEmail" type="email" autocomplete="email" maxlength="254" value="'+esc(draft.replyEmail)+'" placeholder="you@example.com"></label></div>'+
      '<label>Subject<input name="subject" type="text" minlength="4" maxlength="120" required value="'+esc(draft.subject)+'" placeholder="What do you need help with?"></label>'+
      '<label>Message<textarea name="message" rows="7" minlength="10" maxlength="5000" required placeholder="What happened, and what did you expect?">'+esc(draft.message)+'</textarea></label>'+
      '<label class="support-include"><input name="includeDiagnostics" type="checkbox" '+(draft.includeDiagnostics?'checked':'')+'><span>Include app and device details</span></label>'+
      '<div id="support-details" '+(draft.includeDiagnostics?'':'hidden')+'>'+diagnosticsHTML()+'</div>'+
      '<p class="support-private">Sent privately to Opentility support. Leave out passwords and other sensitive information.</p>'+
      '<div class="support-send"><button type="submit" class="btn primary">'+(sending?'Sending…':'Send message')+'</button><span id="support-readiness">'+readinessText()+'</span></div></fieldset>'+
      '<div id="support-status" class="support-status '+esc(statusKind)+'" role="status" aria-live="polite" '+(status?'':'hidden')+'>'+esc(status)+'</div>'+
      (receipt?'<div class="support-receipt"><span>Request '+esc(receipt.ticket.slice(0,8).toUpperCase())+'</span><button type="button" class="btn" id="support-new">New message</button></div>':'')+
      '</form></article>';
  }
  function readinessText() {
    return emailEnabled===true?'Messages are forwarded to support by email.':emailEnabled===false?'Saved to the support inbox; email is not connected yet.':'Checking support availability…';
  }
  function diagnosticsHTML() {
    return '<dl>'+Object.entries(diagnostics()).map(([key,value])=>'<div><dt>'+({appVersion:'App version',platform:'Platform',keyboard:'Keyboard',firmware:'Firmware'}[key])+'</dt><dd>'+esc(value)+'</dd></div>').join('')+'</dl><small>No macros, profiles, keystrokes or account details are included.</small>';
  }
  function refresh() {
    if (typeof view!=='undefined' && view==='support') {$('#panel').innerHTML=page();mount();}
  }
  function mount() {
    const form=$('#support-form');
    if (!form) return;
    form.addEventListener('input',event=>{
      const name=event.target.name;
      if (!Object.hasOwn(draft,name) || sending || receipt) return;
      draft[name]=name==='includeDiagnostics'?event.target.checked:event.target.value;
      if (name==='includeDiagnostics') {$('#support-details').hidden=!draft.includeDiagnostics;$('#support-details').innerHTML=diagnosticsHTML();}
      if (statusKind==='error') {status='';statusKind='';$('#support-status').hidden=true;}
    });
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if (sending || receipt) return;
      try {pendingPacket=packet(draft,diagnostics(),pendingPacket);} catch(error) {status=error.message;statusKind='error';refresh();return;}
      sending=true;status='';statusKind='';refresh();
      try {receipt=checkReceipt(await request(pendingPacket),pendingPacket.requestId);status=deliveryMessage(receipt);statusKind=receipt.delivery==='emailed'?'success':'notice';}
      catch(error) {status=error.message;statusKind='error';}
      finally {sending=false;refresh();}
    });
    $('#support-new')?.addEventListener('click',()=>{draft=empty();receipt=null;pendingPacket=null;status='';statusKind='';refresh();$('#support-form [name=subject]')?.focus();});
    if (Date.now()-readinessAt>60000) {
      readinessAt=Date.now();
      request().then(value=>{if (typeof value?.emailEnabled!=='boolean') throw Error('availability');emailEnabled=value.emailEnabled;const el=$('#support-readiness');if(el)el.textContent=readinessText();})
        .catch(()=>{const el=$('#support-readiness');if(el)el.textContent='Availability could not be checked. You can still try sending.';});
    }
  }
  return {page,mount,validate,cleanDiagnostics,packet,checkReceipt,deliveryMessage};
})();
paths.support='<path d="M4 13v-1a8 8 0 0 1 16 0v1M4 12H3v7h4v-7H4Zm16 0h1v7h-4v-7h3Zm0 7a3 3 0 0 1-3 3h-3"/><path d="M11 21h3v2h-3z"/>';
