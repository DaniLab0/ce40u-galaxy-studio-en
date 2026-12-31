import {liveSync} from './live-sync.js';
import { gamepadLabel, mountOutputPicker, pickKeyboard } from './bindings.js';
import { GAMEPAD_OUTPUTS, KEYBOARD_OUTPUTS } from './protocol.js?v=47';
import { U2_CURVE_PRESETS } from './u2-profile-data.js';

// A value is one tenth of one percent. The device applies this curve radially.
export function validateCurvePoints(points) {
  if (!Array.isArray(points) || points.length !== 8) throw new Error('Curve requires exactly 8 control points.');
  const result = points.map((point, index) => {
    const { x, y } = point || {};
    if (![x, y].every(value => Number.isInteger(value) && value >= 0 && value <= 1000)) {
      throw new Error(`Point ${index + 1} must be between 0 and 100%, in 0.1% increments.`);
    }
    return { x, y };
  });
  if (result.some((point, index) => index && point.x <= result[index - 1].x)) {
    throw new Error('Input magnitude X must strictly increase at each point with no duplicates or reversals.');
  }
  if (result.some((point, index) => index && point.y < result[index - 1].y)) throw new Error('Output magnitude Y cannot decrease as input increases.');
  if (result[7].x !== 1000) throw new Error('The final point input magnitude X must be 100% to cover full travel.');
  if (result[7].y !== 1000) throw new Error('The final point output magnitude Y must be 100% to preserve full output.');
  if (result[0].x === 0 && result[0].y !== 0) throw new Error('When point 1 X is 0%, Y must also be 0%.');
  return result;
}

export const EXTRA_KEYS = Object.freeze([
  { id: 0, name: 'M1', label: 'Back Paddle M1' },
  { id: 1, name: 'M2', label: 'Back Paddle M2' },
  { id: 4, name: 'LM', label: 'Extra Bumper LM' },
  { id: 5, name: 'RM', label: 'Extra Bumper RM' },
  { id: 6, name: 'LK', label: 'Extra Bumper LK' },
  { id: 7, name: 'RK', label: 'Extra Bumper RK' }
]);

const copy = value => JSON.parse(JSON.stringify(value));
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const SVG_NS = 'http://www.w3.org/2000/svg';
const pointLabel = value => (value / 10).toFixed(1);
const linear = () => Array.from({ length: 8 }, (_, i) => ({ x: (i + 1) * 125, y: (i + 1) * 125 }));
const PRESETS = {
  linear: { label: 'Linear', points: linear },
  precise: { label: 'Precision Aim', points: () => [
    { x: 125, y: 55 }, { x: 250, y: 120 }, { x: 375, y: 205 }, { x: 500, y: 320 },
    { x: 625, y: 470 }, { x: 750, y: 650 }, { x: 875, y: 830 }, { x: 1000, y: 1000 }
  ] },
  quick: { label: 'Quick Response', points: () => [
    { x: 125, y: 220 }, { x: 250, y: 390 }, { x: 375, y: 535 }, { x: 500, y: 660 },
    { x: 625, y: 765 }, { x: 750, y: 855 }, { x: 875, y: 935 }, { x: 1000, y: 1000 }
  ] }
};

