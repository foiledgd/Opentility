// The panel is rebuilt for ordinary edits as well as navigation. Track the
// selected tabs only. No snapshots, overlays, delayed clicks or render loop.
(() => {
  const panel = $('#panel');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const running = new Set();
  const sections = {
    gamepad: ['.p-tabs', '.p-stick-titles, #pad-assignments'],
    advanced: ['.adv-tabs', '.adv-editor'],
    remap: ['.layer-switch', '.bind-display, #bindings'],
    rgb: ['.light-tabs', '#gradient-studio, .light-block:not(:has(.light-tabs))'],
  };
  const selectedTab = (selector) =>
    [...panel.querySelectorAll(selector + ' > button')].findIndex(
      (btn) => btn.getAttribute('aria-pressed') === 'true',
    );
  const activeItem = (selector) =>
    [...document.querySelectorAll(selector)].findIndex((btn) => btn.classList.contains('active'));
  function stateKey() {
    return {
      view,
      rail: activeItem('#rail .rail-item'),
      menu: activeItem('#sidebar .menu'),
      board: !$('#overview').hidden,
      community: panel.dataset.communityView || '',
      sub: view === 'mouse' ? activeItem('#sidebar [data-mouse-tab]') : sections[view] ? selectedTab(sections[view][0]) : -1,
    };
  }

  function stop() {
    for (const a of running) a.cancel();
    running.clear();
  }
  function play(el, frames, options) {
    const a = el.animate(frames, {
      id: 'attackting-tab',
      easing: 'cubic-bezier(.19,.82,.23,1)',
      ...options,
    });
    running.add(a);
    a.oncancel = a.onfinish = () => running.delete(a);
  }

  // Read the sibling positions from the current layout so a resized or
  // scrolled tab bar never starts from an old screen coordinate.
  function glide(selector, from, to) {
    if (from === to || to < 0 || !('pseudoElement' in KeyframeEffect.prototype)) return;
    const items = document.querySelectorAll(selector);
    const target = items[to];
    if (!target) return;
    const b = target.getBoundingClientRect();
    if (!b.width) return;
    const a = items[from]?.getBoundingClientRect() || b;
    const x = a.left - b.left + (a.width - b.width) / 2;
    const y = a.top - b.top + (a.height - b.height) / 2;
    const scale = from < 0 ? 'scale(.4)' : 'scaleX(' + a.width / b.width + ')';
    play(
      target,
      [
        { transform: 'translate(' + x + 'px,' + y + 'px) ' + scale, opacity: 0.46 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 220, pseudoElement: '::after' },
    );
  }

  function reveal(el, x, y, delay = 0) {
    if (!el || el.hidden) return;
    const start = { opacity: 0.23, offset: 0 };
    if (x || y) start.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
    // The implicit final keyframe preserves the opacity of inactive cards.
    play(el, [start, { offset: 1 }], { duration: 185, delay, fill: 'backwards' });
  }

  let previous;
  function onRender() {
    const old = previous;
    const next = stateKey();
    previous = next;
    if (!prefs.motion || reduce.matches || document.hidden) return stop();
    if (!old) return;
    const main = old.view !== next.view;
    const galleryChanged = old.community !== next.community;
    if (!main && !galleryChanged && old.sub === next.sub) return;
    stop();
    glide('#rail .rail-item', old.rail, next.rail);
    glide('#sidebar .menu', old.menu, next.menu);
    if (!main && !galleryChanged) {
      if (next.view === 'mouse') {
        panel.querySelectorAll(':scope > article, :scope > .mouse-grid').forEach((el, i) => reveal(el, next.sub > old.sub ? 4 : -4, 0, Math.min(i, 3) * 12));
        return;
      }
      const [group, content] = sections[next.view];
      glide(group + ' > button', old.sub, next.sub);
      const dx = next.sub > old.sub ? 10 : -10;
      panel.querySelectorAll(content).forEach((el, i) => reveal(el, dx, 0, i * 12));
      return;
    }

    // Stay within the ten-pixel gutters on narrow windows.
    const railDirection = Math.sign(next.rail - old.rail);
    const galleryDirection = Number(!!next.community) - Number(!!old.community);
    const dx = (railDirection || galleryDirection) * 9;
    const dy = dx ? 0 : next.menu < old.menu ? -10 : 10;
    if (main) {
      reveal($('#heading'), dx / 2, dy / 2);
    } else {
      glide('#community-tabs .cm-tab', old.community ? 1 : 0, next.community ? 1 : 0);
    }
    if (next.board && !old.board) reveal($('#case'), 0, 0);
    const cards = panel.querySelectorAll(':scope > :not(#community-tabs)');
    cards.forEach((card, i) => {
      if (i > 6) return;
      const still = card.classList.contains('pad-stage');
      reveal(card, still ? 0 : dx, still ? 0 : dy, Math.min(i, 4) * 15);
    });
  }
  reduce.addEventListener('change', stop);
  new MutationObserver(onRender).observe(panel, {
    childList: true,
    attributeFilter: ['data-community-view'],
  });
})();
