// Release notes are public, read-only metadata. They cannot supply download
// endpoints or execute markup. Installation stays in the verified updater.
const changelog = (() => {
  const desktop = typeof desktopPad === 'function' && desktopPad();
  const endpoints = desktop && typeof desktopReleaseHistoryEndpoints === 'function'
    ? desktopReleaseHistoryEndpoints() : ['/api/releases'];
  const localEntry = {
    tag: 'v' + APP_VERSION, name: 'Opentility ' + APP_VERSION, prerelease: false, date: '', local: true,
    body: 'Mouse workspace\nDevice settings now lead the Customize screen. Edit supported mouse DPI, polling rate, RGB colour and brightness directly; sensitivity planning stays in a separate calculator.\n\nDesktop-only tools\nGamepad and software shortcut setup have been removed from the web app. Use the Windows app for Xbox 360 or PlayStation 4 output and keyboard software actions. Windows mouse actions keep middle and side-button shortcuts, media controls and F12 to stop output.\n\nHardware checks\nControls follow verified USB capabilities. Writes are checked against the device response; lighting without readback is marked as sent, not verified. Choosing a brand never enables hardware writes.\n\nProfiles and existing tools\nMouse profiles, exports and encrypted backups are preserved. Support and Manager and the Auratility option remain available. PS5 is unavailable with the included driver.',
  };
  let entries = [localEntry], loadedAt = 0, pending = null, error = '', search = '', channel = 'stable';
  function normalize(raw) {
    if (!Array.isArray(raw)) throw Error('GitHub returned an unexpected response.');
    const seen = new Set();
    return raw.slice(0, 30).flatMap(item => {
      if (!item || item.draft || typeof item.tag_name !== 'string' ||
          !/^v?\d+\.\d+(?:\.\d+)?(?:[-+][a-zA-Z0-9.-]+)?$/i.test(item.tag_name)) return [];
      const tag = item.tag_name.slice(0, 100), key = tag.replace(/^v/i, '').toLowerCase();
      if (seen.has(key)) return [];
      seen.add(key);
      const date = typeof item.published_at === 'string' && Number.isFinite(Date.parse(item.published_at))
        ? new Date(item.published_at).toISOString().slice(0, 10) : '';
      return [{ tag, name: typeof item.name === 'string' ? item.name.slice(0, 180) : tag,
        prerelease: item.prerelease === true, date,
        body: typeof item.body === 'string' ? item.body.slice(0, 40000) : 'No release notes were provided.' }];
    });
  }
  function filter(items, text, selected) {
    const words = String(text).trim().toLowerCase().slice(0, 200).split(/\s+/).filter(Boolean);
    return items.filter(item => (selected === 'all' || (selected === 'beta' ? item.prerelease : !item.prerelease)) &&
      words.every(word => (item.tag + ' ' + item.name + ' ' + item.body).toLowerCase().includes(word)));
  }
  async function request(url) {
    const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 6000);
    try {
      const response = await fetch(url, { signal: abort.signal, credentials: 'omit', cache: 'default',
        headers: { Accept: 'application/json' } });
      if (!response.ok) throw Error(response.status === 403 || response.status === 429
        ? 'GitHub is limiting requests. Try again shortly.' : 'Release history is temporarily unavailable.');
      const length = Number(response.headers?.get('content-length'));
      if (length > 2000000) throw Error('GitHub returned an oversized response.');
      const text = await response.text();
      if (text.length > 2000000) throw Error('GitHub returned an oversized response.');
      return normalize(JSON.parse(text));
    } finally { clearTimeout(timer); }
  }
  function load(force = false) {
    if (pending) return pending;
    if (!force && loadedAt && Date.now() - loadedAt < 10 * 60 * 1000) return Promise.resolve(entries);
    error = '';
    pending = (async () => {
      try {
        let history, failure;
        for (const endpoint of endpoints) {
          try { history = await request(endpoint); break; } catch (err) { failure = err; }
        }
        if (!history) throw failure || Error('Release history is temporarily unavailable.');
        entries = history.some(item => item.tag.replace(/^v/i, '') === APP_VERSION) ? history : [localEntry, ...history];
        loadedAt = Date.now();
      } catch (err) {
        error = err?.name === 'AbortError' ? 'GitHub took too long to respond. Try again.' :
          err?.name === 'TypeError' ? 'Could not reach release history. Check your connection and try again.' :
          err?.message || 'Could not load release history. Try again.';
      } finally { pending = null; update(); }
      return entries;
    })();
    update();
    return pending;
  }
  function resultHTML() {
    const matches = filter(entries, search, channel);
    const status = pending ? 'Checking release history…' : error ||
      (loadedAt ? 'Up to 30 recent public releases.' : 'Notes included with this version.');
    return '<div class="changelog-status" role="status"><span>' + esc(status) + '</span><button type="button" class="btn" data-changelog-refresh' +
      (pending ? ' disabled' : '') + '>' + (error ? 'Retry' : 'Refresh') + '</button></div>' +
      '<div class="changelog-list">' + (matches.length ? matches.map(item => {
        const current = item.tag.replace(/^v/i, '') === APP_VERSION;
        return '<details class="changelog-entry"' + (matches.length === 1 || current ? ' open' : '') + '><summary><span>' +
          esc(item.tag) + (current ? '<b>Current</b>' : '') + (item.prerelease ? '<b>Pre-release</b>' : '') +
          '</span>' + (item.date ? '<time datetime="' + item.date + '">' + item.date + '</time>' : '') +
          '</summary><h3>' + esc(item.name || item.tag) + '</h3><div class="changelog-notes">' + esc(item.body) +
          '</div>' + (item.local ? '<small>Included notes · published history loads when GitHub is available.</small>' :
            '<a href="https://github.com/foiledgd/Opentility/releases/tag/' + encodeURIComponent(item.tag) +
              '" target="_blank" rel="noopener noreferrer">View release on GitHub</a>') + '</details>';
      }).join('') : '<p class="changelog-empty">No releases match these filters.</p>') + '</div>';
  }
  function update() {
    const results = $('#changelog-results');
    if (results && dlg.open) results.innerHTML = resultHTML();
  }
  function open() {
    search = ''; channel = 'stable';
    modal('Release history', '<section class="changelog"><div class="changelog-filters"><label>Search release notes' +
      '<input id="changelog-search" type="search" placeholder="Version, feature or fix" maxlength="200" autocomplete="off"></label>' +
      '<label>Channel<select id="changelog-channel"><option value="stable">Stable</option><option value="beta">Pre-release</option>' +
      '<option value="all">All releases</option></select></label></div><div id="changelog-results">' + resultHTML() + '</div></section>');
    load();
  }
  document.addEventListener('input', event => {
    if (event.target.id === 'changelog-search') { search = event.target.value; update(); }
  });
  document.addEventListener('change', event => {
    if (event.target.id === 'changelog-channel') { channel = event.target.value; update(); }
  });
  document.addEventListener('click', event => {
    if (event.target.closest('[data-changelog-refresh]') && dlg.open) load(true);
  });
  return { open, load, normalize, filter, resultHTML };
})();
function changelogButton() { return btn('changelog', 'Changelog', 'info'); }
action.changelog = changelog.open;
