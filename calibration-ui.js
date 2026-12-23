import {liveSync} from './live-sync.js';

const STORAGE_KEY = 'ce40u-studio-stick-calibration-backup-v1';
const AXES = Object.freeze([
  { index: 0, label: 'Left Stick X' },
  { index: 1, label: 'Left Stick Y' },
  { index: 2, label: 'Right Stick X' },
  { index: 3, label: 'Right Stick Y' }
]);
const clone = value => JSON.parse(JSON.stringify(value));
const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);
function hasStoredBackup() {
  try { return !!localStorage.getItem(STORAGE_KEY); } catch (_) { return false; }
}

function element(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key === 'on') for (const [event, handler] of Object.entries(value)) node.addEventListener(event, handler);
    else if (value !== null && value !== undefined) node.setAttribute(key, String(value));
  }
  for (const child of children.flat()) if (child !== null && child !== undefined) node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  return node;
}

function installStyles() {
  if (document.getElementById('stick-calibration-style')) return;
  const style = element('style', { id: 'stick-calibration-style' });
  style.textContent = `
    .calibration-card{padding:26px;border:1px solid var(--line,#35413b);border-radius:9px;background:#202725;box-shadow:0 8px 28px #0003;color:#dce6df}
    .calibration-card h2{margin:5px 0 9px;color:#e2ebe3;font-size:20px;font-weight:560}.calibration-card h3{margin:0;font-size:13px;color:#e2ebe3}
    .calibration-intro,.calibration-help{font-size:11px;line-height:1.65;color:#9aa89f;margin:0 0 13px}.calibration-kicker{font-size:9px;letter-spacing:.13em;color:#9caf9f}.calibration-toolbar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:14px 0}.calibration-status{font-size:10px;line-height:1.6;color:#b1c1b5;background:#202c27;border-radius:5px;padding:9px 11px;margin:12px 0;white-space:pre-line}.calibration-status.error{color:#e4bd7c;background:#352b1d}
    .calibration-axis-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.calibration-axis{border:1px solid #35413b;border-radius:7px;background:#191f1d;padding:14px}.calibration-axis header{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:11px}.calibration-tag{font-size:9px;color:#a8c6af;background:#293b30;border-radius:99px;padding:4px 8px}.calibration-tag.unset{background:#3a3021;color:#e0bd81}
    .calibration-values{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.calibration-values label{display:block;font-size:9px;color:#a8b7ac}.calibration-values input{box-sizing:border-box;width:100%;margin-top:5px;border:1px solid #3c4942;border-radius:5px;background:#151a19;color:#e0e9e2;padding:8px;font:inherit;font-size:12px;font-variant-numeric:tabular-nums}.calibration-values input:focus-visible{outline:2px solid #db8444;outline-offset:2px}.calibration-axis-actions{display:flex;gap:7px;flex-wrap:wrap;margin-top:11px}.calibration-axis-actions .button{font-size:9px;min-height:29px;padding:6px 9px}.calibration-axis-actions .calibration-restore{margin-left:auto}.calibration-global-help{border-top:1px solid #35413b;margin-top:17px;padding-top:11px}
    @media(max-width:760px){.calibration-card{padding:23px 18px}.calibration-axis-grid{grid-template-columns:1fr}}body[data-theme="night"] .calibration-axis{background:#1b241f;border-color:#3c4b41}body[data-theme="night"] .calibration-values input{background:#18201c;border-color:#435348;color:#d9e8da}
  `;
  document.head.append(style);
}

