/* CE40U Studio personal workspace.
 * This module never talks to the controller. It stores local presets and hands
 * a validated draft to the host application, which remains responsible for
 * capability checks and every hardware write.
 */

const STORAGE_KEY = 'ce40u-studio-personal-v1';
const MAX_PRESETS = 30;
const MAX_HISTORY = 20;
const MAX_TRASH = 10;
const MAX_IMPORT_BYTES = 128 * 1024;
const THEMES = Object.freeze({
  sage: 'Sage',
  night: 'Night',
  orange: 'Warm Orange'
});
const CATEGORIES = Object.freeze({
  fps: 'FPS',
  racing: 'Racing',
  action: 'Action',
  custom: 'Custom'
});
const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const isPlain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const deepClone = value => {
  try { return JSON.parse(JSON.stringify(value)); } catch { throw new Error('Configuration contains data that cannot be saved.'); }
};
const clampText = (value, length) => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, length);
const idOf = () => {
  try { if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID(); } catch { /* use fallback */ }
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};
const dateIso = () => new Date().toISOString();
const displayValue = value => value === undefined ? 'Not provided' : value === null ? 'None' : typeof value === 'object' ? JSON.stringify(value) : String(value);

function invalid(message) { throw new Error(message); }
function validByte(value, label, allowNull = false) {
  if (allowNull && value === null) return null;
  if (!Number.isInteger(value) || value < 0 || value > 255) invalid(`${label} is not a valid byte value.`);
  return value;
}
function validPercent(value, label) {
  if (!Number.isInteger(value) || value < 0 || value > 100) invalid(`${label} must be an integer from 0 to 100.`);
  return value;
}

/**
 * Validate and clone the part of a configuration that is safe for local
 * personal presets. Unknown properties are retained so the host can preserve
 * firmware fields it does not expose yet; extras and curves are deliberately
 * omitted when captureBasic() builds a preset.
 */
export function validateBasicSettings(raw, options = {}) {
  if (!isPlain(raw)) invalid('Basic configuration must be an object.');
  const result = deepClone(raw);
  for (const group of ['stick', 'trigger']) {
    if (!isPlain(raw[group])) invalid(`Missing ${group} basic configuration.`);
    result[group] = {};
    for (const side of ['left', 'right']) {
      const pair = raw[group][side];
      if (!isPlain(pair)) invalid(`Missing ${group}.${side} basic configuration.`);
      result[group][side] = {
        ...pair,
        inner: validPercent(pair.inner, `${group}.${side}.inner`),
        outer: validPercent(pair.outer, `${group}.${side}.outer`)
      };
    }
  }
  if (hasOwn(raw, 'vibration')) {
    if (raw.vibration !== null) {
      if (!isPlain(raw.vibration)) invalid('Invalid rumble configuration format.');
      result.vibration = {
        left: validPercent(raw.vibration.left, 'vibration.left'),
        right: validPercent(raw.vibration.right, 'vibration.right')
      };
    } else result.vibration = null;
  }
  if (hasOwn(raw, 'performance')) {
    if (raw.performance === null) result.performance = null;
    else {
      if (!isPlain(raw.performance)) invalid('Invalid performance configuration format.');
      result.performance = {
        ...raw.performance,
        usbRate: validByte(raw.performance.usbRate, 'performance.usbRate', true),
        stickStep: raw.performance.stickStep === null ? null : validByte(raw.performance.stickStep, 'performance.stickStep')
      };
      if (result.performance.stickStep !== null && result.performance.stickStep < 1) invalid('Step (Output Hysteresis) must be at least 1.');
    }
  }
  if (hasOwn(raw, 'mappings')) {
    if (raw.mappings === null) result.mappings = null;
    else {
      if (!isPlain(raw.mappings)) invalid('Invalid button mapping format.');
      result.mappings = {};
      for (const [id, mapping] of Object.entries(raw.mappings)) {
        if (!/^(?:[1-9]|1[0-6])$/.test(id) || !isPlain(mapping)) invalid('Unsupported button mapping ID.');
        result.mappings[id] = {
          ...mapping,
          type: validByte(mapping.type, `mappings.${id}.type`),
          firstKey: validByte(mapping.firstKey, `mappings.${id}.firstKey`),
          secondKey: validByte(mapping.secondKey, `mappings.${id}.secondKey`)
        };
      }
    }
  }
  // These keys are intentionally excluded from personal presets. If a caller
  // passed them, dropping them is safer than suggesting that they were saved.
  if (!options.keepAdvanced) {
    delete result.extras;
    delete result.curves;
    delete result.advanced;
  }
  return result;
}

