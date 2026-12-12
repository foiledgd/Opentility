// Only the public release metadata is read on launch. Installation is an
// explicit, separate action handled by the authenticated Windows bridge.
const updates = (() => {
  const api = 'https://api.github.com/repos/foiledgd/Opentility/releases/latest';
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
    updated = false;
  let installing = false,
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
      '<button class="version" data-do="up-details" title="Opentility updates">Opentility ' +
      (updated
        ? '· Reopen to finish'
        : release
          ? '· ' + pretty(release.tag) + ' available'
          : currentLabel) +
      (release ? icon('download', 14) : '') +
      '</button>'
    );
  }
  function controls() {
    const text = updated
      ? 'Reopen Opentility to use ' + pretty(release.tag) + '.'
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
  async function check(manual = false) {
    if (updated || installing) return;
    if (manual) userCheck = true;
    if (checking) return;
    checking = true;
    message = '';
    repaint();
    const controller = (request = new AbortController());
    const timeout = setTimeout(() => controller.abort(), 8500);
    try {
      const response = await fetch(api, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        signal: controller.signal,
        priority: 'low',
        redirect: 'error',
      });
      if (!response.ok)
        throw Error(
          [403, 429].includes(response.status)
            ? 'GitHub rate limit reached. Try again later.'
            : 'Could not reach the latest release.',
        );
      const data = await response.json();
      if (controller.signal.aborted) return;
      release = readRelease(data);
      message = release
        ? ''
        : 'Up to date · Checked ' +
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      if (release && (enabled || userCheck)) pop = true;
    } catch (e) {
      if (controller.signal.aborted && !enabled && !userCheck) return;
      message = /^GitHub rate|^Could not reach|^No supported/.test(e.message)
        ? e.message
        : 'Update check unavailable. Try again when online.';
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
    if (installing) return;
    if (!release) return check(true);
    pop = false;
    const native = desktopPad() && release.hash && !updated;
    const description = updated
      ? 'Close Opentility and reopen the same EXE to start the new version.'
      : native
        ? 'Windows will ask for confirmation before downloading. Your settings stay on this PC.'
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
    if (!updated) $('#up-status').textContent = problems[status] || problems.failed;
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