export function mountCalibration({ client, getContext, onFeedback = () => {}, onBusyChange = () => {} } = {}) {
  const root = document.getElementById('stickCalibration');
  if (!root) throw new Error('Missing calibration container #stickCalibration.');
  installStyles();
  const state = { built: false, current: null, original: null, drafts: null, status: '', error: false, busy: false, uncertain: false, refs: {} };
  const context = () => { try { return getContext?.() || {}; } catch { return {}; } };
  const connected = () => context().kind === 'connected';
  const feedback = message => { try { onFeedback(message); } catch (_) {} };
  const setStatus = (message, error = false) => { state.status = message; state.error = error; };
  const edited = new Set();
  const writes = liveSync(async () => {
    const epoch = context().epoch;
    for (const index of edited) {
      if (epoch !== context().epoch || state.uncertain || !connected()) break;
      edited.delete(index);
      if (!rangeError(AXES[index])) await applyAxis(index);
    }
  }, () => state.busy || context().busy);
  function queueAxis(axis, delay = 300) {
    const error = rangeError(axis);
    if (error) edited.delete(axis.index);
    else {
      edited.add(axis.index);
      writes.schedule(delay, true);
    }
    setStatus(error || (changed(axis.index) ? (writes.pending ? axis.label + ' syncing…' : 'Read-Only Lock is ON — unlock in top bar to write calibration.') : 'Matches controller.'), !!error);
    render();
  }

  function persistBackup() {
    if (!state.original) throw new Error('Please read the current calibration values first.');
    const info = context().info || {};
    const backup = {
      format: 'ce40u-stick-calibration-backup', version: 1, savedAt: new Date().toISOString(),
      device: { name: info.name || 'CE40U', version: info.version || null, rightVersion: info.rightVersion || null, mode: Number.isInteger(info.mode) ? info.mode : null },
      units: 'unsigned 16-bit firmware counts', axes: clone(state.original)
    };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(backup)); }
    catch (_) { throw new Error('Browser could not save local calibration backup. Write canceled.'); }
    return backup;
  }

  function exportBackup() {
    let backup;
    try {
      if (state.original) backup = {
        format: 'ce40u-stick-calibration-backup', version: 1, savedAt: new Date().toISOString(),
        device: { name: context().info?.name || 'CE40U', version: context().info?.version || null, rightVersion: context().info?.rightVersion || null, mode: Number.isInteger(context().info?.mode) ? context().info?.mode : null },
        units: 'unsigned 16-bit firmware counts', axes: clone(state.original)
      };
      else {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) backup = JSON.parse(raw);
      }
    } catch (_) { backup = null; }
    if (!backup) { setStatus('No calibration backup yet. Read the controller calibration values first.', true); render(); return; }
    try {
      const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
      const anchor = element('a', { href: url, download: 'CE40U-Stick-Calibration-Backup.json' });
      document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus('Exported calibration backup.'); render();
    } catch (_) { setStatus('Browser could not export JSON.', true); render(); }
  }

  function changed(index) { return !!state.current && !!state.drafts && !equal(state.current[index], state.drafts[index]); }
  function rangeError(axis) {
    const value = state.drafts?.[axis.index];
    if (!value) return '';
    for (const field of ['min', 'mid', 'max']) {
      if (!Number.isInteger(value[field]) || value[field] < 0 || value[field] > 0xffff) return `${axis.label} calibration values must be integers between 0 and 65535.`;
    }
    if (!(value.min < value.mid && value.mid < value.max)) return `${axis.label} requires Min < Center < Max.`;
    return '';
  }

  async function run(action, successText) {
    if (state.busy || !connected()) return;
    const epoch = context().epoch;
    state.busy = true; try { onBusyChange(true); } catch (_) {}
    render();
    try {
      const result = await action();
      if (epoch !== context().epoch) return;
      if (successText) setStatus(successText);
      feedback(successText || 'Calibration action completed.');
      return result;
    } catch (error) {
      if (epoch === context().epoch) setStatus(error?.message || 'Calibration action failed.', true);
      return null;
    } finally {
      if (epoch === context().epoch) {
        state.busy = false; try { onBusyChange(false); } catch (_) {}
        render();
      }
    }
  }

  async function readAll() {
    if (!client) return;
    edited.clear(); writes.reset(); state.uncertain = false;
    const epoch = context().epoch;
    return run(async () => {
      const values = await client.readStickCalibration();
      if (epoch !== context().epoch) return;
      if (!Array.isArray(values) || values.length !== 4) throw new Error('The controller did not return complete 4-axis calibration data.');
      state.current = clone(values); state.original = clone(values); state.drafts = clone(values);
      persistBackup();
      return values;
    }, 'Read 4-axis calibration values and saved an original backup locally.');
  }

  async function applyAxis(index, target = state.drafts?.[index]) {
    if (!client || state.uncertain || !target) return;
    const axis = AXES[index]; const error = rangeError(axis);
    if (error) { setStatus(error, true); render(); return; }
    if (!changed(index)) return;
    const epoch = context().epoch;
    return run(async () => {
      persistBackup();
      let actual;
      try { actual = await client.writeStickCalibration(index, clone(target)); }
      catch (error) { if (epoch === context().epoch) { edited.clear(); state.uncertain = true; } throw error; }
      if (epoch !== context().epoch) return;
      state.current[index] = clone(actual); state.drafts[index] = clone(actual);
      return actual;
    }, `${axis.label} written and verified by readback.`);
  }

  function createView() {
    if (state.built) return;
    const card = element('section', { class: 'calibration-card' });
    card.append(element('div', { class: 'calibration-kicker', text: '4-AXIS PARAMETERS' }));
    card.append(element('h2', { text: 'Stick Calibration Data' }));
    card.append(element('p', { class: 'calibration-intro', text: 'Back up first, then adjust only the axes that need calibration. Edits auto-sync when writes are unlocked.' }));
    const actions = element('div', { class: 'calibration-toolbar' });
    const read = element('button', { type: 'button', class: 'button button-accent', text: 'Read & Back Up', on: { click: readAll } });
    const exportButton = element('button', { type: 'button', class: 'button button-outline', text: 'Export Original Backup', on: { click: exportBackup } });
    actions.append(read, exportButton); card.append(actions);
    const status = element('div', { class: 'calibration-status', role: 'status', text: 'Connect the controller, then click "Read & Back Up".' });
    card.append(status);
    const axisGrid = element('div', { class: 'calibration-axis-grid' });
    const rows = [];
    for (const axis of AXES) {
      const row = element('article', { class: 'calibration-axis' });
      const title = element('h3', { text: axis.label });
      const tag = element('span', { class: 'calibration-tag', text: 'Unread' });
      const header = element('header', {}, title, tag);
      const values = element('div', { class: 'calibration-values' });
      const inputs = {};
      for (const [field, label] of [['min', 'Min'], ['mid', 'Center'], ['max', 'Max']]) {
        const input = element('input', {
          type: 'number', min: 0, max: 65535, step: 1, inputmode: 'numeric',
          placeholder: 'Unread',
          'aria-label': `${axis.label} ${label}`,
          on: { input: event => {
            if (!state.drafts || state.busy || state.uncertain) return;
            const value = event.target.valueAsNumber;
            state.drafts[axis.index][field] = Number.isFinite(value) ? value : null;
            state.drafts[axis.index].calibrated = true;
            queueAxis(axis);
          } }
        });
        inputs[field] = input; values.append(element('label', {}, label, input));
      }
      const calibrated = element('span', { class: 'calibration-help' });
      const restore = element('button', { type: 'button', class: 'button button-outline calibration-restore', text: 'Restore Read Value', on: { click: () => {
        if (!state.original || !state.current || state.busy) return;
        state.drafts[axis.index] = clone(state.original[axis.index]);
        queueAxis(axis, 0);
      } } });
      const axisActions = element('div', { class: 'calibration-axis-actions' }, restore);
      row.append(header, values, calibrated, axisActions); axisGrid.append(row);
      rows.push({ axis, tag, inputs, calibrated, restore });
    }
    card.append(axisGrid);
    card.append(element('p', { class: 'calibration-help calibration-global-help', text: 'Adjust one axis at a time and check stick position after applying.' }));
    root.replaceChildren(card);
    state.refs = { read, exportButton, status, rows };
    state.built = true;
  }

  function render() {
    createView();
    const ctx = context(); const refs = state.refs;
    const usable = connected();
    refs.read.disabled = !usable || state.busy || writes.pending;
    refs.exportButton.disabled = !state.original && !hasStoredBackup() && !state.busy;
    refs.status.textContent = state.status || (usable ? 'Click "Read & Back Up" to load current values.' : 'Connect via USB to read.');
    refs.status.classList.toggle('error', !!state.error);
    for (const row of refs.rows) {
      const index = row.axis.index; const current = state.current?.[index]; const draft = state.drafts?.[index];
      const canEdit = usable && !!draft && !state.busy && !state.uncertain;
      for (const field of ['min', 'mid', 'max']) {
        row.inputs[field].disabled = !canEdit;
        if (document.activeElement !== row.inputs[field] || !canEdit) row.inputs[field].value = draft?.[field] ?? '';
      }
      row.tag.textContent = current ? (current.calibrated ? 'Calibrated' : 'Uncalibrated') : 'Unread';
      row.tag.classList.toggle('unset', !current?.calibrated);
      const validation = rangeError(row.axis);
      row.calibrated.textContent = validation || (current && draft && !equal(current, draft) ? 'Unwritten changes.' : 'Valid range: 0–65535.');
      row.restore.disabled = !usable || !state.original || !draft || state.busy || state.uncertain || equal(draft, state.original[index]);
    }
  }

  function reset() {
    edited.clear(); writes.reset();
    state.current = null; state.original = null; state.drafts = null; state.status = ''; state.error = false; state.uncertain = false; state.busy = false;
    try { onBusyChange(false); } catch (_) {}
    render();
  }

  render();
  return { render, reset, drain: writes.drain };
}
