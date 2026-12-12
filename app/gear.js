// Keep a hold separate from an ordinary click, marquee or brush stroke. A
// lifted gear is a read-only preview until the user releases over a new key.
const keyGear = (() => {
  let armed = null,
    live = null,
    serial = 0;
  const groups = { quick: 'tuning', act: 'act', rapid: 'rapid', dead: 'dead', rgb: 'color' };
  const titles = {
    tuning: 'Key settings',
    act: 'Actuation',
    rapid: 'Rapid Trigger',
    dead: 'Dead zones',
    color: 'Key colour',
  };
  const holdTime = 430;
  const center = (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  const put = (el, x, y) => {
    el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
  };
  const enabled = () => !busy && !dlg.open && !slotChanging && !!groups[view] && !$('#overview').hidden;
  const same = (a) =>
    enabled() &&
    a.page === view &&
    a.profile === active() &&
    a.session === syncSession &&
    a.rev === revision;
  const keyAt = (x, y) => document.elementFromPoint(x, y)?.closest('#board [data-key]');
  const consume = (e) => {
    if (e.cancelable) e.preventDefault();
    e.stopImmediatePropagation();
  };
  const motion = () => prefs.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  function wheel() {
    const base = 'cog' + ++serial;
    const teeth = [];
    for (let i = 0; i < 10; i++) {
      for (const [angle, r] of [
        [-18, 22],
        [-12, 22],
        [-8, 29],
        [8, 29],
        [12, 22],
      ]) {
        const t = ((angle + i * 36) * Math.PI) / 180;
        teeth.push((32 + Math.sin(t) * r).toFixed(2) + ',' + (32 - Math.cos(t) * r).toFixed(2));
      }
    }
    const edge = 'points="' + teeth.join(' ') + '" stroke-linejoin="round"';
    return `<svg aria-hidden="true" viewBox="-8 -8 80 80" class="gear-metal">
      <defs>
        <linearGradient id="${base}" x1=".32" x2=".71" y1="0" y2="1">
          <stop stop-color="#fff8c5"/><stop offset=".27" stop-color="#ffdf74"/>
          <stop offset=".56" stop-color="#f8ac28"/><stop offset=".77" stop-color="#ffd356"/>
          <stop offset="1" stop-color="#fff79a"/>
        </linearGradient>
        <linearGradient id="${base}-rim" x2="0" y2="1">
          <stop stop-color="#0f1116"/><stop offset="1" stop-color="#4f4530"/>
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="35" fill="#221b1399" stroke="#fff3a9a0" stroke-width=".8" stroke-dasharray="2 2 22 4"/>
      <polygon ${edge} fill="#724120" stroke="#6d4016" stroke-width="2.6" transform="translate(0 2)"/>
      <polygon ${edge} fill="url(#${base})" stroke="#fff3a4" stroke-width="1.4"/>
      <circle cx="32" cy="32" r="17.4" fill="none" stroke="#b6631885" stroke-width="1.2"/>
      <circle cx="32" cy="32" r="14.2" fill="url(#${base}-rim)" stroke="#ffe992" stroke-width="1.8"/>
      <path d="m32 22 9 5v10l-9 5-9-5V27Z" fill="url(#${base})"/>
      <circle cx="32" cy="32" r="5.6" fill="#221e18"/>
    </svg>`;
  }
  function description(s, id, group) {
    const row = (a, b) => '<div><span>' + a + '</span><b>' + b + '</b></div>';
    const all = group === 'tuning';
    let rows = '';
    if (all || group === 'act')
      rows += row('Actuation', unit(s.act[id])) + row('Fixed release', unit(s.rel[id]));
    if (all || group === 'rapid') {
      rows += row('Rapid Trigger', rt(s, id) ? '<em>On</em>' : 'Off');
      rows += row('Press / lift', mm(s.press[id]) + ' / ' + unit(s.lift[id]));
    }
    if (all || group === 'dead')
      rows += s.top
        ? row('Top / bottom', mm(s.top[id]) + ' / ' + unit(s.dead[id]))
        : row('Bottom zone', unit(s.dead[id]));
    if (group === 'color') {
      const hex = colorHex(s.colors[id]);
      rows += row('RGB', '<i style="background:' + hex + '"></i>' + hex.toUpperCase());
    }
    return (
      '<header><kbd>' +
      esc(byId[id].name) +
      '</kbd>' +
      titles[group] +
      '<small>ESC</small></header>' +
      rows +
      '<footer role="status"></footer>'
    );
  }
  function disarm() {
    if (!armed) return;
    clearTimeout(armed.timer);
    armed.ring.remove();
    armed = null;
  }
  function arm(id, e, cancelPaint) {
    if (!enabled() || live || armed) return;
    const physical = e.type === 'keydown';
    const p = center(keyDOM[id]);
    if (p.y < 0 || p.y > innerHeight) return;
    closeKeyTip();
    const ring = document.createElement('div');
    ring.className = 'gear-charge';
    ring.innerHTML = '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" pathLength="1"/></svg>';
    put(ring, p.x, p.y);
    document.body.append(ring);
    if (motion())
      ring
        .querySelector('circle')
        .animate([{ strokeDashoffset: '1' }, { strokeDashoffset: '0' }], {
          duration: holdTime,
          fill: 'both',
          easing: 'ease-in',
        });
    armed = {
      id,
      ring,
      code: physical ? e.code : null,
      pointer: physical ? null : e.pointerId,
      x: e.clientX,
      y: e.clientY,
      page: view,
      group: groups[view],
      profile: active(),
      session: syncSession,
      rev: revision,
      cancelPaint,
      timer: setTimeout(lift, holdTime),
    };
  }
  function lift() {
    const a = armed;
    disarm();
    if (!a || !same(a)) return;
    if (a.cancelPaint && !a.cancelPaint()) return;
    if (!a.code && !a.cancelPaint && (brush?.id !== a.id || brush.drag)) return;
    brush = null;
    $('#marquee').hidden = true;
    closeKeyTip();
    const src = keyDOM[a.id],
      origin = center(src),
      box = $('#case').getBoundingClientRect();
    const root = document.createElement('div');
    root.id = 'key-gear';
    root.innerHTML =
      '<svg class="gear-wire"><path/></svg><div class="gear-hub"><div class="gear-spin">' +
      wheel() +
      '</div></div><div class="gear-info">' +
      description(state(), a.id, a.group) +
      '</div>';
    document.body.append(root);
    const card = root.querySelector('.gear-info'),
      hub = root.querySelector('.gear-hub'),
      spin = root.querySelector('.gear-spin');
    const point = {
      x: clamp(origin.x + 14, 38, innerWidth - 38),
      y: origin.y > 108 ? origin.y - 65 : origin.y + 64,
    };
    const g = (live = {
      ...a,
      root,
      src,
      origin,
      hub,
      spin,
      card,
      wire: root.querySelector('.gear-wire path'),
      caption: card.querySelector('footer'),
      target: null,
      dragged: false,
    });

    const left = clamp(origin.x - card.offsetWidth / 2, 10, innerWidth - card.offsetWidth - 10);
    let top = box.bottom + 12;
    if (top + card.offsetHeight > innerHeight - 12 && box.top > card.offsetHeight + 15)
      top = box.top - card.offsetHeight - 12;
    card.style.left = left + 'px';
    card.style.top = clamp(top, 8, innerHeight - card.offsetHeight - 10) + 'px';
    src.dataset.gear = 'source';
    root.classList.toggle('still', !motion());
    document.body.classList.add('gear-open');
    moveHub(g, point.x, point.y);
    g.caption.textContent = 'Drag the gear to another key';
    if (g.pointer === null) park(g);
    else capture(g);
    if (!motion()) return;
    const dx = origin.x - point.x,
      dy = origin.y - point.y;
    g.rise = spin.animate(
      [
        { transform: `translate(${dx}px,${dy}px) scale(.06) rotate(-195deg)`, opacity: 0 },
        {
          transform: `translate(${dx * 0.75}px,${dy * 0.55}px) scale(.55,.95) rotate(-94deg)`,
          opacity: 1,
          offset: 0.33,
        },
        { transform: 'translateY(-7px) scale(1.13,.98) rotate(12deg)', offset: 0.72 },
        { transform: 'scale(1) rotate(0)' },
      ],
      { duration: 455, easing: 'cubic-bezier(.22,.75,.28,1)' },
    );
    card.animate(
      [
        { opacity: 0, transform: 'translateY(-10px) scale(.94)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 230, easing: 'ease-out' },
    );
    for (let n = 0; n < 10; n++) {
      const spark = document.createElement('i');
      root.append(spark);
      spark.className = 'gear-glint';
      const theta = (n * Math.PI) / 5;
      const at = (r, u, progress, scale) =>
        `translate(${origin.x - dx * progress + r * Math.cos(theta + u)}px,${origin.y - dy * progress + r * Math.sin(theta + u)}px) scale(${scale})`;
      spark.animate(
        [
          { transform: at(25, 0, 0, 0.25), opacity: 0 },
          { transform: at(18, 0.8, 0.21, 1.3), opacity: 1 },
          { transform: at(6, 2, 1, 0.12), opacity: 0 },
        ],
        { duration: 370, delay: n * 13, easing: 'ease-out' },
      ).onfinish = () => spark.remove();
    }
  }
  function capture(g) {
    try {
      $('#board').setPointerCapture(g.pointer);
    } catch {}
  }
  function park(g) {
    g.pointer = null;
    g.root.classList.add('parked');
    g.caption.textContent = 'Drag the gear or tap a destination';
  }
  function moveHub(g, x, y) {
    put(g.hub, x, y);
    const a = g.origin,
      dx = x - a.x;
    g.wire.setAttribute(
      'd',
      `M ${a.x} ${a.y} Q ${a.x + dx * 0.51} ${Math.min(y, a.y) - Math.abs(dx) * 0.18} ${x} ${y}`,
    );
  }
  function hover(g, x, y) {
    const target = keyAt(x, y);
    if (g.target === target) return;
    if (g.target && g.target !== g.src) delete g.target.dataset.gear;
    g.target = target;
    g.plan = null;
    if (!target || target === g.src) {
      g.caption.textContent = target ? 'Choose a different key' : 'Release outside to cancel';
      delete g.root.dataset.valid;
      return;
    }
    const id = +target.dataset.key;
    const plan = (g.plan = planKeyCopy(g.id, id, g.group));
    target.dataset.gear = plan.ok ? 'accept' : 'reject';
    g.root.dataset.valid = plan.ok ? 'yes' : 'no';
    g.caption.textContent = plan.ok ? 'Release to copy to ' + byId[id].name : plan.reason;
  }
  function finish(commit = false) {
    disarm();
    const g = live;
    if (!g) return;
    live = null;
    const { target, src, plan, root, hub, spin } = g;
    if (g.pointer !== null && $('#board').hasPointerCapture(g.pointer))
      $('#board').releasePointerCapture(g.pointer);
    document.body.classList.remove('gear-open');
    root.classList.remove('parked');
    root.removeAttribute('id');
    root.classList.add('gear-exit');
    delete src.dataset.gear;
    if (target) delete target.dataset.gear;
    let success = false;
    if (commit && target && target !== src && same(g)) {
      const id = +target.dataset.key;
      if (plan?.ok && plan.apply()) {
        success = true;
        if (g.group !== 'color') {
          selection([id]);
          refreshSelection();
        }
        toast(
          titles[g.group] + ' copied',
          byId[g.id].name + ' → ' + byId[id].name + '  ·  Ctrl + Z to undo',
        );
      } else if (!dlg.open)
        toast('No changes made', plan?.reason || 'The settings changed. Hold the key again.');
    }
    if (!motion()) {
      root.remove();
      return;
    }
    const end = center(success ? target : src),
      pos = center(hub);
    g.rise?.cancel();
    g.card.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-6px)' }], {
      duration: 130,
      fill: 'forwards',
    });
    g.wire.style.opacity = 0;
    const dx = end.x - pos.x,
      dy = end.y - pos.y;
    spin.animate(
      [
        { transform: 'scale(1)' },
        { transform: `translate(${dx}px,${dy}px) rotate(145deg) scale(.04)`, opacity: 0.15 },
      ],
      { duration: 220, easing: 'cubic-bezier(.45,.02,.67,1)', fill: 'both' },
    ).onfinish = () => root.remove();
    if (success) {
      const ring = document.createElement('div');
      ring.className = 'gear-flash';
      put(ring, end.x, end.y);
      document.body.append(ring);
      ring.animate(
        [
          { scale: 0.3, opacity: 1 },
          { scale: 1.5, opacity: 0 },
        ],
        { duration: 420, delay: 120, easing: 'ease-out', fill: 'both' },
      ).onfinish = () => ring.remove();
    }
  }
  const cancel = () => finish(false);
  const on = (name, fn) => window.addEventListener(name, fn, true);
  on('pointerdown', (e) => {
    if (!e.isPrimary) {
      cancel();
      return;
    }
    disarm();
    const k = e.target.closest?.('#board [data-key]');
    if (live) {
      if (e.button === 0 && same(live) && (live.hub.contains(e.target) || k)) {
        consume(e);
        const g = live;
        g.root.classList.remove('parked');
        g.pointer = e.pointerId;
        g.x = e.clientX;
        g.y = e.clientY;
        g.dragged = !!k;
        g.pickedUp = !k;
        capture(g);
        if (k) hover(g, g.x, g.y);
        return;
      }
      cancel();
    }
    if (
      !k ||
      !enabled() ||
      view === 'rgb' ||
      e.button !== 0 ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      e.shiftKey
    )
      return;
    arm(+k.dataset.key, e);
  });
  on('pointermove', (e) => {
    if (armed?.pointer === e.pointerId && Math.hypot(e.clientX - armed.x, e.clientY - armed.y) >= 5)
      disarm();
    const g = live;
    if (!g || g.pointer !== e.pointerId) return;
    consume(e);
    if (!same(g)) return cancel();
    if (!g.dragged && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return;
    g.dragged = true;
    g.rise?.cancel();
    if (g.pickedUp) {
      // A gear picked up by its handle should stay directly under the cursor.
      g.root.classList.add('by-handle');
      moveHub(g, e.clientX, e.clientY);
    } else {
      // On the original long press, leave the destination legend visible.
      moveHub(
        g,
        clamp(e.clientX + 8, 34, innerWidth - 34),
        e.clientY < 88 ? e.clientY + 55 : e.clientY - 55,
      );
    }
    hover(g, e.clientX, e.clientY);
  });
  on('pointerup', (e) => {
    if (armed?.pointer === e.pointerId) disarm();
    const g = live;
    if (!g || g.pointer !== e.pointerId) return;
    consume(e);
    if (!same(g)) return cancel();
    if (!g.dragged && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return park(g);
    hover(g, e.clientX, e.clientY);
    finish(true);
  });
  on('keydown', (e) => {
    if (e.repeat || e.isComposing) return;
    if (live || armed) {
      if (e.key === 'Escape') consume(e);
      cancel();
      return;
    }
    if (
      !enabled() ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      brush ||
      held.size ||
      e.target.closest?.('input,select,textarea,[contenteditable]') ||
      view === 'rgb' ||
      ['Escape', 'Tab', 'CapsLock', 'ContextMenu'].includes(e.code) ||
      (e.target.closest?.('button') && ['Space', 'Enter'].includes(e.code))
    )
      return;
    const k = byCode[e.code];
    if (k) arm(k.i, e);
  });
  on('keyup', (e) => {
    if (armed?.code === e.code) disarm();
  });
  on('contextmenu', (e) => {
    if (live || armed) consume(e);
  });
  on('pointercancel', cancel);
  on('lostpointercapture', (e) => {
    if (live && live.pointer === e.pointerId && e.target === $('#board')) cancel();
  });
  on('resize', cancel);
  on('scroll', cancel);
  window.addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', cancel);
  return {
    arm,
    cancel,
    active: () => !!(live || armed),
    validate: () => {
      if ((live || armed) && !same(live || armed)) cancel();
    },
  };
})();
