/* Advanced Keys.  The profile contains only explicit edits. Selection
   and the visual tester never send keyboard commands. Enabling an action,
   changing an active one, or removing it is one undoable edit. */
function sanitizeAdvanced(raw) {
  const fail = () => {
    throw Error('Invalid advanced key assignment.');
  };
  const allowed = (i) => ids.includes(i) && i !== 59;
  const validMap = (v) => Array.isArray(v) && v.length === 4 && choices.some((c) => eq(takeMap(c), v));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail();
  const result = {};
  for (const [id, item] of Object.entries(raw)) {
    const i = Number(id);
    if (!allowed(i) || String(i) !== id || !item || typeof item !== 'object' || Array.isArray(item))
      fail();
    const { kind, partner, first, second, actions, maps, tap, hold, ms } = item;
    if (kind === 7) {
      if (!allowed(partner) || partner === i || raw[partner]?.kind !== 7 || raw[partner].partner !== i)
        fail();
      result[i] = { kind, partner };
    } else if (kind === 2) {
      if (
        !validNum(first, 10, 320) ||
        !validNum(second, 10, 320) ||
        first >= second ||
        !Array.isArray(actions) ||
        actions.length !== 4 ||
        !actions.some(Boolean) ||
        !actions.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ||
        !Array.isArray(maps) ||
        maps.length !== 4 ||
        !maps.every((m, j) => validMap(m) || (!actions[j] && j > 0 && eq(m, [0, 0, 0, 0])))
      )
        fail();
      result[i] = { kind, first, second, actions: [...actions], maps: clone(maps) };
    } else if (kind === 3) {
      if (
        !validMap(tap) ||
        !validMap(hold) ||
        !Number.isInteger(ms) ||
        ms < 10 ||
        ms > 2550 ||
        ms % 10 !== 0
      )
        fail();
      result[i] = { kind, tap: [...tap], hold: [...hold], ms };
    } else if ([0, 4, 5].includes(kind)) result[i] = { kind };
    else fail();
  }
  return result;
}
function applyAdvanced(s, p) {
  if (!p.advanced) return;
  // Clear old assignments before enabling a new one on either partner.
  const entries = Object.entries(p.advanced);
  for (const phase of [0, 1]) {
    for (const [key, spec] of entries) {
      const i = +key;
      if (Number(spec.kind !== 0) !== phase || (spec.kind === 7 && i > spec.partner)) continue;
      X68Device.setAdvanced(s, i, spec);
      // An explicit remap performed after clearing a DKS/Mod Tap must win
      // over the firmware helper's reset of that key's base mapping.
      if (!spec.kind && p.keys?.[i]?.map) s.map[i] = [...p.keys[i].map];
    }
  }
}
function advKind(s, i) {
  return s.mode[i] & 127;
}
function advPartner(s, i) {
  const j = s.snap?.[i];
  return advKind(s, i) === 7 &&
    j !== i &&
    ids.includes(j) &&
    j !== 59 &&
    advKind(s, j) === 7 &&
    s.snap?.[j] === i
    ? j
    : null;
}
function advSpec(s, i) {
  const kind = advKind(s, i);
  if (kind === 7) {
    const partner = advPartner(s, i);
    return partner === null ? null : { kind, partner };
  }
  if (kind === 2 && s.dks && s.actions && s.layers) {
    return {
      kind,
      first: s.dks[i],
      second: s.act[i],
      actions: [...s.actions[i]],
      maps: [s.map[i], ...s.layers.map((row) => row[i])].map((map, n) =>
        !n || s.actions[i][n] ? [...map] : [0, 0, 0, 0],
      ),
    };
  }
  if (kind === 3 && s.mt && s.layers)
    return { kind, ms: s.mt[i] * 10, hold: [...s.map[i]], tap: [...s.layers[0][i]] };
  if ([0, 4, 5].includes(kind)) return { kind };
  return null;
}
function captureAdvanced(s) {
  const out = {};
  for (const i of ids) {
    if (i === 59 || !advKind(s, i)) continue;
    const spec = advSpec(s, i);
    if (!spec) continue;
    if (spec.kind === 7) {
      out[i] = spec;
      continue;
    }
    try {
      Object.assign(out, sanitizeAdvanced({ [i]: spec }));
    } catch {
      /* Unsupported native mappings stay on the device. */
    }
  }
  return out;
}
function advancedChanges(a, b) {
  const names = {
    0: 'Standard',
    2: 'Dynamic Keystroke',
    3: 'Mod Tap',
    4: 'Toggle',
    5: 'Toggle repeat',
    7: 'Snappy Tappy',
  };
  const rows = [];
  for (const i of ids) {
    if (i === 59) continue;
    const prev = advSpec(a, i),
      next = advSpec(b, i);
    if (eq(prev, next)) continue;
    if (prev?.kind === 7 && prev.partner > i)
      rows.push(`${byId[i].name} + ${byId[prev.partner].name} · Snappy Tappy off`);
    if (next?.kind === 7) {
      if (next.partner > i) rows.push(`${byId[i].name} + ${byId[next.partner].name} · Snappy Tappy on`);
    } else if (next && (next.kind !== 0 || prev?.kind !== 7)) {
      rows.push(`${byId[i].name} · ${names[next.kind]}`);
    }
  }
  return rows;
}
const advNames = {
  7: 'Snappy Tappy',
  2: 'Dynamic Keystroke',
  3: 'Mod Tap',
  4: 'Toggle',
  5: 'Toggle repeat',
};
const advPairs = [
  [9, 21],
  [14, 15],
  [77, 89],
];
const advTool = {
  tab: 7,
  pair: [9, 21],
  editPair: null,
  pick: null,
  key: 82,
  context: '',
  draft: null,
  warning: '',
  splitFor: '',
};
const advTag = (i) => (i == null ? '+' : esc(byId[i].label));
function advAvailable(s, tab) {
  if (tab === 7) return !!s.snap;
  if (tab === 2) return !!(s.dks && s.actions && s.layers);
  if (tab === 3) return !!(s.mt && s.layers);
  return tab === 4;
}
function advKeys(s) {
  const out = [];
  for (const i of ids) {
    const kind = advKind(s, i),
      partner = advPartner(s, i);
    if (i === 59 || !advNames[kind] || (kind === 7 && (partner == null || partner < i))) continue;
    out.push({ kind, i, partner });
  }
  return out;
}
function advActivePairs(s) {
  return advKeys(s).filter(({ kind }) => kind === 7);
}
function advEditingPair(s) {
  const pair = advTool.editPair;
  return pair && advPartner(s, pair[0]) === pair[1] ? pair : null;
}
function advPairIssue(s, pair, previous = null) {
  if (!advAvailable(s, 7)) return 'This keyboard did not report pair settings.';
  if (pair.length !== 2 || pair.some(i => !ids.includes(i))) return 'Choose two keys.';
  if (pair.includes(59)) return 'Fn is reserved by the keyboard.';
  if (pair[0] === pair[1]) return 'Choose two different keys.';
  if (previous && advPartner(s, previous[0]) !== previous[1])
    return 'This pair changed. Select it again before editing.';
  for (const i of pair) {
    const partner = advPartner(s, i);
    if (partner !== null && (!previous || !previous.includes(i)))
      return `${byId[i].name} is already paired with ${byId[partner].name}. Choose another key.`;
    if (advKind(s, i) && !(partner !== null && previous?.includes(i)))
      return `${byId[i].name} already has an advanced action. Remove it first.`;
    if ([10, 9].includes(s.map[i][0]))
      return `${byId[i].name} has a reserved or macro assignment. Choose another key.`;
  }
  return '';
}
function advNewPair() {
  const s = state(), t = advTool;
  t.tab = 7;
  t.editPair = null;
  t.pair = [...(advPairs.find(pair => !advPairIssue(s, pair)) || [null, null])];
  t.pick = t.pair[0] === null ? 0 : null;
  t.warning = '';
  t.draft = null;
  advResetTest();
  advRefresh();
}
function advSelectPair(i) {
  const partner = advPartner(state(), i);
  if (partner === null) return;
  advTool.pair = [i, partner];
  advTool.editPair = [i, partner];
  advSetTab(7, i);
}
function advCommitPair() {
  const t = advTool, s = state(), pair = [...t.pair], previous = t.editPair;
  const problem = advPairIssue(s, pair, previous);
  if (problem) { advWarn(problem); return false; }
  if (advPartner(s, pair[0]) === pair[1]) return true;
  const payload = {};
  if (previous) for (const i of previous) payload[i] = { kind: 0 };
  payload[pair[0]] = { kind: 7, partner: pair[1] };
  payload[pair[1]] = { kind: 7, partner: pair[0] };
  try {
    const clean = sanitizeAdvanced(payload);
    applyAdvanced(clone(s), { advanced: clean });
    t.warning = '';
    t.editPair = pair;
    t.draft = null;
    t.pick = null;
    edit(p => Object.assign((p.advanced ??= {}), clean));
    return true;
  } catch (err) { advWarn(err.message); return false; }
}
function advSetup(s) {
  const t = advTool,
    context = `${current}.${s.firmware}.${s.slot}`;
  if (context !== t.context) {
    const snap = advActivePairs(s)[0];
    t.context = context;
    t.pair = snap ? [snap.i, snap.partner] : [...(advPairs.find(pair => !advPairIssue(s, pair)) || [null, null])];
    t.editPair = snap ? [...t.pair] : null;
    t.pick = null;
    t.draft = null;
    t.warning = '';
    t.splitFor = '';
    advResetTest();
  }
}
function advWorking(s) {
  const t = advTool,
    i = t.key;
  const known = advSpec(s, i);
  if (known && (known.kind === t.tab || (known.kind === 5 && t.tab === 4))) return known;
  if (t.draft) return clone(t.draft);
  const main = choices.some((c) => eq(takeMap(c), s.map[i])) ? [...s.map[i]] : [0, 0, byId[i].hid, 0];
  if (t.tab === 3) return { kind: 3, tap: main, hold: [0, 0, 224, 0], ms: 200 };
  if (t.tab === 2)
    return {
      kind: 2,
      first: 80,
      second: 220,
      actions: [11, 8, 0, 0],
      maps: [main, [0, 0, 225, 0], [0, 0, 0, 0], [0, 0, 0, 0]],
    };
  return { kind: 4 };
}
function advCurrent(s) {
  const t = advTool;
  return t.tab === 7
    ? advPartner(s, t.pair[0]) === t.pair[1] && t.pair[1] != null
    : advKind(s, t.key) === t.tab || (t.tab === 4 && advKind(s, t.key) === 5);
}
function advProblem(s) {
  const t = advTool,
    positions = t.tab === 7 ? t.pair : [t.key];
  if (!advAvailable(s, t.tab))
    return 'This keyboard did not report the settings needed for this action.';
  if (!positions.every((i) => ids.includes(i))) return '';
  if (advCurrent(s)) return '';
  if (t.tab === 7) return advPairIssue(s, positions, t.editPair);
  for (const i of positions) {
    if (advKind(s, i))
      return `${byId[i].name} already has an advanced action. Remove that assignment first.`;
    if ([10, 9].includes(s.map[i][0]))
      return `${byId[i].name} has a reserved or macro assignment. Select a different key.`;
  }
  return '';
}
function advWarn(message) {
  advTool.warning = message;
  const el = $('#adv-warning');
  if (el) el.textContent = message;
}
function advRefresh() {
  const s = state();
  board(s);
  panels(s);
}
function advWrite(i, spec) {
  const s = state(),
    before = advSpec(s, i),
    other = advPartner(s, i);
  const payload = { [i]: spec };
  if (spec.kind === 7) payload[spec.partner] = { kind: 7, partner: i };
  if (spec.kind === 0 && other !== null) payload[other] = { kind: 0 };
  try {
    if (spec.kind === 7) {
      const issue = advPairIssue(s, [i, spec.partner], advPartner(s, i) === spec.partner ? [i, spec.partner] : null);
      if (issue) throw Error(issue);
    }
    const clean = sanitizeAdvanced(payload);
    applyAdvanced(clone(s), { advanced: clean });
    advTool.warning = '';
    advTool.draft = null;
    if (spec.kind === 0 && advTool.editPair?.includes(i)) advTool.editPair = null;
    edit((p) => {
      Object.assign((p.advanced ??= {}), clean);
      // Dynamic and tap-hold keys own the main mapping. Don't allow a stale
      // remap or point to silently override an assignment on profile load.
      if (p.keys[i]) {
        if ([2, 3].includes(spec.kind) || [2, 3].includes(before?.kind)) delete p.keys[i].map;
        if (spec.kind === 2) {
          delete p.keys[i].act;
          delete p.keys[i].rel;
        }
        if (!Object.keys(p.keys[i]).length) delete p.keys[i];
      }
    });
  } catch (err) {
    advWarn(err.message);
  }
}
function advSetTab(tab, i = null) {
  const t = advTool;
  t.tab = tab === 5 ? 4 : tab;
  t.pick = null;
  t.draft = null;
  t.warning = '';
  if (i != null) t.key = i;
  advResetTest();
  advRefresh();
}
function advancedKey(i, event) {
  if (view !== 'advanced' || busy || !ids.includes(i)) return;
  if (i === 59) {
    advWarn('Fn is reserved by the keyboard.');
    return;
  }
  const t = advTool,
    s = state(),
    partner = advPartner(s, i);
  t.warning = '';
  if (t.tab === 7) {
    const index = t.pick;
    if (index !== null) {
      if (i === t.pair[1 - index]) {
        advWarn('Choose two different keys.');
        return;
      }
      t.pair[index] = i;
      t.pick = t.pair[1 - index] == null ? 1 - index : null;
    } else if (partner !== null) { t.pair = [i, partner]; t.editPair = [...t.pair]; }
    else if (advKind(s, i) && advNames[advKind(s, i)]) return advSetTab(advKind(s, i), i);
    else {
      t.pair = [i, null];
      t.editPair = null;
      t.pick = 1;
    }
  } else {
    t.key = i;
    t.draft = null;
  }
  advResetTest();
  advRefresh();
}
function advancedPaint(s) {
  if (view !== 'advanced') return;
  advSetup(s);
  const t = advTool;
  for (const i of ids) {
    const el = keyDOM[i],
      cap = el.firstChild,
      k = advKind(s, i);
    const target = t.tab === 7 ? t.pair.includes(i) : i === t.key;
    el.classList.toggle('chosen', target);
    el.setAttribute('aria-pressed', String(target));
    const pair = advPartner(s, i);
    const caption = pair !== null ? `Pair with ${byId[pair].name}` : advNames[k];
    if (caption) el.dataset.description = byId[i].name + ' · ' + caption;
    if (i === 59) {
      el.dataset.description = 'Fn is reserved';
      el.classList.add('readonly');
    }
    el.setAttribute('aria-label', el.dataset.description || byId[i].name);
    if (target) cap.style.setProperty('--key', k ? '#57432a' : '#393a39');
    else if (k) cap.style.setProperty('--key', k === 7 ? '#353961' : '#244853');
    cap.firstChild.textContent = { 2: 'DKS', 3: 'MT', 4: 'TGL', 5: 'RPT' }[k] || '';
    if (k === 7) cap.firstChild.innerHTML = advSoCd;
  }
}