function flatten(value, prefix, out) {
  if (isPlain(value)) {
    const keys = Object.keys(value).sort();
    if (!keys.length) out.push([prefix, '{}']);
    for (const key of keys) flatten(value[key], prefix ? `${prefix}.${key}` : key, out);
    return;
  }
  if (Array.isArray(value)) { out.push([prefix, JSON.stringify(value)]); return; }
  out.push([prefix, value]);
}

/** Return a deterministic, human-readable diff between two basic drafts. */
export function diffSettings(before, after) {
  let left; let right;
  try { left = before == null ? {} : deepClone(before); } catch { left = {}; }
  try { right = after == null ? {} : deepClone(after); } catch { right = {}; }
  const a = []; const b = [];
  flatten(left, '', a); flatten(right, '', b);
  const mapA = new Map(a); const mapB = new Map(b);
  const paths = [...new Set([...mapA.keys(), ...mapB.keys()])].filter(Boolean).sort();
  const changes = [];
  for (const path of paths) {
    const av = mapA.get(path); const bv = mapB.get(path);
    if (JSON.stringify(av) !== JSON.stringify(bv)) changes.push({ path, before: av, after: bv });
  }
  return { count: changes.length, changes };
}

function modelName(value) {
  const name = value?.name || value?.model || value?.deviceModel || '';
  const text = String(name);
  if (/CE40U[-_ ]?E|CE40U\s*(?:Pro|Esports|\u7ade\u6280\u7248)\s*E/i.test(text)) return 'CE40U-E';
  if (/CE40U|ZDonGaming|\u81f4\u52a8/i.test(text)) return 'CE40U';
  return text || null;
}
function sourceLabel(source) { return source === 'device' ? 'From Controller' : source === 'demo' ? 'Demo Draft' : 'Local Draft'; }

function normalizeDevice(device) {
  if (!isPlain(device)) return null;
  const model = modelName(device);
  return {
    name: clampText(device.name || model || '', 80),
    model,
    version: clampText(device.version || '', 40),
    rightVersion: clampText(device.rightVersion || '', 40),
    mode: Number.isInteger(device.mode) ? device.mode : null
  };
}

function contextModel(context) {
  const info = context?.info;
  return modelName(info);
}

/**
 * Validate one exported preset. Kept pure so it can be exercised without a DOM.
 */
export function validatePreset(raw) {
  if (!isPlain(raw)) invalid('Preset must be an object.');
  if (raw.format !== 'ce40u-studio-personal-preset' || raw.version !== 1) invalid('This preset format is not supported by this tool.');
  const p = raw.preset;
  if (!isPlain(p)) invalid('Preset content is missing.');
  const settings = validateBasicSettings(p.settings);
  const name = clampText(p.name, 64);
  if (!name) invalid('Preset name cannot be empty.');
  if (!hasOwn(CATEGORIES, p.category)) invalid('Unsupported preset game category.');
  if (!['device', 'demo', 'local'].includes(p.source)) invalid('Unsupported preset source.');
  const category = p.category;
  const source = p.source;
  const device = normalizeDevice(p.device);
  const createdAt = typeof p.createdAt === 'string' ? p.createdAt : dateIso();
  const updatedAt = typeof p.updatedAt === 'string' ? p.updatedAt : createdAt;
  return {
    id: clampText(p.id, 80) || idOf(),
    name,
    category,
    notes: clampText(p.notes, 1200),
    settings,
    source,
    device,
    createdAt,
    updatedAt
  };
}

/** Compare a saved preset with the current context without allowing null to match any hardware. */
export function presetCompatibility(preset, context) {
  const savedModel = modelName(preset?.device);
  const currentModel = contextModel(context);
  const currentKind = context?.kind || 'offline';
  if (currentKind === 'connected' && savedModel && currentModel && savedModel !== currentModel) {
    return { ok: false, level: 'error', message: `Preset model ${savedModel} does not match connected model ${currentModel}. Load refused.` };
  }
  if (preset?.source === 'device') {
    if (currentKind === 'connected' && (!savedModel || !currentModel || savedModel !== currentModel)) {
      return { ok: false, level: 'error', message: `This preset came from ${savedModel || 'an unknown model'}, while the connected controller is ${currentModel || 'an unknown model'}. Refused to prevent cross-model writes.` };
    }
    if (currentKind === 'connected') return { ok: true, level: 'ok', message: 'Model matched. Loading only updates your local draft.' };
    return { ok: true, level: 'info', message: 'Connect a controller to load this draft.' };
  }
  if (preset?.source === 'demo' && currentKind === 'connected') {
    return { ok: true, level: 'warning', message: 'This is a demo draft. Confirming only updates your local draft and will not write to the controller automatically.' };
  }
  return { ok: true, level: 'info', message: currentKind === 'connected' ? 'Will load as a local draft. Click Apply on the main view to write.' : 'Connect a controller to load this draft.' };
}

