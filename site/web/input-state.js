// Controller data is retained for round-trip backups. The web app loads no
// controller renderer, input capture, output transport or Windows helper.
const padSlot = 'attackting.pc.gamepad.3';
const readPadConfig = () => {
  try {
    const data = JSON.parse(localStorage.getItem(padSlot));
    if (data) return cleanPadStore(data);
  } catch {}
  return { idx: 0, maps: PadMath.presetNames.map((_, i) => PadMath.defaults(i)), extras: [] };
};
const pcPads = readPadConfig(),
  padCfg = () => pcPads.maps[pcPads.idx];
const padSession = {
  active: 0,
  starting: false,
  epoch: 0,
  group: 0,
  listen: -1,
  buttons: {},
  travel: {},
  pose: PadMath.fresh(),
  error: '',
  last: 0,
  picked: 'lx',
  demo: null,
  readError: false,
};
const padSource = () => dev || travelDevice;
const canReadTravel = () => !!padSource() && padSource().travelAvailable !== false;

function padPersist() {
  try {
    localStorage.setItem(padSlot, JSON.stringify(pcPads));
    return true;
  } catch {
    toast('Could not save your gamepad settings');
    return false;
  }
}
const padLock = () => '';
function stopPad(reason = '') {
  padSession.epoch++;
  padSession.active = 0;
  padSession.starting = false;
  padSession.listen = -1;
  padSession.buttons = {};
  padSession.travel = {};
  padSession.demo = null;
  padSession.error = reason;
}
let liveSampleBusy = false;
async function readPreview() {
  const d = padSource();
  if (
    !d ||
    d.travelAvailable === false ||
    document.hidden ||
    busy ||
    syncing() ||
    failedSync ||
    dlg.open ||
    liveSampleBusy ||
    padSession.active ||
    padSession.starting ||
    padSession.readError ||
    view !== 'universal'
  )
    return;
  liveSampleBusy = true;
  try {
    const v = await d.travelByCode();
    if (d === padSource() && !padSession.active) {
      setUniversalDepths(v);
    }
  } catch (e) {
    if (d === padSource()) {
      padSession.readError = true;
      padSession.error = 'Travel unavailable. Reconnect the keyboard.';
      toast('Travel unavailable', e.message);
    }
  } finally {
    liveSampleBusy = false;
  }
}
setInterval(readPreview, 65);
