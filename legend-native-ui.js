import { SOURCES, SLOTS, PAD_KEYS, KEY_KEYS, LIMIT_STEPS, nativeCapabilities, onWireStep } from './legend-native-protocol.js';
import { rearShapes } from './legend-rear.js';
import { LEGEND_DRIVER_VERSION, legendBridgeFamily } from './u2-codec.js';
import { guardWrite } from './safety.js';

const image = new URL('./legend-zdu.svg', import.meta.url).href;
const positions = [
  [383,288,19,313], [419,324,19,532], [383,362,19,459], [349,324,19,386],
  [629,273,911,394], [669,237,911,239], [585,233,911,316], [627,195,911,160],
  [164,112,141,-26], [768,112,790,-26], [409,214,319,-26], [525,214,613,-26],
  [302,217,19,157], [552,312,911,473], [115,69,26,-26], [816,69,904,-26]
];
const slotPositions = [
  [297,590,182,675], [639,590,750,675], [398,549,367,675], [538,549,565,675],
  [209,78,211,43], [723,78,721,43]
];
export const testLayout = {
  image,
  positions: [...[5,6,7,8,9,10,15,16,11,12,13,14,1,3,4,2].map(id => positions[id-1]), [467,181]]
    .map(([x,y]) => ({ x: x / 931.67 * 100, y: y / 644.51 * 100 }))
};
const keyboard = [
  [41,58,59,60,61,62,63,64,65,66,67,68,69],
  [53,30,31,32,33,34,35,36,37,38,39,45,46,42],
  [43,20,26,8,21,23,28,24,12,18,19,47,48,49],
  [57,4,22,7,9,10,11,13,14,15,51,52,40],
  [225,29,27,6,25,5,17,16,54,55,56,229],
  [224,227,226,44,230,231,101,228]
];
const navigationKeys = [[70,71,72],[73,74,75],[76,77,78],[82],[80,81,79]];
const numberKeys = [[83,84,85,86],[95,96,97,87],[92,93,94],[89,90,91,88],[98,99]];
const keyCodes = new Map([
  ...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', (letter, i) => ['Key' + letter, i + 4]),
  ...Array.from({length: 10}, (_, i) => ['Digit' + ((i + 1) % 10), i + 30]),
  ...Array.from({length: 12}, (_, i) => ['F' + (i + 1), 58 + i]),
  ...Array.from({length: 10}, (_, i) => ['Numpad' + ((i + 1) % 10), i + 89]),
  ...Object.entries({
    Enter:40, Escape:41, Backspace:42, Tab:43, Space:44, Minus:45, Equal:46, BracketLeft:47, BracketRight:48,
    Backslash:49, Semicolon:51, Quote:52, Backquote:53, Comma:54, Period:55, Slash:56, CapsLock:57,
    PrintScreen:70, ScrollLock:71, Pause:72, Insert:73, Home:74, PageUp:75, Delete:76, End:77, PageDown:78,
    ArrowRight:79, ArrowLeft:80, ArrowDown:81, ArrowUp:82, NumLock:83, NumpadDivide:84, NumpadMultiply:85,
    NumpadSubtract:86, NumpadAdd:87, NumpadEnter:88, NumpadDecimal:99, ContextMenu:101,
    ControlLeft:224, ShiftLeft:225, AltLeft:226, MetaLeft:227, ControlRight:228, ShiftRight:229, AltRight:230, MetaRight:231
  })
]);
const padCodes = [15,16,17,18,19,20,9,10,21,22,23,24,11,13,14,12];
const stickDirections = [[0,-1],[0,1],[1,-1],[1,1],[2,-1],[2,1],[3,-1],[3,1]];
const ms = (value, lo = 0, hi = 30000) => Math.round(Math.min(hi, Math.max(lo, +value || 0)) / 2) * 2;
const showKey = (type, value) => (type === 0 ? PAD_KEYS : KEY_KEYS)[value] ?? (value ? '0x' + value.toString(16).toUpperCase() : 'None');
const target = binding => {
  if (!binding) return 'Unread';
  if (binding.type === 3) return 'Macro';
  return [binding.firstKey, binding.secondKey].filter(Boolean).map(code => showKey(binding.type - 1, code)).join(' + ') || 'None';
};
const stepLabel = row => !row ? 'Unread' : row.multi ? 'Macro' : showKey(row.first.keyType, row.first.keyCode);
const location = (x,y) => `left:${(x+115)/1162*100}%;top:${(y+62)/765*100}%`;
const controllerPoints = [
  ...SOURCES.map((item,i) => ({...item, xy:positions[i], kind:'ordinary'})),
  ...SLOTS.map((item,i) => ({...item, xy:slotPositions[i], kind:'slot'}))
];
// Route the four directions and face buttons to separate edges of each cluster.
const connectors = [
  'L350 279 L252 313', 'L447 348 L447 419 L320 532', 'L383 392 L299 459', 'L320 324 L246 386',
  'L661 322 L731 394', 'L737 239', 'L602 250 L649 258 L745 316', 'L718 160',
  null, null, null, null, 'L227 157', 'L597 366 L698 473'
];
function lead(kind,id,x,y,a,b) {
  const route = kind === 'ordinary' && connectors[id-1];
  return `M${x} ${y} ${route || `L${a} ${Math.round((y+b)/2)}`} L${a} ${b}`;
}
const rearSlots = { 2:0, 3:1, 10:4, 11:5 };
const escapeHTML = value => String(value).replace(/[&<>"']/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const template = `
<div class="lno-head">
  <div><h2>Button Mapping</h2><p data-el="deviceTitle">Ultimate Legend · Factory Config</p></div>
  <div class="lno-tools"><label>Profile <select data-el="profile" aria-label="Factory profile slot">
    <option value="0">Profile 1</option><option value="1">Profile 2</option><option value="2">Profile 3</option><option value="3">Profile 4</option>
  </select></label><button type="button" data-act="refresh">Reload</button></div>
</div>
<p class="lno-note" data-el="profileNote"></p><p class="lno-note lno-error" role="status" data-el="u2Warning" hidden>
  Legacy U2 mapping detected, which may cause double-remapping. Writes are paused — power-cycle, reconnect, and reload.
</p><p class="lno-status" role="status" data-el="status"></p>
<div class="lno-output" data-el="live" hidden>Controller Output <strong data-el="liveKeys">Waiting for input</strong></div>
<div class="lno-board">
  <img src="${image}" alt="Ultimate Legend controller button layout" draggable="false">
  <svg aria-hidden="true" viewBox="-115 -62 1162 765">${Object.entries(rearShapes).map(([index, paths]) =>
    `<g data-trace="slot-${rearSlots[index]}">${paths.map(path => `<path class="lno-rear" d="${path}"></path>`).join('')}</g>`).join('')}
    ${controllerPoints.map(({kind,id,xy:[x,y,a,b]}) =>
    `<g data-trace="${kind}-${id}"><path d="${lead(kind,id,x,y,a,b)}"></path><circle cx="${x}" cy="${y}" r="4"></circle></g>`).join('')}</svg>
  ${controllerPoints.map(({kind,label,id,xy:[x,y,a,b]}) =>
    `<button type="button" data-act="${kind}" data-id="${id}" class="lno-tag" style="${location(a,b)}"><b>${label}</b><span data-badge="${kind}-${id}">Unread</span></button>
    <button type="button" data-act="${kind}" data-id="${id}" class="lno-hit" style="${location(x,y)}" tabindex="-1" aria-label="${label}"></button>`).join('')}
</div>
<div class="lno-portable">
  <h3>Standard Buttons</h3><div class="lno-grid">${SOURCES.map(({id,label}) =>
    `<button type="button" data-act="ordinary" data-id="${id}"><b>${label}</b><span data-badge="ordinary-${id}">Unread</span></button>`).join('')}</div>
  <h3>Extra Buttons (Rear &amp; Bumpers)</h3><div class="lno-grid">${SLOTS.map(({id,label}) =>
    `<button type="button" data-act="slot" data-id="${id}"><b>${label}</b><span data-badge="slot-${id}">Unread</span></button>`).join('')}</div>
</div>
<dialog class="lno-dialog lno-menu" data-el="menu" aria-labelledby="lno-menu-title">
  <div class="lno-dialog-head"><h3 id="lno-menu-title" data-el="menuTitle"></h3><button type="button" data-act="closeMenu" aria-label="Close">×</button></div>
  <div class="lno-menu-actions"><button type="button" data-act="simple">Button Mapping</button><button type="button" data-act="macro">Macro Settings</button></div>
</dialog>
<dialog class="lno-dialog lno-picker" data-el="picker" aria-labelledby="lno-picker-title">
  <div class="lno-dialog-head"><h3 id="lno-picker-title" data-el="pickerTitle"></h3><button type="button" data-act="closePicker" aria-label="Close">×</button></div>
  <div class="lno-choice-tabs" aria-label="Output Type">
    <button type="button" data-act="targetTab" data-id="0">Gamepad</button>
    <button type="button" data-act="targetTab" data-id="1" aria-describedby="lno-keyboard-status">Keyboard</button>
    <button type="button" data-act="defaultKey">Reset to Default</button>
  </div>
  <p id="lno-keyboard-status" data-el="keyboardStatus" class="lno-note"></p>
  <div data-el="targetLayout" class="lno-target-layout"></div>
  <div data-el="sectionTurbo" class="lno-options lno-turbo" hidden>
    <div class="lno-choice" role="group" aria-label="Turbo Mode" data-el="turboMode">
      <span>Turbo Mode</span>
      <button type="button" data-act="turbo" data-id="0">Off</button>
      <button type="button" data-act="turbo" data-id="1">Semi-Auto</button>
      <button type="button" data-act="turbo" data-id="2">Full-Auto</button>
    </div>
    <div class="lno-choice lno-rate" role="group" aria-label="Turbo Speed">
      <span>Turbo Speed</span>
      <input type="range" min="1" max="30" step="1" data-el="turboRate" aria-label="Turbo speed slider">
      <button type="button" data-act="rate" data-id="-1" aria-label="Decrease turbo speed">−</button>
      <input type="number" min="1" max="30" step="1" data-el="turboNumber" aria-label="Presses per second">
      <button type="button" data-act="rate" data-id="1" aria-label="Increase turbo speed">＋</button>
      <span>/sec</span>
    </div>
  </div>
  <div data-el="sectionDirect" class="lno-options" hidden>
    <label>Trigger <select data-el="directTrigger"><option value="1">Hold</option><option value="0">Tap / Toggle</option></select></label>
    <label><input type="checkbox" data-el="directLoop"> Loop (single step acts as Turbo)</label>
  </div>
  <p data-el="selection" class="lno-note"></p><p data-el="pickerNote" class="lno-note" aria-live="polite"></p>
  <div class="lno-foot"><button type="button" data-act="closePicker">Cancel</button><button type="button" class="lno-primary" data-act="savePicker">Save</button></div>
</dialog>
<dialog class="lno-dialog lno-macro" data-el="macro" aria-labelledby="lno-macro-title">
  <div class="lno-dialog-head"><h3 id="lno-macro-title" data-el="macroTitle">Macro Settings</h3><button type="button" data-act="closeMacro" aria-label="Close">×</button></div>
  <div class="lno-macro-tools">
    <button type="button" data-act="record">Record</button><button type="button" data-act="stopRecord" hidden>Stop Recording</button>
    <button type="button" data-act="add">Add Step</button><button type="button" data-act="clear">Clear All</button>
    <span data-el="count"></span>
  </div>
  <div class="lno-steps" data-el="steps"></div>
  <div class="lno-options">
    <label>Trigger <select data-el="macroTrigger"><option value="1">Hold</option><option value="0">Tap / Toggle</option></select></label>
    <label><input type="checkbox" data-el="macroLoop"> Loop</label>
  </div>
  <p class="lno-note" data-el="macroNote" aria-live="polite">Record gamepad and keyboard inputs, or add and adjust steps manually.</p>
  <div class="lno-foot"><button type="button" data-act="closeMacro">Cancel</button><button type="button" class="lno-primary" data-act="saveMacro">Save</button></div>
</dialog>`;

export function mountLegendNativeMapping(root, execute) {
  root.classList.add('legend-native');
  root.innerHTML = template;
  const el = name => root.querySelector(`[data-el="${name}"]`);
  const controls = act => [...root.querySelectorAll(`[data-act="${act}"]`)];
  const changed = (act, disabled, hidden) => controls(act).forEach(node => {
    node.disabled = disabled;
    if (hidden !== undefined) node.hidden = hidden;
  });
  const menu = el('menu'), picker = el('picker'), macro = el('macro');
  let session, snapshot, visible, hostLock, running = false, loadScheduled = false;
  let selectedSlot, choice, draft, recording, previousCycle, lastTrace;
  const capabilities = () => nativeCapabilities(!!session?.numbered, !!session?.keyboardBridge, !!session?.fullBridge, session?.bridgeTag);
  const bridgeName = () => {
    const firmware = session?.link?.galaxyVersion;
    if (firmware === LEGEND_DRIVER_VERSION) return 'Galaxy Firmware ' + firmware;
    return 'Galaxy Firmware' + (firmware ? ' ' + firmware : '') + (session?.bridgeTag ? ' · ' + session.bridgeTag : '');
  };
  const mappedTriggers = () => legendBridgeFamily(session?.bridgeTag) === 'LC7';
  const triggerChoice = () => mappedTriggers() && choice?.kind === 'ordinary' &&
    (choice.id === 15 || choice.id === 16);
  const ownTrigger = () => SOURCES.find(key => key.id === choice.id).output;
  const ready = () => !!session?.raw.opened && !hostLock && !running;
  const hasProfile = () => snapshot?.profile !== undefined;
  const status = (text, error = false) => {
    el('status').textContent = text;
    el('status').classList.toggle('lno-error', error);
  };
  function refresh() {
    const disabled = !ready();
    const blocked = snapshot?.u2Overrides !== false;
    const profile = el('profile');
    profile.disabled = disabled || blocked || !hasProfile() || !capabilities().switchProfile;
    profile.title = session && !capabilities().switchProfile ? 'Switch profiles on the controller, then click Reload.' : '';
    if (hasProfile()) profile.value = String(snapshot.profile);
    else profile.selectedIndex = -1;
    changed('refresh', disabled);
    changed('ordinary', disabled || !hasProfile());
    changed('slot', disabled || !hasProfile());
    changed('simple', disabled);
    changed('macro', disabled);
    controls('macro')[0].textContent = capabilities().multiStep ? 'Macro Settings' : 'View Factory Macro';
    changed('savePicker', disabled || blocked || !choice || choice.needsPick);
    changed('saveMacro', disabled || blocked || !!recording || !!draft?.readOnly, !!draft?.readOnly);
    el('u2Warning').hidden = snapshot?.u2Overrides !== true;
    for (const badge of root.querySelectorAll('[data-badge]')) {
      const [kind,id] = badge.dataset.badge.split('-');
      const regular = kind === 'ordinary', input = (regular ? SOURCES : SLOTS).find(x => x.id === +id);
      const row = regular ? snapshot?.ordinary[id] : snapshot?.extended[id];
      const error = snapshot?.errors[(regular ? 'key' : 'slot')+id];
      const keyboard = regular ? row?.type === 2 : !row?.multi && row?.first.keyType === 1;
      const label = error ? 'Read failed' : regular ? target(row) : stepLabel(row);
      const custom = regular ? row && (row.type !== 1 || row.firstKey !== input.output || row.secondKey) :
        row && (row.multi || row.first.keyType || row.first.keyCode !== [9,10,,,23,24,19,20][id]);
      badge.dataset.custom = String(!!custom);
      badge.textContent = (keyboard ? '⌨ ' : '') + label;
      badge.parentElement.title = input.label + ' → ' + (keyboard ? 'Keyboard ' : '') + label;
    }
  }
  async function run(message, job, applied = false) {
    if (!ready()) return null;
    if (applied && !guardWrite()) return null;
    const captured = session, previous = el('status').textContent;
    running = captured;
    const modal = [picker, macro].find(dialog => dialog.open);
    const submit = modal?.querySelector('.lno-primary');
    if (submit && applied) {
      modal.inert = true;
      modal.setAttribute('aria-busy','true');
      submit.textContent = 'Verifying…';
    }
    status(message);
    refresh();
    try {
      const result = await execute(captured, job);
      if (captured !== session || !session?.raw.opened) return null;
      status(applied ? 'Saved and verified by readback. Re-plug to double-check persisted settings.' : previous);
      return result ?? true;
    } catch (error) {
      if (captured === session) {
        const text = error?.message || 'Could not read controller configuration.';
        status(text, true);
        for (const [dialog, note] of [[picker,'pickerNote'],[macro,'macroNote']])
          if (dialog.open) el(note).textContent = text;
        if (applied && !error?.readOnlyBlocked) {
          // A failed readback may follow a successful write. Do not continue from an older draft.
          snapshot = null;
          if (picker.open) picker.close();
          if (macro.open) macro.close();
        }
      }
      return null;
    } finally {
      if (running === captured) {
        if (submit && applied) {
          modal.inert = false;
          modal.removeAttribute('aria-busy');
          submit.textContent = 'Save';
        }
        running = false;
        refresh();
      }
    }
  }
  function displayProfile(next) {
    if (!next) return;
    snapshot = next;
    const count = Object.keys(next.errors).length;
    status(next.u2Overrides === null ? 'Could not verify legacy mappings on controller; writes paused. Please reload.' :
      count ? `Loaded factory profile ${next.profile + 1} (${count} button(s) failed to read — retry individually).` :
      `Loaded factory profile ${next.profile + 1}.`, !!count || next.u2Overrides === null);
    refresh();
  }
  async function reload() {
    displayProfile(await run('Reading button mappings for current profile…', port => port.overview()));
  }
  function scheduleRead() {
    if (loadScheduled) return;
    loadScheduled = true;
    queueMicrotask(() => {
      loadScheduled = false;
      if (visible && ready() && !hasProfile()) void reload();
    });
  }
  const dots = (code, text) => `<button type="button" data-act="target" data-id="${code}" aria-pressed="${choice.codes.includes(code)}" title="${escapeHTML(text)}">${escapeHTML(text)}</button>`;
  function targetLayout() {
    if (!choice) return;
    const keyboardAvailable = capabilities().keyboard;
    for (const b of controls('targetTab')) {
      b.setAttribute('aria-pressed', String(+b.dataset.id === choice.type));
      b.disabled = +b.dataset.id === 1 && !keyboardAvailable;
    }
    el('keyboardStatus').textContent = keyboardAvailable ? '' :
      bridgeName() + ' does not support general keyboard mapping. Use Galaxy Firmware ' + LEGEND_DRIVER_VERSION + ' or keyboard-capable factory firmware.';
    const row = ids => `<div class="lno-key-row">${ids.map(code => dots(code, showKey(choice.type, code))).join('')}</div>`;
    const layout = el('targetLayout');
    layout.classList.toggle('lno-keyboard', choice.type === 1);
    if (choice.type === 1) {
      layout.innerHTML = `<div>${keyboard.map(row).join('')}</div>
        <div class="lno-numpads"><div>${navigationKeys.map(row).join('')}</div><div>${numberKeys.map(row).join('')}</div></div>`;
    } else {
      const groups = [[0,9,10,19,20],[11,12,13,14],[17,18,15,16],[21,22,23,24],[1,2,3,4,5,6,7,8],[40,41]];
      layout.innerHTML = groups.map(group => row(group.filter(code =>
        (code !== 0 || choice.kind !== 'step') && (code <= 24 || capabilities().specialTargets)))).join('');
    }
    el('selection').textContent = 'Selected: ' + (choice.codes.filter(Boolean).map(code => showKey(choice.type, code)).join(' + ') || 'None') +
      (choice.max === 2 ? '  Click again to remove. Select up to two same-type targets; a third replaces the oldest.' : '');
    if (triggerChoice()) {
      const other = snapshot?.ordinary[choice.id === 15 ? 16 : 15];
      if (choice.type === 0 && choice.codes.length === 2 && choice.codes.includes(ownTrigger()))
        el('selection').textContent += '  This combo includes the native trigger — click it to remove analog trigger output.';
      if (choice.type === 0 && choice.codes.includes(choice.id === 15 ? 10 : 9))
        el('selection').textContent += '  Mapping to the opposite trigger outputs full travel on press (analog travel is not swapped linearly).';
      if (choice.type === 1 && other?.type === 2 &&
          choice.codes.some(code => code && (code === other.firstKey || code === other.secondKey)))
        el('selection').textContent += '  Both triggers share a keyboard key — releasing one while holding both may release that key early.';
    }
    refresh();
  }
  function syncTurbo(value, commit = true) {
    if (!choice?.turbo) return;
    const state = choice.turbo;
    if (Number.isFinite(value)) state.rate = Math.min(30, Math.max(1, Math.round(value)));
    const locked = !capabilities().turboWrite || running;
    for (const b of controls('turbo')) {
      b.setAttribute('aria-pressed',String(+b.dataset.id === state.mode));
      b.disabled = locked;
    }
    const off = locked || !state.mode;
    el('turboRate').value = state.rate;
    el('turboRate').disabled = el('turboNumber').disabled = off;
    if (commit) el('turboNumber').value = state.rate;
    for (const b of controls('rate'))
      b.disabled = off || state.rate + +b.dataset.id < 1 || state.rate + +b.dataset.id > 30;
  }
  function openPicker(d) {
    choice = d;
    el('pickerTitle').textContent = d.title;
    el('pickerNote').textContent = d.kind === 'simple' && d.before.steps.length > 1
      ? 'This slot currently holds a multi-step macro. Saving a target replaces the entire macro.' : '';
    const turbo = d.kind === 'ordinary' ? d.before.turbo : null;
    const knownTurbo = turbo && [0,1,2].includes(turbo.mode) && turbo.rate >= 1 && turbo.rate <= 30;
    el('sectionTurbo').hidden = !knownTurbo;
    if (knownTurbo) {
      choice.turbo = {...turbo};
      syncTurbo(turbo.rate);
    } else if (d.kind === 'ordinary' && capabilities().turboWrite)
      el('pickerNote').textContent = 'No valid turbo setting was read. Saving will only update button mapping; turbo stays unchanged.';
    el('sectionDirect').hidden = d.kind !== 'simple';
    if (d.kind === 'simple') {
      el('directTrigger').value = d.before.mode.triggerMode;
      el('directLoop').checked = d.before.mode.loopMode === 1;
    }
    changed('defaultKey', false, d.kind !== 'ordinary');
    if (!capabilities().keyboard && choice.type === 1) {
      el('pickerNote').textContent = 'Current value is Keyboard · ' + choice.codes.filter(Boolean).map(code => showKey(1,code)).join(' + ') +
        '. This firmware can inspect it; pick a gamepad target to replace it.';
      choice.type = 0; choice.codes = []; choice.needsPick = true;
    }
    if (session?.numbered && d.kind === 'ordinary' && (d.id === 15 || d.id === 16)) {
      const tip = mappedTriggers()
        ? 'Remapping from default replaces the native trigger with your first target. Click "Reset to Default" to restore analog travel.' +
          (knownTurbo ? ' Resetting also turns off turbo on this trigger.' : '') + ' Use XInput mode for keyboard outputs.'
        : 'LT/RT remapping requires Galaxy Firmware ' + LEGEND_DRIVER_VERSION + '. On older firmware, games may still receive native trigger travel even after a successful readback.';
      el('pickerNote').textContent = [el('pickerNote').textContent, tip].filter(Boolean).join(' ');
    }
    targetLayout();
    picker.showModal();
  }
  async function openOrdinary(id) {
    const { profile } = snapshot;
    const before = await run('Reading button mapping and turbo settings…', port => port.readMapping(profile, id));
    if (!before || !visible) return;
    const m = before.mapping, input = SOURCES.find(key => key.id === id);
    const knownType = [1,2].includes(m.type);
    openPicker({ kind:'ordinary', id, profile, before, title:input.label + ' · Button Mapping', max:2,
      type: knownType ? m.type - 1 : 0, codes: knownType ? [m.firstKey, m.secondKey].filter(Boolean) : [],
      needsPick: !knownType });
  }
  async function openExtra(id, editMacro) {
    const { profile } = snapshot;
    const before = await run('Reading extra-button macro…', port => port.readMacro(profile, id));
    if (!before || !visible) return;
    if (![0,1].includes(before.mode.triggerMode) || ![0,1].includes(before.mode.loopMode)) {
      status('Unrecognized trigger or loop mode in this slot. Original settings preserved.', true);
      return;
    }
    const { label } = SLOTS.find(slot => slot.id === id);
    if (!editMacro) {
      const first = before.steps[0];
      openPicker({kind:'simple', id, profile, before, title:label + ' · Button Mapping', max:1,
        type:first?.keyType === 1 ? 1 : 0, codes:first ? [first.keyCode] : [], needsPick:before.steps.length > 1});
      return;
    }
    draft = { profile, id, before, steps: before.steps.map(step => ({...step})), readOnly:!capabilities().multiStep };
    el('macroTitle').textContent = label + (draft.readOnly ? ' · Factory Macro Preview' : ' · Macro Editor');
    el('macroTrigger').value = before.mode.triggerMode;
    el('macroLoop').checked = before.mode.loopMode === 1;
    el('macroTrigger').disabled = el('macroLoop').disabled = draft.readOnly;
    el('macroNote').textContent = draft.readOnly ? 'Current firmware supports viewing factory macros. To edit multi-step macros, use Galaxy Firmware ' + LEGEND_DRIVER_VERSION + ' or factory firmware.'
      : 'Record gamepad and keyboard inputs, or add and adjust steps manually.';
    renderMacro();
    macro.showModal();
  }
  function renderMacro() {
    if (!draft) return;
    el('count').textContent = `${draft.steps.length} / ${LIMIT_STEPS} steps`;
    el('steps').innerHTML = draft.steps.length ? draft.steps.map((step, i) => {
      const combo = step.combo ?? step.delayMs < step.durationMs;
      const gap = combo ? step.delayMs : step.delayMs - step.durationMs;
      return `<div class="lno-step" data-step="${i}">
        <span class="lno-step-number">${i+1}</span><button type="button" data-act="editStep" data-id="${i}"><span>${step.keyType ? 'Key' : 'Pad'}</span> ${escapeHTML(showKey(step.keyType, step.keyCode))}</button>
        <label>Hold <input type="number" data-field="duration" min="2" max="30000" step="2" value="${step.durationMs}"> ms</label>
        <label><span data-gap-label>${combo?'Overlap':'Gap'}</span> <input type="number" data-field="gap" min="0" max="${combo ? step.durationMs : 30000}" step="2" value="${gap}"> ms</label>
        <label><input type="checkbox" data-field="combo"${combo ? ' checked' : ''}> Combo</label>
        <div class="lno-step-tools"><button type="button" data-act="insert" data-id="${i}" aria-label="Insert after step ${i+1}">＋</button>
        <button type="button" data-act="delete" data-id="${i}" aria-label="Delete step ${i+1}">×</button></div></div>`;
    }).join('') : '<p class="lno-empty">No macro steps yet. Click Add Step or Record.</p>';
    changed('record', draft.steps.length >= LIMIT_STEPS || !!recording || draft.readOnly, !!recording || draft.readOnly);
    changed('stopRecord', !recording, !recording);
    changed('add', draft.steps.length >= LIMIT_STEPS || !!recording || draft.readOnly, draft.readOnly);
    changed('insert', draft.steps.length >= LIMIT_STEPS || !!recording || draft.readOnly, draft.readOnly);
    changed('clear', !draft.steps.length || !!recording || draft.readOnly, draft.readOnly);
    for (const field of el('steps').querySelectorAll('input,button[data-act="editStep"],button[data-act="delete"]'))
      field.disabled = !!recording || draft.readOnly;
    refresh();
  }
  function draftField(input) {
    const row = input.closest('.lno-step');
    const step = draft?.steps[+row?.dataset.step];
    if (!step || recording || draft.readOnly) return;
    const durationInput = row.querySelector('[data-field=duration]');
    const gapInput = row.querySelector('[data-field=gap]');
    const duration = ms(durationInput.value, 2);
    const combo = row.querySelector('[data-field=combo]').checked;
    const maxGap = combo ? duration : 30000;
    const gap = ms(gapInput.value, 0, maxGap);
    Object.assign(step, { durationMs: duration, delayMs: combo ? gap : duration + gap, combo });
    durationInput.value = duration;
    gapInput.max = maxGap;
    gapInput.value = gap;
    row.querySelector('[data-gap-label]').textContent = combo ? 'Overlap' : 'Gap';
  }
  function recordKey(type, code, down, now) {
    if (!recording || !code || !Object.hasOwn(type ? KEY_KEYS : PAD_KEYS, code)) return;
    const id = type*256 + code;
    if (down && !recording.held.has(id) && draft.steps.length + recording.events.length < LIMIT_STEPS) {
      const event = { type, code, start: now, end: null };
      recording.events.push(event); recording.held.set(id, event);
    } else if (!down && recording.held.has(id)) {
      recording.held.get(id).end = now; recording.held.delete(id);
    }
  }
  function recordFrame(now) {
    if (!recording) return;
    let pads = [];
    try { pads = Array.from(navigator.getGamepads?.() || []); } catch { /* Keyboard recording remains available. */ }
    const candidates = pads.filter(device => device?.connected && device.mapping === 'standard' && device.buttons.length >= 16);
    if (recording.padIndex === undefined && candidates.length === 1) recording.padIndex = candidates[0].index;
    const pad = candidates.find(device => device.index === recording.padIndex);
    if (candidates.length > 1 && recording.padIndex === undefined)
      el('macroNote').textContent = 'Multiple controllers detected. Connect only one controller to record gamepad inputs (keyboard recording continues).';
    const buttons = [
      ...padCodes.map((_,i) => !!pad?.buttons[i]?.pressed),
      ...stickDirections.map(([axis,sign],i) => (pad?.axes[axis] || 0) * sign >= (recording.buttons[16+i] ? .45 : .6))
    ];
    buttons.forEach((pressed,i) => {
      if (pressed !== recording.buttons[i]) recordKey(0, i < 16 ? padCodes[i] : i-15, pressed, now);
    });
    recording.buttons = buttons;
    el('count').textContent = `${draft.steps.length + recording.events.length} / ${LIMIT_STEPS} steps`;
    recording.frame = requestAnimationFrame(recordFrame);
  }
  function keyboardRecord(event) {
    if (!recording || !macro.open || event.repeat) return;
    const code = keyCodes.get(event.code);
    if (!code) return;
    if (event.code === 'Escape' && event.type === 'keydown') {
      event.preventDefault(); stopRecording(true); return;
    }
    event.preventDefault();
    recordKey(1, code, event.type === 'keydown', performance.now());
  }
  function startRecording() {
    if (recording || draft.readOnly || draft.steps.length >= LIMIT_STEPS) return;
    recording = { buttons: Array(24).fill(false), held:new Map(), events: [] };
    document.addEventListener('keydown', keyboardRecord, true);
    document.addEventListener('keyup', keyboardRecord, true);
    recording.frame = requestAnimationFrame(recordFrame);
    el('macroNote').textContent = 'Recording keyboard and gamepad inputs. Click Stop Recording or press Esc to keep captured steps.';
    renderMacro();
  }
  function stopRecording(keep) {
    if (!recording) return;
    cancelAnimationFrame(recording.frame);
    document.removeEventListener('keydown', keyboardRecord, true);
    document.removeEventListener('keyup', keyboardRecord, true);
    const events = recording.events;
    recording = null;
    if (keep && draft) {
      const now = performance.now();
      events.forEach((event, i) => {
        const duration = ms((event.end ?? now) - event.start, 2);
        const next = events[i+1];
        const gap = next ? ms(next.start - event.start, 0, 60000) : duration;
        draft.steps.push(onWireStep(event.type, event.code, duration, gap));
      });
      el('macroNote').textContent = events.length ? `Recorded ${events.length} step(s).` : 'No inputs were captured.';
      renderMacro();
    }
  }
  function updateSlot(id, data) {
    if (!snapshot) return;
    const first = data.steps[0] || onWireStep(0,0,0,0);
    snapshot.extended[id] = { first, multi:data.steps.length > 1 };
    delete snapshot.errors['slot'+id];
  }
  async function savePicker() {
    const d = choice;
    if (!d || d.needsPick) return;
    const [first = 0, second = 0] = d.codes;
    if (d.kind === 'step') {
      Object.assign(draft.steps[d.id], { keyType:d.type, keyCode:first });
      picker.close(); renderMacro(); return;
    }
    if (d.kind === 'ordinary') {
      const turbo = d.turbo && capabilities().turboWrite ? {...d.turbo} : null;
      const requested = {mapping:{type:first ? d.type+1 : 1, firstKey:first, secondKey:second}, turbo};
      const actual = await run('Saving and verifying button mapping…', port => port.writeMapping(d.profile,d.id,requested,d.before), true);
      if (!actual) return;
      snapshot.ordinary[d.id] = actual.mapping;
      delete snapshot.errors['key'+d.id];
    } else {
      const initial = d.before.steps[0];
      const sameSingle = d.before.steps.length === 1 && initial.keyCode === first && initial.keyType === d.type;
      const requested = {steps:first ? [sameSingle ? initial : onWireStep(d.type,first)] : [],
        mode:{triggerMode:+el('directTrigger').value, loopMode:+el('directLoop').checked}};
      const actual = await run('Saving and verifying extra button…', port => port.writeMacro(d.profile,d.id,requested,d.before), true);
      if (!actual) return;
      updateSlot(d.id, actual);
    }
    picker.close(); refresh();
  }
  async function saveMacro() {
    if (!draft || recording || draft.readOnly) return;
    const d = draft;
    const requested = {steps:d.steps.map(step => ({...step})), mode:{triggerMode:+el('macroTrigger').value, loopMode:+el('macroLoop').checked}};
    const actual = await run('Saving and verifying macro steps…', port => port.writeMacro(d.profile,d.id,requested,d.before), true);
    if (!actual) return;
    updateSlot(d.id, actual); macro.close(); refresh();
  }

  root.addEventListener('click', event => {
    const click = event.target.closest('[data-act]');
    if (!click || click.disabled || running) return;
    const id = +click.dataset.id;
    switch (click.dataset.act) {
      case 'refresh': void reload(); break;
      case 'ordinary': void openOrdinary(id); break;
      case 'slot':
        selectedSlot = id; el('menuTitle').textContent = SLOTS.find(slot => slot.id === id).label;
        menu.showModal(); break;
      case 'simple': case 'macro':
        menu.close(); void openExtra(selectedSlot, click.dataset.act === 'macro'); break;
      case 'closeMenu': menu.close(); break;
      case 'closePicker': picker.close(); break;
      case 'closeMacro': macro.close(); break;
      case 'targetTab':
        if (choice.type !== id) { choice.type = id; choice.codes = []; choice.needsPick = true; targetLayout(); }
        break;
      case 'defaultKey':
        if (triggerChoice() && choice.turbo) {
          choice.turbo.mode = 0;
          syncTurbo();
        }
        choice.type = 0; choice.codes = [SOURCES.find(key => key.id === choice.id).output]; choice.needsPick = false; targetLayout(); break;
      case 'turbo':
        choice.turbo.mode = id; syncTurbo(); break;
      case 'rate':
        syncTurbo(choice.turbo.rate + id); break;
      case 'target':
        if (choice.max === 1) { choice.codes = id ? [id] : []; }
        else if (!id) choice.codes = [];
        else if (choice.codes.includes(id)) choice.codes = choice.codes.filter(code => code !== id);
        else if (triggerChoice() && choice.type === 0 && choice.codes.length === 1 && choice.codes[0] === ownTrigger())
          choice.codes = [id];
        else choice.codes = [...choice.codes, id].slice(-choice.max);
        choice.needsPick = false; targetLayout();
        root.querySelector(`[data-act=target][data-id="${id}"]`)?.focus(); break;
      case 'savePicker': void savePicker(); break;
      case 'editStep': {
        const step = draft.steps[id];
        openPicker({ kind:'step', id, title:'Step ' + (id+1) + ' · Change Key', max:1, type:step.keyType,
          codes:[step.keyCode], needsPick:!step.keyCode }); break;
      }
      case 'add': case 'insert':
        if (draft.steps.length < LIMIT_STEPS) draft.steps.splice(click.dataset.act === 'add' ? draft.steps.length : id+1,0,onWireStep(0,15));
        renderMacro(); break;
      case 'delete': draft.steps.splice(id,1); renderMacro(); break;
      case 'clear': draft.steps.length = 0; renderMacro(); break;
      case 'record': startRecording(); break;
      case 'stopRecord': stopRecording(true); break;
      case 'saveMacro': void saveMacro(); break;
    }
  });
  el('profile').addEventListener('change', async () => {
    if (!snapshot || !ready()) return;
    const from = snapshot.profile, next = +el('profile').value;
    if (next === from) return;
    if (!capabilities().switchProfile || snapshot.u2Overrides !== false) { refresh(); return; }
    if (!guardWrite()) { refresh(); return; }
    const result = await run(`Switching to Profile ${next + 1} and reading mappings…`, async port => {
      await port.switchProfile(from,next);
      const actual = await port.overview();
      if (actual.profile !== next) throw Error('Controller profile slot changed. Please reload before editing.');
      return actual;
    }, true);
    displayProfile(result);
  });
  el('turboRate').addEventListener('input', e => syncTurbo(e.target.valueAsNumber));
  el('turboNumber').addEventListener('input', e => syncTurbo(e.target.valueAsNumber, false));
  el('turboNumber').addEventListener('change', e => syncTurbo(e.target.valueAsNumber));
  el('steps').addEventListener('change', event => { if (event.target.matches('[data-field]')) draftField(event.target); });
  window.addEventListener('blur', () => { if (recording) stopRecording(true); });
  function highlight(event, selected) {
    const control = event.target.closest('button[data-act="ordinary"],button[data-act="slot"]');
    if (!control || control.disabled || control.contains(event.relatedTarget)) return;
    const key = control.dataset.act + '-' + control.dataset.id;
    for (const trace of root.querySelectorAll(`[data-trace="${key}"]`)) trace.classList.toggle('lno-highlight', selected);
  }
  root.addEventListener('pointerover', event => highlight(event, true));
  root.addEventListener('pointerout', event => highlight(event, false));
  root.addEventListener('focusin', event => highlight(event, true));
  root.addEventListener('focusout', event => highlight(event, false));
  picker.addEventListener('close', () => { if (!picker.open) choice = null; });
  macro.addEventListener('close', () => { if (!macro.open) { stopRecording(false); draft = null; } });
  for (const dialog of [menu, picker, macro]) dialog.addEventListener('cancel', event => { if (running) event.preventDefault(); });
  return {
    input(trace) {
      if (!visible || !session?.numbered || !trace) return;
      const now = performance.now();
      if (trace.snapshotCycles !== previousCycle) {
        previousCycle = trace.snapshotCycles;
        lastTrace = now;
      }
      const keys = ['↑','↓','←','→','START','BACK','LS','RS','LB','RB','HOME','','A','B','X','Y'];
      const labels = keys.filter((key,i) => key && trace.buttons & (1 << i));
      if (trace.lt) labels.push('LT ' + trace.lt);
      if (trace.rt) labels.push('RT ' + trace.rt);
      const text = now-lastTrace > 320 ? 'Waiting for input' : labels.join(' + ') || 'Released';
      if (text !== el('liveKeys').textContent) el('liveKeys').textContent = text;
    },
    sync(next, locked, shown) {
      const reentered = shown && !visible;
      if (next !== session || reentered) {
        if (next !== session) {
          running = false;
          choice = draft = null;
          for (const dialog of [picker,macro,menu]) {
            if (dialog.open) dialog.close();
            if (dialog.inert) {
              dialog.inert = false;
              dialog.removeAttribute('aria-busy');
              dialog.querySelector('.lno-primary').textContent = 'Save';
            }
          }
          stopRecording(false);
          status('');
        }
        snapshot = null;
        session = next;
        previousCycle = lastTrace = undefined;
        el('liveKeys').textContent = 'Waiting for input';
      }
      visible = shown; hostLock = locked;
      el('live').hidden = !session?.numbered;
      el('deviceTitle').textContent = 'Ultimate Legend · ' + (session?.numbered ? bridgeName() : 'Factory Config');
      el('profileNote').textContent = !session ? 'Connect an Ultimate Legend controller first.' : session.numbered
        ? session.fullBridge
          ? 'Standard buttons support dual-key combos and Turbo (1–30/s). The 6 extra buttons (M1, M2, LM, RM, LK, RK) support single keys or macros up to 20 steps. ' +
            (capabilities().switchProfile ? 'Switching profiles updates the controller slot and reloads mappings. ' : 'Switch profiles on the controller, then click Reload. ') +
            (mappedTriggers() ? '' : 'LT/RT remapping requires Galaxy Firmware ' + LEGEND_DRIVER_VERSION + '.')
          : session.keyboardBridge
            ? 'Supports gamepad/keyboard remapping and single-step macros. For multi-step macros and Turbo, use Galaxy Firmware ' + LEGEND_DRIVER_VERSION + ' or factory firmware.'
            : 'Supports gamepad output and single-step gamepad mapping. For keyboard, Turbo, and multi-step macros, use Galaxy Firmware ' + LEGEND_DRIVER_VERSION + ' or factory firmware.'
        : 'Connected to factory firmware. Standard buttons accept 1–2 targets. Click any extra button (M1/M2/LM/RM/LK/RK) to configure mapping or macros.';
      refresh();
      if (visible && !hasProfile() && ready() && (reentered || !el('status').textContent)) scheduleRead();
    }
  };
}
