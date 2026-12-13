// Only the public release metadata is read on launch. Installation is an
// explicit, separate action handled by the authenticated Windows bridge.
// This module is desktop-only. The browser bundle contains no GitHub endpoint.
function desktopReleaseHistoryEndpoints() {
  return [
    'https://opentility.kamiliscool.com/api/releases',
    'https://api.github.com/repositories/1494181793/releases?per_page=30',
  ];
}
const updates = (() => {
  // The repository ID survives a rename. Keep it aligned with the repository
  // pinned by the native download verifier; never accept an endpoint from data.
  const apis = [
    'https://api.github.com/repositories/1494181793/releases/latest',
    'https://api.github.com/repos/foiledgd/Opentility/releases/latest',
  ];
  const releases = 'https://github.com/foiledgd/Opentility/releases';
  const setting = 'attackting.updates.enabled';
  const pretty = (v) => 'v' + v.replace(/^v/i, '').replace(/^(\d+\.\d+)\.0$/, '$1');
  const currentLabel = pretty(APP_VERSION);
  const parts = (t) => {
    if (
      typeof t !== 'string' ||
      !/^[vV]?(?:0|[1-9]\d{0,4})\.(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4}))?$/.test(t)
    )
      return null;
    const p = t.replace(/^v/i, '').split('.').map(Number);
    if (p.length === 2) p.push(0);
    return p.every((n) => n < 65536) ? p : null;
  };
  const installed = parts(APP_VERSION);
  function newer(p) {
    for (let i = 0; i < 3; i++) if (p[i] !== installed[i]) return p[i] > installed[i];
    return false;
  }
  let enabled = true,
    checking = false,
    release = null,
    message = '',
    problem = false,
    updated = false;
  let installing = false,
    restarting = false,
    timer = 0,
    pop = false,
    request = null,
    userCheck = false;
  try {
    enabled = localStorage.getItem(setting) !== 'off';
  } catch {}
  const link = (url, title, primary = false) =>
    '<a href="' +
    esc(url) +
    '" class="btn' +
    (primary ? ' primary' : '') +
    '" target="_blank" rel="noopener noreferrer">' +
    esc(title) +
    icon('external', 15) +
    '</a>';
  function badge() {
    return (
      '<button class="version" data-do="up-details" title="' + appDisplayName() + ' updates">' + appDisplayName() + ' ' +
      (updated
        ? restarting
          ? '· Restarting…'
          : '· Restart to finish'
        : release
          ? '· ' + pretty(release.tag) + ' available'
          : currentLabel) +
      (release ? icon('download', 14) : '') +
      '</button>'
    );
  }
  function controls() {
    const text = updated
      ? restarting
        ? 'Restarting Opentility…'
        : 'Restart Opentility to use ' + pretty(release.tag) + '.'
      : checking
        ? 'Checking GitHub…'
        : installing
          ? 'Updating…'
          : release
            ? pretty(release.tag) + ' is available'
            : message || (enabled ? 'Ready to check for updates' : 'Automatic checks off');
    return (
      '<span role="status">' +
      esc(text) +
      '</span><div class="buttons">' +
      (problem && !release ? link(releases, 'Download manually') : '') +
      (release ? btn('up-details', 'View update', 'download', 'primary', installing) : '') +
      btn('up-check', 'Check now', 'refresh', '', updated || checking || installing) +
      '</div>'
    );
  }
  function card() {
    return (
      '<article class="wide up-card"><h2>' +
      icon('download', 20) +
      'App updates <small>' +
      currentLabel +
      '</small></h2><div class="prefrow"><div><strong>Check on launch</strong>' +
      '<small>Check GitHub in the background. You choose when to install.</small></div>' +
      toggle('up-auto', enabled, 'Check for updates on launch') +
      '</div><div id="up-controls">' +
      controls() +
      '</div></article>'
    );
  }
  function repaint() {
    const target = $('#up-controls');
    if (target) target.innerHTML = controls();
    const label = $('#sidebar .version');
    if (label) label.outerHTML = badge();
  }
  function readRelease(data) {
    const tag = data?.tag_name,
      p = parts(tag);
    if (!p || data.draft || data.prerelease) throw Error('No supported stable release found.');
    if (!newer(p)) return null;
    const expected = releases + '/download/' + tag + '/Opentility.exe';
    const asset =
      Array.isArray(data.assets) &&
      data.assets.find(
        (x) =>
          x?.name === 'Opentility.exe' &&
          x.browser_download_url === expected &&
          x.state === 'uploaded' &&
          /^sha256:[a-f\d]{64}$/i.test(x.digest),
      );
    return {
      tag,
      url: releases + '/tag/' + tag,
      hash: asset ? asset.digest.slice(7).toLowerCase() : '',
      notes: (
        (typeof data.body === 'string' && data.body.trim()) ||
        'No release notes were provided.'
      ).slice(0, 16000),
    };
  }
  const active = () =>
    busy ||
    slotChanging ||
    syncing() ||
    failedSync ||
    padLock() ||
    padSession.listen >= 0 ||
    macSession ||
    testing ||
    !!staged ||
    !!brush ||
    held.size > 0;
  function offer() {
    clearTimeout(timer);
    if (!pop || !release || installing || updated) return;
    // A late network response must never replace an editor or a hardware dialog.
    if (
      dlg.open ||
      active() ||
      document.hidden ||
      document.activeElement?.matches('input,select,textarea') ||
      document.querySelector('.gear-info,:active:is(button)')
    ) {
      timer = setTimeout(offer, 750);
      return;
    }
    pop = false;
    details();
  }
  async function latest(signal) {
    for (const [index, api] of apis.entries()) {
      const response = await fetch(api, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json' },
        signal,
        priority: 'low',
        redirect: 'error',
      });
      if (response.ok) {
        try {
          return await response.json();
        } catch (error) {
          if (signal.aborted) throw error;
          throw Error('GitHub returned invalid release information. Try again later.');
        }
      }
      // Some proxies only allow GitHub's named repository route. Do not retry
      // a rate limit or an offline check against the same host.
      if ([404, 410].includes(response.status) && index + 1 < apis.length) continue;
      if (
        response.status === 429 ||
        (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')
      )
        throw Error('GitHub rate limit reached. Try again later or download manually.');
      if ([404, 410].includes(response.status))
        throw Error('No published Opentility release was found. Open GitHub releases to check.');
      if (response.status === 403)
        throw Error('GitHub blocked the update check. Try again later or download manually.');
      throw Error('GitHub update check failed (HTTP ' + response.status + '). Try again later.');
    }
  }
  async function check(manual = false) {
    if (updated || installing) return;
    if (manual) userCheck = true;
    if (checking) return;
    checking = true;
    message = '';
    problem = false;
    repaint();
    const controller = (request = new AbortController());
    const timeout = setTimeout(() => controller.abort(), 8500);
    try {
      const data = await latest(controller.signal);
      if (controller.signal.aborted) return;
      release = readRelease(data);
      message = release
        ? ''
        : 'Up to date · Checked ' +
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      if (release && (enabled || userCheck)) pop = true;
    } catch (e) {
      if (controller.signal.aborted && !enabled && !userCheck) return;
      problem = true;
      message = controller.signal.aborted
        ? 'Update check timed out. Try again or download manually.'
        : /^(?:GitHub |No published Opentility |No supported stable release)/.test(e.message)
          ? e.message
          : 'Update check unavailable. Check your internet connection or download manually.';
      if (userCheck) toast('Could not check for updates', message);
    } finally {
      clearTimeout(timeout);
      checking = false;
      request = null;
      if (userCheck && message.startsWith('Up to date') && !$('#up-controls'))
        toast('Opentility is up to date', currentLabel);
      userCheck = false;
      repaint();
      offer();
    }
  }
  // Release descriptions are untrusted. Support simple notes while never
  // interpreting HTML, links, images or scripts from GitHub.
  function notes(body) {
    return body
      .replace(/\r/g, '')
      .split('\n')
      .slice(0, 350)
      .map((line) => {
        const clean = esc(line.replace(/^#{1,6}\s+/, '').replace(/^\s*[-*]\s+/, '• '));
        return (
          '<div' +
          (/^#{1,6}\s/.test(line) ? ' class="up-sub"' : '') +
          '>' +
          (clean.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>') || '<br>') +
          '</div>'
        );
      })
      .join('');
  }
  function details() {
    if (installing || restarting) return;
    if (!release) return check(true);
    pop = false;
    const native = desktopPad() && release.hash && !updated;
    const description = updated
      ? 'Restart Opentility to finish. Your profiles and settings are kept.'
      : native
        ? 'Windows will confirm the download. Opentility then restarts with your profiles and settings kept.'
        : 'Open the release on GitHub to download the update manually.';
    modal(
      updated ? 'Update installed' : 'New update available',
      '<section class="update-dialog"><div class="up-switch"><span><small>Current version</small><strong>' +
        currentLabel +
        '</strong></span>' +
        icon('arrow', 24) +
        '<span><small>New version</small><strong>' +
        pretty(release.tag) +
        '</strong></span></div><h3>Release notes</h3><div class="up-notes" tabindex="0">' +
        notes(release.notes) +
        '</div><p id="up-status" role="status">' +
        esc(description) +
        '</p><div class="dlgfoot">' +
        link(release.url, 'GitHub release', !native && !updated) +
        btn('cancel', updated ? 'Got it' : 'Later') +
        (updated && desktopPad() ? btn('up-restart', 'Restart now', 'refresh', 'primary') : '') +
        (native ? btn('up-install', 'Update now', 'download', 'primary') : '') +
        '</div></section>',
    );
    for (const el of $$('.up-switch strong'))
      el.classList.toggle('up-tag', el.textContent.length > 9);
    dlg.querySelector('.dlgfoot [data-do="cancel"]').focus({ preventScroll: true });
  }
  const stages = {
    confirm: 'Confirm the update in Windows…',
    downloading: 'Downloading Opentility…',
    verifying: 'Checking the file and version…',
    installing: 'Installing the verified update…',
  };
  const problems = {
    cancelled: 'Cancelled. The current version is still installed.',
    network: 'Download failed. Check your connection or use the GitHub release.',
    invalid: 'The file failed verification. Update cancelled.',
    disk: 'Cannot replace the EXE in this folder. Download from GitHub and save in a writable folder.',
    busy: 'Close other setup windows and stop gamepad output, then retry.',
    failed: 'The updater could not finish. Check the installation folder before trying again.',
  };
  async function bridge(command) {
    const response = await fetch('/update', {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      headers: { 'X-Attackting': window.ATTACKTING_SESSION, 'X-Update': command },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw Error('Updater unavailable');
    return (await response.json()).status;
  }
  async function install() {
    if (!desktopPad() || !release?.hash || updated || installing || !dlg.open || !$('#up-status'))
      return;
    if (active()) {
      $('#up-status').textContent = 'Finish pending edits and stop gamepad output before updating.';
      return;
    }
    installing = true;
    const item = release;
    repaint();
    pending(true, stages.confirm);
    let status;
    try {
      status = await bridge('start,' + item.tag + ',' + item.hash);
      while (Object.hasOwn(stages, status)) {
        progress(stages[status]);
        await new Promise((resolve) => setTimeout(resolve, 500));
        status = await bridge('status');
      }
    } catch {
      status = 'failed';
    }
    updated = status === 'installed';
    installing = false;
    pending(false);
    repaint();
    details();
    if (updated) await restart();
    else $('#up-status').textContent = problems[status] || problems.failed;
  }
  async function restart() {
    if (!updated || installing || restarting || !desktopPad()) return;
    if (active()) {
      $('#up-status').textContent = 'Finish pending edits and stop gamepad output before restarting.';
      return;
    }
    restarting = true;
    repaint();
    pending(true, 'Restarting Opentility…');
    let error = 'Update installed. Close this window and reopen Opentility to finish. Your settings are kept.';
    try {
      let status;
      try { status = await bridge('restart'); } catch { status = 'unknown'; }
      // The old server may close just after accepting restart but before its
      // acknowledgement reaches the browser. Readiness can still prove success.
      if (status !== 'restarting' && status !== 'unknown') {
        error = status === 'busy'
          ? 'Stop gamepad output and close other setup windows, then select Restart now.'
          : 'Update installed, but restart could not start. Select Restart now or close and reopen Opentility.';
      } else {
        const target = parts(release.tag);
        // The replacement launcher keeps this same browser window and origin.
        // Its fresh native version is the readiness signal; never clear data or
        // reload the old server while it is still shutting down.
        const deadline = Date.now() + 25000;
        while (Date.now() < deadline) {
          try {
            const response = await fetch('/update-ready', {
              credentials: 'omit', cache: 'no-store', redirect: 'error',
              signal: AbortSignal.timeout(1500),
            });
            const current = response.ok ? parts((await response.json()).version) : null;
            if (current && current.every((n, i) => n === target[i])) {
              // Release the UI busy guard before navigation; keyboard sync's
              // beforeunload handler otherwise mistakes this for pending edits.
              pending(false);
              window.location.reload();
              return;
            }
          } catch {}
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
      }
    } catch {}
    restarting = false;
    pending(false);
    repaint();
    details();
    $('#up-status').textContent = error;
  }
  window.addEventListener('beforeunload', (e) => {
    if (installing) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  action['up-auto'] = () => {
    enabled = !enabled;
    try {
      localStorage.setItem(setting, enabled ? 'on' : 'off');
    } catch {
      toast('Setting changed for this session');
    }
    if (!enabled) {
      pop = false;
      if (!userCheck) request?.abort();
    }
    render();
    if (enabled) check();
  };
  action['up-install'] = install;
  action['up-restart'] = restart;
  action['up-details'] = details;
  action['up-check'] = () => check(true);
  function start() {
    // Schedule after first paint, never hold boot or wait for the network.
    if (enabled)
      requestAnimationFrame(() =>
        setTimeout(() => {
          if (enabled) check();
        }, 0),
      );
  }
  return { badge, card, start };
})();