function element(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (name === 'class') node.className = value;
    else if (name === 'text') node.textContent = value;
    else if (name === 'on') for (const [event, handler] of Object.entries(value)) node.addEventListener(event, handler);
    else if (value !== undefined && value !== null) node.setAttribute(name, String(value));
  }
  for (const child of children.flat()) {
    if (child !== null && child !== undefined) node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function svgElement(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(text, handler, kind = 'outline') {
  return element('button', { type: 'button', class: `button button-${kind}`, on: { click: handler } }, text);
}

function labelFor(type, keyCode) {
  if (keyCode === 0) return 'No Output';
  const table = type === 2 ? KEYBOARD_OUTPUTS : GAMEPAD_OUTPUTS;
  return table[keyCode] || `Unknown 0x${Number(keyCode).toString(16).toUpperCase().padStart(2, '0')}`;
}

function backupSteps(entry) {
  return Array.isArray(entry?.backup?.steps) ? entry.backup.steps : [];
}

// A18 also marks normal bindings with dataFlag 2. Change only fully
// decoded, reproducible single keys or simultaneous pairs live.
function needsReplacement(entry, keyboardEnabled) {
  if (!entry?.complete) return false;
  const binding = entry.binding;
  if (!binding) return true;
  if (binding.type === 2) {
    if (!keyboardEnabled || !KEYBOARD_OUTPUTS[binding.keyCode]) return true;
  } else if (binding.type !== 1 || !gamepadLabel(binding.keyCode)) return true;
  const { triggerMode, loopMode } = entry.backup.loop;
  if (![0, 1].includes(triggerMode) || ![0, 1].includes(loopMode)) return true;
  const steps = backupSteps(entry).filter(step => step.keyCode !== 0);
  if (!binding.keyCode) return steps.length !== 0;
  if (binding.secondKey && !(binding.type === 2 ? KEYBOARD_OUTPUTS[binding.secondKey] : gamepadLabel(binding.secondKey))) return true;
  return steps.length !== (binding.secondKey ? 2 : 1) || steps.some(step => ![0, 1, 2].includes(step.dataFlag));
}

function editableBinding(entry) {
  if (!entry?.binding) return null;
  return { ...copy(entry.binding), triggerMode: entry.backup?.loop?.triggerMode, loopMode: entry.backup?.loop?.loopMode };
}

function installStyles() {
  if (document.getElementById('advanced-studio-style')) return;
  const style = element('style', { id: 'advanced-studio-style' });
  style.textContent = `
    .advanced-card{padding:26px;border:1px solid var(--studio-line,#232f45);border-radius:18px;background:var(--studio-panel,#141e30);box-shadow:none;color:var(--studio-text,#e9f0ff)}
    .advanced-card .card-heading{margin-bottom:14px}.advanced-intro{font-size:13px;color:var(--studio-note,#acbad2);line-height:1.65;margin:0 0 18px}
    .advanced-status{font-size:12px;color:var(--studio-active,#b4d6ff);line-height:1.65;background:var(--studio-soft-blue-bg,rgba(68,143,255,0.12));border:1px solid var(--studio-soft-blue-border,rgba(97,157,255,0.3));border-radius:10px;padding:11px 14px;margin:0 0 18px;white-space:pre-line}
    .advanced-status.error{color:var(--studio-warning,#ffc49f);background:color-mix(in srgb,var(--studio-warning,#ffc49f) 12%,var(--studio-card,#141e30));border-color:color-mix(in srgb,var(--studio-warning,#ffc49f) 34%,transparent)}.advanced-status[hidden]{display:none}
    .advanced-actions{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.advanced-actions .button{font-size:13px}.advanced-meta{font-size:12px;color:var(--studio-subtle,#98a5bc);margin-left:auto}
    .advanced-controls{margin-top:20px;border-top:1px solid var(--studio-line,#232f45);padding-top:20px}.advanced-controls label,.advanced-field-label{font-size:13px;display:block;margin:0 0 7px;color:var(--studio-label,#cbd6e9)}
    .advanced-card select{width:100%;min-height:38px;border:1px solid var(--studio-border,#314059);border-radius:9px;background:var(--studio-field,#0c1321);color:var(--studio-text,#e9f0ff);padding:8px 10px;font:inherit;font-size:13px}
    .advanced-help{font-size:12px;color:var(--studio-subtle,#98a5bc);line-height:1.65;margin:16px 0 0}
    .curve-tabs{display:flex;gap:4px;padding:4px;background:var(--studio-field,#0c1321);border:1px solid var(--studio-edge,#26334a);border-radius:11px;max-width:300px;margin-bottom:18px}.curve-tabs button{width:50%;border:0;background:transparent;padding:9px 12px;border-radius:8px;color:var(--studio-note,#acbad2);font-size:13px;font-weight:550}.curve-tabs button.selected{background:var(--studio-segment,#294a86);color:#f5f8ff;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--studio-blue,#89baff) 42%,transparent)}
    .curve-chart-wrap{border:1px solid var(--studio-edge,#26334a);background:var(--studio-field,#0c1321);border-radius:14px;padding:18px 18px 12px;margin-bottom:16px}.curve-chart{display:block;width:100%;max-height:340px;overflow:visible}.curve-chart text{font-family:inherit;font-size:10px;fill:var(--studio-subtle,#98a5bc)}.curve-legend{display:flex;gap:16px;font-size:12px;color:var(--studio-note,#acbad2);margin:8px 0 2px 6px}.curve-legend i{display:inline-block;width:16px;border-top:2px solid var(--studio-subtle,#6e83a6);vertical-align:middle;margin-right:6px}.curve-legend i.draft{border-color:var(--studio-blue,#89baff)}
    .curve-presets{display:flex;gap:7px;flex-wrap:wrap;margin:0 0 16px}.curve-presets button{font-size:12px;min-height:34px;padding:6px 12px;border-radius:9px}.curve-table{display:grid;grid-template-columns:36px 1fr 1fr;align-items:center;gap:8px 10px;margin:12px 0 16px}.curve-table .heading{font-size:12px;color:var(--studio-subtle,#98a5bc);padding-bottom:2px}.curve-point-label{font-size:12px;font-weight:600;color:var(--studio-active,#b4d6ff)}.curve-number{position:relative;display:flex;align-items:center;border:1px solid var(--studio-edge,#26334a);border-radius:8px;background:var(--studio-field,#0c1321);padding-right:8px;font-size:12px;color:var(--studio-subtle,#98a5bc)}
    .curve-number input{width:100%;min-width:0;border:0;background:transparent;padding:7px 8px;color:var(--studio-text,#e9f0ff);text-align:right;font-size:13px;font-variant-numeric:tabular-nums;appearance:textfield;-moz-appearance:textfield}.curve-number input::-webkit-inner-spin-button{appearance:none}.curve-error{font-size:12px;color:var(--studio-warning,#ffc49f);line-height:1.65;margin:10px 0;min-height:18px}.curve-note{font-size:12px;color:var(--studio-subtle,#98a5bc);line-height:1.65;margin:12px 0 14px}
    .advanced-card input:focus-visible,.advanced-card select:focus-visible{outline:2px solid var(--studio-blue,#89baff);outline-offset:2px}.advanced-card button:disabled,.advanced-card select:disabled,.advanced-card input:disabled{cursor:not-allowed;opacity:.45}
    @media(max-width:1100px){.advanced-card{padding:22px 18px}}
    @media(max-width:660px){.advanced-card{padding:18px}.curve-chart-wrap{padding:12px}.advanced-meta{width:100%;margin:0}.curve-table{gap:6px}}
  `;
  document.head.append(style);
}

/**
 * Mounts the independent backing-key and curve editors.
 *
 * Required containers: #extraSources, #advancedExtras, #advancedCurves.
 * getContext() returns {kind, info, epoch, busy}. These editors never write on
 * connect/read. onBusyChange may lock the host page while a request is running.
 *
 * client methods:
 *   readExtras() -> { [trigger]: {binding, backup:{steps,loop}, complete} }
 *   writeExtraBinding(trigger, {type,keyCode}, expectedBackup) -> entry
 *   readCurves() -> {left: eightPoints|null, right: eightPoints|null}
 *   writeCurve(side, points, expectedPoints) -> eightPoints
 * All curve points are integer 0..1000, not floating percentages.
 */
export function mountAdvanced({ client, getContext, onSelectExtra, onLog = () => {}, onBusyChange = () => {} }) {
  const extrasRoot = document.getElementById('advancedExtras');
  const curvesRoot = document.getElementById('advancedCurves');
  if (!extrasRoot || !curvesRoot) throw new Error('Missing advanced editor containers.');
  installStyles();
  const state = {
    epoch: getContext().epoch, operation: 0, busy: false,
    extras: null, extrasDrafts: {}, extraId: 0,
    curves: null, drafts: { left: null, right: null }, curveSide: 'left', curveUncertain: {},
    extrasMessage: '', extrasError: false, curvesMessage: '', curvesError: false
  };

  const refs = {};
  const safeLog = message => { try { onLog(message); } catch (_) { /* optional host callback */ } };
  const context = () => getContext();
  const connected = () => context().kind === 'connected';
  const canAct = () => connected() && !state.busy && !context().busy;
  const originalFor = () => state.extras?.[state.extraId];
  const draftFor = () => state.extrasDrafts[state.extraId];
  const pairEnabled = () => !!context().info?.capabilities.extraPair;
  let pairing = null;
  const keyboardEnabled = () => !context().instant || !!context().info?.capabilities.keyboard;

  function setMessage(section, message, error = false) {
    state[`${section}Message`] = message;
    state[`${section}Error`] = error;
  }

  function download(filename, data) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const anchor = element('a', { href: url, download: filename });
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function run(section, task, onError, progress = 'Processing…') {
    if (!canAct()) return;
    const epoch = context().epoch;
    const kind = context().kind;
    const operation = ++state.operation;
    state.busy = true;
    setMessage(section, progress);
    onBusyChange(true); render();
    const valid = () => operation === state.operation && epoch === context().epoch && kind === context().kind;
    try {
      const result = await task();
      if (!valid()) return;
      if (typeof result === 'function') result();
    } catch (error) {
      if (!valid()) return;
      if (onError) onError();
      setMessage(section, error?.message || 'Communication did not complete. Please read again.', true);
      safeLog(error?.message || 'Advanced settings communication failed.');
    } finally {
      if (operation === state.operation) {
        state.busy = false; onBusyChange(false); render();
      }
    }
  }

  async function readExtras() {
    return run('extras', async () => {
      const data = await client.readExtras();
      if (!data || typeof data !== 'object') throw new Error('No back paddle settings received. Please read again.');
      return () => {
        state.extras = copy(data); state.extrasDrafts = {};
        for (const item of EXTRA_KEYS) if (data[item.id]?.binding) state.extrasDrafts[item.id] = editableBinding(data[item.id]);
        const count = EXTRA_KEYS.filter(item => data[item.id]?.complete).length;
        setMessage('extras', count < EXTRA_KEYS.length ? 'Some buttons failed to read. Please read again.' : '', count < EXTRA_KEYS.length);
      };
    }, () => {
      state.extras = null;
      state.extrasDrafts = {};
    }, 'Reading…');
  }

  function openExtras() {
    if (!state.extras && canAct()) return readExtras();
    renderExtras();
  }

  function liveBinding(entry) {
    return entry?.complete && !needsReplacement(entry, keyboardEnabled());
  }

  function editExtra(patch) {
    const entry = originalFor();
    if (!canAct() || !entry?.complete) return;
    const current = draftFor() || { type: 1, keyCode: null,
      triggerMode: entry.backup.loop.triggerMode, loopMode: entry.backup.loop.loopMode };
    const draft = { ...current, ...patch };
    if ('keyCode' in patch && !patch.secondKey) delete draft.secondKey;
    state.extrasDrafts[state.extraId] = draft;
    if (liveBinding(entry) && !equal(draft, editableBinding(entry)) &&
        [0, 1].includes(draft.triggerMode) && [0, 1].includes(draft.loopMode)) return applyExtra();
    renderExtras();
  }

  async function applyExtra() {
    const id = state.extraId;
    const entry = originalFor();
    const binding = draftFor();
    if (!entry?.complete || !binding || !canAct()) return;
    if (![1, 2].includes(binding.type) || ![0, 1].includes(binding.triggerMode) || ![0, 1].includes(binding.loopMode)) return;
    const outputTable = binding.type === 2 ? KEYBOARD_OUTPUTS : GAMEPAD_OUTPUTS;
    if (binding.keyCode !== 0 && !Object.prototype.hasOwnProperty.call(outputTable, binding.keyCode)) return;
    if (binding.type === 2 && !keyboardEnabled()) return;
    if (equal(binding, editableBinding(entry))) return;
    const original = copy(entry.backup);
    return run('extras', async () => {
      const actual = await client.writeExtraBinding(id, copy(binding), original);
      if (!actual?.complete || !actual.binding || (binding.keyCode !== 0 && actual.binding.type !== binding.type) || actual.binding.keyCode !== binding.keyCode
        || actual.binding.secondKey !== binding.secondKey || actual.backup?.loop?.triggerMode !== binding.triggerMode || actual.backup?.loop?.loopMode !== binding.loopMode) {
        throw new Error('Binding result could not be confirmed; some settings may have been written. Please read again and verify this button.');
      }
      return () => {
        state.extras[id] = copy(actual); state.extrasDrafts[id] = editableBinding(actual);
        const name = EXTRA_KEYS.find(key => key.id === id).name;
        setMessage('extras', name + ' saved to controller');
        safeLog(`Back paddle ${id} binding verified by readback.`);
      };
    }, () => {
      state.extras[id].complete = false;
      delete state.extrasDrafts[id];
    }, 'Saving…');
  }

  async function readCurves() {
    return run('curves', async () => {
      const data = await client.readCurves();
      if (!data || typeof data !== 'object') throw new Error('No curve data received. Please read again.');
      return () => {
        state.curves = { left: data.left ? copy(data.left) : null, right: data.right ? copy(data.right) : null };
        state.drafts = copy(state.curves);
        state.curveUncertain = {};
        setMessage('curves', 'Curves loaded. 8 points per side at 0.1% precision; any side that did not read completely stays read-only.');
      };
    });
  }

  function currentCurveError() {
    const points = state.drafts[state.curveSide];
    if (!points) return '';
    try { validateCurvePoints(points); return ''; }
    catch (error) { return error.message; }
  }

  const queued = new Set();
  const syncCurves = liveSync(async () => {
    const epoch = context().epoch;
    for (const side of queued) {
      if (epoch !== context().epoch || !connected()) break;
      queued.delete(side);
      if (!equal(state.drafts[side], state.curves?.[side])) await applyCurve(side);
    }
  }, () => context().busy || state.busy);
  function editedCurve(delay = 0) {
    const side = state.curveSide;
    const error = currentCurveError();
    const dirty = !equal(state.drafts[side], state.curves[side]);
    if (error || !dirty) queued.delete(side);
    else { queued.add(side); syncCurves.schedule(delay, true); }
    setMessage('curves', error || (dirty ? (syncCurves.pending ? 'Syncing…' : 'Read-Only Lock is ON — unlock in top bar to write curve.') : 'Matches controller.'), !!error);
    renderCurves();
  }
  async function applyCurve(side = state.curveSide) {
    if (!state.curves?.[side] || !state.drafts[side] || state.curveUncertain[side] || !canAct()) return;
    let points;
    try { points = validateCurvePoints(state.drafts[side]); }
    catch (error) { setMessage('curves', error.message, true); render(); return; }
    const expected = copy(state.curves[side]);
    return run('curves', async () => {
      const actual = await client.writeCurve(side, points, expected);
      if (!equal(actual, points)) throw new Error('Curve readback mismatch. Some control points may have been written; please read again.');
      return () => {
        state.curves[side] = copy(actual); state.drafts[side] = copy(actual);
        setMessage('curves', '8-point curve written and verified by readback for this side.');
        safeLog(`${side === 'left' ? 'Left' : 'Right'} Stick 8-point curve verified.`);
      };
    }, () => { state.curveUncertain[side] = true; });
  }

  function buildExtras() {
    const read = button('Read Again', readExtras);
    const tabs = element('div', { class: 'extra-tabs', role: 'group', 'aria-label': 'Select button' });
    for (const key of EXTRA_KEYS) {
      const tab = element('button', { class: 'binding-key', 'data-extra': key.id, 'aria-label': key.name },
        element('strong', {}, key.name), element('span', { 'aria-hidden': true }, '→'), element('b'));
      tab.onclick = () => {
        if (!canAct()) return;
        pairing = null;
        state.extraId = key.id;
        if (!state.extrasError) setMessage('extras', '');
        refs.sequence.open = false;
        onSelectExtra();
      };
      tabs.append(tab);
    }
    const picker = element('div');
    const tools = element('div', { class: 'binding-tools' });
    refs.pair = element('button', { id: 'extraPair', type: 'button' }, 'Gamepad Chord');
    refs.pair.onclick = () => {
      if (!pairEnabled() || !canAct()) return;
      pairing = pairing ? null : { id: state.extraId, epoch: context().epoch, first: null };
      renderExtras();
    };
    refs.pickOutput = mountOutputPicker(picker, tools, keyCode => {
      if (!pairing || !keyCode) {
        pairing = null;
        return editExtra({ type: 1, keyCode });
      }
      if (!pairing.first || pairing.first === keyCode) {
        pairing.first = pairing.first ? null : keyCode;
        return renderExtras();
      }
      const first = pairing.first;
      pairing = null;
      editExtra({ type: 1, keyCode: first, secondKey: keyCode });
    });
    const keyboard = element('button', { id: 'extraKeyboard', 'aria-haspopup': 'dialog' }, 'Map Keyboard');
    keyboard.onclick = () => {
      if (!canAct() || !keyboardEnabled()) return;
      const id = state.extraId;
      const epoch = context().epoch;
      const draft = draftFor();
      pickKeyboard({
        source: EXTRA_KEYS.find(key => key.id === id).name,
        firstKey: draft?.type === 2 ? draft.keyCode : 0,
        secondKey: draft?.type === 2 ? draft.secondKey : 0,
        allowPair: pairEnabled(),
        saveLabel: 'OK',
        onSave(keyCode, secondKey) {
          if (id !== state.extraId || epoch !== context().epoch || !keyboardEnabled()) return;
          pairing = null;
          editExtra({ type: 2, keyCode, secondKey });
        }
      });
    };
    tools.append(refs.pair, keyboard);

    function choiceRow(label, field, labels) {
      const options = element('div', { class: 'extra-options', role: 'group', 'aria-label': label });
      labels.forEach((text, value) => {
        const choice = element('button', { 'data-setting': field, value }, text);
        choice.onclick = () => editExtra({ [field]: value });
        options.append(choice);
      });
      return element('div', { class: 'extra-option-row' }, element('span', {}, label), options);
    }
    const apply = button('Save Binding', applyExtra, 'accent');
    const restore = button('Undo Changes', () => {
      if (!canAct()) return;
      if (originalFor()?.binding) state.extrasDrafts[state.extraId] = editableBinding(originalFor());
      else delete state.extrasDrafts[state.extraId];
      renderExtras();
    });
    refs.extraCurrent = element('h2');
    refs.extraPreview = element('div', { class: 'binding-preview' });
    refs.extraCount = element('span');
    refs.extraStatus = element('span', { role: 'status', id: 'extraStatus' });
    refs.extraSequence = element('pre', { class: 'extra-sequence' });
    refs.sequence = element('details', { class: 'extra-sequence-details' },
      element('summary', {}, 'View Original Binding'), refs.extraSequence);
    refs.extraHint = element('p', { class: 'extra-hint' });
    refs.extraManual = element('div', { class: 'extra-manual' },
      element('div', { class: 'binding-actions' }, restore, apply));
    refs.extraOptions = element('div', { class: 'extra-settings' },
      choiceRow('Trigger Mode', 'triggerMode', ['Press', 'Hold']),
      choiceRow('Output Mode', 'loopMode', ['Once', 'Repeat']));
    Object.assign(refs, { extraRead: read, extraTabs: tabs, keyboard,
      extraApply: apply, extraRestore: restore });
    document.getElementById('extraSources').replaceChildren(
      element('div', { class: 'binding-heading' },
        element('div', { class: 'binding-info' }, element('h2', {}, 'Back Paddles & Extra Bumpers'), refs.extraCount, refs.extraStatus),
        element('div', { class: 'binding-actions' }, read)),
      tabs);
    extrasRoot.replaceChildren(
      element('div', { class: 'binding-heading' }, refs.extraCurrent),
      refs.extraPreview, picker, tools, refs.extraOptions, refs.extraHint, refs.sequence, refs.extraManual);
  }

  function buildChart() {
    const chart = svgElement('svg', { viewBox: '0 0 420 270', class: 'curve-chart', role: 'img', 'aria-label': '8-point radial sensitivity curve: input magnitude on X-axis, output magnitude on Y-axis' });
    for (let i = 0; i <= 5; i++) {
      const x = 42 + i * 70, y = 230 - i * 40;
      chart.append(svgElement('line', { x1: x, y1: 30, x2: x, y2: 230, stroke: '#e5edde' }));
      chart.append(svgElement('line', { x1: 42, y1: y, x2: 392, y2: y, stroke: '#e5edde' }));
      chart.append(svgElement('text', { x, y: 248, 'text-anchor': 'middle' }, String(i * 20)));
      chart.append(svgElement('text', { x: 32, y: y + 3, 'text-anchor': 'end' }, String(i * 20)));
    }
    chart.append(svgElement('text', { x: 217, y: 268, 'text-anchor': 'middle' }, 'Input Magnitude %'));
    chart.append(svgElement('text', { x: 42, y: 16 }, 'Output Magnitude %'));
    refs.curveBaseline = svgElement('polyline', { fill: 'none', stroke: 'var(--studio-subtle,#6e83a6)', 'stroke-width': 2, 'stroke-dasharray': '4 4' });
    refs.curveLine = svgElement('polyline', { fill: 'none', stroke: 'var(--studio-blue,#89baff)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' });
    refs.curveDots = svgElement('g');
    chart.append(refs.curveBaseline, refs.curveLine, refs.curveDots);
    return chart;
  }

  function buildCurves() {
    const read = button('Read Both Curves', readCurves);
    const exportCurve = button('Export This Side', () => {
      const side = state.curveSide;
      if (!canAct() || !state.curves?.[side]) return;
      download(`CE40U-${side === 'left' ? 'Left' : 'Right'}-Stick-Curve-Backup.json`, {
        format: 'ce40u-curve-backup', version: 1, source: context().kind,
        exportedAt: new Date().toISOString(), device: context().info, side,
        units: '0.1 percent', points: copy(state.curves[side])
      });
      setMessage('curves', 'Exported read values for this side (unapplied draft changes excluded).'); render();
    });
    const tabs = element('div', { class: 'curve-tabs', role: 'group', 'aria-label': 'Select curve stick' });
    for (const [side, label] of [['left', 'Left Stick'], ['right', 'Right Stick']]) tabs.append(button(label, () => {
      if (state.busy) return;
      state.curveSide = side; render();
    }));
    const presets = element('div', { class: 'curve-presets' });
    for (const preset of Object.values(PRESETS)) presets.append(button(preset.label, () => {
      if (!canAct() || !state.curves?.[state.curveSide]) return;
      state.drafts[state.curveSide] = preset.points(); editedCurve();
    }));
    const experimental = element('div', { class: 'u2-curve-presets' },
      element('strong', {}, '8-Point Curve Presets · Curve Only'),
      element('p', {}, 'A is steadier near center; F makes response proportional to stick deflection.'));
    const profileButtons = element('div', { class: 'u2-profile-buttons' });
    refs.profileButtons = [];
    for (const preset of U2_CURVE_PRESETS) {
      const choice = button(`${preset.id} · ${preset.label}`, () => {
        if (!canAct() || !state.curves?.[state.curveSide] || state.curveUncertain[state.curveSide]) return;
        state.drafts[state.curveSide] = copy(preset.points);
        editedCurve();
      });
      choice.dataset.u2Curve = preset.id;
      refs.profileButtons.push(choice);
      profileButtons.append(choice);
    }
    experimental.append(profileButtons);
    const table = element('div', { class: 'curve-table' }, element('span', { class: 'heading' }, 'Point'),
      element('span', { class: 'heading' }, 'Input X'), element('span', { class: 'heading' }, 'Output Y'));
    refs.curveInputs = [];
    for (let i = 0; i < 8; i++) {
      table.append(element('span', { class: 'curve-point-label' }, `P${i + 1}`));
      for (const axis of ['x', 'y']) {
        const input = element('input', { type: 'number', min: 0, max: 100, step: 0.1,
          'aria-label': `Point ${i + 1} ${axis === 'x' ? 'input' : 'output'} magnitude percent`,
          on: { input: event => {
            const side = state.curveSide;
            if (!canAct() || !state.drafts[side]) return;
            const text = event.target.value.trim();
            const value = Number(text);
            const tenths = Math.round(value * 10);
            if (!text || !Number.isFinite(value) || Math.abs(value * 10 - tenths) > 1e-7 || value < 0 || value > 100) {
              queued.delete(side);
              state.drafts[side][i][axis] = null;
              setMessage('curves', 'Enter a value between 0 and 100 with at most one decimal place.', true); renderCurves(); return;
            }
            state.drafts[side][i][axis] = tenths;
            editedCurve(270);
          } }
        });
        refs.curveInputs.push({ input, i, axis });
        table.append(element('div', { class: 'curve-number' }, input, element('span', {}, '%')));
      }
    }
    const restore = button('Revert Side Draft', () => {
      if (!canAct() || !state.curves?.[state.curveSide]) return;
      state.drafts[state.curveSide] = copy(state.curves[state.curveSide]); editedCurve();
    });
    refs.curveRead = read; refs.curveExport = exportCurve; refs.curveTabs = tabs; refs.curvePresets = presets; refs.curveRestore = restore;
    refs.curveStatus = element('p', { class: 'advanced-status', role: 'status' });
    refs.curveError = element('p', { class: 'curve-error', role: 'status' });
    refs.curveWarning = element('p', { class: 'curve-note' });
    curvesRoot.replaceChildren(element('section', { class: 'advanced-card' },
      element('h2', {}, 'Response Curve'),
      element('p', { class: 'advanced-intro' }, 'A steeper curve makes output change faster as you deflect the stick. Edits auto-sync when writes are unlocked.'),
      element('div', { class: 'advanced-actions' }, read, exportCurve, element('span', { class: 'advanced-meta' }, '8 points per side / Radial curve')),
      element('div', { class: 'advanced-controls' }, tabs, refs.curveStatus,
        element('div', { class: 'curve-chart-wrap' }, buildChart(), element('div', { class: 'curve-legend' },
          element('span', {}, element('i'), 'Read value'), element('span', {}, element('i', { class: 'draft' }), 'Draft'))),
        presets, table, refs.curveError, refs.curveWarning, experimental,
        element('div', { class: 'advanced-actions' }, restore),
        element('p', { class: 'advanced-help' }, 'Input values must strictly increase, and the final point must be 100% input and 100% output.'))));
  }

  function renderExtras() {
    const ctx = context();
    const entry = originalFor();
    const draft = draftFor();
    if (!ctx.editingExtra || !pairEnabled() || pairing?.id !== state.extraId || pairing?.epoch !== ctx.epoch || !entry?.complete) pairing = null;
    const pairLabel = value => [value.keyCode, value.secondKey].filter(Boolean).map(code =>
      value.type === 2 ? labelFor(2, code) : gamepadLabel(code)).join(' + ');
    const protectedBinding = needsReplacement(entry, keyboardEnabled());
    const allowed = canAct() && !!entry?.complete;
    const manual = !!entry?.complete && !liveBinding(entry);
    const item = EXTRA_KEYS.find(key => key.id === state.extraId);
    const count = EXTRA_KEYS.filter(key => state.extras?.[key.id]?.complete).length;
    refs.extraCount.textContent = state.extras ? count + ' / 6' : '';
    refs.extraRead.disabled = !canAct() || !!pairing;
    refs.extraRead.textContent = state.extras || ctx.instant ? 'Re-read Paddles' : 'Read Paddles';
    [...refs.extraTabs.children].forEach((node, index) => {
      const key = EXTRA_KEYS[index];
      const info = state.extras?.[key.id];
      const value = info?.binding;
      const output = !info?.complete ? '—' : !value ? 'Macro' : value.secondKey ? pairLabel(value) :
        value.type === 2 ? 'Key ' + labelFor(value.type, value.keyCode) : gamepadLabel(value.keyCode) || 'Custom';
      node.lastElementChild.textContent = output;
      node.setAttribute('aria-pressed', String(ctx.editingExtra && state.extraId === key.id));
      node.setAttribute('aria-description', 'Current output ' + output);
      node.disabled = !canAct() || !info;
    });
    refs.extraCurrent.textContent = pairing
      ? (pairing.first ? gamepadLabel(pairing.first) + ' + choose another button' : 'Choose two buttons to fire together')
      : item.name + ' Output';
    refs.extraPreview.hidden = !!pairing;
    const output = draft ? pairLabel(draft) || 'Disabled' : entry?.complete ? 'Macro' : '—';
    refs.extraPreview.textContent = item.name + '  →  ' + output;
    refs.pair.hidden = !pairEnabled();
    refs.pair.disabled = !allowed;
    refs.pair.textContent = pairing ? 'Cancel Chord' : 'Gamepad Chord';
    refs.pair.setAttribute('aria-pressed', String(!!pairing || (draft?.type === 1 && !!draft.secondKey)));
    const selected = draft?.type === 1 ? draft : {};
    refs.pickOutput(pairing ? pairing.first : selected.keyCode, allowed, pairing ? null : selected.secondKey);
    refs.keyboard.hidden = !keyboardEnabled();
    refs.keyboard.disabled = !allowed;
    refs.keyboard.setAttribute('aria-pressed', String(draft?.type === 2));
    refs.keyboard.textContent = draft?.type === 2 ? pairLabel(draft) : 'Map Keyboard';
    const loop = draft || entry?.backup?.loop;
    for (const option of refs.extraOptions.querySelectorAll('button')) {
      option.disabled = !!pairing || !allowed || !draft || (draft.type === 2 && !keyboardEnabled());
      option.setAttribute('aria-pressed', String(loop?.[option.dataset.setting] === Number(option.value)));
    }
    refs.sequence.hidden = !entry?.complete;
    const sequence = backupSteps(entry).filter(step => step.keyCode && step.endFlag !== 1);
    const lines = sequence.map(step => labelFor(step.keyType === 1 ? 2 : 1, step.keyCode) +
      ' · Hold ' + step.durationMs + ' ms · Delay ' + step.delayMs + ' ms');
    if (!lines.length) lines.push('Disabled');
    if (entry?.complete) {
      const {triggerMode, loopMode} = entry.backup.loop;
      lines.push((['Press', 'Hold'][triggerMode] || 'Unknown trigger mode') + ' · ' +
        (['Once', 'Repeat'][loopMode] || 'Unknown output mode'));
    }
    refs.extraSequence.textContent = lines.join('\n');
    refs.extraHint.hidden = !entry || (entry.complete && !protectedBinding);
    refs.extraHint.textContent = entry?.complete ? 'Confirming replacement will clear the original binding.' : 'This button read did not complete. Please read again.';
    refs.extraManual.hidden = !manual;
    const changed = !!draft && !equal(draft, editableBinding(entry));
    const validLoop = draft && [0, 1].includes(draft.triggerMode) && [0, 1].includes(draft.loopMode);
    const table = draft?.type === 2 ? KEYBOARD_OUTPUTS : GAMEPAD_OUTPUTS;
    const validOutput = draft && (draft.keyCode === 0 || Object.hasOwn(table, draft.keyCode));
    refs.extraApply.disabled = !!pairing || !allowed || !changed || !validLoop || !validOutput ||
      (draft.type === 2 && !keyboardEnabled());
    refs.extraApply.textContent = protectedBinding ? 'Confirm Replace' : 'Save Binding';
    refs.extraRestore.disabled = !allowed || !changed;
    refs.extraStatus.textContent = pairing ? 'Select two buttons to save together' : state.extrasMessage ||
      (ctx.editingExtra && protectedBinding ? 'Confirm before replacing' : '');
    refs.extraStatus.classList.toggle('binding-error', state.extrasError);
  }

  function renderChart() {
    const side = state.curveSide;
    const draft = state.drafts[side];
    const baseline = state.curves?.[side];
    const coordinate = point => `${42 + point.x * .35},${230 - point.y * .2}`;
    const path = points => points ? [{ x: 0, y: 0 }, ...points].map(coordinate).join(' ') : '';
    refs.curveBaseline.setAttribute('points', path(baseline));
    refs.curveLine.setAttribute('points', path(draft));
    refs.curveDots.replaceChildren(...(draft || []).map(point => svgElement('circle', {
      cx: 42 + point.x * .35, cy: 230 - point.y * .2, r: 4.2, fill: 'var(--studio-blue,#89baff)', stroke: '#eff6ff', 'stroke-width': 2
    })));
  }

  function renderCurves() {
    const side = state.curveSide;
    const points = state.drafts[side];
    const baseline = state.curves?.[side];
    const allowed = canAct() && !!baseline && !state.curveUncertain[side];
    refs.curveRead.disabled = !canAct() || syncCurves.pending;
    refs.curveExport.disabled = !canAct() || !baseline;
    [...refs.curveTabs.children].forEach((node, index) => {
      const selected = side === (index ? 'right' : 'left');
      node.classList.toggle('selected', selected); node.setAttribute('aria-pressed', String(selected)); node.disabled = state.busy;
    });
    for (const item of refs.curveInputs) {
      item.input.disabled = !allowed;
      if (document.activeElement !== item.input || !allowed) item.input.value = points?.[item.i]?.[item.axis] != null ? pointLabel(points[item.i][item.axis]) : '';
    }
    for (const node of refs.curvePresets.children) node.disabled = !allowed;
    for (const node of refs.profileButtons) {
      node.disabled = !allowed;
      const preset = U2_CURVE_PRESETS.find(p => p.id === node.dataset.u2Curve);
      node.setAttribute('aria-pressed', String(!!points && equal(points, preset.points)));
    }
    const error = currentCurveError();
    refs.curveError.textContent = state.curveUncertain[side] ? 'Last write result could not be confirmed. Re-read the curve before editing.'
      : points ? error : 'Read the complete curve first before editing and applying.';
    refs.curveWarning.textContent = points && points.some((point, index) => index && point.y < points[index - 1].y)
      ? 'Note: Output magnitude decreases in part of the curve, which may reduce output as deflection increases. Confirm this is intended before applying.'
      : points && points[7].y !== 1000 ? 'Note: The final output point is not 100%, so full-scale output may not be reached.' : 'These 8 points scale radial magnitude only and do not alter X/Y direction independently.';
    const changed = !!points && !equal(points, baseline);
    refs.curveRestore.disabled = !allowed || !changed;
    refs.curveStatus.hidden = !state.curvesMessage;
    refs.curveStatus.textContent = state.curvesMessage;
    refs.curveStatus.classList.toggle('error', state.curvesError);
    renderChart();
  }

  function render() {
    if (state.epoch !== context().epoch) { reset(); return; }
    renderExtras(); renderCurves();
  }

  function reset() {
    queued.clear(); syncCurves.reset();
    state.operation++; state.epoch = context().epoch;
    const wasBusy = state.busy;
    Object.assign(state, { busy: false, extras: null, extrasDrafts: {},
      curves: null, drafts: { left: null, right: null }, curveUncertain: {}, extrasMessage: '', curvesMessage: '', extrasError: false, curvesError: false });
    if (wasBusy) onBusyChange(false);
    render();
  }

  buildExtras(); buildCurves(); render();
  function keyboardOutputs() {
    return Object.values(state.extras || {}).filter(entry => entry.complete && entry.binding?.type === 2)
      .flatMap(({ binding }) => [binding.keyCode, binding.secondKey]);
  }
  return { reset, render, drain: syncCurves.drain, openExtras, keyboardOutputs, isBusy: () => state.busy };
}
