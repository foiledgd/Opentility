// Model selection only changes the local workspace. Hardware access always
// follows the device's own USB ID, firmware, and physical matrix.
let travelDevice = null;
const modelNameKey = (name) =>
  name
    .toUpperCase()
    .replace(/\+/g, 'PLUS')
    .replace(/[^A-Z0-9]/g, '')
    .replace(/^(X65PRO|X68MAX)HE$/, '$1');
const catalogItems = attackCatalog.map(model => ({...model, manufacturer:'Attack Shark'}));
function boardsFor(name) {
  return X68Boards.list.filter((b) => modelNameKey(b.name) === modelNameKey(name));
}
for (const b of X68Boards.list)
  if (!catalogItems.some((m) => modelNameKey(m.name) === modelNameKey(b.name)))
    catalogItems.push({
      name: b.name,
      manufacturer: 'Attack Shark',
      size: 'Magnetic',
      count: Object.keys(b.codes).length,
      kind: 'Magnetic',
      url: 'https://qmk.top/v4/',
      driverOnly: true,
    });
catalogItems.push({
  name: 'Other keyboard',
  size: 'Standard',
  count: null,
  kind: 'Standard',
  url: '',
});
const modelInfo = () => {
  const board=padSource()?.board;
  if(board?.lightingOnly) return board;
  const name=board?.name || prefs.keyboard;
  return catalogItems.find(m=>m.name===name) || catalogItems.find(m=>modelNameKey(m.name)===modelNameKey(name)) ||
    (board ? {name:name||'Connected keyboard',brand:board.brand||'Unknown',layout:'full',size:'Full size',kind:'Keyboard'} :
      catalogItems.find(m=>m.name==='Other keyboard'));
};
const displayModel = (m) => m.custom ? m.label : m.name === 'Other keyboard' ? 'Universal keyboard' :
  m.manufacturer ? m.manufacturer + ' ' + m.name : m.name;
const supportedEditor = () =>
  !!dev || (!travelDevice && !modelInfo().brand && boardsFor(modelInfo().name).some((b) => b.writable));
const canMenu = (target) => {
  if (target === 'gamepad') return false;
  if (['help', 'support', 'settings', 'universal', 'lab', 'mouse', 'models', 'keyboard'].includes(target)) return true;
  const report = keyboardCapabilities.currentReport();
  return Object.hasOwn(report.available, target) ? report.available[target] : padSource()?.aula ? false : report.editing;
};
const modelTier = (m) => {
  if (window.AulaHID?.supportsName(m.name)) return 'Onboard';
  if (m.via?.usb || (m.brand && window.ViaDefinitions?.get(m.name))) return 'VIA';
  if (m.brand) return typeof WootingHID!=='undefined' && m.brand==='Wooting' && WootingHID.supportsName?.(m.name) ? 'Analog':'Digital';
  const boards=boardsFor(m.name);
  return boards.some(b=>b.writable) ? 'Onboard' : boards.length ? 'Analog':'Digital';
};
const driverHref = (m) => m.url || '';
const safeLink = (href, name) =>
  '<a class="btn" rel="noopener noreferrer" target="_blank" href="' +
  esc(href) + '">' + esc(name) + ' ↗</a>';