function ensureStore(raw) {
  if (!isPlain(raw) || raw.version !== 1) invalid('Unsupported local workspace data version.');
  const themes = hasOwn(THEMES, raw.theme) ? raw.theme : 'sage';
  const nickname = clampText(raw.nickname, 40);
  if (!Array.isArray(raw.presets) || !Array.isArray(raw.history) || !Array.isArray(raw.trash)) invalid('Local workspace data structure is incomplete.');
  const presets = raw.presets.slice(0, MAX_PRESETS).map(item => validatePreset({ format: 'ce40u-studio-personal-preset', version: 1, preset: item }));
  const history = raw.history.slice(0, MAX_HISTORY).filter(item => isPlain(item)).map(item => ({
    id: clampText(item.id, 80) || idOf(), action: item.action === 'load' ? 'load' : 'save',
    presetId: clampText(item.presetId, 80), name: clampText(item.name, 64), at: typeof item.at === 'string' ? item.at : dateIso()
  }));
  const trash = raw.trash.slice(0, MAX_TRASH).filter(item => isPlain(item)).map(item => validatePreset({ format: 'ce40u-studio-personal-preset', version: 1, preset: item }));
  return { version: 1, theme: themes, nickname, presets, history, trash };
}

function injectStyle() {
  if (document.getElementById('ce40uPersonalStyle')) return;
  const style = document.createElement('style');
  style.id = 'ce40uPersonalStyle';
  style.textContent = `
.personal-panel{display:grid;grid-template-columns:minmax(250px,.78fr) minmax(340px,1.45fr);gap:18px;margin:20px 0 4px}
.personal-panel,.personal-panel *{font-family:inherit}.personal-card{background:var(--surface,#fff);border:1px solid var(--line,#e6ebe4);border-radius:11px;padding:22px;box-shadow:0 2px 4px #254d2810}.personal-card h2{font-size:17px;margin:0 0 7px;font-weight:600}.personal-card h3{font-size:12px;margin:0;color:var(--ink,#24362e)}.personal-kicker{font-size:8px;letter-spacing:1.4px;color:#91a58f;font-weight:700;margin-bottom:7px}.personal-help,.personal-card p{font-size:10px;line-height:1.75;color:var(--muted,#819087);margin:0}.personal-field{display:block;margin-top:17px}.personal-field>span{display:block;font-size:10px;color:#607660;margin-bottom:6px}.personal-field input,.personal-field select,.personal-field textarea{width:100%;border:1px solid #dce5d7;border-radius:6px;background:var(--surface,#fff);color:var(--ink,#24362e);padding:9px 10px;font:inherit;font-size:11px}.personal-field textarea{min-height:72px;resize:vertical;line-height:1.6}.personal-field input:focus,.personal-field select:focus,.personal-field textarea:focus{outline:2px solid #91bea5;outline-offset:2px}.personal-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:17px}.personal-btn{border:1px solid #dce5d7;border-radius:6px;background:transparent;color:#557359;font-size:10px;padding:8px 11px;min-height:32px}.personal-btn.primary{background:var(--green,#267358);border-color:var(--green,#267358);color:white}.personal-btn.danger{color:#9a654b}.personal-btn:disabled{opacity:.45;cursor:not-allowed}.personal-privacy{border-top:1px solid var(--line,#e6ebe4);margin-top:20px;padding-top:14px}.personal-theme-row{display:flex;gap:7px;margin-top:9px}.personal-theme{flex:1;padding:8px 4px;border:1px solid #dce5d7;border-radius:6px;background:transparent;color:#6c806c;font-size:9px}.personal-theme.selected{border-color:#78a182;background:#ebf3ea;color:#2f6847;font-weight:600}.personal-preset-list{display:flex;flex-direction:column;gap:10px;margin-top:15px}.personal-preset{border:1px solid #e1e8dc;border-radius:8px;padding:13px 14px;background:#fcfdfb}.personal-preset.pending{border-color:#7ea888;box-shadow:0 0 0 2px #e3f0e4}.personal-preset-head{display:flex;align-items:start;justify-content:space-between;gap:10px}.personal-preset-head strong{font-size:12px;line-height:1.4}.personal-preset-meta{display:flex;gap:6px;flex-wrap:wrap;margin-top:4px}.personal-tag{font-size:8px;border-radius:4px;background:#eef4eb;color:#729073;padding:3px 6px}.personal-tag.warning{background:#fcf3df;color:#9b7939}.personal-preset-notes{font-size:10px;line-height:1.6;color:#849284;margin:9px 0 0;white-space:pre-wrap;word-break:break-word}.personal-preset-actions{display:flex;gap:5px;flex-wrap:wrap;margin-top:11px}.personal-preset-actions button{font-size:9px;padding:6px 8px;min-height:28px}.personal-diff{margin-top:11px;border-top:1px dashed #dfe8dc;padding-top:9px}.personal-diff-title{font-size:10px;color:#567558;font-weight:600}.personal-diff-list{margin:7px 0 0;padding-left:16px;font-size:9px;line-height:1.8;color:#778a78;max-height:125px;overflow:auto}.personal-empty{padding:27px 10px;text-align:center;color:#9aa699;font-size:10px;line-height:1.8;border:1px dashed #dce5d8;border-radius:7px}.personal-trash{margin-top:12px;padding:10px 12px;border-radius:6px;background:#fcf7ea;color:#92743f;font-size:9px;display:flex;align-items:center;justify-content:space-between;gap:8px}.personal-history{border-top:1px solid var(--line,#e6ebe4);margin-top:18px;padding-top:14px}.personal-history-item{display:flex;justify-content:space-between;gap:8px;font-size:9px;color:#869487;padding:5px 0}.personal-editor{border:1px solid #dce7dc;border-radius:8px;padding:14px;margin-top:14px;background:#f8fbf6}.personal-editor h3{margin-bottom:3px}.personal-counter{font-size:8px;color:#9aa699;text-align:right;margin-top:4px}.personal-status{min-height:20px;margin-top:10px;font-size:10px;color:#6c806c;line-height:1.6}.personal-status.error{color:#9a654b}.personal-status.warning{color:#96723a}.personal-scope{font-size:9px;color:#96a393;margin-top:13px}.personal-file{display:none}@media(max-width:850px){.personal-panel{grid-template-columns:1fr}}@media(max-width:560px){.personal-card{padding:17px}.personal-theme-row{display:grid;grid-template-columns:1fr 1fr 1fr}.personal-preset-head{display:block}.personal-preset-actions button{font-size:10px}}
body[data-personal-theme="night"] .personal-card{background:#202a26;border-color:#37463d;box-shadow:none}body[data-personal-theme="night"] .personal-card h2,body[data-personal-theme="night"] .personal-card h3{color:#e2eee2}body[data-personal-theme="night"] .personal-field input,body[data-personal-theme="night"] .personal-field select,body[data-personal-theme="night"] .personal-field textarea{background:#18201c;border-color:#435348;color:#d9e8da}body[data-personal-theme="night"] .personal-preset{background:#1b241f;border-color:#3c4b41}body[data-personal-theme="night"] .personal-editor{background:#1b241f;border-color:#425248}body[data-personal-theme="night"] .personal-tag{background:#314438;color:#b5d3b8}body[data-personal-theme="night"] .personal-theme.selected{background:#314438;color:#cce8cf}body[data-personal-theme="night"] .personal-trash{background:#3b3321}body[data-personal-theme="night"] .personal-btn{border-color:#4b5c50;color:#c1d8c4}
body[data-personal-theme="orange"] .personal-card{border-color:#eadccc}body[data-personal-theme="orange"] .personal-btn.primary{background:#b66c38;border-color:#b66c38}body[data-personal-theme="orange"] .personal-tag{background:#f9eee3;color:#a66b43}body[data-personal-theme="orange"] .personal-theme.selected{background:#f9eee3;border-color:#d59b6b;color:#a45e32}
`;
  document.head.append(style);
}

