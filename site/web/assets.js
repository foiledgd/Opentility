const paths = {
  mouse: '<rect x="5" y="2" width="14" height="20" rx="7"/><path d="M5 10h14M12 2v8m0-5v2"/>',
  community: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M16 5a3.5 3.5 0 0 1 0 6.7m2 3a5 5 0 0 1 4 5"/>',
  bookmark: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z"/>',
  search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  arrow: '<path d="M3 12h17m-6-6 6 6-6 6"/>',
  external: '<path d="M14 4h6v6m0-6L9 15m1-10H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5"/>',
  performance:
    '<path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h3m4 0h11"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
  macros: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m10 9 5 3-5 3z"/>',
  snap: '<path d="M3 8h18l-5-5M21 16H3l5 5"/>',
  advanced: '<path d="M12 2 2 7l10 5 10-5-10-5ZM2 12l10 5 10-5M2 17l10 5 10-5"/>',
  keyboard:
    '<rect x="2" y="5" width="20" height="14" rx="1.5"/><path d="M5.5 9h.2m3.1 0H9m3 0h.2m3.1 0h.2m3 0h.2M5.5 12h.2m3.1 0H9m3 0h.2m3.1 0h.2m3 0h.2M8 15.5h8"/>',
  gear: '<path d="M10 2h4l.7 2.8 2.1 1.1 2.6-.8 2 3.5-2 2v2.8l2 2-2 3.5-2.6-.8-2.1 1.1L14 22h-4l-.7-2.8-2.1-1.1-2.6.8-2-3.5 2-2v-2.8l-2-2 2-3.5 2.6.8 2.1-1.1Z"/><circle cx="12" cy="12" r="3.5"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.5 9a2.6 2.6 0 1 1 3.9 2.3C12.4 12 12 12.3 12 14m0 3v.1"/>',
  quick:
    '<rect x="2" y="3" width="20" height="14" rx="1"/><path d="M6 7h.1M9 7h.1M12 7h.1M15 7h.1M18 7h.1M6 10h.1M9 10h.1M12 10h.1M15 10h.1M18 10h.1M9 13h6M8 21h8m-4-4v4"/>',
  profiles: '<path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 18h6m-3-3v6"/>',
  act: '<path d="M4 2h16M4 22h16M12 6v12M9 9l3-3 3 3m-6 6 3 3 3-3"/>',
  rapid: '<path d="M5 10v7a3.5 3.5 0 1 0 7 0V7a3.5 3.5 0 1 1 7 0v7M2 10l3-4 3 4m8 4 3 4 3-4"/>',
  rgb: '<path d="M2 16h4m12 0h4M4.5 6.5l3 3m9 0 3-3M12 3v4M8 19h8v2H8Z"/>',
  dead: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M4 16h16M7 8h10m-5 0v5m-2-2 2 2 2-2"/>',
  remap:
    '<rect x="2" y="9" width="20" height="13" rx="2"/><path d="M7 9V5h10l-3-3m0 6 3-3M6 13h.1m3 0h.1m3 0h.1m3 0h.1m3 0h.1m-12 3H6m3 0h.1m3 0h.1m3 0h.1m3 0h.1M9 19h6"/>',
  test: '<path d="M1 12h5l3-8 5 16 3-8h6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  collapse: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M9 4v16m7-11-3 3 3 3"/>',
  usb: '<path d="M12 20V4M9 6l3-4 3 4m-3 11-6-4V9m6 5 6-4V7"/><circle cx="6" cy="9" r="1.5"/><circle cx="12" cy="20" r="1.8"/><path d="M16.5 5h3v3h-3Z"/>',
  save: '<rect x="5" y="10" width="14" height="12" rx="2"/><path d="M8 10V6a4 4 0 1 1 8 0v4m-4 5v2"/>',
  undo: '<path d="M9 5 4 10l5 5m-5-5h10a5 5 0 1 1 0 10H7"/>',
  redo: '<path d="m15 5 5 5-5 5m5-5H10a5 5 0 1 0 0 10h7"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  plus: '<path d="M4 12h16M12 4v16"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  upload: '<path d="M12 15V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',
  edit: '<path d="M3 21l5-1L21 7l-4-4L4 16l-1 5ZM14 6l4 4"/>',
  trash: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V3H3v12h2"/>',
  game: '<path d="M8 6h8c3 0 4 3 5 8l1 4c0 3-3 3-5 1l-3-3h-4l-3 3c-2 2-5 2-5-1l1-4c1-5 2-8 5-8Z"/><path d="M6 11h5m-2.5-2.5v5M15 12h.1M18 10h.1"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 11v6m0-10v.1"/>',
  refresh: '<path d="M19 6a9 9 0 1 0 2 9M20 2v6h-6"/>',
  bolt: '<path d="M14 2 4 14h7l-1 8L20 9h-7Z"/>',
  play: '<path d="m7 4 13 8-13 8Z"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="4"/>',
};
const icon = (name, size = 17) =>
  '<svg width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true">' +
  paths[name] +
  '</svg>';