let modelFilter = 'all', modelSearch = '', brandFilter = 'all';
const brandOf=m=>m.brand || m.manufacturer || 'Universal';
function modelRows() {
  const chosen=modelInfo(), term=modelNameKey(modelSearch);
  const items=catalogItems.map((m,i)=>({m,i,t:modelTier(m)})).filter(({m,t})=>
    (modelFilter==='all'||t===modelFilter) &&
    (brandFilter==='all'||brandOf(m)===brandFilter||(brandFilter==='market'&&m.budget)) &&
    (!term || modelNameKey(displayModel(m)).includes(term) ||
      (m.budget && modelNameKey('Temu '+displayModel(m)).includes(term)) ||
      (m.custom && modelNameKey('Custom '+m.label).includes(term)) ||
      (m.name==='Other keyboard' && modelNameKey(m.name).includes(term)) ))
    .sort((a,b)=> Number(b.m===chosen)-Number(a.m===chosen)||Number(!!b.m.custom)-Number(!!a.m.custom)||
       displayModel(a.m).localeCompare(displayModel(b.m),'en',{numeric:true}));
  const count=new Set(items.map(({m})=>brandOf(m))).size;
  return '<div class="model-summary">'+items.length+' keyboard'+(items.length===1?'':'s')+(count>1?' · '+count+' groups':'')+
    '</div>'+items.map(({m,i,t})=>{
      const size=m.brand?m.size+' · '+(m.custom?'Custom layout':'Layout preset') :
        [m.kind,m.count ? m.count+' keys':'',m.size!==m.kind&&m.size!=='Unknown'?m.size:''].filter(Boolean).join(' · ');
      return '<div class="board-choice"><button data-board-index="'+i+'" class="model-row '+(chosen===m?'picked':'')+'">'+
        icon('keyboard',23)+'<span><strong>'+esc(displayModel(m))+'</strong><small>'+esc(size)+'</small></span>'+
        '<span class="model-tag '+t.toLowerCase()+'">'+t+'</span>'+icon(chosen===m?'check':'right',16)+'</button>'+
        (m.custom?'<button class="edit-custom" aria-label="Edit '+esc(m.label)+'" data-custom-board="'+i+'">'+icon('edit',18)+'</button>':'')+'</div>';
    }).join('')+
    (!items.length ? '<div class="board-empty"><p>No matches. Pick the closest layout or add your own.</p>'+btn('custom-new','Add custom keyboard','plus')+'</div>' : '');
}
function refreshModels(){
  const list=$('#model-list');
  if (!list) return;
  list.innerHTML=modelRows();list.scrollTop=0;
  $$('.board-chips [data-brand]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.brand===brandFilter)));
}
function modelPicker() {
  if (padSource()) return deviceDialog();
  modelFilter='all'; brandFilter='all';modelSearch='';
  const brands=Array.from(new Set(catalogItems.map(brandOf))).filter(b=>b!=='Custom').sort((a,b)=>a.localeCompare(b));
  const chips=[['all','All brands'],['Custom','My boards'],['market','Budget keyboards']];
  modal('Choose your keyboard',
    '<div class="model-chooser"><div class="model-search"><input id="model-search" type="search" aria-label="Search keyboards" placeholder="Search brand or model">'+
    '<select id="model-brand" aria-label="Brand">'+option('all','All brands','all')+option('market','Budget keyboards','all')+option('Custom','My boards','all')+
    brands.map(name=>option(esc(name),name,'all')).join('')+'</select>'+
    '<select id="model-filter" aria-label="Support level"><option value="all">All features</option><option>Onboard</option><option>VIA</option><option>Analog</option><option>Digital</option></select></div>'+
    '<div class="board-chips">'+chips.map(([brand,label])=>'<button data-brand="'+brand+'" aria-pressed="'+(brand==='all')+'">'+esc(label)+'</button>').join('')+'</div>'+
    '<div id="model-list">'+modelRows()+'</div><p class="model-key">Connect to check key travel, remapping and lighting. VIA support depends on the exact USB version.</p></div>'+
    '<div class="dlgfoot board-foot">'+btn('custom-new','Add custom','plus')+
    (typeof action['via-open']==='function'?btn('via-open','Import VIA','upload'):'')+
    btn('via-hardware','Edit VIA','usb')+btn('cap-digital','Use any keyboard','keyboard')+btn('connect','Detect USB keyboard','usb','primary')+'</div>');
  $('#model-search').focus();
}
function chooseModel(idx) {
  const m=catalogItems[idx];
  if (!m || padSource()) return;
  dlg.close();
  stopPad('',false);
  prefs.keyboard=m.name;
  persist();
  navigate(supportedEditor()?'quick':'universal');
}
document.addEventListener('input',e=>{
  if (!['model-search','model-filter','model-brand'].includes(e.target.id)) return;
  modelSearch=$('#model-search').value;
  modelFilter=$('#model-filter').value;
  brandFilter=$('#model-brand').value;
  refreshModels();
});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-board-index]'), chip=e.target.closest('.board-chips [data-brand]');
  if (b) chooseModel(+b.dataset.boardIndex);
  if (chip) {
    brandFilter=chip.dataset.brand;
    $('#model-brand').value=brandFilter;
    modelSearch=$('#model-search').value='';
    refreshModels();
  }
});
const prefsOptions = {
  appName: [
    ['opentility', 'Opentility'],
    ['auratility', 'Auratility'],
  ],
  home: [
    ['mouse', 'Mouse'],
    ['lab', 'Input Lab'],
    ['quick', 'Quick Settings'],
    ['universal', 'Key Tester'],
    ['profiles', 'My Profiles'],
  ],
  autosave: [
    [100, 'Fast · 100 ms'],
    [270, 'Balanced · 270 ms'],
    [650, 'Grouped · 650 ms'],
    [1200, 'Grouped · 1.2 s'],
  ],
  keep: [
    [3, '3 per slot'],
    [5, '5 per slot'],
    [10, '10 per slot'],
  ],
  accent: [
    ['gold', 'Gold'],
    ['aqua', 'Glacier blue'],
    ['mint', 'Seafoam'],
    ['ember', 'Tangerine'],
    ['lilac', 'Iris'],
  ],
};
function restorePrefs(data = {}) {
  for (const k of ['autoConnect', 'tips', 'meter', 'showNumbers', 'motion', 'compact'])
    if (typeof data[k] === 'boolean') prefs[k] = data[k];
  for (const [k, items] of Object.entries(prefsOptions))
    if (items.some(([x]) => x === data[k])) prefs[k] = data[k];
  if (digitalLayouts.some((m) => m.id === data.digitalLayout)) prefs.digitalLayout = data.digitalLayout;
  if (catalogItems.some((m) => m.name === data.keyboard)) prefs.keyboard = data.keyboard;
}
function prefsRow(key, title, desc) {
  const disabled = (key === 'meter' && (!supportedEditor() || dev?.travelAvailable === false))
    || (key === 'autoConnect' && !navigator.hid);
  // Legacy desktop launch pages stay in backups, but the web chooser must
  // display the page this browser actually opens instead of its first option.
  const selected = key === 'home' && !canMenu(prefs.home) ? 'universal' : prefs[key];
  const field = prefsOptions[key]
    ? '<select data-pref="' +
      key +
      '" aria-label="' +
      esc(title) +
      '">' +
      prefsOptions[key].map(([id, label]) => option(id, label, selected)).join('') +
      '</select>'
    : toggle('pref-' + key, prefs[key], title, disabled);
  return (
    '<div class="prefrow"><div><strong>' +
    esc(title) +
    '</strong><small>' +
    esc(desc) +
    '</small></div>' +
    field +
    '</div>'
  );
}
function applyAppearance() {
  document.title = appDisplayName();
  document.body.classList.toggle('still', !prefs.motion);
  document.documentElement.style.setProperty(
    '--hot',
    { gold: '#ffd051', aqua: '#70cfff', mint: '#6ee8bc', ember: '#ff9967', lilac: '#beabff' }[
      prefs.accent
    ],
  );
}
function updatePref(key, v) {
  prefs[key] = v;
  persist();
  render();
}
for (const key of ['motion', 'compact', 'tips', 'meter', 'autoConnect', 'showNumbers'])
  action['pref-' + key] = () => updatePref(key, !prefs[key]);
