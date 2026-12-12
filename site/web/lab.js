// Input Lab uses the timestamps of two selected keys while this page has
// focus. No HID access, hardware writes, key injection, or persistent log.
const { labPanel, labHeading, mountLab } = (() => {
  const pairs = [
    ['KeyA', 'KeyD'],
    ['KeyW', 'KeyS'],
    ['ArrowLeft', 'ArrowRight'],
    ['ArrowUp', 'Space'],
  ];
  const title = (code) =>
    code === 'Space' ? 'Space' : byCode[code]?.label || code.replace(/^Numpad/, 'Num ');
  const pairName = (keys) => keys.map(title).join(' + ');
  const ms = (x) => (x == null ? '—' : x < 10000 ? Math.round(x) + ' ms' : (x / 1000).toFixed(1) + ' s');
  const arrow = (a, b) => title(a) + ' → ' + title(b);
  const button = (op, label, mark = '', cls = '') =>
    '<button type="button" data-lab="' +
    op +
    '" class="btn ' +
    cls +
    '">' +
    (mark ? icon(mark, 16) : '') +
    esc(label) +
    '</button>';
  let cleanup;
  function labHeading() {
    return button('reset', 'Reset', 'refresh') + button('csv', 'Export CSV', 'download');
  }
  function labPanel() {
    return `<section class="wide" id="lab-work" aria-label="Input Lab">
    <article class="lab-tracks">
      <div class="lab-row"><h2>Key timeline</h2><span class="grow"></span>
      <span id="lab-status"></span>
      <div class="lab-switch" aria-label="Timeline width" role="group">
      <button data-lab-time="2">2 s</button><button data-lab-time="5">5 s</button></div>
      <button id="lab-pause" data-lab="pause" class="btn"></button></div>
      <div id="lab-pairs" class="lab-row" role="group" aria-label="Choose a key pair">${pairs.map((p, i) => '<button data-lab-pair="' + i + '">' + esc(pairName(p)) + '</button>').join('')}</div>
      <div id="lab-plot">
        <div class="lab-axis">${[0, 1].map((i) => '<button data-lab-remap="' + i + '" class="lab-colour-' + i + '"><span></span>' + icon('edit', 12) + '</button>').join('')}<span>Preview</span></div>
        <div class="lab-scroll">
          <svg id="lab-chart" role="img" viewBox="0 0 1000 150" preserveAspectRatio="none" aria-label="Timed bars of key holds and simulated output"></svg>
          <div id="lab-prompt"></div>
          <div id="lab-legend"></div>
        </div>
      </div>
      <div class="lab-row lab-foot">
        <span id="lab-tip" role="status"></span>
        <label>SOCD preview <select aria-label="SOCD preview" id="lab-rule"><option value="last">Last input</option><option value="first">First input</option><option value="neutral">Neutral</option></select></label>
      </div>
    </article>
    <article class="lab-speed">
      <div class="lab-row"><h2>Tap speed</h2><span class="grow"></span><div class="lab-switch" role="group" aria-label="Timed test length">
        ${[5, 10, 30].map((n) => '<button data-lab-length="' + n + '">' + n + ' s</button>').join('')}
      </div></div>
      <div class="lab-gauge">
       <svg viewBox="0 0 210 184" aria-hidden="true">
         <g transform="rotate(135 105 105)" fill="none">
           <circle cx="105" cy="105" r="94" pathLength="100" stroke-width="10" stroke-linecap="round" stroke="#3b4144" stroke-dasharray="75 100" />
           <circle id="lab-progress" cx="105" cy="105" r="94" pathLength="100" stroke-width="10" stroke-linecap="round" stroke="var(--hot)" />
           <circle cx="105" cy="105" r="79" pathLength="100" stroke-width="6" stroke="#798087" stroke-dasharray="0.17 2.33" stroke-dashoffset=".08" />
         </g>
       </svg>
       <strong id="lab-cps"></strong><span id="lab-cps-title"></span><em id="lab-caption"></em>
      </div>
      <div class="lab-stats"><span>Presses <b id="lab-count"></b></span><span>Peak CPS <b id="lab-peak"></b></span></div>
      <button id="lab-run" class="btn primary" data-lab="run"></button>
    </article>
    <article class="lab-events">
      <div class="lab-row"><h2>Recent presses</h2><span class="grow"></span><span class="lab-note">Newest first</span></div>
      <div id="lab-table" role="table" aria-label="Recent key timings">
        <div role="row" class="lab-columns"><span role="columnheader">Key</span><span role="columnheader">Hold</span><span role="columnheader" title="Time from releasing a key until pressing it again">Release gap</span><span role="columnheader" title="Time since the previous press of either key">Interval</span></div>
        <div id="lab-values" role="rowgroup"></div>
      </div>
      <p class="lab-note">Release gap tracks the same key. Interval measures time between any two presses.</p>
    </article>
    <article class="lab-swaps">
      <h2>Direction changes</h2>
      <div class="lab-last"><span id="lab-last"></span><strong id="lab-delay"></strong></div>
      <div id="lab-total"></div><div class="lab-stats"><span id="lab-forward"></span><span id="lab-reverse"></span></div>
      <p class="lab-note">Overlap means both keys were down together. A gap means both were up.</p>
    </article>
    <div class="lab-note lab-fine wide">${icon('info', 16)}<span>Timing uses key events received by this window. SOCD preview simulates a rule locally. Your keyboard and game settings stay unchanged.</span></div>
    </section>`;
  }

  // A press record ends when its key goes up. A change represents a pair
  // of consecutive presses in different lanes. Their shared time ends at
  // the first release, regardless of which key went up first.
  function mountLab() {
    cleanup?.();
    const panel = $('#lab-work');
    if (!panel || view !== 'lab') return;
    const ac = new AbortController();
    const on = (target, event, handler) =>
      target.addEventListener(event, handler, { signal: ac.signal });
    const el = (k) => panel.querySelector('#lab-' + k);
    const set = (e, value) => {
      const text = String(value);
      if (e.textContent !== text) e.textContent = text;
    };
    const caps = [...panel.querySelectorAll('[data-lab-remap]')];
    const chart = el('chart'),
      legend = el('legend'),
      prompt = el('prompt'),
      status = el('status');
    const total = el('total'),
      values = el('values'),
      tip = el('tip'),
      rule = el('rule');
    const progress = el('progress'),
      caption = el('caption'),
      cpsTitle = el('cps-title');
    const cps = el('cps'),
      count = el('count'),
      peak = el('peak'),
      last = el('last'),
      delay = el('delay');
    const run = el('run'),
      pause = el('pause'),
      save = document.querySelector('[data-lab="csv"]');
    let codes = pairs[0].slice(),
      range = 2000,
      seconds = 5,
      remap = -1,
      timer,
      phase,
      message;
    let records, down, started, end, stopped, changed, peakCount, pressCount, directions, freezeAt;
    let lastChange = null,
      activeChange = null;
    const safe = () =>
      view === 'lab' &&
      panel.isConnected &&
      !dlg.open &&
      !busy &&
      !document.hidden &&
      document.hasFocus();
    const remaining = () => phase === 'ready' || phase === 'timed';
    const running = () => phase === 'timed' || phase === 'live';
    function reset(next = 'live', msg = '') {
      phase = next;
      remap = -1;
      records = [];
      down = [null, null];
      changed = null;
      started = end = stopped = freezeAt = null;
      pressCount = peakCount = 0;
      directions = [0, 0];
      lastChange = activeChange = null;
      message = msg;
      redraw();
    }
    function closeOverlap(t, clipped = false) {
      if (activeChange) {
        activeChange.ended = t;
        activeChange.clipped = clipped;
        activeChange = null;
      }
    }
    function freeze(next, msg, t = performance.now()) {
      phase = next;
      stopped = t;
      message = msg;
      closeOverlap(t, true);
      for (const r of down)
        if (r) {
          r.clipped = true;
          r.end = t;
        }
      down = [null, null];
      redraw();
    }
    function interrupt() {
      remap = -1;
      if (remaining()) freeze('interrupted', 'Test stopped when focus changed.');
      else if (phase === 'live' && records.length) freeze('paused', 'Paused when focus changed.');
      else redraw();
    }
    function startTest() {
      if (remaining()) reset();
      else reset('ready');
    }
    function togglePause() {
      if (phase === 'live') freeze('paused', '');
      else if (!remaining()) reset();
    }
    function setPair(keys) {
      if (codes[0] === keys[0] && codes[1] === keys[1] && remap < 0) return;
      codes = keys.slice();
      reset();
    }
    function choose(i) {
      remap = remap === i ? -1 : i;
      message = '';
      if (phase === 'live' && records.length) freeze('paused', '');
      else redraw();
    }
    function endTimed() {
      freeze('result', 'Test complete.', end);
    }
    function press(e) {
      if (
        !safe() ||
        e.isComposing ||
        (e.type === 'keydown' && e.target.closest('input,select,textarea,[contenteditable]'))
      )
        return;
      const code = e.code,
        isDown = e.type === 'keydown';
      if (remap >= 0) {
        if (!isDown || e.repeat) return;
        if (code === 'Escape') {
          e.preventDefault();
          remap = -1;
          message = '';
          redraw();
          return;
        }
        if (
          !/^[A-Za-z][A-Za-z0-9]{0,23}$/.test(code) ||
          /^(Meta|Control|Alt|Tab|Fn|Unidentified|F12|Process)/.test(code) ||
          e.ctrlKey ||
          e.metaKey ||
          e.altKey
        ) {
          message = 'Choose a letter, arrow, number, Shift or Space.';
          redraw();
          return;
        }
        e.preventDefault();
        if (code === codes[1 - remap]) {
          message = 'Choose a different key for each side.';
          redraw();
          return;
        }
        const updated = codes.slice();
        updated[remap] = code;
        setPair(updated);
        return;
      }
      const k = codes.indexOf(code);
      if (k === -1 || (!running() && phase !== 'ready')) return;
      if (
        isDown &&
        (e.altKey ||
          e.ctrlKey ||
          e.metaKey ||
          (e.target.closest('button') && ['Space', 'Enter'].includes(code)))
      )
        return;
      e.preventDefault();
      if (e.repeat || isDown === !!down[k]) return;
      const now = performance.now();
      const t = Math.max(changed || 0, e.timeStamp > 0 && e.timeStamp <= now + 1 ? e.timeStamp : now);
      if (end != null && t >= end) {
        endTimed();
        return;
      }
      if (isDown) {
        if (phase === 'ready') {
          phase = 'timed';
          end = t + seconds * 1000;
        }
        if (started === null) started = t;
        const prev = records.at(-1),
          same = records.findLast((r) => r.i === k);
        let change = null;
        if (prev && prev.i !== k) {
          directions[prev.i]++;
          change = { from: prev.i, at: t, gap: prev.end == null ? null : t - prev.end };
          if (change.gap == null) activeChange = change;
          lastChange = change;
        }
        const r = {
          i: k,
          at: t,
          end: null,
          change,
          gap: same ? t - same.end : null,
          period: prev ? t - prev.at : null,
        };
        records.push(r);
        if (records.length > 2000) records.shift();
        down[k] = r;
        pressCount++;
        peakCount = Math.max(peakCount, rate(t));
      } else {
        down[k].end = t;
        down[k] = null;
        closeOverlap(t);
      }
      changed = t;
      freezeAt = down.some(Boolean) ? null : t + Math.min(375, range * 0.15);
      message = '';
      redraw();
    }
    function rate(t) {
      let n = 0;
      for (let i = records.length - 1; i >= 0 && records[i].at > t - 1000; i--) n++;
      return n;
    }

    // Integrate both event lanes in the current viewport. A clipped press
    // can still be held at the left edge, so retain original down times.
    function plot(t) {
      const right = Math.min(t, freezeAt ?? t),
        left = right - range;
      const track = [[], [], []],
        marks = [],
        seen = new Set();
      const toX = (u) => (1000 * (u - left)) / range;
      function bar(i, lane, a, b) {
        if (b <= left || a > right) return;
        const x = Math.max(0, toX(a)),
          w = Math.min(1000 - x, Math.max(1.9, toX(b) - x)),
          h = i === 2 ? 18 : 27;
        track[i].push(
          '<rect x="' +
            x.toFixed(2) +
            '" y="' +
            (i * 50 + 25 - h / 2) +
            '" width="' +
            w.toFixed(2) +
            '" height="' +
            h +
            '" rx="' +
            Math.min(w / 2, 4) +
            '" class="lab-bar-' +
            lane +
            '"/>',
        );
      }
      function add(r) {
        const until = r.end ?? t;
        if (until <= left) return;
        seen.add(r);
        bar(r.i, r.i, r.at, until);
        if (until > r.at) marks.push([r.at, r.i, true], [until, r.i, false]);
      }
      for (const r of records) add(r);
      for (const r of down) if (r && !seen.has(r)) add(r);
      marks.sort((a, b) => a[0] - b[0] || Number(a[2]) - Number(b[2]));
      let prev = left,
        active = [null, null],
        segment = null;
      for (const [at, i, on] of marks) {
        if (at > prev) {
          let pick = -1;
          if (active[0] != null && active[1] != null) {
            if (rule.value !== 'neutral')
              pick = Number(active[1] > active[0] === (rule.value === 'last'));
          } else if (active[0] != null || active[1] != null) pick = active[0] != null ? 0 : 1;
          if (pick !== (segment?.lane ?? -1)) {
            if (segment) bar(2, segment.lane, segment.start, prev);
            segment = pick < 0 ? null : { lane: pick, start: prev };
          }
        }
        active[i] = on ? at : null;
        prev = at;
      }
      if (segment) bar(2, segment.lane, segment.start, prev);
      chart.innerHTML = track.flat().join('');
    }
    function rows(t) {
      const recent = records.slice(-4).reverse();
      const largest = Math.max(120, ...recent.map((r) => (r.end ?? t) - r.at));
      values.innerHTML = Array.from({ length: 4 }, (_, i) => {
        const r = recent[i];
        if (!r)
          return (
            '<div role="row" class="lab-empty">' +
            ['—', '—', '—', '—'].map((x) => '<span role="cell">' + x + '</span>').join('') +
            '</div>'
          );
        const hold = (r.end ?? t) - r.at;
        return (
          '<div role="row" class="lab-colour-' +
          r.i +
          '"><span role="cell"><b>' +
          esc(title(codes[r.i])) +
          '</b></span><span role="cell"><i style="width:' +
          Math.min(100, (100 * hold) / largest) +
          '%"></i><span>' +
          (r.clipped ? '≥ ' : '') +
          ms(hold) +
          '</span></span><span role="cell">' +
          ms(r.gap) +
          '</span><span role="cell">' +
          ms(r.period) +
          '</span></div>'
        );
      }).join('');
    }
    function update(t, full) {
      const measured = phase === 'timed' || phase === 'result';
      const current = rate(t);
      const score = measured ? (pressCount * 1000) / Math.max(1000, t - started) : current;
      const span = measured
        ? (t - started) / (seconds * 1000)
        : phase === 'ready'
          ? 0
          : current / Math.max(15, peakCount);
      const v = 75 * Math.min(1, Math.max(0, span));
      progress.style.opacity = v > 0 ? '1' : '0';
      progress.setAttribute('stroke-dasharray', v + ' 100');
      set(cps, score.toFixed(1));
      set(cpsTitle, measured ? 'Average CPS' : 'CPS · last second');
      set(
        caption,
        phase === 'timed'
          ? Math.max(0, (end - t) / 1000).toFixed(1) + ' s left'
          : phase === 'ready'
            ? 'Ready'
            : phase === 'result'
              ? seconds + ' s result'
              : phase === 'interrupted'
                ? 'Stopped'
                : '',
      );
      if (full || !freezeAt || t <= freezeAt + 130) plot(t);
      if (full || down.some(Boolean)) rows(t);
      if (lastChange) {
        const a = lastChange,
          interval = a.gap ?? (a.ended ?? t) - a.at;
        set(last, arrow(codes[a.from], codes[1 - a.from]));
        set(delay, (a.clipped ? '≥ ' : '') + ms(interval) + (a.gap == null ? ' overlap' : ' gap'));
      } else {
        set(last, 'Last change');
        set(delay, '—');
      }
    }
    function tick() {
      if (!safe() || !running()) return;
      const t = performance.now();
      if (end != null && t >= end) {
        endTimed();
        return;
      }
      update(t, false);
      if (down.some(Boolean) || phase === 'timed' || t < changed + 1120)
        timer = setTimeout(tick, prefs.motion ? 32 : 100);
    }
    function redraw() {
      clearTimeout(timer);
      for (const [selector, matches] of [
        ['[data-lab-time]', (el) => Number(el.dataset.labTime) * 1000 === range],
        ['[data-lab-length]', (el) => Number(el.dataset.labLength) === seconds],
        ['[data-lab-pair]', (el) => codes.join('/') === pairs[+el.dataset.labPair].join('/')],
      ])
        for (const b of panel.querySelectorAll(selector)) {
          b.setAttribute('aria-pressed', String(matches(b)));
          b.disabled = remaining() && selector !== '[data-lab-time]';
        }
      caps.forEach((b, i) => {
        set(b.querySelector('span'), remap === i ? '…' : title(codes[i]));
        b.disabled = remaining();
        b.title = remap === i ? 'Press Esc to cancel' : 'Change ' + title(codes[i]);
        b.setAttribute('aria-label', b.title);
        b.classList.toggle('lab-on', !!down[i] || remap === i);
      });
      legend.innerHTML = Array.from(
        { length: 5 },
        (_, n) => '<span>' + (n < 4 ? '−' : '') + ((4 - n) * range) / 4000 + ' s</span>',
      ).join('');
      set(
        status,
        {
          paused: 'Paused',
          ready: 'Ready',
          timed: 'Running',
          result: 'Complete',
          interrupted: 'Stopped',
          live: 'Live',
        }[phase],
      );
      status.classList.toggle('lab-active', running());
      pause.disabled = remaining();
      pause.innerHTML =
        phase === 'live' || remaining() ? icon('pause', 14) + 'Pause' : icon('play', 14) + 'New session';
      run.innerHTML = remaining()
        ? icon('close', 16) + 'Cancel test'
        : icon('play', 16) + (phase === 'result' ? 'Retry' : 'Start') + ' ' + seconds + ' s test';
      run.classList.toggle('primary', !remaining());
      if (save) {
        save.disabled = !records.length || remaining();
        save.title =
          pressCount > records.length
            ? 'Export the 2,000 most recent presses'
            : 'Export the recorded presses';
      }
      const hint = 'Press ' + title(codes[0]) + ' or ' + title(codes[1]);
      set(
        prompt,
        remap >= 0
          ? 'Press a new key'
          : phase === 'ready'
            ? hint + ' to start'
            : records.length
              ? ''
              : hint,
      );
      prompt.hidden = !prompt.textContent;
      set(
        tip,
        message ||
          (remap >= 0
            ? 'Esc cancels.'
            : remaining()
              ? 'Both keys count. Repeats are ignored.'
              : pressCount > records.length
                ? 'CSV covers the last 2,000 presses.'
                : 'Click a keycap to change it.'),
      );
      set(count, pressCount);
      set(peak, peakCount);
      const sum = directions[0] + directions[1];
      for (let j = 0; j < 2; j++)
        el(j ? 'reverse' : 'forward').innerHTML =
          '<i class="lab-colour-' +
          j +
          '"></i>' +
          esc(arrow(codes[j], codes[1 - j])) +
          ' <b>' +
          directions[j] +
          '</b>';
      total.style.setProperty('--lab-split', (sum ? (100 * directions[0]) / sum : 50) + '%');
      total.classList.toggle('lab-has-results', !!sum);
      update(stopped ?? performance.now(), true);
      if (running() && records.length && safe()) timer = setTimeout(tick, prefs.motion ? 32 : 100);
    }
    function exportCsv() {
      if (!records.length || remaining()) return;
      const stamp = (t) => (t == null ? '' : t.toFixed(3));
      const lines = [
        [
          'key',
          'press_ms',
          'release_ms',
          'hold_ms',
          'release_gap_ms',
          'interval_ms',
          'direction_gap_ms',
          'direction_overlap_ms',
          'complete',
        ],
      ];
      for (const r of records) {
        const a = r.change,
          complete = r.end != null && !r.clipped;
        lines.push([
          codes[r.i],
          stamp(r.at - started),
          complete ? stamp(r.end - started) : '',
          complete ? stamp(r.end - r.at) : '',
          stamp(r.gap),
          stamp(r.period),
          stamp(a?.gap),
          a?.ended != null && !a.clipped ? stamp(a.ended - a.at) : '',
          complete ? 'yes' : 'no',
        ]);
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(
        new Blob([lines.map((row) => row.join(',')).join('\r\n') + '\r\n'], {
          type: 'text/csv;charset=utf-8',
        }),
      );
      a.download = 'Opentility-Input-Lab.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    on(document, 'click', (e) => {
      if (view !== 'lab' || dlg.open || busy) return;
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      const d = b.dataset;
      if (d.lab === 'csv') exportCsv();
      else if (d.lab === 'reset') reset();
      else if (d.lab === 'pause') togglePause();
      else if (d.lab === 'run') startTest();
      else if (d.labRemap != null) choose(+d.labRemap);
      else if (d.labPair != null) setPair(pairs[+d.labPair]);
      else if (d.labLength != null) {
        seconds = +d.labLength;
        if (phase === 'result') reset();
        else redraw();
      } else if (d.labTime != null) {
        range = +d.labTime * 1000;
        redraw();
      } else return;
      b.blur();
    });
    on(rule, 'change', () => {
      rule.blur();
      redraw();
    });
    on(document, 'keydown', press);
    on(document, 'keyup', press);
    on(window, 'blur', interrupt);
    on(document, 'visibilitychange', () => {
      if (document.hidden) interrupt();
    });
    const watch = new MutationObserver(() => {
      if (!panel.isConnected || view !== 'lab') cleanup();
      else if (dlg.open || busy) interrupt();
    });
    watch.observe($('#panel'), { childList: true });
    watch.observe(dlg, { attributes: true, attributeFilter: ['open'] });
    watch.observe($('#busy'), { attributes: true, attributeFilter: ['hidden'] });
    cleanup = () => {
      clearTimeout(timer);
      ac.abort();
      watch.disconnect();
      cleanup = null;
    };
    reset();
  }
  return { labPanel, labHeading, mountLab };
})();
