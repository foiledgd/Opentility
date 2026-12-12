// One gallery with two independent destinations. Neither browsing nor adding
// a profile ever goes through edit(). Only an explicit lighting apply does.
const community = (() => {
  const C = CommunityData;
  const savedKey = 'attackting.community.saved.1';
  const member = () => typeof accounts !== 'undefined' ? accounts.handle() : '';
  const actorKey = (base, actor = member()) => actor ? base + '.' + actor : base;
  const creator = item => item.handle || item.author;
  const sortOptions = [
    ['latest', 'Newest'],
    ['stars', 'Most liked'],
    ['name', 'A – Z'],
  ];
  const category = () => (view === 'rgb' ? 'lighting' : view === 'profiles' ? 'keyboard' : '');
  const kind = () => (open === category() ? open : '');
  let open = '',
    samples,
    rows = [],
    saved = [],
    search = '',
    sort = 'latest',
    filter = 'all';
  let loading = false,
    problem = '',
    refreshed = 0,
    more = false,
    page = 0,
    visible = 12,
    listed = [];
  let initialized = null,
    duringLoad = [],
    anim = 0;
  const time = () => performance.now();
  const motion = () => prefs.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let publishing = false;
  function tabs() {
    if (!category()) return '';
    const tab = (id, selected, symbol, label) =>
      '<button class="cm-tab" data-do="cm-' +
      id +
      '" aria-pressed="' +
      selected +
      '">' +
      icon(symbol, 18) +
      label +
      '</button>';
    return (
      '<div id="community-tabs" role="group" aria-label="Preset source">' +
      tab(
        'editor',
        !kind(),
        view === 'rgb' ? 'rgb' : 'profiles',
        view === 'rgb' ? 'Lighting editor' : 'My profiles',
      ) +
      tab('browse', !!kind(), 'community', 'Community') +
      '</div>'
    );
  }
  function heading() {
    return (
      btn('cm-code-open', 'Paste code', 'copy') +
      ib('cm-reload', 'refresh', 'Refresh community presets', loading) +
      btn('cm-share', publishing ? 'Publishing…' : 'Upload preset', 'upload', 'primary', publishing)
    );
  }
  function body() {
    if (filter === 'mine' && !member()) filter = 'all';
    return (
      '<div id="cm-gallery" class="wide"><div class="cm-tools">' +
      '<label class="cm-search">' +
      icon('search', 17) +
      '<input id="cm-search" type="search" autocomplete="off" aria-label="Search presets" placeholder="Search presets or creators" value="' +
      esc(search) +
      '"></label><div id="cm-filter" class="buttons">' +
      [
        ['all', 'All'],
        ['shared', 'Shared'],
        ...(member() ? [['mine', 'Mine']] : []),
        ['saved', 'Saved'],
      ]
        .map(
          ([id, label]) =>
            '<button aria-pressed="' +
            (filter === id) +
            '" class="btn" data-filter-cm="' +
            id +
            '">' +
            (id === 'saved' ? icon('bookmark', 15) : '') +
            label +
            '</button>',
        )
        .join('') +
      '</div><select id="cm-sort" aria-label="Sort community presets">' +
      sortOptions.map(([id, text]) => option(id, text, sort)).join('') +
      '</select></div>' +
      '<div id="cm-status" role="status"></div><div id="cm-results"></div></div>'
    );
  }
  function restoreSaved() {
    const key = actorKey(savedKey);
    if (initialized === key) return;
    initialized = key;
    saved = [];
    try {
      const items = JSON.parse(localStorage.getItem(key));
      if (Array.isArray(items))
        for (const s of items.slice(0, 60)) {
          try {
            const sample = samples.find((it) => it.id === s?.id);
            if (sample) saved.push(sample);
            else if (s.source === 'guest') saved.push(validatePost(s));
            else if (
              Number.isSafeInteger(s.number) &&
              s.number > 0 &&
              typeof s.author === 'string'
            ) {
              saved.push({
                id: 'legacy-' + s.number,
                source: 'legacy',
                author: s.author.slice(0, 100),
                number: s.number,
                payload: C.parse(s.payload),
                stars: 0,
              });
            }
          } catch {}
        }
    } catch {}
  }
  function validatePost(r) {
    if (
      !Number.isSafeInteger(r?.number) ||
      r.number < 1 ||
      typeof r.author !== 'string' ||
      !/^Guest-[A-F0-9]{8}$/.test(r.author) ||
      (r.handle !== undefined && (typeof r.handle !== 'string' || !/^@[A-Za-z0-9_]{3,20}$/.test(r.handle))) ||
      !validPreset(r.payload) ||
      !Number.isFinite(Date.parse(r.created))
    )
      throw Error();
    return {
      id: 'post-' + r.number,
      source: 'guest',
      payload: C.parse(r.payload),
      number: r.number,
      author: r.author,
      ...(r.handle ? { handle: r.handle } : {}),
      created: new Date(r.created).toISOString(),
      stars: Number.isSafeInteger(r.stars) ? r.stars : 0,
    };
  }
  function mark(item) {
    return saved.some((i) => i.id === item.id);
  }
  function save(item) {
    restoreSaved();
    const next = mark(item) ? saved.filter((i) => i.id !== item.id) : [item, ...saved];
    if (next.length > 60)
      return toast('Saved list full', 'Remove a saved preset before adding another.');
    try {
      localStorage.setItem(actorKey(savedKey), JSON.stringify(next));
    } catch {
      return toast('Could not save locally', 'Check your browser storage.');
    }
    saved = next;
    display();
    if (dlg.open && $('#cm-save')) $('#cm-save').outerHTML = saveButton(item, true);
  }
  function saveButton(item, detail = false) {
    const on = mark(item),
      label = on ? 'Remove from saved' : 'Save preset';
    return (
      '<button ' +
      (detail ? 'id="cm-save" ' : '') +
      'class="cm-save ' +
      (detail ? 'btn' : '') +
      '" data-cm-save="' +
      item.id +
      '" title="' +
      label +
      '" aria-label="' +
      label +
      '" aria-pressed="' +
      on +
      '">' +
      icon('bookmark', 17) +
      (detail ? (on ? 'Saved' : 'Save') : '') +
      '</button>'
    );
  }
  const matches = (p) => p.payload.kind === kind();
  function display() {
    if (!kind() || !$('#cm-results')) return;
    const { hidden } = reactions();
    const online = rows.filter(r => matches(r) && !hidden.has(r.number));
    const source = filter === 'saved' ? saved.map(s => online.find(r => r.id === s.id) || s)
      : filter === 'mine' ? online.filter(r => r.handle && r.handle === member())
      : filter === 'shared' ? online : [...online, ...samples];
    const needle = search.trim().toLowerCase();
    listed = source
      .filter(matches)
      .filter((r) =>
        [r.payload.name, creator(r), r.payload.description, summary(r.payload)]
          .join(' ')
          .toLowerCase()
          .includes(needle),
      );
    if (sort === 'name') listed.sort((a, b) => a.payload.name.localeCompare(b.payload.name));
    if (sort === 'stars') listed.sort((a, b) => b.stars - a.stars);
    const status = $('#cm-status');
    status.classList.toggle('cm-warning', !!problem);
    const count = filter === 'mine' ? source.length : online.length;
    status.textContent =
      filter === 'saved'
        ? 'Saved on this computer'
        : loading
          ? 'Loading shared presets…'
          : problem ||
            (filter === 'mine'
              ? 'Uploads by ' + member() + (more ? ' · Load more to see earlier posts' : '')
              : count
              ? count +
                ' shared ' +
                (count === 1 ? 'preset' : 'presets') +
                ' · Updated ' +
                new Date(refreshed).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : more
                ? 'No shared presets on this page. Load more to keep looking.'
                : 'No shared ' + kind() + ' presets yet. Be the first to upload one.');
    const empty = needle
      ? 'No matches. Try another name.'
      : filter === 'saved'
        ? 'Save a preset with the bookmark button to find it here.'
        : loading
          ? 'Loading shared presets…'
          : filter === 'mine' ? 'You have no uploads in these results.' : 'No shared presets to show.';
    const chosen = listed.slice(0, visible);
    $('#cm-results').innerHTML =
      (chosen.length
        ? '<div class="cm-grid">' + chosen.map(tile).join('') + '</div>'
        : '<div class="cm-empty">' +
          icon(filter === 'saved' ? 'bookmark' : 'community', 30) +
          esc(empty) +
          (filter === 'shared' && !loading ? btn('cm-share', 'Upload preset', 'upload') : '') +
          '</div>') +
      (listed.length > visible || (filter !== 'saved' && more)
        ? '<div class="cm-bottom">' +
          btn('cm-more', loading ? 'Loading…' : 'Load more', 'down', '', loading) +
          '</div>'
        : '');
    for (const [i, canvas] of $$('#cm-results canvas').entries()) paint(canvas, chosen[i], 0);
    const reload = $('[data-do="cm-reload"]');
    if (reload) reload.disabled = loading;
  }
  let reloadAfterLoad = false;
  async function load(n = 1) {
    if (loading) return;
    problem = '';
    loading = true;
    display();
    try {
      const batch = await CommunityFeed.page(n);
      const next = n === 1 ? [] : rows.slice();
      for (const row of batch.items) {
        try {
          const item = validatePost(row);
          if (!next.some((x) => x.id === item.id)) next.push(item);
        } catch {} // Isolate malformed posts and unsupported schema revisions.
      }
      for (const item of duringLoad) if (!next.some((r) => r.id === item.id)) next.unshift(item);
      rows = next;
      page = n;
      more = batch.more;
      refreshed = Date.now();
    } catch (e) {
      problem = e.message || 'Community is offline. You can still use saved presets and codes.';
    } finally {
      duringLoad = [];
      loading = false;
      display();
      if (reloadAfterLoad) {
        reloadAfterLoad = false;
        load();
      }
    }
  }
  function mount() {
    samples ??= C.starters();
    restoreSaved();
    if (!loading && Date.now() - refreshed > 90000) load();
    else display();
  }
  function paint(canvas, item, elapsed, large = false) {
    const c = canvas.getContext('2d'),
      scale = canvas.width / 800;
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.clearRect(0, 0, 800, 250);
    const { patch: p, kind: k } = item.payload;
    const lighting = k === 'lighting';
    const rgbValues = lighting ? presetPixels(p, elapsed + 180) : null;
    const odd = item.number || +item.id.split('-')[1];
    const hues = [
      [81, 206, 251],
      [156, 132, 255],
      [54, 222, 181],
      [255, 191, 80],
      [253, 117, 146],
      [113, 144, 255],
    ];
    const tint = hues[odd % hues.length];
    const full = !lighting && C.counts(p).length === keys.length;
    keys.forEach((key, n) => {
      const i = key.i,
        x = key.x * 50 + 3,
        y = key.y * 50 + 3,
        w = key.w * 50 - 6;
      const marked = p.keys[i] || p.advanced?.[i];
      let col = lighting ? rgbValues[n] : marked ? tint : [0, 0, 0];
      const on = Math.max(...col) > 7;
      if (on && !lighting && full && !item.payload.focus.includes(i))
        col = col.map((ch) => ch * 0.55);
      const mix = (t) =>
        'rgb(' +
        col.map((v, i) => Math.round(on ? 15 + v * 0.91 * t : [53, 59, 66][i] * t)).join(',') +
        ')';
      c.beginPath();
      c.roundRect(x, y, w, 44, 6);
      c.fillStyle = mix(0.68);
      c.fill();
      c.beginPath();
      c.roundRect(x, y, w, 40, 6);
      c.fillStyle = mix(1);
      c.fill();
      if (large || (!lighting && on && !full)) {
        c.font = '800 ' + (key.label.length > 2 ? '14' : '21') + 'px Nunito, sans-serif';
        c.textBaseline = 'middle';
        c.textAlign = 'center';
        c.fillStyle =
          on && col[0] * 0.25 + col[1] * 0.65 + col[2] * 0.1 > 140 ? '#0a161cd4' : '#ffffffcf';
        c.fillText(key.label, x + w / 2, y + 21, w - 5);
      }
    });
  }
  function animate(canvas, item, detail) {
    if (!canvas || !item) return;
    const start = time();
    let prev = -100;
    function tick(now) {
      if (
        !canvas.isConnected ||
        !motion() ||
        document.hidden ||
        (!detail && (!canvas.closest('.cm-tile:hover') || dlg.open)) ||
        (detail && !dlg.open)
      )
        return;
      if (now - prev > 33) {
        paint(canvas, item, now - start, detail);
        prev = now;
      }
      anim = requestAnimationFrame(tick);
    }
    stop();
    paint(canvas, item, 0, detail);
    if (item.payload.kind === 'lighting' && ![0, 1, 13].includes(item.payload.patch.light.effect))
      tick(start);
  }
  function stop() {
    cancelAnimationFrame(anim);
    anim = 0;
  }
  function summary(d) {
    const p = d.patch;
    if (d.kind === 'lighting') {
      const l = p.light;
      return [
        effects[l.effect],
        l.effect === 13
          ? '66 keys'
          : l.rainbow || l.effect === 3
            ? 'Spectrum'
            : l.effect === 0
              ? ''
              : colorHex(l.rgb).toUpperCase(),
      ]
        .filter(Boolean)
        .join(' · ');
    }
    const count = C.counts(p).length;
    const rows = Object.values(p.keys),
      acts = rows.map((r) => r.act).filter((n) => n != null);
    const range = acts.length
      ? Math.min(...acts) === Math.max(...acts)
        ? unit(acts[0])
        : mm(Math.min(...acts)) + '–' + unit(Math.max(...acts))
      : '';
    return (
      [
        count ? count + (count === 1 ? ' key' : ' keys') : '',
        range,
        p.advanced
          ? 'Snappy Tappy'
          : rows.some((r) => r.rt)
            ? 'Rapid Trigger'
            : p.rate
              ? hz(p.rate)
              : '',
      ]
        .filter(Boolean)
        .join(' · ') || 'Performance settings'
    );
  }
  function tile(item) {
    const d = item.payload;
    const credit = item.handle
      ? '<span class="cm-handle">' + esc(item.handle) + '</span>'
      : item.number ? esc(item.author) : 'Opentility · Starter';
    return (
      '<section class="cm-tile"><button class="cm-open" data-cm-open="' +
      item.id +
      '" aria-label="Preview ' +
      esc(d.name) +
      '"><span class="cm-scene"><canvas width="640" height="200" aria-hidden="true"></canvas></span>' +
      '<span class="cm-info"><strong>' +
      esc(d.name) +
      '</strong><small>' +
      esc(summary(d)) +
      '</small><span class="cm-credit">' +
      credit +
      (item.stars ? ' · ' + item.stars + (item.stars === 1 ? ' like' : ' likes') : '') +
      '</span></span></button>' +
      saveButton(item) +
      '</section>'
    );
  }
  function keyDetails(p) {
    const groups = new Map();
    for (const [i, row] of Object.entries(p.keys)) {
      const tag = Object.entries(row)
        .map(([k, v]) =>
          k === 'rt' ? 'Rapid Trigger ' + (v ? 'on' : 'off') : names[k] + ' ' + unit(v),
        )
        .join(' · ');
      if (!groups.has(tag)) groups.set(tag, []);
      groups.get(tag).push(byId[i].label);
    }
    const lines = [...groups].map(([tag, labels]) => [
      labels.length === 66 ? 'All keys' : labels.join(', '),
      tag,
    ]);
    for (const [i, pair] of Object.entries(p.advanced || {}))
      if (+i < pair.partner)
        lines.push([
          byId[i].label + ' + ' + byId[pair.partner].label,
          'Snappy Tappy · Last input wins',
        ]);
    if (p.rate) lines.push(['Polling rate', hz(p.rate)]);
    if (p.options?.anti != null)
      lines.push(['Accidental press protection', p.options.anti ? 'On' : 'Off']);
    if (p.options?.stab != null) lines.push(['RT stabilization', p.options.stab * 25 + '%']);
    return (
      '<div class="cm-values">' +
      lines
        .map(([k, v]) => '<div><b>' + esc(k) + '</b><span>' + esc(v) + '</span></div>')
        .join('') +
      '</div>'
    );
  }
  function description(d) {
    if (d.kind === 'keyboard') return keyDetails(d.patch);
    const l = d.patch.light;
    return (
      '<div class="cm-values"><div><b>' +
      esc(summary(d)) +
      '</b><span>' +
      [
        l.bright * 25 + '% brightness',
        ![0, 1, 13].includes(l.effect) ? 'Speed ' + (l.speed + 1) + '/5' : '',
        lightOptions[l.effect]?.[l.option],
      ]
        .filter(Boolean)
        .map(esc)
        .join(' · ') +
      '</span></div></div>'
    );
  }
  let detailItem = null;
  function preview(item) {
    detailItem = item;
    const d = item.payload,
      lighting = d.kind === 'lighting',
      owner = active(),
      device = dev,
      slot = base.slot;
    const info = lighting
      ? 'Apply to ' +
        esc(owner.name) +
        (dev ? ' and save live to slot ' + (slot + 1) : '') +
        '. You can undo this change.'
      : 'Add a local copy. Your keyboard stays unchanged until you select the new profile.';
    modal(
      d.name,
      '<div class="cm-detail"><div class="cm-by">' +
        (item.code
          ? 'Preset code · Local preview'
          : item.number
            ? esc(creator(item)) +
              (item.source === 'legacy' ? ' · Saved copy' : ' · Community post #' + item.number)
            : 'Opentility · Starter') +
        '</div><div class="cm-scene"><canvas id="cm-large" width="1120" height="350"></canvas></div>' +
        (d.description ? '<p>' + esc(d.description) + '</p>' : '') +
        description(d) +
        (item.source === 'guest' && rows.some((r) => r.id === item.id)
          ? '<div id="cm-post-tools"></div>'
          : '') +
        '<p class="cm-note">' +
        info +
        '</p>' +
        '<div class="dlgfoot">' +
        (item.code ? '' : saveButton(item, true)) +
        btn('cancel', 'Cancel') +
        btn(
          'cm-use',
          lighting ? 'Apply lighting' : 'Add to My Profiles',
          lighting ? 'rgb' : 'plus',
          'primary',
        ) +
        '</div></div>',
    );
    postTools(item);
    animate($('#cm-large'), item, true);
    $('#cm-large').onpointerenter = () => animate($('#cm-large'), item, true);
    $('#dialog [data-do="cm-use"]').onclick = () => {
      if (
        !kind() ||
        kind() !== d.kind ||
        active() !== owner ||
        dev !== device ||
        base.slot !== slot
      )
        return explain('Preview again', 'The active profile or keyboard changed.');
      const data = C.parse(d);
      if (lighting) {
        if (failedSync) return syncInfo();
        if (data.patch.colors && !state().colors)
          return explain(
            'Lighting unavailable',
            'This device did not report a per-key colour table.',
          );
        dlg.close();
        leave();
        applySharedLight(data.patch);
        if (!dlg.open) toast('Lighting applied', data.name + ' · Ctrl + Z to undo');
      } else {
        if (profiles.length >= 150)
          return explain('Profile limit', 'Remove a local profile before adding another.');
        const profile = safeProfile(data);
        profile.name = unusedPresetName(
          profile.name,
          profiles.map((p) => p.name),
        );
        profiles.push(profile);
        persist();
        if (!storageOK) {
          profiles.pop();
          return explain(
            'Storage unavailable',
            'Make room in browser storage before importing a preset.',
          );
        }
        dlg.close();
        leave();
        render();
        document
          .querySelector('.entryname[data-choose="' + profile.id + '"]')
          ?.scrollIntoView({ block: 'nearest' });
        toast('Profile added', profile.name + ' · Select it to apply');
      }
    };
  }
  function share() {
    const lighting = kind() === 'lighting',
      activeAtOpen = active(),
      selectedDevice = dev,
      slot = base.slot;
    if (!kind() || publishing) return;
    const options = dev ? [deviceProfile, ...profiles] : profiles;
    modal(
      'Share a ' + (lighting ? 'lighting' : 'keyboard') + ' preset',
      '<div class="cm-upload">' +
        (lighting
          ? '<p>Share the effect currently shown in the lighting editor.</p>'
          : '<label>Source profile<select id="cm-profile">' +
            options.map((p, i) => option(i, p.name, p === active() ? i : -1)).join('') +
            '</select></label>' +
            '<label class="cm-all"><input id="cm-full" type="checkbox"> Include tuning for all 66 keys</label>') +
        '<label>Preset name<input type="text" autocomplete="off" id="cm-name" maxlength="38" placeholder="Give your preset a name"></label>' +
        '<label>Description <small>Optional</small><textarea id="cm-description" rows="2" maxlength="160" placeholder="What does it feel or look like?"></textarea></label>' +
        '<div id="cm-share-info"></div><p class="cm-note">' +
        (lighting
          ? 'Only the RGB effect and any active per-key colours are shared.'
          : 'Only key tuning, polling rate, supported performance options and Snappy Tappy pairs are shared. Macros and remaps stay private.') +
        '</p>' +
        '<div class="dlgfoot">' +
        btn('cancel', 'Cancel') +
        btn('cm-review', 'Review preset', 'right', 'primary') +
        '</div></div>',
    );
    const from = $('#cm-profile'),
      full = $('#cm-full'),
      title = $('#cm-name'),
      desc = $('#cm-description'),
      summaryBox = $('#cm-share-info'),
      next = $('[data-do="cm-review"]');
    const selectedProfile = () => (lighting ? activeAtOpen : options[+from.value]);
    function make() {
      if (active() !== activeAtOpen || dev !== selectedDevice || base.slot !== slot || !kind())
        throw Error('The selection has changed. Close this window and try again.');
      const p = selectedProfile();
      return C.parse({
        v: 1,
        kind: kind(),
        name: title.value.trim() || 'Preview',
        description: desc.value,
        patch: lighting ? C.lighting(state()) : C.keyboard(p, full.checked),
        focus: lighting ? undefined : p.focus,
      });
    }
    function refresh() {
      next.disabled = !title.value.trim();
      try {
        summaryBox.textContent = summary(make());
      } catch (e) {
        summaryBox.textContent = e.message;
        next.disabled = true;
      }
    }
    function choose() {
      const p = selectedProfile();
      title.value = lighting ? effects[state().light.effect] || 'Lighting' : p.name;
      if (full) {
        full.disabled = p.id === 'device';
        full.checked =
          full.disabled ||
          (!Object.keys(p.patch.keys).length &&
            !p.patch.advanced &&
            !p.patch.rate &&
            !p.patch.options);
      }
      refresh();
    }
    if (from) from.onchange = choose;
    if (full) full.onchange = refresh;
    title.oninput = refresh;
    choose();
    title.select();
    next.onclick = () => {
      if (!title.value.trim()) return title.focus();
      next.disabled = true;
      try {
        const payload = make();
        if (!validPreset(payload))
          throw Error(
            'Check the settings and remove links, markup or access tokens from the name and description.',
          );
        const editor = $('.cm-upload');
        const actor = member();
        editor.hidden = true;
        $('#dialog-title').textContent = 'Review your preset';
        editor.insertAdjacentHTML(
          'afterend',
          '<div class="cm-review"><div class="cm-scene"><canvas id="cm-large" width="1120" height="350"></canvas></div>' +
            '<h3>' +
            esc(payload.name) +
            '</h3>' +
            (payload.description ? '<p>' + esc(payload.description) + '</p>' : '') +
            description(payload) +
            '<p class="cm-note" id="cm-publish-note">Publish publicly as ' +
            (actor ? '<strong>' + esc(actor) + '</strong>' : 'a guest') +
            ', or copy a code to share privately.</p>' +
            '<textarea hidden id="cm-code-output" aria-label="Preset code" readonly spellcheck="false" rows="2"></textarea>' +
            '<p id="cm-publish-error" role="alert"></p>' +
            '<div class="dlgfoot">' +
            btn('cm-back', 'Back') +
            btn('cm-code-copy', 'Copy code', 'copy') +
            '<button type="button" id="cm-recheck" class="btn" hidden>' +
            icon('refresh', 16) +
            'Check gallery</button>' +
            '<button type="button" id="cm-post" class="btn primary" aria-describedby="cm-publish-note">' +
            icon('upload', 16) +
            'Publish preset</button></div></div>',
        );
        const review = $('.cm-review');
        animate($('#cm-large'), { id: 'sample-0', payload }, true);
        dlg.scrollTop = 0;
        const back = $('[data-do="cm-back"]');
        back.onclick = () => {
          stop();
          review.remove();
          editor.hidden = false;
          next.disabled = false;
          $('#dialog-title').textContent = 'Share a ' + kind() + ' preset';
          title.focus({ preventScroll: true });
          dlg.scrollTop = 0;
        };
        reviewUpload(review, payload, back, actor);
      } catch (e) {
        summaryBox.textContent = e.message;
        next.disabled = false;
      }
    };
  }

  // When a delayed page load races a confirmed post, keep the post ahead
  // of that page. The next ordinary refresh reconciles it with Community.
  function addPublished(item) {
    rows = [item, ...rows.filter((r) => r.id !== item.id)];
    if (loading) duringLoad.push(item);
    problem = '';
    refreshed = Date.now();
    if (kind() === item.payload.kind) {
      search = '';
      filter = 'shared';
      sort = 'latest';
      visible = 12;
      render();
      $('main').scrollTop = 0;
    }
    toast('Preset published', item.payload.name + ' · ' + creator(item));
  }
  function refreshHeading() {
    const buttons = $('#heading .buttons');
    if (kind() && buttons) buttons.innerHTML = heading();
  }
  function codeDialog() {
    const source = kind();
    if (!source) return;
    modal(
      'Paste a preset code',
      '<div class="cm-upload cm-code"><p>Preview this ' +
        source +
        ' preset before using it.</p>' +
        '<textarea aria-label="Preset code" id="cm-code-input" spellcheck="false" rows="4" placeholder="AT1.…" maxlength="' +
        PresetCode.maxInput +
        '"></textarea>' +
        '<p id="cm-code-error" role="alert"></p><div class="dlgfoot">' +
        btn('cancel', 'Cancel') +
        btn('cm-code-preview', 'Preview preset', 'right', 'primary') +
        '</div></div>',
    );
    const input = $('#cm-code-input'),
      err = $('#cm-code-error'),
      go = $('[data-do=cm-code-preview]');
    input.focus();
    go.onclick = async () => {
      go.disabled = true;
      err.textContent = '';
      const text = input.value.trim();
      try {
        const raw = await PresetCode.decode(text);
        if (!validPreset(raw)) throw Error();
        const payload = C.parse(raw);
        if (!input.isConnected || !dlg.open || kind() !== source) return;
        if (payload.kind !== source) {
          err.textContent =
            'Open Community in ' +
            (payload.kind === 'lighting' ? 'RGB Settings' : 'My Profiles') +
            ' to preview this code.';
          return;
        }
        preview({ id: 'code-0', code: true, payload, author: 'Preset code', stars: 0 });
      } catch {
        err.textContent = 'This code is invalid or unsupported. Paste the entire preset code.';
      } finally {
        go.disabled = false;
      }
    };
  }
  const reactionKey = 'attackting.community.reactions.1';
  let activeReactions;
  function reactions() {
    const key = actorKey(reactionKey);
    if (activeReactions?.key === key) return activeReactions;
    const state = { key, liked: new Set(), hidden: new Set() };
    try {
      const prefs = JSON.parse(localStorage.getItem(key) || '{}');
      if (Array.isArray(prefs.liked)) state.liked = new Set(prefs.liked.filter(Number.isSafeInteger));
      if (Array.isArray(prefs.hidden)) state.hidden = new Set(prefs.hidden.filter(Number.isSafeInteger));
    } catch {}
    activeReactions = state;
    return state;
  }
  function saveReactions({ key, liked, hidden }) {
    try {
      localStorage.setItem(
        key,
        JSON.stringify({ liked: [...liked].slice(-3000), hidden: [...hidden].slice(-3000) }),
      );
    } catch {}
  }
  async function postTools(item) {
    const target = $('#cm-post-tools');
    if (!target) return;
    const actor = member();
    const name = await CommunityFeed.identity();
    if (!target.isConnected || !dlg.open || detailItem !== item || actor !== member()) return;
    const n = item.number;
    const own = name === creator(item);
    const state = reactions();
    const { liked, hidden } = state;
    const switched = () => {
      if (member() === actor) return false;
      explain('Account changed', 'Open this preset again to continue.');
      return true;
    };
    function draw() {
      target.innerHTML = own
        ? '<small>Your upload' + (actor ? ' · ' + esc(actor) : '') + '</small>' +
          btn('cm-remove', 'Remove post', 'trash')
        : btn(
            'cm-like',
            (liked.has(n) ? 'Liked' : 'Like') + (item.stars ? ' · ' + item.stars : ''),
            '',
            'cm-like',
          ) + btn('cm-report', 'Report');
      if (!own) {
        const like = target.querySelector('[data-do=cm-like]');
        like.setAttribute('aria-pressed', String(liked.has(n)));
        like.onclick = async () => {
          if (switched()) return;
          target.querySelectorAll('button').forEach((el) => (el.disabled = true));
          const remove = liked.has(n);
          try {
            const result = await CommunityFeed.change(remove ? 'unlike' : 'like', n);
            if (remove) liked.delete(n);
            else liked.add(n);
            saveReactions(state);
            for (const r of [item, ...rows, ...saved])
              if (r.id === item.id) r.stars = result.stars ?? r.stars;
            display();
            if (target.isConnected) draw();
          } catch (e) {
            if (target.isConnected && dlg.open) {
              draw();
              const message = document.createElement('small');
              message.textContent = e.message;
              target.append(message);
            }
          }
        };
      }
      const change = target.querySelector(own ? '[data-do=cm-remove]' : '[data-do=cm-report]');
      change.onclick = () => {
        if (switched()) return;
        const verb = own ? 'Remove post' : 'Report preset';
        modal(
          verb + '?',
          '<p>' +
            esc(item.payload.name) +
            '</p><p>' +
            (own
              ? 'This removes the public post. Copies already saved by other people stay on their devices.'
              : 'Report this preset for spam or inappropriate content and hide it from this gallery.') +
            '</p>',
          verb,
          async () => {
            if (switched()) return;
            try {
              await CommunityFeed.change(own ? 'remove' : 'report', n);
              hidden.add(n);
              saveReactions(state);
              if (own) {
                rows = rows.filter((r) => r.id !== item.id);
                duringLoad = duringLoad.filter((r) => r.id !== item.id);
              }
              display();
              toast(own ? 'Post removed' : 'Preset reported', item.payload.name);
            } catch (e) {
              if (dlg.open) toast('Community', e.message);
              else explain('Could not update post', e.message);
            }
          },
          true,
        );
      };
    }
    draw();
  }
  function reviewUpload(review, payload, back, actor) {
    const warning = $('#cm-publish-error'),
      post = $('#cm-post'),
      check = $('#cm-recheck'),
      copy = $('[data-do=cm-code-copy]'),
      output = $('#cm-code-output');
    const here = () => dlg.open && review.isConnected;
    copy.onclick = async () => {
      copy.disabled = true;
      try {
        const code = await PresetCode.encode(payload);
        if (!here()) return;
        try {
          await navigator.clipboard.writeText(code);
          copy.textContent = 'Code copied';
        } catch {
          if (!here()) return;
          output.value = code;
          output.hidden = false;
          output.select();
          copy.textContent = 'Press Ctrl + C';
        }
      } catch {
        warning.textContent = 'Unable to generate a code for these settings.';
      } finally {
        copy.disabled = false;
      }
    };
    check.onclick = () => {
      dlg.close();
      filter = 'shared';
      search = '';
      sort = 'latest';
      visible = 12;
      render();
      $('main').scrollTop = 0;
      if (loading) reloadAfterLoad = true;
      else load();
    };
    post.onclick = async () => {
      if (!here() || publishing || post.disabled) return;
      if (actor !== member()) {
        warning.textContent = 'Account changed. Go back and review who will publish this preset.';
        post.disabled = true;
        return;
      }
      post.disabled = back.disabled = publishing = true;
      warning.textContent = '';
      const label = post.innerHTML;
      post.textContent = 'Publishing…';
      refreshHeading();
      let posted;
      try {
        posted = validatePost(await CommunityFeed.publish(payload));
      } catch (e) {
        const uncertain = e.uncertain || e.status === 409;
        const note = e.uncertain
          ? 'Community may have received this preset. Check the gallery before trying again.'
          : e.message;
        if (!here()) return toast(uncertain ? 'Check the gallery' : 'Upload failed', note);
        post.innerHTML = label;
        post.disabled = back.disabled = false;
        warning.textContent = note;
        post.hidden = !!uncertain;
        check.hidden = !uncertain;
        if (uncertain) check.focus();
        return;
      } finally {
        publishing = false;
        refreshHeading();
      }
      if (here()) dlg.close();
      addPublished(posted);
    };
  }
  function leave() {
    open = '';
    search = '';
    filter = 'all';
    visible = 12;
    stop();
  }
  function beforeRender() {
    if (open && open !== category()) leave();
    else if (!dlg.open) stop();
  }
  action['cm-editor'] = () => {
    if (kind()) {
      leave();
      render();
      $('main').scrollTop = 0;
    }
  };
  action['cm-browse'] = () => {
    if (!category() || kind()) return;
    open = category();
    render();
    $('main').scrollTop = 0;
  };
  action['cm-code-open'] = codeDialog;
  action['cm-share'] = share;
  action['cm-reload'] = () => {
    visible = 12;
    load();
  };
  action['cm-more'] = () => {
    visible += 12;
    if (listed.length <= visible - 12 && more) load(page + 1);
    else display();
  };
  document.addEventListener('click', (e) => {
    const target = e.target.closest('button');
    if (!target || !kind() || busy) return;
    const { cmSave, cmOpen, filterCm } = target.dataset;
    if (filterCm) {
      filter = filterCm;
      visible = 12;
      for (const b of $$('#cm-filter button'))
        b.setAttribute('aria-pressed', b.dataset.filterCm === filter ? 'true' : 'false');
      display();
    }
    const id = cmSave || cmOpen;
    if (!id) return;
    const item = dlg.open && detailItem?.id === id ? detailItem : listed.find((i) => i.id === id);
    if (item) cmSave ? save(item) : preview(item);
  });
  document.addEventListener('input', (e) => {
    if (e.target.id === 'cm-search') {
      search = e.target.value;
      visible = 12;
      display();
    }
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'cm-sort') {
      sort = e.target.value;
      visible = 12;
      display();
    }
  });
  document.addEventListener('pointerover', (e) => {
    const el = e.target.closest('[data-cm-open]');
    if (!el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return;
    animate(
      el.querySelector('canvas'),
      listed.find((it) => it.id === el.dataset.cmOpen),
      false,
    );
  });
  return { kind, leave, beforeRender, tabs, body, mount, heading };
})();