document.addEventListener('change', (e) => {
  const k = e.target.dataset.pref,
    items = prefsOptions[k];
  if (Array.isArray(items)) {
    const choice = items.find(([n]) => String(n) === e.target.value);
    if (choice) updatePref(k, choice[0]);
  }
});
function jsonDownload(name, data) {
  const link = document.createElement('a');
  link.download = name;
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
action['export-workspace'] = () => {
  try { jsonDownload('Opentility-Settings.json', cloudProfiles.captureFile()); }
  catch (err) { explain('Could not export', err.message); }
};
action['import-workspace'] = () => $('#workspace-file').click();
$('#workspace-file').onchange = async (e) => {
  try {
    const f = e.target.files[0];
    if (!f) return;
    if (f.size > 3500000) throw Error('Settings file is too large.');
    const obj = JSON.parse(await f.text());
    const stats = cloudProfiles.inspectFile(obj);
    modal(
      'Import workspace',
      '<p>Merge ' + stats.count + ' keyboard profiles' +
        (stats.mouse === undefined ? '' : ' and ' + stats.mouse + ' mouse profiles') +
        ' and replace gamepad presets and app preferences? Matching profiles are skipped. Connected devices stay unchanged.</p>',
      'Import',
      () => {
        try {
          cloudProfiles.installFile(obj);
          render();
          toast('Workspace imported', 'Choose a profile to use it.');
        } catch (err) { explain('Could not import', err.message); }
      },
    );
  } catch (err) {
    explain('Could not import', err.message);
  } finally {
    e.target.value = '';
  }
};
action['diagnostic'] = () => {
  const d = padSource();
  jsonDownload('Opentility-Diagnostics.json', {
    app: 'Opentility ' + APP_VERSION,
    model: displayModel(modelInfo()),
    webHID: !!navigator.hid,
    capabilities: keyboardCapabilities.currentReport().available,
    mode: keyboardCapabilities.currentReport().mode,
    digitalLayout: canDesignLayout(modelInfo()) ? digitalLayout(modelInfo()).id : undefined,
    desktop: false,
    storage: storageOK,
    connected: !!d,
    id: d?.deviceId,
    firmware: d?.normalized ? undefined : d?.firmware,
    protocol: d?.normalized ? d.firmware : undefined,
    layout: d?.board?.layout,
    keys: d?.normalized || d?.lamp ? (modelInfo().count ?? null) : d ? Object.keys(d.board.codes).length : null,
    sync: failedSync || (!dev ? 'offline' : syncing() ? 'busy' : 'ready'),
    modules: dev
      ? Object.fromEntries(
          ['snap', 'layers', 'fn', 'macros', 'colors', 'top', 'switches', 'options'].map((k) => [
            k,
            !!base[k],
          ]),
        )
      : null,
    controllerError: padSession.error,
  });
};
action['reset-appearance'] = () => {
  Object.assign(prefs, {
    compact: false,
    motion: !matchMedia('(prefers-reduced-motion:reduce)').matches,
    accent: 'gold',
    appName: 'opentility',
    tips: true,
    showNumbers: false,
  });
  persist();
  render();
};
action.models = modelPicker;
function settingCards(backups) {
  const d = padSource(),
    m = modelInfo();
  return (
    '<article class="wide settings-device"><div class="p-top"><h2>' +
    icon('keyboard', 23) +
    esc(displayModel(m)) +
    '</h2><span class="model-tag">' +
    keyboardCapabilities.currentReport().mode +
    '</span></div>' +
    '<p>' +
    (d
      ? 'USB · ' +
        esc(d.firmware) +
        (d.normalized || d.lamp ? ' · USB product ID ' : ' · Revision ') +
        d.deviceId +
        (dev ? ' · Slot ' + (base.slot + 1) : d.lamp ? ' · Live RGB' : d.rgbLight ? ' · Onboard lighting' : ' · Read only')
      : 'Choose a keyboard for local tools. Connect by USB for supported device features.') +
    '</p>' +
    '<div class="buttons">' +
    (d
      ? btn('reread', 'Check again', 'refresh') + btn('disconnect', 'Disconnect', 'usb')
      : btn('connect', 'Connect Keyboard', 'usb', 'primary') +
        btn('models', 'Choose keyboard', 'keyboard') +
        (m.name === 'Other keyboard' || !driverHref(m) ? '' : safeLink(driverHref(m), 'Manufacturer support'))) +
    btn('capabilities', 'Keyboard check', 'test') +
    btn('diagnostic', 'Export diagnostics', 'download') +
    changelogButton() +
    '</div></article>' +
    accounts.card() +
    (window.ProfileHistory?.card() || '') +
    browserCard() +
    '<article><h2>Startup &amp; input</h2>' +
    prefsRow('home', 'Launch page', 'Choose where ' + appDisplayName() + ' opens.') +
    prefsRow(
      'autoConnect',
      'Reconnect on launch',
      'Read one previously paired USB keyboard. No automatic writes.',
    ) +
    prefsRow('meter', 'Live travel', supportedEditor() && dev?.travelAvailable !== false ? 'Read Hall sensors while editing keys.' : 'Requires onboard editing and a working travel sensor.') +
    prefsRow('tips', 'Key details', 'Show actuation and Rapid Trigger on hover.') +
    '</article>' +
    '<article><h2>Appearance<span class="grow"></span>' +
    ib('reset-appearance', 'undo', 'Reset appearance') +
    '</h2>' +
    prefsRow('appName', 'App name', 'Choose the name shown in this app.') +
    prefsRow('accent', 'Accent colour', 'Selection and control highlights.') +
    prefsRow('motion', 'Animations', 'Transitions and lighting previews.') +
    prefsRow('compact', 'Compact layout', 'Fit more controls in the window.') +
    prefsRow('showNumbers', 'Depth labels', 'Show millimetres on Quick Settings.') +
    '</article>' +
    '<article><h2>Live saving</h2>' +
    prefsRow('autosave', 'Group edits', 'Wait after a change before writing to USB.') +
    prefsRow('keep', 'Backup history', 'Applied on the next write to each slot.') +
    (supportedEditor()
      ? '<p>Edits save on release. Painting waits 1.5 seconds. Keep this app open until the status reads Saved live.</p>'
      : '<p>These preferences apply when a keyboard supports onboard editing. Your current settings stay on this computer.</p>') + '</article>' +
    '<article><h2>Transfer settings</h2><p>Move your profiles, macros, controller maps and preferences between PCs. Imported profiles stay local until you choose one.</p><div class="buttons">' +
    btn('export-workspace', 'Export all', 'download') +
    btn('import-workspace', 'Import', 'upload') +
    '</div><p>Keep exported macro sequences private.</p></article>' +
    (dev ? toolsCard() : '') +
    '<article class="wide"><h2>Keyboard Backups</h2><p>Reconnect the same device revision, firmware and slot to restore a previous snapshot.</p>' +
    (backups || '<small>No live writes yet.</small>') +
    '</article>'
  );
}
function boot() {
  if (GALLERY_ONLY) {
    document.body.classList.add('standalone-gallery');
    document.title = 'Community presets · Opentility';
    boardInit();
    view = 'rgb';
    action['cm-browse']();
    return;
  }
  initProfiles();
  boardInit();
  view = prefs.home;
  if (!canMenu(view)) view = 'universal';
  page = view === 'mouse' ? view : 'keyboard';
  render();
  manager.start(accounts.start());
  if (location.hash === '#support-inbox') return;
  if (location.hash.startsWith('#preset/')) {
    openPresetLink();
    return;
  }
  if (prefs.autoConnect && navigator.hid) connect(false, true);
}
