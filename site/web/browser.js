// The public catalog lives on a different origin. Credentials and local profiles
// belong to the editor, and the gallery never requests access to a USB device.
const GALLERY_ONLY = document.documentElement.hasAttribute('data-gallery') || location.hostname.split('.')[0] === 'presets';
const EDITOR_URL = 'https://opentility.kamiliscool.com/';
const windowsLink = () => '<a class="btn" href="/downloads/Opentility-6.6.0-Setup.exe" download>' +
  icon('download', 16) + 'Windows app</a>';
function browserBadge() {
  return '<button class="version" data-do="nav-settings" title="Browser settings">' + appDisplayName() + ' Web · v' +
    APP_VERSION + '</button>';
}
function browserCard() {
  const available = window.isSecureContext && !!navigator.hid?.requestDevice;
  return '<article class="wide web-info"><h2>' + icon('keyboard', 20) +
    appDisplayName() + ' Web <small>v' + APP_VERSION + '</small></h2>' +
    '<p>' + (available ? 'Choose Connect Keyboard, then Choose USB device. If the device list is empty, try Show all HID devices.' :
      'USB access requires desktop Chrome or Edge. You can still edit profiles and preview lighting here.') +
    '</p><p>Profiles and guest identity stay in this browser. Use Export all and Import to move settings between the browser and the Windows app.</p>' +
    '<p>Moving from Attackting? <a href="https://attackting.kamiliscool.com/?legacy=1" target="_blank" rel="noreferrer">Open the previous workspace</a> to export your profiles.</p>' +
    '<div class="buttons">' + windowsLink() + btn('licenses', 'Credits and licences', 'info') + '</div></article>';
}

// Gamepad assets are fetched only on the first visit to Gamepad.
async function loadController() {
  const script = new Promise((resolve, reject) => {
    const viewer = document.createElement('script');
    viewer.onload = resolve;
    viewer.onerror = () => reject(new Error('Controller renderer unavailable'));
    viewer.src = VIEWER_URL;
    document.head.append(viewer);
  });
  const model = fetch(MODEL_URL, {credentials:'omit'}).then(r => {
    if (!r.ok) throw Error('Controller model unavailable');
    return r.arrayBuffer();
  });
  const [, data] = await Promise.all([script,model]);
  return window.A3D.loadGLB(data);
}

function renderGallery() {
  const kind = community.kind();
  if (!kind) return;
  community.beforeRender();
  $('#overview').hidden = true;
  $('#hint').hidden = true;
  $('#top').innerHTML =
    '<a class="gallery-brand" href="' + EDITOR_URL + '">' + MARK +
    '<strong class="wordmark">' + appWordmark() + '</strong></a>' +
    '<a class="btn" href="' + EDITOR_URL + '">' + icon('keyboard',18) + 'Open ' + appDisplayName() + '</a>';
  const tab = (id, symbol, text) => '<button class="cm-tab" data-do="gallery-' + id +
    '" aria-pressed="' + (kind === id) + '">' + icon(symbol, 18) + text + '</button>';
  $('#community-nav').hidden = false;
  $('#community-nav').innerHTML = '<div id="community-tabs" role="group" aria-label="Preset type">' +
    tab('lighting','rgb','Lighting') + tab('keyboard','keyboard','Keyboard') + '</div>';
  $('#heading').innerHTML = '<h1>Community presets</h1><div class="buttons">' +
    ib('cm-reload','refresh','Refresh community presets') + '</div>';
  $('#panel').dataset.communityView = kind;
  $('#panel').innerHTML = community.body();
  community.mount();
}
for (const [kindName, tabName] of [['lighting','rgb'],['keyboard','profiles']]) {
  action['gallery-' + kindName] = () => {
    if (!GALLERY_ONLY || view === tabName) return;
    community.leave();
    view = tabName;
    action['cm-browse']();
  };
}
async function sendToEditor(data) {
  const dialogPanel = $('#cm-large');
  try {
    const code = await PresetCode.encode(data);
    if (dlg.open && dialogPanel?.isConnected) location.assign(EDITOR_URL + '#preset/' + code);
  } catch (err) { explain('Could not open preset', err.message); }
}
// A link can only open a preview. The existing confirmation and schema checks
// still apply. Strip the fragment before parsing to avoid replay on refresh.
async function openPresetLink() {
  const raw = location.hash.slice('#preset/'.length);
  window.history.replaceState(null, '', location.pathname);
  try {
    if (!/^AT1\.[\w-]+$/.test(raw)) throw Error();
    const data = await PresetCode.decode(raw);
    if (!validPreset(data)) throw Error();
    if (!supportedEditor()) {
      return explain('Choose a compatible keyboard', 'Select a keyboard that supports this preset format, then open the preset again. Check its available features in Keyboard check.');
    }
    if (busy || dlg.open) return;
    navigate(data.kind === 'lighting' ? 'rgb' : 'profiles');
    action['cm-browse']();
    community.previewExternal(data);
  } catch {
    explain('Preset unavailable', 'This preset link is incomplete or unsupported. Open the original preset again.');
  }
}