function advButton(command, label, cls = '', attrs = '') {
  return `<button class="${cls}" type="button" data-adv="${command}" ${attrs}>${label}</button>`;
}
function advSwitch(name, label, on, disabled = false) {
  return advButton(
    name,
    icon(on ? 'check' : 'close', 14) + '<b></b>',
    `toggle ${on ? 'on' : ''}`,
    `role="switch" aria-label="${label}" aria-checked="${on}" ${disabled ? 'disabled' : ''}`,
  );
}
function advEditorHead(s, title) {
  const on = advCurrent(s),
    disabled =
      !on &&
      (!advAvailable(s, advTool.tab) ||
        !!advProblem(s) ||
        (advTool.tab === 7 && advTool.pair.includes(null)));
  const replacing = advTool.tab === 7 && advEditingPair(s) && !on;
  const control = replacing ? advButton('enable', 'Update pair', 'btn primary', disabled ? 'disabled' : '')
    : advSwitch('enable', advNames[advTool.tab], on, disabled);
  return `<h2>${title}<span class="grow"></span>${control}</h2>`;
}
const advSoCd = `<svg viewBox="0 0 32 32" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 6a13 13 0 0118 0M7 26a13 13 0 0018 0M2 16h11M6 12l-4 4 4 4M30 16H19m7-4 4 4-4 4"/></svg>`;
function advPairEditor(s) {
  const t = advTool,
    p = t.pair;
  const chips = [...advPairs, [null, null]]
    .map(([a, b], n) => {
      const chosen =
        n === 3
          ? !advPairs.some((keys) => keys.every((i) => p.includes(i)))
          : p.includes(a) && p.includes(b);
      return advButton(
        'pair-' + n,
        n === 3 ? 'Custom' : `${advTag(a)} + ${advTag(b)}`,
        'btn',
        `aria-pressed="${chosen}"`,
      );
    })
    .join('');
  const slot = (n) =>
    advButton(
      'pick-' + n,
      advTag(p[n]),
      'adv-cap',
      `aria-label="Choose key ${n + 1}" aria-pressed="${t.pick === n}"`,
    );
  return `${advEditorHead(s, 'Selected pair')}
 <p>Last input wins within this pair. Other pairs stay active.</p>
 <div class="adv-behaviour"><i></i>Last Input Priority</div>
 <div class="adv-chips">${chips}</div>
 <div class="adv-pickers">${slot(0)}<span>${advSoCd}</span>${slot(1)}</div>
 <div class="adv-help">${t.pick !== null ? 'Select key ' + (t.pick + 1) + ' on the keyboard above.' : 'Check your game’s rules before enabling SOCD.'}</div>`;
}
function advPairOptions(s) {
  const pair = advTool.pair;
  const valid = !pair.includes(null) && !advProblem(s);
  const both = valid && pair.every((i) => rt(s, i));
  const mixed = valid && !both && pair.some((i) => rt(s, i));
  const split =
    valid && (advTool.splitFor === pair.join('-') || pair.some((i) => s.press[i] !== s.lift[i]));
  return { valid, both, mixed, split };
}
function advPairTuning(s) {
  const { valid, both, mixed, split } = advPairOptions(s),
    [a, b] = advTool.pair;
  function range(k, title) {
    const act = k === 'act',
      min = act ? 10 : step(),
      max = distanceBounds(k).max;
    const v = valid ? s[k][a] : min;
    const value = !valid ? '–' : v !== s[k][b] ? 'Mixed' : unit(v);
    const input = `<input class="range" type="range" min="${min}" max="${max}" step="${step()}" value="${v}" style="--fill:${(100 * (v - min)) / (max - min)}%" data-adv-field="pair-${k}" id="adv-pair-${k}" ${!valid || (!act && !both) ? 'disabled' : ''}>`;
    if (act) {
      const drawing = switchDrawing.replaceAll('id="', 'id="adv-').replaceAll('url(#', 'url(#adv-');
      return `<div class="adv-range adv-point"><label for="adv-pair-${k}">${title}</label>
   <div class="vert">${drawing}${input}<strong>${value}</strong></div></div>`;
    }
    return `<div class="adv-range"><label for="adv-pair-${k}">${title}<strong>${value}</strong></label>${input}</div>`;
  }
  return `<h2>Rapid Trigger<span class="grow"></span>${mixed ? '<small>Mixed</small>' : ''}${advSwitch('rt', 'Pair Rapid Trigger', both, !valid)}</h2>
 <p>${valid ? 'Adjust both keys together, even when SOCD is off.' : 'Choose two available keys to adjust both together.'}</p>
 <div class="adv-split">Split sensitivity<span class="grow"></span>${advSwitch('split', 'Pair split sensitivity', split, !both)}</div>
 ${range('press', split ? 'Press sensitivity' : 'Sensitivity')}
 ${split ? range('lift', 'Release sensitivity') : ''}
 ${range('act', 'Actuation point')}`;
}
function advAdjustPair(field, n) {
  if (DIST.includes(field)) n = editableDistance(field, n);
  const s = state(),
    { valid, both, split } = advPairOptions(s);
  if (!valid || (!['rt', 'act'].includes(field) && !both)) return;
  const pair = advTool.pair,
    signature = pair.join('-');
  if (field === 'split') {
    advTool.splitFor = split ? '' : signature;
    if (!split) return advRefresh();
  }
  edit((p) => {
    for (const i of pair) {
      const row = (p.keys[i] ??= {});
      if (field === 'rt') row.rt = !both;
      if (field === 'split') row.lift = s.press[i];
      if (field === 'act') {
        row.act = n;
        row.rel = Math.max(5, Math.floor(n - Math.min(50, n / 2)));
      }
      if (field === 'press') {
        row.press = n;
        if (!split) row.lift = n;
      }
      if (field === 'lift') row.lift = n;
    }
  });
}
function advTester() {
  const [a, b] = advTool.pair,
    dis = a == null || b == null;
  const button = (n) =>
    advButton(
      'test-' + n,
      advTag(advTool.pair[n]),
      'adv-cap',
      `aria-label="Preview key ${n + 1}" ${dis ? 'disabled' : ''}`,
    );
  const column = (n) => `<div class="adv-column"><i aria-hidden="true"></i>${button(n)}</div>`;
  return `<h2>Pair Preview<span class="grow"></span>${advButton('play', icon('play', 15) + ' Play demo', 'btn', dis ? 'disabled' : '')}</h2>
 <p>${dis ? 'Choose two keys to start the preview.' : 'Hold ' + advTag(a) + ', then tap ' + advTag(b) + '. Grey shows held keys. Yellow shows the predicted output.'}</p>
 <div class="adv-tester">${column(0)}${column(1)}</div>
 <div class="adv-result">Output<output id="adv-output" aria-live="polite" aria-label="Priority output">–</output></div>
 <div class="adv-help" id="adv-read">${dis ? 'Waiting for a pair' : 'No keys pressed'}</div>`;
}
function advPairList(s) {
  const pairs = advActivePairs(s);
  const available = advAvailable(s, 7);
  const canAdd = available && ids.filter(i => i !== 59 && !advKind(s, i) && ![10, 9].includes(s.map[i][0])).length >= 2;
  return `<section class="adv-pair-list" aria-label="Active Snap Tap pairs">
    <div class="adv-pair-heading"><h2>Active pairs <small>${pairs.length} ${pairs.length === 1 ? 'pair' : 'pairs'} ${dev ? 'enabled' : 'in preview'}</small></h2>
      ${advButton('new', 'Add pair', 'btn', canAdd ? '' : 'disabled')}</div>
    <p>${available ? 'Pairs work together. Each key can belong to one pair.' : 'Pair settings are unavailable for this keyboard.'}</p>
    <div class="adv-pair-cards">${pairs.map(({ i, partner }) => {
      const selected = advTool.pair.includes(i) && advTool.pair.includes(partner);
      const label = byId[i].label + ' + ' + byId[partner].label;
      return `<div class="adv-pair-card${selected ? ' selected' : ''}" data-snap-pair="${i}">
        ${advButton('show-' + i, `<span>${advTag(i)} <b>+</b> ${advTag(partner)}</span><small>Last input wins</small>`, 'adv-pair-select', `aria-label="Edit ${esc(label)}" aria-pressed="${selected}"`)}
        <div class="adv-pair-preview"><span>Preview</span><output data-snap-output="${i}" aria-label="${esc(label)} predicted output">–</output></div>
        ${advButton('clear-' + i, icon('close', 15), 'adv-pair-remove', `aria-label="Remove ${esc(label)}" title="Remove ${esc(label)}"`)}</div>`;
    }).join('') || '<div class="adv-pair-empty">No active pairs. Choose two keys below and enable the pair.</div>'}</div>
  </section>`;
}
function advAssignments(s) {
  const assigned = advKeys(s).filter(a => advTool.tab !== 7 || a.kind !== 7);
  if (!assigned.length) return '';
  return `<div class="adv-assign"><strong>Assigned keys</strong><div>${assigned
    .map(({ kind, i, partner }) => {
      const name = partner === null ? advTag(i) : advTag(i) + ' + ' + advTag(partner);
      return `<div class="adv-entry">${advButton('show-' + i, name + '<small>' + advNames[kind] + '</small>')}${advButton('clear-' + i, icon('close', 15), '', `aria-label="Remove ${name}" title="Remove ${name}"`)}</div>`;
    })
    .join('')}</div></div>`;
}
function advMapSelect(label, field, map, allowBlank = false) {
  const index = choices.findIndex((c) => eq(takeMap(c), map));
  return `<select data-adv-field="${field}" aria-label="${label}">${allowBlank ? option(-1, 'None', index) : index < 0 ? '<option value="-1" disabled selected>Custom</option>' : ''}${Object.entries(
    mapGroups,
  )
    .map(
      ([group, arr]) =>
        `<optgroup label="${esc(group)}">${arr.map((c) => option(choices.indexOf(c), c[0], index)).join('')}</optgroup>`,
    )
    .join('')}</select>`;
}
function advSlider(field, title, v, min, max, increment = 1, suffix = 'mm') {
  const value = suffix === 'mm' ? mm(v) : String(v);
  return `<div class="adv-range"><label for="adv-${field}">${title}<strong>${value} ${suffix}</strong></label><input class="range" data-adv-field="${field}" id="adv-${field}" type="range" min="${min}" max="${max}" step="${increment}" value="${v}" style="--fill:${((v - min) * 100) / (max - min || 1)}%"></div>`;
}
function advDks(s, spec) {
  const names = ['Down 1', 'Down 2', 'Up 2', 'Up 1'],
    states = ['–', 'Tap', 'Hold', 'Extend'];
  const buttons = spec.actions
    .map((mask, r) => {
      const menu = advMapSelect('Output ' + (r + 1), 'dks' + r, spec.maps[r], r > 0);
      return (
        menu +
        names
          .map((name, c) => {
            const val = (mask >> (2 * c)) & 3;
            return advButton(
              'event-' + r + '-' + c,
              states[val],
              'adv-event',
              `data-mode="${val}" aria-label="Output ${r + 1}, ${name}, ${states[val]}" ${spec.maps[r].every((n) => n === 0) ? 'disabled' : ''}`,
            );
          })
          .join('')
      );
    })
    .join('');
  return `<div class="adv-editor"><div>${advEditorHead(s, 'DKS · ' + advTag(advTool.key))}
 <p>Assign up to four outputs at two depths. Click an action to cycle through its modes.</p>
 ${advSlider('first', 'First point', spec.first, 10, quantizeDistance(spec.second - step()), step())}
 ${advSlider('second', 'Second point', spec.second, quantizeDistance(spec.first + step()), 320, step())}
 </div><div><div class="adv-grid"><strong>Output</strong>${names.map((n) => `<strong>${n}</strong>`).join('')}${buttons}</div>
 <div class="adv-help">Hold lasts one stage. Extend carries a hold into the next stage. Releasing the key clears all holds.</div></div></div>`;
}
function advSingle(s) {
  const t = advTool,
    spec = advWorking(s),
    mt = t.tab === 3;
  const header = advEditorHead(s, advNames[t.tab] + ' · ' + advTag(t.key));
  const settings = mt
    ? `<div class="adv-selects"><div><label>Tap</label>${advMapSelect('Tap', 'tap', spec.tap)}</div><div><label>Hold</label>${advMapSelect('Hold', 'hold', spec.hold)}</div></div>${advSlider('ms', 'Hold time', spec.ms, 10, 2550, 10, 'ms')}`
    : `<div class="adv-selects">${advButton('mode-4', 'Hold', 'btn', `aria-pressed="${spec.kind === 4}"`)}${advButton('mode-5', 'Repeat', 'btn', `aria-pressed="${spec.kind === 5}"`)}</div>`;
  const tapName = mt ? shortMap(spec.tap) : shortMap(s.map[t.key]),
    holdName = mt ? shortMap(spec.hold) : 'Off';
  return `<div class="adv-editor"><div>${header}
 <p>${mt ? 'Tap for one action or hold past the time below for another.' : 'Tap once to ' + (spec.kind === 4 ? 'hold the key down' : 'repeat the key') + '. Tap again to stop.'}</p>${settings}
 </div><div class="adv-summary"><span class="adv-cap">${advTag(t.key)}</span>
 <div><div><strong>${mt ? 'Tap' : 'First tap'}</strong>${icon('right', 17)}<kbd>${esc(tapName)}</kbd></div>
 <div><strong>${mt ? 'Hold ' + spec.ms + ' ms' : 'Next tap'}</strong>${icon('right', 17)}<kbd>${esc(holdName)}</kbd></div></div></div></div>`;
}
function advancedPanel(s) {
  advSetup(s);
  advResetTest();
  const t = advTool;
  const tabs = [7, 2, 3, 4]
    .map((k) => advButton('tab-' + k, advNames[k], 'adv-tab', `aria-pressed="${k === t.tab}"`))
    .join('');
  const editor =
    t.tab === 7
      ? `<div class="adv-editor adv-snap"><div>${advPairEditor(s)}</div><div>${advPairTuning(s)}</div><div>${advTester()}</div></div>`
      : t.tab === 2
        ? advDks(s, advWorking(s))
        : advSingle(s);
  return `<article class="wide adv-card"><div class="adv-tabs" role="group" aria-label="Advanced actions">${tabs}</div>
 ${t.tab === 7 ? advPairList(s) : ''}${editor}<div id="adv-warning" role="status">${esc(t.warning || advProblem(s))}</div>${advAssignments(s)}</article>` +
    (typeof advancedPresets === 'undefined' ? '' : advancedPresets.card());
}
// The tester predicts last-input priority from normal keyboard events. Demo
// and pointer inputs stay entirely within the app and cannot trigger writes.
const advTest = { inputs: [], timers: [], pointers: new Map() };
function advPreviewWinner(pair) {
  return advTest.inputs.filter(i => pair.includes(i)).at(-1);
}
function advTestShow() {
  if (view !== 'advanced') return;
  for (const { i, partner } of advActivePairs(state())) {
    const output = $('[data-snap-output="' + i + '"]');
    const winner = advPreviewWinner([i, partner]);
    if (output) {
      output.textContent = byId[winner]?.label ?? '–';
      output.classList.toggle('active', winner !== undefined);
    }
  }
  const result = $('#adv-output');
  if (!result) return;
  const pair = advTool.pair,
    held = advTest.inputs.filter((i) => pair.includes(i));
  const winning = advPreviewWinner(pair);
  pair.forEach((i, j) => {
    const button = $('[data-adv="test-' + j + '"]');
    button?.classList.toggle('pressed', held.includes(i));
    button?.classList.toggle('priority', winning === i);
  });
  result.textContent = byId[winning]?.label ?? '–';
  result.classList.toggle('active', winning !== undefined);
  $('.adv-point')?.classList.toggle('pressed', winning !== undefined);
  $('#adv-read').textContent =
    winning === undefined
      ? pair.includes(null)
        ? 'Waiting for a pair'
        : 'No keys pressed'
      : held.length === 2
        ? byId[winning].name + ' takes priority'
        : byId[winning].name + ' is active';
}
function advResetTest() {
  for (const timer of advTest.timers) clearTimeout(timer);
  const play = $('[data-adv="play"]');
  if (play && advTest.timers.length) play.innerHTML = icon('play', 15) + ' Play demo';
  advTest.timers = [];
  advTest.inputs = [];
  advTest.pointers.clear();
  advTestShow();
}
function advSignal(i, down) {
  if (!ids.includes(i)) return;
  if (down && !advTest.inputs.includes(i)) advTest.inputs.push(i);
  if (!down) advTest.inputs = advTest.inputs.filter((k) => k !== i);
  advTestShow();
}
function advancedInput(k, down) {
  const i = typeof k === 'number' ? k : k?.i;
  if (view !== 'advanced' || advTool.tab !== 7) return;
  if (!advTool.pair.includes(i) && !advActivePairs(state()).some(p => p.i === i || p.partner === i)) return;
  if (advTest.timers.length) advResetTest();
  advSignal(i, down);
}
function advPlay() {
  const [a, b] = advTool.pair;
  if (a == null || b == null) return;
  advResetTest();
  const frames = [
    [a, true],
    [b, true],
    [b, false],
    [a, false],
  ];
  const play = $('[data-adv="play"]');
  if (play) play.innerHTML = icon('pause', 15) + ' Stop demo';
  frames.forEach(([i, down], n) =>
    advTest.timers.push(
      setTimeout(() => {
        if (view !== 'advanced' || advTool.tab !== 7) {
          advResetTest();
          return;
        }
        advSignal(i, down);
        if (n === 3) {
          advTest.timers = [];
          if (play) play.innerHTML = icon('play', 15) + ' Play demo';
        }
      }, n * 720),
    ),
  );
}
function advUpdate(spec) {
  const t = advTool,
    s = state();
  t.warning = '';
  if (advCurrent(s)) advWrite(t.key, spec);
  else {
    t.draft = spec;
    advRefresh();
  }
}
function advAction(command) {
  const t = advTool,
    s = state(),
    [cmd, a, b] = command.split('-');
  t.warning = '';
  if (cmd === 'tab') return advSetTab(+a);
  if (cmd === 'rt' || cmd === 'split') return advAdjustPair(cmd);
  if (cmd === 'new') return advNewPair();
  if (cmd === 'clear') return advWrite(+a, { kind: 0 });
  if (cmd === 'show') {
    const partner = advPartner(s, +a);
    if (partner !== null) return advSelectPair(+a);
    return advSetTab(advKind(s, +a), +a);
  }
  if (cmd === 'pair') {
    t.pair = advPairs[a] ? [...advPairs[a]] : [null, null];
    t.editPair = t.pair[0] != null && advPartner(s, t.pair[0]) === t.pair[1] ? [...t.pair] : null;
    t.pick = t.pair[0] === null ? 0 : null;
    advResetTest();
    return advRefresh();
  }
  if (cmd === 'pick') {
    t.pick = t.pick === +a ? null : +a;
    return advRefresh();
  }
  if (cmd === 'play') {
    if (advTest.timers.length) {
      advResetTest();
      advRefresh();
    } else advPlay();
    return;
  }
  if (cmd === 'enable') {
    const id = t.tab === 7 ? t.pair[0] : t.key;
    if (advCurrent(s)) return advWrite(id, { kind: 0 });
    if (advProblem(s) || id == null || (t.tab === 7 && t.pair.includes(null))) return;
    return t.tab === 7 ? advCommitPair() : advWrite(id, advWorking(s));
  }
  if (cmd === 'mode') return advUpdate({ kind: +a });
  if (cmd === 'event') {
    const v = advWorking(s),
      shift = 2 * +b,
      mask = v.actions[a];
    v.actions[a] = (mask & ~(3 << shift)) | ((((mask >> shift) + 1) & 3) << shift);
    if (!v.actions.some(Boolean) && advCurrent(s))
      return advWarn('Keep at least one action or turn off Dynamic Keystroke.');
    return advUpdate(v);
  }
}
document.addEventListener('click', (e) => {
  if (view !== 'advanced' || busy || dlg.open) return;
  const button = e.target.closest('button[data-adv]');
  if (!button || button.disabled) return;
  const cmd = button.dataset.adv;
  if (cmd.startsWith('test-') && e.detail === 0) {
    const i = advTool.pair[+cmd.split('-')[1]];
    advSignal(i, true);
    setTimeout(() => advSignal(i, false), 260);
    return;
  }
  advAction(cmd);
});
document.addEventListener('pointerdown', (e) => {
  if (view !== 'advanced' || busy || dlg.open || e.button !== 0) return;
  const button = e.target.closest('[data-adv^="test-"]');
  if (!button || button.disabled) return;
  if (advTest.timers.length) advResetTest();
  const key = advTool.pair[+button.dataset.adv.split('-')[1]];
  advTest.pointers.set(e.pointerId, key);
  advSignal(key, true);
});
for (const event of ['pointerup', 'pointercancel'])
  document.addEventListener(event, (e) => {
    if (!advTest.pointers.has(e.pointerId)) return;
    advSignal(advTest.pointers.get(e.pointerId), false);
    advTest.pointers.delete(e.pointerId);
  });