function button(label, handler, cls = '') {
  const el = document.createElement('button'); el.type = 'button'; el.className = `personal-btn ${cls}`; el.textContent = label;
  el.addEventListener('click', handler); return el;
}
function makeField(label, control) {
  const wrap = document.createElement('label'); wrap.className = 'personal-field';
  const title = document.createElement('span'); title.textContent = label; wrap.append(title, control); return wrap;
}
function inputOf(type, value, maxLength) {
  const input = document.createElement('input'); input.type = type; input.value = value || ''; if (maxLength) input.maxLength = maxLength; return input;
}
function selectOf(options, value) {
  const select = document.createElement('select');
  for (const [key, label] of Object.entries(options)) { const option = document.createElement('option'); option.value = key; option.textContent = label; select.append(option); }
  select.value = value in options ? value : Object.keys(options)[0]; return select;
}
function prettyPath(path) {
  const names = { stick: 'Stick', trigger: 'Trigger', performance: 'Performance', mappings: 'Buttons', vibration: 'Rumble', inner: 'Inner', outer: 'Outer', usbRate: 'USB Polling Rate', stickStep: 'Step', left: 'Left', right: 'Right', firstKey: 'Primary Output', secondKey: 'Secondary Output', type: 'Type' };
  return path.split('.').map(part => names[part] || part).join(' · ');
}