// Cross-section of a magnetic switch. The stem follows the live key sample.
const switchDrawing = `<svg class="switch" viewBox="0 0 112 96" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<defs>
 <linearGradient id="clear"><stop stop-color="#6e736d"/><stop offset=".14" stop-color="#e7e0c1"/><stop offset=".24" stop-color="#aaa78f"/><stop offset=".54" stop-color="#faf4d6"/><stop offset=".8" stop-color="#888776"/><stop offset=".96" stop-color="#eeeace"/></linearGradient>
 <linearGradient id="switch-shell" x1="0" y1="0" x2="0.5" y2="1"><stop stop-color="#fefce6"/><stop offset=".5" stop-color="#bcbfb4"/><stop offset="1" stop-color="#817e73"/></linearGradient>
 <linearGradient id="green"><stop stop-color="#0e745b"/><stop offset=".15" stop-color="#5cceaa"/><stop offset=".35" stop-color="#068769"/><stop offset=".7" stop-color="#019b79"/><stop offset="1" stop-color="#176958"/></linearGradient>
</defs>
<g stroke="#444740" stroke-width=".65" stroke-linejoin="round">
 <path d="M20 58v21l7 2v-7l8 3v4l10 2V70l8 3v16l13 2v-8l6-3v-6l8 1 4 8 8-5V54Z" fill="url(#clear)"/>
 <path d="M16 44 52 34l45 8 8 16-39 17L7 62Z" fill="url(#switch-shell)"/>
 <path d="m7 55 59 13 39-16v8L66 77 7 63Z" fill="url(#clear)"/>
 <path d="M12 54 25 24 56 17l36 8 9 26-34 15Z" fill="#c5c1a4" fill-opacity=".8" stroke="#f6eddb"/>
 <path d="m26 25 41 9 24-9-34-8Z" fill="#edece1" stroke="#fffef8"/>
 <path d="M38 25 54 21l25 5-15 5Z" fill="#31594e"/>
 <g class="stem">
 <path d="M40 26V11l7-2V5l10-2 7 2v4l8 1v16l-10 4Z" fill="url(#green)"/>
 <path d="m40 11 10-2V5l8-2 6 2v4l8 1-7 3-6-1v4l-8 1-1-4Z" fill="#5ce6be" stroke="#90e6c9"/>
 <path d="m51 17 8-1v13l-8-1Z" fill="#069477"/><path d="M49 6v4m12 4v14m8-14v10" stroke="#d1ffe9"/>
 </g>
 <path d="m25 25 42 9v32L12 54Zm42 9 24-9 10 26-34 15Z" fill="#fcf9ea" fill-opacity=".21" stroke="#fff" stroke-width="1.3"/>
 <path d="M29 28 20 55l6 1 7-26m25 3 1 28 5 2V34m22-6 7 24 5-2-7-24m-22 9 3 24 4-2-2-23" fill="url(#clear)" stroke="#fff"/>
 <path d="m36 37 18 4-1 14-22-5Z" fill="#544f41" opacity=".76"/><path d="m36 37-5 13 5-2 2-8 16 3v-2Z" fill="#efefda"/>
 <path d="M12 56v9m5-8v7m23-1v7m46-9v7M24 28l-8 21m60-15 2 18m-39-19 13 3" stroke="#fffef1" stroke-width="1.5"/>
</g></svg>`;