window.addEventListener('blur', advResetTest);
document.addEventListener('input', (e) => {
  const el = e.target,
    f = el.dataset.advField;
  if (!f || el.type !== 'range') return;
  const n = +el.value;
  el.style.setProperty('--fill', `${((n - el.min) * 100) / (el.max - el.min || 1)}%`);
  el.closest('.adv-range').querySelector('strong').textContent = f === 'ms' ? n + ' ms' : unit(n);
});
document.addEventListener('change', (e) => {
  const el = e.target,
    f = el.dataset.advField;
  if (!f || view !== 'advanced' || busy) return;
  const n = +el.value;
  if (f.startsWith('pair-')) return advAdjustPair(f.slice(5), n);
  const v = advWorking(state());
  if (['first', 'second', 'ms'].includes(f)) v[f] = f === 'ms' ? n : quantizeDistance(n);
  if (['tap', 'hold'].includes(f) && choices[n]) v[f] = takeMap(choices[n]);
  if (f.startsWith('dks')) {
    const row = +f.slice(3);
    v.maps[row] = choices[n] ? takeMap(choices[n]) : [0, 0, 0, 0];
    if (n === -1) v.actions[row] = 0;
    else if (!v.actions[row]) v.actions[row] = 1 << (row * 2);
  }
  advUpdate(v);
});