export function selfcheck() {
  const sample = { stick: { left: { inner: 1, outer: 2 }, right: { inner: 3, outer: 4 } }, trigger: { left: { inner: 0, outer: 0 }, right: { inner: 0, outer: 0 } }, performance: { usbRate: 3, stickStep: 100 }, mappings: null };
  const clone = validateBasicSettings(sample);
  const diff = diffSettings(sample, { ...clone, stick: { ...clone.stick, left: { ...clone.stick.left, inner: 5 } } });
  if (diff.count !== 1) throw new Error('personal-ui selfcheck diff failed');
  const preset = validatePreset({ format: 'ce40u-studio-personal-preset', version: 1, preset: { name: 'Check', category: 'custom', settings: sample, source: 'demo' } });
  if (!preset.id || preset.settings.stick.left.inner !== 1) throw new Error('personal-ui selfcheck preset failed');
  return { ok: true, diffCount: diff.count };
}

export function mountPersonal({ getContext, captureBasic, loadBasicDraft, onFeedback, onAppearance } = {}) {
  const root = document.getElementById('personalPresets');
  if (!root) return { render() {}, reset() {} };
  injectStyle();
  let store = { version: 1, theme: 'sage', nickname: '', presets: [], history: [], trash: [] };
  let editor = null;
  let pendingLoad = null;
  let status = { text: '', kind: '' };
  let storageBroken = false;
  let storageUnreadable = false;
  let fileInput;

  const feedback = (text, kind = '') => { status = { text: String(text), kind }; onFeedback?.(String(text), kind); render(); };
  const safePersist = () => {
    if (storageUnreadable) {
      storageBroken = true;
      status = { text: 'Existing local data is corrupted or unreadable. To preserve recovery options, changes stay in memory only and were not written to storage.', kind: 'error' };
      onFeedback?.(status.text, 'error'); render(); return false;
    }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); storageBroken = false; return true; }
    catch (error) { storageBroken = true; status = { text: `Local storage failed: ${error?.name === 'QuotaExceededError' ? 'storage full' : 'write rejected by browser'}. Changes remain in this page only and were not saved.`, kind: 'error' }; onFeedback?.(status.text, 'error'); render(); return false; }
  };
  const applyAppearance = () => onAppearance?.({ theme: store.theme, nickname: store.nickname });
  const readStore = () => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      try { store = ensureStore(JSON.parse(raw)); }
      catch (error) { storageUnreadable = true; storageBroken = true; status = { text: `Could not read local workspace data: ${error?.message || 'corrupted format'}. Existing data was not overwritten.`, kind: 'error' }; onFeedback?.(status.text, 'error'); }
    } catch (error) { storageUnreadable = true; storageBroken = true; status = { text: 'Browser denied access to local workspace data. You can still use this page temporarily.', kind: 'error' }; onFeedback?.(status.text, 'error'); }
    applyAppearance();
  };
  const getCurrent = () => {
    try {
      const result = captureBasic?.();
      if (!result?.settings) return null;
      const settings = validateBasicSettings(result.settings);
      return { settings, device: normalizeDevice(result.device), source: result.source === 'device' ? 'device' : result.source === 'demo' ? 'demo' : 'local' };
    } catch (error) { feedback(error?.message || 'Current basic configuration cannot be saved.', 'error'); return null; }
  };
  const makePreset = ({ name, category, notes, current, existingId }) => {
    const prior = existingId ? store.presets.find(p => p.id === existingId) : null;
    return {
      id: existingId || idOf(), name: clampText(name, 64), category: hasOwn(CATEGORIES, category) ? category : 'custom', notes: clampText(notes, 1200),
      settings: validateBasicSettings(current.settings), source: current.source, device: normalizeDevice(current.device),
      createdAt: prior?.createdAt || dateIso(), updatedAt: dateIso()
    };
  };
  const addHistory = (action, preset) => {
    store.history.unshift({ id: idOf(), action, presetId: preset.id, name: preset.name, at: dateIso() });
    store.history = store.history.slice(0, MAX_HISTORY);
  };
  const savePreset = () => {
    if (!editor) return;
    const current = editor.current || getCurrent();
    if (!current) return;
    const name = editor.name.value.trim();
    if (!name) { editor.message.textContent = 'Please enter a preset name first.'; editor.message.className = 'personal-status error'; return; }
    try {
      const preset = makePreset({ name, category: editor.category.value, notes: editor.notes.value, current, existingId: editor.existingId });
      if (editor.existingId) {
        const index = store.presets.findIndex(item => item.id === editor.existingId);
        if (index >= 0) store.presets[index] = preset; else store.presets.unshift(preset);
      } else {
        store.presets.unshift(preset); store.presets = store.presets.slice(0, MAX_PRESETS);
      }
      addHistory('save', preset); const saved = safePersist(); editor = null; pendingLoad = null;
      if (saved) status = { text: `Saved "${preset.name}" locally.`, kind: '' };
      render();
    } catch (error) { editor.message.textContent = error?.message || 'Invalid preset content.'; editor.message.className = 'personal-status error'; }
  };
  const openEditor = (preset = null) => {
    const current = preset ? { settings: preset.settings, device: preset.device, source: preset.source } : getCurrent();
    if (!current) { feedback('Connect a controller first before saving a draft.', 'warning'); return; }
    editor = { existingId: preset?.id || null, current, name: null, category: null, notes: null, message: null };
    render();
  };
  const requestLoad = preset => {
    pendingLoad = pendingLoad === preset.id ? null : preset.id;
    status = { text: '', kind: '' };
    render();
  };
  const commitLoad = preset => {
    const context = (() => { try { return getContext?.() || {}; } catch { return {}; } })();
    if (context.busy || !context.known || context.kind !== 'connected') {
      feedback('Wait for the current operation to finish, connect the controller, and re-read settings.', 'warning'); return;
    }
    const compatibility = presetCompatibility(preset, context);
    if (!compatibility.ok) { feedback(compatibility.message, 'error'); return; }
    try {
      const current = getCurrent();
      const diff = diffSettings(current?.settings || {}, preset.settings);
      // The host receives metadata and remains the only authority that can
      // preserve unread fields or decide whether this draft is applicable.
      const accepted = loadBasicDraft?.(deepClone(preset.settings), {
        presetId: preset.id, name: preset.name, source: preset.source, device: normalizeDevice(preset.device), compatibility, diff
      });
      if (accepted === false) { feedback('The main interface refused to load this draft.', 'error'); return; }
      addHistory('load', preset); const saved = safePersist(); pendingLoad = null;
      if (saved) status = { text: `Loaded "${preset.name}" draft. ${compatibility.message}`, kind: compatibility.level === 'warning' ? 'warning' : '' };
      else status.text = `Draft loaded; ${status.text}`;
      render();
    } catch (error) { feedback(error?.message || 'Failed to load draft.', 'error'); }
  };
  const removePreset = preset => {
    const index = store.presets.findIndex(item => item.id === preset.id); if (index < 0) return;
    const [removed] = store.presets.splice(index, 1); store.trash.unshift(removed); store.trash = store.trash.slice(0, MAX_TRASH); pendingLoad = null;
    if (safePersist()) status = { text: `Moved "${removed.name}" to trash.`, kind: '' };
    render();
  };
  const undoDelete = () => {
    const recovered = store.trash.shift(); if (!recovered) return;
    store.presets.unshift(recovered); store.presets = store.presets.slice(0, MAX_PRESETS);
    if (safePersist()) status = { text: `Restored "${recovered.name}".`, kind: '' };
    render();
  };
  const exportPreset = preset => {
    try {
      const payload = JSON.stringify({ format: 'ce40u-studio-personal-preset', version: 1, exportedAt: dateIso(), preset: deepClone(preset) }, null, 2);
      const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' })); const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `CE40U-${preset.name.replace(/[^\w\-\u4e00-\u9fa5]+/g, '-').slice(0, 32) || 'preset'}.json`; document.body.append(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000); feedback(`Exported "${preset.name}" preset file.`);
    } catch (error) { feedback(error?.message || 'Export failed.', 'error'); }
  };
  const importPreset = async event => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) { feedback('Preset file exceeds 128 KB and was not imported.', 'error'); return; }
    try {
      const parsed = JSON.parse(await file.text()); const preset = validatePreset(parsed); preset.id = idOf(); preset.createdAt = dateIso(); preset.updatedAt = dateIso();
      store.presets = [preset, ...store.presets.filter(item => item.id !== preset.id)].slice(0, MAX_PRESETS);
      if (safePersist()) status = { text: `Imported "${preset.name}". Review the diff before loading.`, kind: '' };
      render();
    } catch (error) { feedback(error?.message || 'Invalid preset file format. Import canceled.', 'error'); }
  };
  const setTheme = theme => { if (!hasOwn(THEMES, theme)) return; store.theme = theme; applyAppearance(); if (safePersist()) status = { text: `Switched to ${THEMES[theme]} theme and saved locally.`, kind: '' }; render(); };
  const setNickname = input => { store.nickname = clampText(input.value, 40); applyAppearance(); if (safePersist()) status = { text: 'Device nickname updated and saved locally.', kind: '' }; render(); };

  function render() {
    if (!root.isConnected) return;
    while (root.firstChild) root.removeChild(root.firstChild);
    root.className = 'personal-panel';
    const settings = document.createElement('section'); settings.className = 'personal-card';
    const sk = document.createElement('div'); sk.className = 'personal-kicker'; sk.textContent = '06 / PERSONAL WORKSPACE'; settings.append(sk);
    const title = document.createElement('h2'); title.textContent = 'Remember your feel.'; settings.append(title);
    const help = document.createElement('p'); help.className = 'personal-help'; help.textContent = 'Save favorite base configurations as game presets. Includes deadzones, performance, and standard button mappings only (excludes back paddles and 8-point curves).'; settings.append(help);
    const nick = inputOf('text', store.nickname, 40); nick.placeholder = 'e.g., My CE40U'; nick.addEventListener('change', () => setNickname(nick)); settings.append(makeField('Device Nickname (local only)', nick));
    const themeTitle = document.createElement('div'); themeTitle.className = 'personal-field'; const themeLabel = document.createElement('span'); themeLabel.textContent = 'Theme'; themeTitle.append(themeLabel); const themeRow = document.createElement('div'); themeRow.className = 'personal-theme-row';
    for (const [key, label] of Object.entries(THEMES)) { const b = document.createElement('button'); b.type = 'button'; b.className = `personal-theme${store.theme === key ? ' selected' : ''}`; b.textContent = label; b.setAttribute('aria-pressed', String(store.theme === key)); b.addEventListener('click', () => setTheme(key)); themeRow.append(b); }
    themeTitle.append(themeRow); settings.append(themeTitle);
    if (storageBroken) { const note = document.createElement('p'); note.className = 'personal-status error'; note.textContent = 'Local storage is currently read-only. Changes remain in this page only.'; settings.append(note); }
    const context = (() => { try { return getContext?.() || {}; } catch { return {}; } })();
    const canCapture = !context.busy && context.known && context.kind === 'connected';
    const saveBtn = button('Save Current Draft', () => openEditor(), 'primary'); saveBtn.disabled = !canCapture;
    const importBtn = button('Import Preset', () => fileInput?.click());
    const actions = document.createElement('div'); actions.className = 'personal-actions'; actions.append(saveBtn, importBtn); settings.append(actions);
    const scope = document.createElement('div'); scope.className = 'personal-scope'; scope.textContent = 'Local storage · Up to 30 presets · Never uploaded'; settings.append(scope);
    if (editor) renderEditor(settings);
    const listCard = document.createElement('section'); listCard.className = 'personal-card'; const lk = document.createElement('div'); lk.className = 'personal-kicker'; lk.textContent = 'LOCAL PRESETS'; listCard.append(lk);
    const lh = document.createElement('h2'); lh.textContent = `Game Presets (${store.presets.length}/${MAX_PRESETS})`; listCard.append(lh);
    const listHelp = document.createElement('p'); listHelp.className = 'personal-help'; listHelp.textContent = 'A diff is shown before every load; confirming updates only your basic draft.'; listCard.append(listHelp);
    if (status.text) { const statusEl = document.createElement('div'); statusEl.className = `personal-status ${status.kind}`; statusEl.setAttribute('role', status.kind === 'error' ? 'alert' : 'status'); statusEl.textContent = status.text; listCard.append(statusEl); }
    const list = document.createElement('div'); list.className = 'personal-preset-list';
    if (!store.presets.length) { const empty = document.createElement('div'); empty.className = 'personal-empty'; empty.textContent = 'No local presets yet. Save one from your current draft — you can edit its name, category, and notes anytime.'; list.append(empty); }
    else for (const preset of store.presets) renderPreset(list, preset);
    listCard.append(list);
    if (store.trash.length) { const trash = document.createElement('div'); trash.className = 'personal-trash'; const t = document.createElement('span'); t.textContent = `${store.trash.length} recently deleted preset(s) in trash`; trash.append(t, button('Undo Delete', undoDelete)); listCard.append(trash); }
    const history = document.createElement('div'); history.className = 'personal-history'; const ht = document.createElement('div'); ht.className = 'personal-kicker'; ht.textContent = 'LOCAL HISTORY'; history.append(ht); const hp = document.createElement('p'); hp.className = 'personal-help'; hp.textContent = 'Tracks local save and load actions only; does not reflect current hardware state.'; history.append(hp);
    for (const item of store.history.slice(0, 6)) { const row = document.createElement('div'); row.className = 'personal-history-item'; const left = document.createElement('span'); left.textContent = `${item.action === 'load' ? 'Load' : 'Save'} · ${item.name || 'Untitled'}`; const right = document.createElement('time'); right.textContent = item.at.replace('T', ' ').slice(0, 16); row.append(left, right); history.append(row); }
    listCard.append(history); root.append(settings, listCard);
    fileInput = document.createElement('input'); fileInput.className = 'personal-file'; fileInput.type = 'file'; fileInput.accept = 'application/json,.json'; fileInput.addEventListener('change', importPreset); root.append(fileInput);
  }
  function renderEditor(host) {
    const box = document.createElement('div'); box.className = 'personal-editor'; const h = document.createElement('h3'); h.textContent = editor.existingId ? 'Edit Preset' : 'Save Current Basic Draft'; box.append(h);
    const name = inputOf('text', editor.existingId ? store.presets.find(p => p.id === editor.existingId)?.name : '', 64); name.placeholder = 'e.g., Apex Low Sens'; editor.name = name; box.append(makeField('Preset Name', name));
    const category = selectOf(CATEGORIES, editor.existingId ? store.presets.find(p => p.id === editor.existingId)?.category : 'custom'); editor.category = category; box.append(makeField('Game Category', category));
    const notes = document.createElement('textarea'); notes.maxLength = 1200; notes.placeholder = 'Note center deadzone, polling rate, feel, and target games…'; notes.value = editor.existingId ? store.presets.find(p => p.id === editor.existingId)?.notes || '' : ''; editor.notes = notes; box.append(makeField('Notes', notes));
    const counter = document.createElement('div'); counter.className = 'personal-counter'; counter.textContent = `${notes.value.length}/1200`; notes.addEventListener('input', () => { counter.textContent = `${notes.value.length}/1200`; }); box.append(counter);
    const actions = document.createElement('div'); actions.className = 'personal-actions'; actions.append(button('Save Locally', savePreset, 'primary'), button('Cancel', () => { editor = null; render(); })); box.append(actions);
    const msg = document.createElement('div'); msg.className = 'personal-status'; editor.message = msg; box.append(msg); host.append(box);
  }
  function renderPreset(list, preset) {
    const card = document.createElement('article'); card.className = `personal-preset${pendingLoad === preset.id ? ' pending' : ''}`;
    const head = document.createElement('div'); head.className = 'personal-preset-head'; const title = document.createElement('strong'); title.textContent = preset.name; head.append(title);
    const tags = document.createElement('div'); tags.className = 'personal-preset-meta'; const category = document.createElement('span'); category.className = 'personal-tag'; category.textContent = CATEGORIES[preset.category] || 'Custom'; tags.append(category); const origin = document.createElement('span'); origin.className = `personal-tag${preset.source === 'demo' ? ' warning' : ''}`; origin.textContent = `${sourceLabel(preset.source)}${preset.device?.model ? ` · ${preset.device.model}` : ''}`; tags.append(origin); head.append(tags); card.append(head);
    if (preset.notes) { const notes = document.createElement('p'); notes.className = 'personal-preset-notes'; notes.textContent = preset.notes; card.append(notes); }
    const actions = document.createElement('div'); actions.className = 'personal-preset-actions'; actions.append(button(pendingLoad === preset.id ? 'Hide Diff' : 'Diff / Load', () => requestLoad(preset), 'primary'), button('Edit', () => openEditor(preset)), button('Export', () => exportPreset(preset)), button('Delete', () => removePreset(preset), 'danger')); card.append(actions);
    if (pendingLoad === preset.id) {
      const diff = document.createElement('div'); diff.className = 'personal-diff'; let current = null; try { current = getCurrent(); } catch { /* shown below */ }
      const comparison = diffSettings(current?.settings || {}, preset.settings); const dtitle = document.createElement('div'); dtitle.className = 'personal-diff-title'; dtitle.textContent = current ? `${comparison.count} setting(s) will change` : 'No current basic draft to compare against'; card.append(dtitle);
      if (current && comparison.count) { const ul = document.createElement('ul'); ul.className = 'personal-diff-list'; for (const change of comparison.changes.slice(0, 30)) { const li = document.createElement('li'); li.textContent = `${prettyPath(change.path)}: ${displayValue(change.before)} → ${displayValue(change.after)}`; ul.append(li); } if (comparison.count > 30) { const li = document.createElement('li'); li.textContent = `${comparison.count - 30} more change(s) collapsed`; ul.append(li); } diff.append(ul); }
      const context = (() => { try { return getContext?.() || {}; } catch { return {}; } })();
      const compatibility = presetCompatibility(preset, context); const note = document.createElement('p'); note.className = `personal-status ${compatibility.level === 'error' ? 'error' : compatibility.level === 'warning' ? 'warning' : ''}`; note.textContent = compatibility.message; diff.append(note);
      const load = button('Load into Draft', () => commitLoad(preset), 'primary');
      load.disabled = !compatibility.ok || context.busy || !context.known || context.kind !== 'connected'; diff.append(load); card.append(diff);
    }
    list.append(card);
  }

  readStore();
  root._personalReset = () => { pendingLoad = null; editor = null; status = { text: '', kind: '' }; render(); };
  render();
  return {
    render,
    reset: () => root._personalReset(),
    selfcheck,
    getStore: () => deepClone(store)
  };
}

// A small browser-console check for development builds. It does not touch localStorage.
try { if (typeof window !== 'undefined') window.CE40UPersonalSelfcheck = selfcheck; } catch { /* no window in tests */ }
