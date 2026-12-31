import { SOURCES, SLOTS, PAD_KEYS, KEY_KEYS, LIMIT_STEPS, nativeCapabilities, onWireStep, triangleDefault } from './legend-native-protocol.js';
import { rearShapes } from './legend-rear.js';
import { LEGEND_DRIVER_VERSION, legendBridgeFamily } from './u2-codec.js?v=44';
import { guardWrite } from './safety.js';

const image = new URL('./legend-zdu.svg', import.meta.url).href;
// Only the outer label positions move. The first two coordinates also feed the button test.
const positions = [
  [383,288,-8,310], [419,324,-8,544], [383,362,-8,466], [349,324,-8,388],
  [629,273,940,388], [669,237,940,232], [585,233,940,310], [627,195,940,154],
  [164,112,-8,-16], [768,112,940,-16], [409,214,385,-16], [525,214,547,-16],
  [302,217,-8,154], [552,312,940,466], [115,69,118,-16], [816,69,814,-16]
];
// Keyed by U1 slot, independently of the drawing's rear-shape indices.
const slotPositions = {
  0:[297,590,195,655], 1:[639,590,737,655],
  2:[260,283,-8,232], 3:[608,369,940,544],
  4:[398,549,367,655], 5:[538,549,565,655],
  6:[209,78,244,-16], 7:[723,78,688,-16]
};
const slotName = id => {
  const slot = SLOTS.find(s => s.id === id);
  return slot.side ? slot.label + ' · ' + slot.side : slot.label;
};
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
// Regroup the same 74 main keys by row on phones. Keep the QWERTY rows together.
const phoneKeys = [
  ['Letters & Digits', [keyboard[1].slice(1,11), keyboard[2].slice(1,11), keyboard[3].slice(1,10), keyboard[4].slice(1,8)]],
  ['Common Keys', [[41,43,57,42], [225,44,40,229], [224,227,226,101], [228,231,230]]],
  ['Symbols & F-Keys', [[53,45,46,47,48,49], [51,52,54,55,56], keyboard[0].slice(1,7), keyboard[0].slice(7)]]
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
  ...SLOTS.map(item => ({...item, xy:slotPositions[item.id], kind:'slot'}))
];
// Route the four directions and face buttons to separate edges of each cluster.
const connectors = [
  'L350 279 L252 310', 'L447 348 L447 419 L310 544', 'L383 392 L299 466', 'L320 324 L246 388',
  'L661 322 L731 388', 'L737 232', 'L602 250 L649 258 L745 310', 'L718 154',
  'L-8 112', 'L940 112', 'L385 167', 'L547 167', 'L218 154', 'L629 339 L756 466',
  'L118 42', 'L814 42'
];
const slotConnectors = {
  0:'L195 590', 1:'L737 590', 2:'L180 232', 3:'L679 468 L755 544',
  4:'L367 600', 5:'L565 600', 6:'L244 43', 7:'L688 43'
};
function lead(kind,id,x,y,a,b) {
  const route = kind === 'ordinary' ? connectors[id-1] : slotConnectors[id];
  return `M${x} ${y} ${route || `L${a} ${Math.round((y+b)/2)}`} L${a} ${b}`;
}
const rearSlots = { 2:0, 3:1, 10:4, 11:5 };
const escapeHTML = value => String(value).replace(/[&<>"']/g, x => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const paths = {
  pad:'M8 5h8c3.3 0 4.1 3.3 5 7.6.9 4.4.3 6.4-1.7 6.4-1.7 0-3.4-3-4.9-3H9.6c-1.5 0-3.2 3-4.9 3-2 0-2.6-2-1.7-6.4C3.9 8.3 4.7 5 8 5ZM6 10.5h4M8 8.5v4M15 11.5h.2M18 9.5h.2',
  list:'M4 6h.5M4 12h.5M4 18h.5M9 6h11M9 12h11M9 18h11',
  keyboard:'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8',
  reload:'M20 10a8 8 0 1 0-.6 6M20 5v5h-5',
  restore:'M3 4v6h6M3.5 10a9 9 0 1 1 2.2 8',
  pulse:'M2 12h5l3-8 4 16 3-8h5',
  macro:'M3 7h4m-4 5h4m-4 5h4m5-13 10 8-10 8z',
  next:'m9 6 6 6-6 6',
  close:'M6 6l12 12M18 6 6 18',
  add:'M5 12h14M12 5v14',
  trash:'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7'
};
const icon = name => `<svg aria-hidden="true" class="lno-icon" viewBox="0 0 24 24"><path d="${paths[name]}"/></svg>`;
const template = `
<div class="lno-head">
  <div class="lno-title"><h2>Button Mapping</h2><p data-el="deviceTitle">Ultimate Legend · Factory Config</p></div>
  <div class="lno-tools">
    <div class="lno-views" role="group" aria-label="Mapping view">
      <button type="button" data-act="view" data-id="0" aria-pressed="true">${icon('pad')}Diagram</button>
      <button type="button" data-act="view" data-id="1" aria-pressed="false">${icon('list')}List</button>
    </div>
    <label>Profile <select data-el="profile" aria-label="Factory profile slot">
    <option value="0">Profile 1</option><option value="1">Profile 2</option><option value="2">Profile 3</option><option value="3">Profile 4</option>
  </select></label><button type="button" data-act="refresh">${icon('reload')}Reload</button></div>
</div>
<p class="lno-note lno-error" role="status" data-el="u2Warning" hidden>
  Legacy U2 mapping detected, which may cause double-remapping. Writes are paused — power-cycle, reconnect, and reload.
</p>
<div class="lno-readout">
  <div class="lno-preview">${icon('pad')}<strong data-el="preview">Click a button or label to edit</strong></div>
  <div class="lno-output" data-el="live" hidden>${icon('pulse')}<span data-el="liveLabel">Controller Output</span>
    <strong data-el="liveKeys">Waiting for input</strong><span data-el="liveOrigin" hidden>Web check</span></div>
  <p class="lno-status" role="status" data-el="status"></p>
</div>
<div class="lno-board">
  <img src="${image}" alt="Ultimate Legend controller button layout" draggable="false">
  <svg aria-hidden="true" viewBox="-115 -62 1162 765">${Object.entries(rearShapes).map(([index, paths]) =>
    `<g data-trace="slot-${rearSlots[index]}">${paths.map(path => `<path class="lno-rear" d="${path}"></path>`).join('')}</g>`).join('')}
    ${controllerPoints.map(({kind,id,xy:[x,y,a,b]}) =>
    `<g data-trace="${kind}-${id}"><path d="${lead(kind,id,x,y,a,b)}"></path><circle cx="${x}" cy="${y}" r="4"></circle></g>`).join('')}</svg>
  ${controllerPoints.map(({kind,label,id,xy:[x,y,a,b]}) =>
    `<button type="button" data-act="${kind}" data-id="${id}" class="lno-tag ${b>0&&b<600?'lno-side':''}" style="${location(a,b)}"><b>${label}</b><span data-badge="${kind}-${id}">Unread</span></button>
    <button type="button" data-act="${kind}" data-id="${id}" class="lno-hit" style="${location(x,y)}" tabindex="-1" aria-label="${label}"></button>`).join('')}
</div>
<div class="lno-portable">
  <h3>Standard Buttons</h3><div class="lno-grid">${SOURCES.map(({id,label}) =>
    `<button type="button" data-act="ordinary" data-id="${id}"><b>${label}</b><span data-badge="ordinary-${id}">Unread</span></button>`).join('')}</div>
  <h3>Extra Buttons</h3><div class="lno-grid">${SLOTS.map(({id,label}) =>
    `<button type="button" data-act="slot" data-id="${id}"><b>${label}</b><span data-badge="slot-${id}">Unread</span></button>`).join('')}</div>
</div>
<p class="lno-note" data-el="profileNote"></p>
<dialog class="lno-dialog lno-menu" data-el="menu" aria-labelledby="lno-menu-title">
  <div class="lno-dialog-head"><h3 id="lno-menu-title" data-el="menuTitle"></h3><button type="button" data-act="closeMenu" aria-label="Close">${icon('close')}</button></div>
  <p class="lno-note" data-el="menuSummary"></p>
  <div class="lno-menu-actions">
    <button type="button" data-act="simple">${icon('pad')}<span><b>Button Mapping</b><small data-el="simpleHint"></small></span>${icon('next')}</button>
    <button type="button" data-act="macro">${icon('macro')}<span><b data-el="macroAction">Macro Settings</b><small data-el="macroHint"></small></span>${icon('next')}</button>
  </div>
</dialog>
<dialog class="lno-dialog lno-picker" data-el="picker" aria-labelledby="lno-picker-title">
  <div class="lno-dialog-head"><h3 id="lno-picker-title" data-el="pickerTitle"></h3><button type="button" data-act="closePicker" aria-label="Close">${icon('close')}</button></div>
  <div class="lno-choice-tabs" role="group" aria-label="Output type">
    <button type="button" data-act="targetTab" data-id="0">${icon('pad')}Gamepad</button>
    <button type="button" data-act="targetTab" data-id="1" aria-describedby="lno-keyboard-status">${icon('keyboard')}Keyboard</button>
  </div>
  <div data-el="selection" class="lno-selected" aria-live="polite"></div>
  <div class="lno-scroll" data-el="pickerBody">
  <p id="lno-keyboard-status" data-el="keyboardStatus" class="lno-note"></p>
  <p data-el="pickerNote" class="lno-note" aria-live="polite"></p>
  <div data-el="targetLayout" class="lno-target-layout"></div>
  <div data-el="sectionTurbo" class="lno-options lno-turbo" hidden>
    <div class="lno-choice" role="group" aria-label="Turbo mode" data-el="turboMode">
      <span>Turbo</span>
      <button type="button" data-act="turbo" data-id="0">Off</button>
      <button type="button" data-act="turbo" data-id="1">Semi-Auto</button>
      <button type="button" data-act="turbo" data-id="2">Auto</button>
    </div>
    <div class="lno-choice lno-rate" role="group" aria-label="Turbo rate">
      <span>Rate</span>
      <input type="range" min="1" max="30" step="1" data-el="turboRate" aria-label="Turbo speed slider">
      <button type="button" data-act="rate" data-id="-1" aria-label="Decrease turbo rate">−</button>
      <input type="number" min="1" max="30" step="1" data-el="turboNumber" aria-label="Presses per second">
      <button type="button" data-act="rate" data-id="1" aria-label="Increase turbo rate">+</button>
      <span>/ sec</span>
    </div>
  </div>
  <div data-el="sectionDirect" class="lno-options" hidden>
    <label>Trigger <select data-el="directTrigger"><option value="1">Hold</option><option value="0">Tap</option></select></label>
    <label><input type="checkbox" data-el="directLoop"> Loop</label>
  </div>
  <p data-el="triangleNote" class="lno-note lno-triangle-note" hidden></p>
  </div>
  <div class="lno-foot"><button type="button" data-act="defaultKey">${icon('restore')}<span data-el="restoreLabel">Restore Default</span></button><button type="button" data-act="closePicker">Cancel</button><button type="button" class="lno-primary" data-act="savePicker">Save</button></div>
</dialog>
<dialog class="lno-dialog lno-macro" data-el="macro" aria-labelledby="lno-macro-title">
  <div class="lno-dialog-head"><h3 id="lno-macro-title" data-el="macroTitle">Macro Settings</h3><button type="button" data-act="closeMacro" aria-label="Close">${icon('close')}</button></div>
  <div class="lno-macro-tools">
    <button type="button" data-act="record">Start Recording</button><button type="button" data-act="stopRecord" hidden>Stop Recording</button>
    <button type="button" data-act="add">${icon('add')}Add Step</button><button type="button" data-act="clear" aria-label="Clear macro steps">${icon('trash')}Clear</button>
    <span data-el="count"></span>
  </div>
  <div class="lno-scroll" data-el="macroBody">
  <div class="lno-steps" data-el="steps"></div>
  <div class="lno-options">
    <label>Trigger <select data-el="macroTrigger"><option value="1">Hold</option><option value="0">Tap</option></select></label>
    <label><input type="checkbox" data-el="macroLoop"> Loop</label>
  </div>
  <p class="lno-note" data-el="macroNote" aria-live="polite">Record gamepad/keyboard inputs or add and adjust steps manually.</p>
  <p data-el="macroTriangleNote" class="lno-note lno-triangle-note" hidden></p>
  </div>
  <div class="lno-foot"><button type="button" data-act="closeMacro">Cancel</button><button type="button" class="lno-primary" data-act="saveMacro">Save</button></div>
</dialog>
<dialog class="lno-dialog lno-replace" data-el="replacePhoto" aria-labelledby="lno-replace-title" aria-describedby="lno-replace-note">
  <div class="lno-dialog-head"><h3 id="lno-replace-title">Replace M4's NS Screenshot action?</h3></div>
  <p id="lno-replace-note" class="lno-note" data-el="replaceNote"></p>
  <div class="lno-foot"><button type="button" data-act="keepPhoto" autofocus>Back to Edit</button><button type="button" class="lno-primary" data-act="replacePhoto">Replace Anyway</button></div>
</dialog>`;

// A34 sends output states. In particular A and M3 may produce the same G.
// Never infer a physical switch from an output code.
function liveOutput(el, canShow) {
  const live = el('live'), label = el('liveLabel'), text = el('liveKeys'), origin = el('liveOrigin');
  const buttons = ['↑','↓','←','→','START','BACK','LS','RS','LB','RB','HOME','','A','B','X','Y'];
  const allowed = new Set(), browser = new Set();
  let session, profile, listeners, pad = [], device = [], recent, recentTimer, staleTimer;
  let lastCycle, lastGeneration, lastFrame = -Infinity, lastStamp, lastSample = -Infinity;
  let specials = [], sampled = [], lastGame = -Infinity, usb = false;
  const ready = () => session && canShow() && performance.now() - lastFrame < 320;
  const update = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  function render() {
    const codes = new Set([...device, ...sampled]);
    const inferred = [...browser].some(code => !codes.has(code));
    for (const code of browser) codes.add(code);
    const keys = [...codes].map(k => showKey(1, k));
    const parts = [...pad, ...specials];
    if (keys.length) parts.push('Key ' + keys.join(' + '));
    const current = parts.join(' + ');
    if (current) {
      clearTimeout(recentTimer);
      recentTimer = null;
      recent = {value:current, inferred};
    } else if (recent && !recentTimer) {
      recentTimer = setTimeout(() => { recent = recentTimer = null; render(); }, 1000);
    }
    const past = !current && !!recent;
    const fromPage = past ? recent.inferred : inferred;
    const caption = past ? 'Last' : fromPage ? 'Now' : 'Controller Output';
    update(label,caption);
    update(text,current || recent?.value || (lastFrame === -Infinity ? 'Waiting for input' : 'Released'));
    if (origin.hidden === fromPage) origin.hidden = !fromPage;
    if (live.dataset.recent !== String(past)) live.dataset.recent = String(past);
    const tip = fromPage ? 'Detected a bound keyboard key in the browser; pressing the physical keyboard triggers this too.' : '';
    if (live.title !== tip) live.title = tip;
  }
  function reset() {
    clearTimeout(recentTimer); clearTimeout(staleTimer);
    recent = recentTimer = null;
    lastFrame = lastSample = lastGame = -Infinity;
    pad = specials = sampled = device = [];
    browser.clear();
    render();
  }
  function pageKey(event) {
    if (!event.isTrusted || event.repeat || !document.hasFocus()) return;
    const code = keyCodes.get(event.code);
    if (!allowed.has(code)) return;
    if (event.type === 'keyup') {
      if (browser.delete(code)) render();
      return;
    }
    if (!ready() || event.isComposing || event.defaultPrevented ||
        event.target.closest?.('input,textarea,select,[contenteditable],dialog,[role="dialog"]')) return;
    browser.add(code);
    render();
  }
  function inputReport(event) {
    if (event.reportId !== 0x31 || !ready() || event.currentTarget !== session.raw) return;
    const d = event.data;
    if (!d || ![14,63].includes(d.byteLength)) return;
    // L9M's 0x31 is a full bitmap, usages 4..107 followed by the eight modifiers.
    // Some hosts expose only the vendor collection. In that case use F11 and
    // configured, trusted events from the focused page instead.
    const next = [];
    for (let bit = 0; bit < 112; bit++) {
      if (d.getUint8(bit >> 3) & (1 << (bit & 7))) next.push(bit < 104 ? bit + 4 : bit + 120);
    }
    usb = true;
    device = next;
    sampled = [];
    render();
  }
  function sync(next, snapshot) {
    if (session === next && profile === snapshot) return;
    listeners?.abort();
    session = next; profile = snapshot;
    lastCycle = lastGeneration = lastStamp = undefined;
    usb = false;
    allowed.clear();
    reset();
    if (!session) return;
    listeners = new AbortController();
    const options = {signal:listeners.signal};
    window.addEventListener('blur', reset, options);
    document.addEventListener('visibilitychange', reset, options);
    if (!session.keyboardBridge || !snapshot) return;
    session.raw.addEventListener('inputreport', inputReport, options);
    for (const row of Object.values(snapshot.ordinary)) {
      if (row.type === 2) for (const code of [row.firstKey, row.secondKey]) if (code) allowed.add(code);
    }
    for (const row of Object.values(snapshot.extended)) {
      for (const step of row.steps || [row.first]) if (step.keyType === 1 && step.keyCode) allowed.add(step.keyCode);
    }
    if (allowed.size) {
      window.addEventListener('keydown', pageKey, options);
      window.addEventListener('keyup', pageKey, options);
    }
  }
  function input(trace, source) {
    if (!session) return;
    if (!canShow() || !trace || trace.fault || (trace.status & 3) !== 3) {
      if (lastFrame !== -Infinity) reset();
      return;
    }
    const now = performance.now();
    if (trace.snapshotCycles !== lastCycle || trace.generation !== lastGeneration) {
      lastCycle = trace.snapshotCycles;
      lastGeneration = trace.generation;
      lastFrame = now;
      clearTimeout(staleTimer);
      staleTimer = setTimeout(reset, 320);
    }
    if (now - lastFrame >= 320) {
      if (lastFrame !== -Infinity) reset();
      return;
    }
    pad = buttons.filter((key,i) => key && trace.buttons & (1 << i));
    if (trace.lt) pad.push('LT ' + trace.lt);
    if (trace.rt) pad.push('RT ' + trace.rt);
    if (source && source.stamp !== lastStamp) {
      lastStamp = source.stamp;
      if (source.keyUsages && session.keyboardBridge && !usb) {
        sampled = source.keyUsages;
        lastSample = now;
      } else if (source.back && legendBridgeFamily(session.bridgeTag) === 'LC7') {
        lastGame = now;
        specials = [];
        if (source.raw & (1 << 20)) specials.push('Toggle Lights');
        if (source.raw & (1 << 17)) specials.push('NS Screenshot');
      }
    }
    // F11 samples the last UART packet, so its matching release can be missed.
    if (now - lastSample >= 140) sampled = [];
    if (now - lastGame >= 100) specials = [];
    render();
  }
  return { input, sync, reset };
}

export function mountLegendNativeMapping(root, execute) {
  root.classList.add('legend-native');
  root.innerHTML = template;
  const el = name => root.querySelector(`[data-el="${name}"]`);
  const controls = act => [...root.querySelectorAll(`[data-act="${act}"]`)];
  const changed = (act, disabled, hidden) => controls(act).forEach(node => {
    node.disabled = disabled;
    if (hidden !== undefined) node.hidden = hidden;
  });
  const menu = el('menu'), picker = el('picker'), macro = el('macro'), replacePhoto = el('replacePhoto');
  const diagramControls = new Map(controllerPoints.map(({ kind, id }) => {
    const key = kind + '-' + id;
    const buttons = [...root.querySelectorAll(`[data-act="${kind}"][data-id="${id}"]`)];
    return [key, {buttons, marks:[...buttons,...root.querySelectorAll(`[data-trace="${key}"]`)]}];
  }));
  const compactKeyboard = window.matchMedia('(max-width:665px)');
  compactKeyboard.addEventListener('change', () => {
    if (picker.open && choice?.type === 1 && !running) {
      const focusId = picker.querySelector('[data-act=target]:focus')?.dataset.id;
      targetLayout();
      if (focusId) picker.querySelector(`[data-act=target][data-id="${focusId}"]`)?.focus();
    }
  });
  let hoveredKey, focusedKey, activeKey;
  let session, snapshot, visible, hostLock, running = false, loadScheduled = false;
  let selectedSlot, choice, draft, recording;
  const capabilities = () => nativeCapabilities(!!session?.numbered, !!session?.keyboardBridge, !!session?.fullBridge, session?.bridgeTag);
  const bridgeName = () => {
    const firmware = session?.link?.galaxyVersion;
    if (firmware === LEGEND_DRIVER_VERSION) return 'Galaxy Firmware ' + firmware + ' · ' + session.bridgeTag;
    return 'Galaxy Firmware' + (firmware ? ' ' + firmware : '') + (session?.bridgeTag ? ' · ' + session.bridgeTag : '');
  };
  const mappedTriggers = () => legendBridgeFamily(session?.bridgeTag) === 'LC7';
  const triggerChoice = () => mappedTriggers() && choice?.kind === 'ordinary' &&
    (choice.id === 15 || choice.id === 16);
  const ownTrigger = () => SOURCES.find(key => key.id === choice.id).output;
  const ready = () => !!session?.raw.opened && !hostLock && !running;
  const hasProfile = () => snapshot?.profile !== undefined;
  const feedback = liveOutput(el, () => !recording && !running && !hostLock && visible &&
    session?.numbered && session.raw.opened && !document.hidden && !document.querySelector('dialog[open]'));
  const status = (text, error = false) => {
    el('status').textContent = text;
    el('status').classList.toggle('lno-error', error);
  };
  function refresh() {
    const disabled = !ready();
    const blocked = snapshot?.u2Overrides !== false;
    feedback.sync(visible && session?.numbered && !disabled ? session : null, snapshot);
    const profile = el('profile');
    profile.disabled = disabled || blocked || !hasProfile() || !capabilities().switchProfile;
    profile.title = session && !capabilities().switchProfile ? 'Switch profile on the controller, then click Reload.' : '';
    if (hasProfile()) profile.value = String(snapshot.profile);
    else profile.selectedIndex = -1;
    changed('refresh', disabled);
    changed('ordinary', disabled || !hasProfile());
    changed('slot', disabled || !hasProfile());
    changed('simple', disabled);
    changed('macro', disabled);
    el('macroAction').textContent = capabilities().multiStep ? 'Macro Settings' : 'View Factory Macro';
    el('macroHint').textContent = capabilities().multiStep ? 'Record or edit up to 20 steps' : 'View current step and trigger mode';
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
        row && (row.multi || row.first.keyType || row.first.keyCode !== input.output);
      badge.dataset.custom = String(!!custom);
      const button = badge.parentElement;
      button.dataset.mode = error ? 'error' : keyboard ? 'keyboard' : custom ? 'custom' : 'normal';
      // Ordinary defaults need no second label. Every current value remains in the list.
      button.classList.toggle('lno-same', !!(regular && row && !custom && !error));
      badge.textContent = (keyboard ? '⌨ ' : '') + label;
      button.title = (regular ? input.label : slotName(+id)) + ' → ' + (keyboard ? 'Key ' : '') + label;
      button.setAttribute('aria-label', button.title);
    }
    showPreview();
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
      status(applied ? 'Saved and verified.' : previous);
      return result ?? true;
    } catch (error) {
      if (captured === session) {
        const text = error?.message || 'Could not read controller config.';
        status(text, true);
        for (const [dialog, note] of [[picker,'pickerNote'],[macro,'macroNote']])
          if (dialog.open) el(note).textContent = text;
        if (applied) {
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
    status(next.u2Overrides === null ? 'Could not check legacy mapping state. Writes paused — reload.' :
      count ? `Loaded Profile ${next.profile + 1} (${count} button(s) failed to read).` :
      `Loaded Profile ${next.profile + 1}.`, !!count || next.u2Overrides === null);
    refresh();
  }
  async function reload() {
    displayProfile(await run('Reading buttons for active profile…', port => port.overview()));
  }
  function scheduleRead() {
    if (loadScheduled) return;
    loadScheduled = true;
    queueMicrotask(() => {
      loadScheduled = false;
      if (visible && ready() && !hasProfile()) void reload();
    });
  }
  const shortKeys = {42:'Bksp',44:'Space',70:'PrtSc',71:'ScrLk',72:'Pause',83:'Num',88:'Enter'};
  function dots(code) {
    const name = showKey(choice.type, code);
    const text = choice.type === 1 ? shortKeys[code] || name.replace('Numpad ', '') :
      code === 0 ? 'None' : code >= 1 && code <= 8 ? name.replace('Left Stick ', 'LS ').replace('Right Stick ', 'RS ').replace('Left', '←').replace('Right', '→').replace('Up', '↑').replace('Down', '↓') : name;
    const selected = choice.codes.includes(code) ||
      (!code && !choice.needsPick && !choice.codes.some(Boolean));
    return `<button type="button" data-act="target" data-id="${code}" aria-pressed="${selected}"
      aria-label="${escapeHTML(name)}" title="${escapeHTML(name)}">${escapeHTML(text)}</button>`;
  }
  function updateSelection() {
    const values = choice.codes.filter(Boolean).map(code => showKey(choice.type, code));
    const help = choice.max === 2 ? 'Click again to deselect; a 3rd key replaces the 1st' : '';
    const value = choice.needsPick ? 'Select a button' : values.join(' + ') || 'None';
    const selection = el('selection');
    selection.innerHTML = `<span>${choice.needsPick ? 'Output' : 'Selected'} <strong>${escapeHTML(value)}</strong></span>${help ? `<small>${help}</small>` : ''}`;
    function warn(text) {
      const hint = document.createElement('small');
      hint.className = 'lno-selection-warning';
      hint.textContent = text;
      selection.append(hint);
    }
    if (triggerChoice()) {
      const other = snapshot?.ordinary[choice.id === 15 ? 16 : 15];
      if (choice.type === 0 && choice.codes.length === 2 && choice.codes.includes(ownTrigger()))
        warn('This combo includes the original trigger; click it again to clear analog travel output.');
      if (choice.type === 0 && choice.codes.includes(choice.id === 15 ? 10 : 9))
        warn('Mapping to the opposite trigger outputs full pull on press (analog travel is not swapped).');
      if (choice.type === 1 && other?.type === 2 &&
          choice.codes.some(code => code && (code === other.firstKey || code === other.secondKey)))
        warn('Both triggers share this keyboard key; releasing one side may release the key early.');
    }
    refresh();
  }
  function targetLayout() {
    if (!choice) return;
    const keyboardAvailable = capabilities().keyboard;
    for (const b of controls('targetTab')) {
      b.setAttribute('aria-pressed', String(+b.dataset.id === choice.type));
      b.disabled = +b.dataset.id === 1 && !keyboardAvailable;
    }
    el('keyboardStatus').textContent = keyboardAvailable ? '' :
      bridgeName() + ' does not support keyboard mapping. Update to ' + LEGEND_DRIVER_VERSION + ' or use stock firmware.';
    const row = ids => `<div class="lno-key-row">${ids.map(dots).join('')}</div>`;
    const layout = el('targetLayout');
    layout.classList.toggle('lno-keyboard', choice.type === 1);
    picker.classList.toggle('lno-wide', choice.type === 1);
    if (choice.type === 1) {
      const block = (label,rows) => `<div class="lno-key-block" role="group" aria-label="${label}">
        <h4>${label}</h4>${rows.map(row).join('')}</div>`;
      const main = compactKeyboard.matches ? phoneKeys.map(([label,rows]) => block(label,rows)).join('') :
        block('Main Keys',keyboard);
      layout.innerHTML = main +
        `<div class="lno-numpads">${block('Function & Arrows',navigationKeys)}${block('Numpad',numberKeys)}</div>`;
    } else {
      const groups = [[15,16,17,18],[19,20,9,10],[11,14,13,12],[23,24,21,22],[1,2,3,4],[5,6,7,8]];
      const extra = [];
      if (choice.kind !== 'step') extra.push(0);
      if (capabilities().specialTargets) extra.push(40,41);
      if (extra.length) groups.push(extra);
      layout.innerHTML = groups.map(row).join('');
    }
    updateSelection();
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
  function triangleNote(node, id) {
    const factory = triangleDefault(id);
    const unavailable = id === 3 && !capabilities().restorePhoto;
    node.hidden = !factory;
    node.classList.toggle('lno-error', unavailable);
    if (!factory) { node.textContent = ''; return; }
    node.textContent = unavailable
      ? 'This firmware can remap M4, but cannot restore NS Screenshot alone. Restoring requires L9M or 0.3 firmware.'
      : node === el('triangleNote') ? 'Choosing None disables this button. Restore the default action, then click Save.'
      : 'Clearing the macro disables this button. Restore ' + PAD_KEYS[factory.steps[0].keyCode] + ' under Button Mapping.';
  }
  function stageRestore(active) {
    if (choice.kind !== 'simple') return;
    choice.restore = active;
    el('directTrigger').disabled = el('directLoop').disabled = active;
    if (active) {
      const factory = triangleDefault(choice.id);
      choice.type = 0;
      choice.codes = [factory.steps[0].keyCode];
      choice.needsPick = false;
      el('directTrigger').value = factory.mode.triggerMode;
      el('directLoop').checked = !!factory.mode.loopMode;
    }
  }
  function openPicker(d) {
    choice = d;
    el('pickerTitle').textContent = d.title;
    el('pickerNote').textContent = d.kind === 'simple' && d.before.steps.length > 1
      ? 'This slot currently holds a multi-step macro. Saving a single key replaces the entire macro.' : '';
    const turbo = d.kind === 'ordinary' ? d.before.turbo : null;
    const knownTurbo = turbo && [0,1,2].includes(turbo.mode) && turbo.rate >= 1 && turbo.rate <= 30;
    el('sectionTurbo').hidden = !knownTurbo;
    if (knownTurbo) {
      choice.turbo = {...turbo};
      syncTurbo(turbo.rate);
    } else if (d.kind === 'ordinary' && capabilities().turboWrite)
      el('pickerNote').textContent = 'Could not read current turbo settings. Saving updates only the button mapping.';
    el('sectionDirect').hidden = d.kind !== 'simple';
    if (d.kind === 'simple') {
      stageRestore(false);
      el('directTrigger').value = d.before.mode.triggerMode;
      el('directLoop').checked = d.before.mode.loopMode === 1;
    }
    const triangle = d.kind === 'simple' && triangleDefault(d.id);
    triangleNote(el('triangleNote'), triangle ? d.id : null);
    changed('defaultKey', !!triangle && d.id === 3 && !capabilities().restorePhoto, d.kind !== 'ordinary' && !triangle);
    el('restoreLabel').textContent = triangle ? (d.id === 2 ? 'Restore Lights' : 'Restore NS Screenshot') : 'Restore Default';
    if (!capabilities().keyboard && choice.type === 1) {
      el('pickerNote').textContent = 'Currently bound to keyboard: ' + choice.codes.filter(Boolean).map(code => showKey(1,code)).join(' + ') +
        '. Select a gamepad key to replace it on this firmware.';
      choice.type = 0; choice.codes = []; choice.needsPick = true;
    }
    if (session?.numbered && d.kind === 'ordinary' && (d.id === 15 || d.id === 16)) {
      const tip = mappedTriggers()
        ? 'Remapping replaces the original trigger travel. Click Restore Default to bring analog travel back.' +
          (knownTurbo ? ' Restoring also turns off trigger turbo.' : '') + ' Use XInput mode for keyboard output.'
        : 'LT/RT remapping requires Galaxy Firmware ' + LEGEND_DRIVER_VERSION + '. Earlier firmware may still pass raw trigger travel.';
      el('pickerNote').textContent = [el('pickerNote').textContent, tip].filter(Boolean).join(' ');
    }
    targetLayout();
    picker.showModal();
    el('pickerBody').scrollTop = 0;
  }
  async function openOrdinary(id) {
    const { profile } = snapshot;
    const before = await run('Reading button and turbo settings…', port => port.readMapping(profile, id));
    if (!before || !visible) return;
    const m = before.mapping, input = SOURCES.find(key => key.id === id);
    const knownType = [1,2].includes(m.type);
    openPicker({ kind:'ordinary', id, profile, before, title:input.label + ' · Button Mapping', max:2,
      type: knownType ? m.type - 1 : 0, codes: knownType ? [m.firstKey, m.secondKey].filter(Boolean) : [],
      needsPick: !knownType });
  }
  async function openExtra(id, editMacro) {
    const { profile } = snapshot;
    const before = await run('Reading extra button macro…', port => port.readMacro(profile, id));
    if (!before || !visible) return;
    if (![0,1].includes(before.mode.triggerMode) || ![0,1].includes(before.mode.loopMode)) {
      status('Unrecognized trigger or loop mode on this slot. Original settings preserved.', true);
      return;
    }
    const label = slotName(id);
    if (!editMacro) {
      const first = before.steps[0];
      openPicker({kind:'simple', id, profile, before, title:label + ' · Button Mapping', max:1,
        type:first?.keyType === 1 ? 1 : 0, codes:first ? [first.keyCode] : [], needsPick:before.steps.length > 1});
      return;
    }
    draft = { profile, id, before, steps: before.steps.map(step => ({...step})), readOnly:!capabilities().multiStep };
    // A factory shortcut is not a custom macro step. Keep it intact on a
    // mode-only edit, and replace it when the first actual step is added.
    const first = draft.steps[0];
    if (draft.steps.length === 1 && first.keyType === 0 && triangleDefault(id)?.steps[0].keyCode === first.keyCode) {
      draft.preset = draft.steps.pop();
    }
    triangleNote(el('macroTriangleNote'), id);
    el('macroTitle').textContent = label + (draft.readOnly ? ' · Factory Macro Preview' : ' · Macro Settings');
    el('macroTrigger').value = before.mode.triggerMode;
    el('macroLoop').checked = before.mode.loopMode === 1;
    el('macroTrigger').disabled = el('macroLoop').disabled = draft.readOnly;
    el('macroNote').textContent = draft.readOnly ? 'This firmware supports previewing macros. Editing multi-step macros requires ' + LEGEND_DRIVER_VERSION + ' or stock firmware.'
      : 'Record gamepad/keyboard inputs or add and adjust steps manually.';
    renderMacro();
    macro.showModal();
    el('macroBody').scrollTop = el('steps').scrollTop = 0;
  }
  function renderMacro() {
    if (!draft) return;
    macro.classList.toggle('lno-recording',!!recording);
    el('count').textContent = `${draft.steps.length} / ${LIMIT_STEPS} steps`;
    const emptyText = draft.preset
      ? 'Currently "' + PAD_KEYS[draft.preset.keyCode] + '". Add or record steps and click Save to replace it.'
      : 'No macro steps yet. Add a step or start recording.';
    el('steps').innerHTML = draft.steps.length ? draft.steps.map((step, i) => {
      const combo = step.combo ?? step.delayMs < step.durationMs;
      const gap = combo ? step.delayMs : step.delayMs - step.durationMs;
      return `<div class="lno-step" data-step="${i}">
        <span class="lno-step-number">${i+1}</span><button type="button" data-act="editStep" data-id="${i}"><span>${step.keyType ? 'Key' : 'Pad'}</span> ${escapeHTML(showKey(step.keyType, step.keyCode))}</button>
        <label>Hold <input type="number" data-field="duration" min="2" max="30000" step="2" value="${step.durationMs}"> ms</label>
        <label><span data-gap-label>${combo?'Overlap':'Gap'}</span> <input type="number" data-field="gap" min="0" max="${combo ? step.durationMs : 30000}" step="2" value="${gap}"> ms</label>
        <label><input type="checkbox" data-field="combo"${combo ? ' checked' : ''}> Combo</label>
        <div class="lno-step-tools"><button type="button" data-act="insert" data-id="${i}" aria-label="Insert after step ${i+1}">+</button>
        <button type="button" data-act="delete" data-id="${i}" aria-label="Delete step ${i+1}">×</button></div></div>`;
    }).join('') : '<p class="lno-empty">' + icon('macro') + emptyText + '</p>';
    changed('record', draft.steps.length >= LIMIT_STEPS || !!recording || draft.readOnly, !!recording || draft.readOnly);
    changed('stopRecord', !recording, !recording);
    changed('add', draft.steps.length >= LIMIT_STEPS || !!recording || draft.readOnly, draft.readOnly);
    changed('insert', draft.steps.length >= LIMIT_STEPS || !!recording || draft.readOnly, draft.readOnly);
    changed('clear', (!draft.steps.length && !draft.preset) || !!recording || draft.readOnly, draft.readOnly);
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
      el('macroNote').textContent = 'Multiple controllers detected. Connect one for gamepad recording (keyboard recording still works).';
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
    el('macroNote').textContent = 'Recording gamepad and keyboard. Click Stop Recording or press Esc to keep steps.';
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
      el('macroNote').textContent = events.length ? `Recorded ${events.length} step(s).` : 'No presses captured.';
      renderMacro();
    }
  }
  function updateSlot(id, data) {
    if (!snapshot) return;
    const first = data.steps[0] || onWireStep(0,0,0,0);
    snapshot.extended[id] = { first, multi:data.steps.length > 1, steps:data.steps };
    delete snapshot.errors['slot'+id];
  }
  async function applyExtra(d, requested, dialog, message) {
    if (!guardWrite()) return;
    const hasPhoto = steps => steps.some(s => s.keyType === 0 && s.keyCode === 41);
    if (d.id === 3 && !capabilities().restorePhoto && hasPhoto(d.before.steps) && !hasPhoto(requested.steps)) {
      const captured = session;
      el('replaceNote').textContent = 'Profile ' + (d.profile + 1) + ' M4 will ' +
        (requested.steps.length ? 'be changed to a new binding. ' : 'be disabled. ') +
        'This firmware cannot restore NS Screenshot alone — restoring requires L9M or 0.3 firmware.';
      replacePhoto.returnValue = '';
      const accepted = await new Promise(resolve => {
        replacePhoto.addEventListener('close', () => resolve(replacePhoto.returnValue === 'replace'), { once:true });
        replacePhoto.showModal();
      });
      if (!accepted || captured !== session || !dialog.open || !visible || !ready() ||
          (dialog === picker ? choice !== d : draft !== d)) return;
    }
    const actual = await run(message, port => port.writeMacro(d.profile,d.id,requested,d.before), true);
    if (!actual) return;
    updateSlot(d.id, actual);
    dialog.close(); refresh();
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
      const requested = d.restore ? triangleDefault(d.id) : {steps:first ? [sameSingle ? initial : onWireStep(d.type,first)] : [],
        mode:{triggerMode:+el('directTrigger').value, loopMode:+el('directLoop').checked}};
      return applyExtra(d,requested,picker,'Saving and verifying extra button…');
    }
    picker.close(); refresh();
  }
  async function saveMacro() {
    if (!draft || recording || draft.readOnly) return;
    const d = draft;
    const steps = !d.steps.length && d.preset ? [d.preset] : d.steps;
    const requested = {steps:steps.map(step => ({...step})), mode:{triggerMode:+el('macroTrigger').value, loopMode:+el('macroLoop').checked}};
    return applyExtra(d,requested,macro,'Saving and verifying macro steps…');
  }

  root.addEventListener('click', event => {
    const click = event.target.closest('[data-act]');
    if (!click || click.disabled || running) return;
    const id = +click.dataset.id;
    switch (click.dataset.act) {
      case 'refresh': void reload(); break;
      case 'view':
        hoveredKey = focusedKey = null;
        root.classList.toggle('lno-list', id === 1);
        for (const b of controls('view')) b.setAttribute('aria-pressed', String(+b.dataset.id === id));
        showPreview();
        break;
      case 'ordinary': void openOrdinary(id); break;
      case 'slot':
        selectedSlot = id;
        el('menuTitle').textContent = slotName(id);
        el('menuSummary').textContent = 'Current output  ' + root.querySelector(`[data-badge="slot-${id}"]`).textContent;
        el('simpleHint').textContent = capabilities().keyboard ? 'Pick a gamepad or keyboard key' : 'Pick a gamepad button';
        menu.showModal(); break;
      case 'simple': case 'macro':
        menu.close(); void openExtra(selectedSlot, click.dataset.act === 'macro'); break;
      case 'closeMenu': menu.close(); break;
      case 'keepPhoto': replacePhoto.close('keep'); break;
      case 'replacePhoto': replacePhoto.close('replace'); break;
      case 'closePicker': picker.close(); break;
      case 'closeMacro': macro.close(); break;
      case 'targetTab':
        if (choice.type !== id) { stageRestore(false); choice.type = id; choice.codes = []; choice.needsPick = true; targetLayout(); el('pickerBody').scrollTop = 0; }
        break;
      case 'defaultKey':
        if (choice.kind === 'simple') { stageRestore(true); targetLayout(); break; }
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
        stageRestore(false);
        if (choice.max === 1) { choice.codes = id ? [id] : []; }
        else if (!id) choice.codes = [];
        else if (choice.codes.includes(id)) choice.codes = choice.codes.filter(code => code !== id);
        else if (triggerChoice() && choice.type === 0 && choice.codes.length === 1 && choice.codes[0] === ownTrigger())
          choice.codes = [id];
        else choice.codes = [...choice.codes, id].slice(-choice.max);
        choice.needsPick = false;
        for (const button of controls('target')) {
          const code = +button.dataset.id;
          button.setAttribute('aria-pressed',String(code ? choice.codes.includes(code) : !choice.codes.some(Boolean)));
        }
        updateSelection();
        click.focus({preventScroll:true}); break;
      case 'savePicker': void savePicker(); break;
      case 'editStep': {
        const step = draft.steps[id];
        openPicker({ kind:'step', id, title:'Step ' + (id+1) + ' · Change Key', max:1, type:step.keyType,
          codes:[step.keyCode], needsPick:!step.keyCode }); break;
      }
      case 'add': case 'insert':
        if (draft.steps.length < LIMIT_STEPS) draft.steps.splice(click.dataset.act === 'add' ? draft.steps.length : id+1,0,onWireStep(0,15));
        renderMacro();
        el('steps').querySelector(`[data-step="${click.dataset.act === 'add' ? draft.steps.length-1 : id+1}"]`)
          ?.scrollIntoView({block:'nearest'});
        break;
      case 'delete': draft.steps.splice(id,1); renderMacro(); break;
      case 'clear': draft.steps.length = 0; draft.preset = null; renderMacro(); break;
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
    const result = await run(`Switching to Profile ${next + 1} and reading buttons…`, async port => {
      await port.switchProfile(from,next);
      const actual = await port.overview();
      if (actual.profile !== next) throw Error('Controller profile slot changed. Reload before editing.');
      return actual;
    }, true);
    displayProfile(result);
  });
  el('turboRate').addEventListener('input', e => syncTurbo(e.target.valueAsNumber));
  el('turboNumber').addEventListener('input', e => syncTurbo(e.target.valueAsNumber, false));
  el('turboNumber').addEventListener('change', e => syncTurbo(e.target.valueAsNumber));
  el('steps').addEventListener('change', event => { if (event.target.matches('[data-field]')) draftField(event.target); });
  window.addEventListener('blur', () => { if (recording) stopRecording(true); });
  function showPreview() {
    const key = hoveredKey || focusedKey;
    if (activeKey !== key) {
      for (const part of diagramControls.get(activeKey)?.marks ?? []) part.classList.remove('lno-highlight');
      for (const part of diagramControls.get(key)?.marks ?? []) part.classList.add('lno-highlight');
      activeKey = key;
    }
    const preview = el('preview');
    const text = diagramControls.get(key)?.buttons[0].title || (root.classList.contains('lno-list')
      ? 'Click a button to edit mapping' : 'Click a button or label to edit mapping');
    if (preview.textContent !== text) preview.textContent = text;
    preview.classList.toggle('lno-active', !!key);
  }
  function highlight(event, selected) {
    const control = event.target.closest('button[data-act="ordinary"],button[data-act="slot"]');
    if (!control || control.contains(event.relatedTarget)) return;
    const key = selected && !control.disabled ? control.dataset.act + '-' + control.dataset.id : null;
    if (event.type.startsWith('focus')) focusedKey = key;
    else hoveredKey = key;
    showPreview();
  }
  root.addEventListener('pointerover', event => highlight(event, true));
  root.addEventListener('pointerout', event => highlight(event, false));
  root.addEventListener('focusin', event => highlight(event, true));
  root.addEventListener('focusout', event => highlight(event, false));
  picker.addEventListener('close', () => { if (!picker.open) choice = null; });
  macro.addEventListener('close', () => { if (!macro.open) { stopRecording(false); draft = null; } });
  for (const dialog of [menu, picker, macro, replacePhoto]) dialog.addEventListener('cancel', event => { if (running) event.preventDefault(); });
  return {
    input: feedback.input,
    sync(next, locked, shown) {
      const reentered = shown && !visible;
      if (next !== session || reentered) {
        if (next !== session) {
          running = false;
          choice = draft = null;
          for (const dialog of [replacePhoto,picker,macro,menu]) {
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
        hoveredKey = focusedKey = null;
        snapshot = null;
        session = next;
        root.classList.toggle('lno-triangles', !!session && capabilities().triangles);
        feedback.reset();
      }
      visible = shown; hostLock = locked;
      el('live').hidden = !session?.numbered;
      el('deviceTitle').textContent = 'Ultimate Legend · ' + (session?.numbered ? bridgeName() : 'Factory Config');
      el('profileNote').textContent = !session ? 'Connect an Ultimate Legend controller first.' : session.numbered
        ? session.fullBridge
          ? 'Standard buttons support dual-key combos and turbo. ' + (capabilities().triangles ? 'Eight' : 'Six') + ' extra buttons support single keys or macros up to 20 steps. ' +
            (capabilities().switchProfile ? 'Switching profiles changes the active slot and reloads keys.' : 'Switch profile on the controller, then click Reload.') +
            (mappedTriggers() ? '' : ' LT/RT remapping requires Galaxy Firmware ' + LEGEND_DRIVER_VERSION + '.')
          : session.keyboardBridge
            ? 'Supports gamepad/keyboard remaps and single-step macros. Multi-step macros and turbo require ' + LEGEND_DRIVER_VERSION + ' or stock firmware.'
            : 'Supports gamepad remaps and single-step macros. Keyboard, turbo, and multi-step macros require ' + LEGEND_DRIVER_VERSION + ' or stock firmware.'
        : 'Stock Ultimate Legend connected. Standard buttons support 1–2 targets. Click extra buttons for mapping or macros.';
      refresh();
      if (visible && !hasProfile() && ready() && (reentered || !el('status').textContent)) scheduleRead();
    }
  };
}
