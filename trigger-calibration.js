import {decodeSettings} from './u2-codec.js?v=42';
import {readShape, sameShape, transfer} from './u2-lab07.js?v=42';
import {changeProfile, readProfiles, REFERENCE_CHANGED} from './u2-profiles.js?v=42';
import {captureRest, capturePresses, limitsWithDeadzone, readTriggers} from './u2-triggers.js?v=42';
import {CLEAR_T1, describeT1, captureT1, prepareT1, readT1} from './legend-trigger-t1.js?v=42';
import {assertWritable} from './safety.js';

const same = (a, b) => a.length === b.length && a.every((n, i) => n === b[i]);

// F12 sends the stick shape together with both trigger limits. It requires
// center and rim enabled. A disabled, all-zero center is already an identity
// transform. Never activate stored nonzero offsets or a disabled rim.
function jointShape(shape) {
  if (shape.layers || (shape.flags & 5) === 5) return shape;
  if ((shape.flags & 4) && shape.center.every(n => n === 0)) return {...shape, flags: shape.flags | 1};
  throw new Error('Current stick calibration cannot be preserved as-is. Trigger calibration stopped — check stick calibration first.');
}

async function classicSnapshot(device, signal) {
  const tune = decodeSettings(await transfer(() => device.receiveFeatureReport(6), signal));
  const shape = await readShape(device, signal);
  const bank = await readProfiles(device, signal);
  const input = await readTriggers(device, signal);
  if (bank.revision !== tune.revision || input.mode !== tune.mode || !input.ready || tune.status !== 7 ||
      [1, 2, 3, 4, 10, 11, 12, 14].includes(input.factoryState)) {
    throw new Error('Controller is not ready or stick calibration is active. Try again later.');
  }
  if (bank.result === REFERENCE_CHANGED || [6, 7, 9].includes(input.factoryState)) {
    throw new Error('Verify stick calibration status before calibrating triggers.');
  }
  if (bank.profileVersion < 25 || tune.labVersion !== shape.labVersion || bank.labVersion !== tune.labVersion) {
    throw new Error('This firmware does not support this trigger calibration mode.');
  }
  return {tune, shape, bank, limits: input.limits, joint: jointShape(shape.shape)};
}

export async function measureTriggerTravel(device, kind, signal, phase, update, finish) {
  if (kind === 'legend') {
    assertWritable();
    return captureT1(device, signal, phase, update, finish);
  }
  if (kind !== 'classic') throw Error('Update Ultimate Legend to Trigger T1 firmware first.');
  const previous = await classicSnapshot(device, signal);
  const mode = previous.tune.mode;
  const rest = await captureRest(device, mode, signal, readTriggers);
  phase('Press LT and RT all the way down 3 times each. Pause briefly at the bottom, then fully release.');
  const measured = await capturePresses(device, mode, rest, signal, update, readTriggers);
  return {kind, previous, limits: limitsWithDeadzone(measured)};
}

export async function saveTriggerTravel(device, {kind, previous, limits}, signal) {
  assertWritable();
  if (kind === 'legend') {
    signal.throwIfAborted();
    return prepareT1(device, previous, limits, signal);
  }
  let snapshot;
  try {
    snapshot = await classicSnapshot(device, signal);
  } catch (error) {
    // No write has been attempted. Let the player retry without disconnecting.
    error.rejected = true;
    throw error;
  }
  const {tune, shape, bank, limits: active, joint} = snapshot;
  if (tune.mode !== previous.tune.mode || bank.revision !== previous.bank.revision ||
      shape.revision !== previous.shape.revision || !sameShape(shape.shape, previous.shape.shape) ||
      !same(active, previous.limits)) {
    const error = new Error('Controller settings changed. Please capture again.');
    error.rejected = true;
    throw error;
  }
  return changeProfile(device, bank, shape.revision, 5, 0, {mode: tune.mode, shape: joint, limits}, signal);
}

export function mountTriggerCalibration(root, run) {
  root.innerHTML = `
    <p data-trigger-intro></p>
    <p data-trigger-note></p><p data-trigger-record hidden></p>
    <div class="trigger-travel-meters">
      ${['Left Trigger LT', 'Right Trigger RT'].map(name => `<label>${name}
        <progress aria-label="${name} travel" max="255" value="0"></progress><strong>0 / 3</strong>
      </label>`).join('')}
    </div>
    <p data-trigger-progress role="status"></p>
    <p data-trigger-preview hidden></p>
    <div class="tune-actions">
      <button type="button" data-trigger-start class="button button-accent">Start Capture</button>
      <button type="button" data-trigger-finish class="button button-accent" hidden>Finish Calibration</button>
      <button type="button" data-trigger-cancel class="button button-outline" hidden>Cancel Capture</button>
      <button type="button" data-trigger-save class="button button-accent" hidden>Save Calibration</button>
      <button type="button" data-trigger-clear class="button button-outline" hidden>Restore Auto-Detect</button>
    </div>`;
  const q = key => root.querySelector('[data-trigger-' + key + ']');
  const meters = [...root.querySelectorAll('progress')];
  let visible = false, kind, epoch, locked = false, job, draft;
  function progress(values = [0, 0], counts = [0, 0]) {
    meters.forEach((meter, i) => {
      meter.value = values[i];
      meter.nextElementSibling.textContent = kind === 'legend' ? (counts[i] ? 'Detected' : 'Waiting') : counts[i] + ' / 3';
    });
  }
  function status(message, error = false) {
    q('progress').textContent = message;
    q('progress').classList.toggle('tune-invalid', error);
  }
  function render() {
    const t1 = kind === 'legend', old = kind === 'legacyLegend';
    q('intro').textContent = t1
      ? 'Switch both triggers to Long Travel, release LT and RT completely, then start calibration.'
      : old
        ? 'This Ultimate Legend firmware does not support standalone trigger calibration.'
        : 'Measures release and full-press travel for both triggers with ~4% start deadzone. Keeps current stick calibration.';
    q('start').textContent = t1 ? 'Start Calibration' : 'Start Capture';
    q('cancel').textContent = t1 ? 'Cancel Calibration' : 'Cancel Capture';
    q('start').hidden = t1 && !!job;
    q('finish').hidden = !t1 || !job || job.saving;
    q('finish').disabled = !job?.ready || !!job?.finish;
    q('record').hidden = !t1;
    q('clear').hidden = !t1 || !!draft || !!job;
    q('clear').disabled = locked || !visible;
    q('note').textContent = t1
      ? 'Saves to the active profile automatically when finished. Travel limits are shared across all profiles while deadzones stay per profile.'
      : old
        ? 'Update Ultimate Legend to 0.4 (Rumble R2 · Trigger T1) and reconnect.'
        : kind === 'classic'
          ? 'Trigger calibration applies to all profiles. On a blank board, first save creates Profile 1 from current settings.'
          : 'Update to Galaxy Firmware with trigger calibration support first.';
    q('start').disabled = !visible || !kind || locked || !!job || old;
    q('cancel').hidden = !job || job.saving;
    q('save').hidden = !draft || t1;
    q('save').disabled = locked || !!job;
    q('preview').hidden = !draft || t1;
    q('preview').textContent = !draft ? '' : draft.kind === 'legend'
      ? 'Travel to save  ' + describeT1(draft.limits)
      : 'Measured release and full-press travel for both triggers.';
  }
  q('start').onclick = async () => {
    if (!kind || !visible || locked || job) return;
    if (kind === 'legend') {
      try { assertWritable(); } catch (error) { status(error.message, true); return; }
    }
    draft = null;
    const current = job = {control: new AbortController()};
    const signal = current.control.signal;
    const model = kind;
    progress();
    status('Release both triggers completely and keep them still.');
    render();
    try {
      const result = await run(device => measureTriggerTravel(device, model, signal, text => {
        if (job === current && !signal.aborted) status(text);
      }, (values, counts) => {
        if (job !== current || signal.aborted) return;
        progress(values, counts);
        if (model === 'legend') { current.ready = counts.every(Boolean); render(); return; }
        if (counts.every(n => n === 3)) status('Release both triggers — verifying resting position.');
      }, () => current.finish), current.control, false);
      if (job !== current || signal.aborted) return;
      draft = result;
      if (model === 'legend') {
        job = null;
        render();
        await q('save').onclick();
      } else status('Capture complete. Click "Save Calibration" to apply.');
    } catch (error) {
      if (job === current) {
        progress();
        status(signal.aborted ? 'Cancelled — existing settings unchanged.' : error.message, !signal.aborted);
      }
    } finally {
      if (job === current) { job = null; render(); }
    }
  };
  q('finish').onclick = () => { if (job?.ready) { job.finish = true; render(); } };
  q('cancel').onclick = () => { if (job && !job.saving) job.control.abort(); };
  q('save').onclick = async () => {
    if (!draft || !visible || locked || job) return;
    try { assertWritable(); } catch (error) { status(error.message, true); return; }
    const current = job = {control: new AbortController(), saving: true};
    const requested = draft;
    status('Writing and verifying both triggers…');
    render();
    try {
      const saved = await run(device => saveTriggerTravel(device, requested, current.control.signal),
        current.control, true);
      if (job === current) {
        if (requested.kind === 'legend') q('record').textContent = 'Current travel  ' + describeT1(requested.limits);
        status(requested.kind === 'classic'
          ? 'Trigger calibration saved to controller.'
          : 'Saved and verified travel limits on Profile ' + saved.savedSlot + '. Deadzones unchanged.');
      }
    } catch (error) {
      if (job === current) status(error.message || 'Save unconfirmed — reconnect and verify.', true);
    } finally {
      if (job === current) { job = draft = null; render(); }
    }
  };
  q('clear').onclick = async () => {
    if (kind !== 'legend' || locked || job || !visible) return;
    try { assertWritable(); } catch (error) { status(error.message, true); return; }
    if (!confirm('Clear fixed calibration on both triggers and save the active profile? Afterwards, release both triggers, replug the controller, and press each trigger fully once.')) return;
    const current = job = {control: new AbortController(), saving: true};
    render();
    status('Clearing and verifying calibration…');
    try {
      await run(d => prepareT1(d, null, CLEAR_T1, current.control.signal), current.control, true, 'Restore Trigger Auto-Detect');
      if (job === current) {
        q('record').textContent = 'Current travel  Auto-detect travel';
        status('Cleared. Release both triggers, replug the controller, and press each fully once.');
      }
    } catch (e) { if (job === current) status(e.message, true); }
    finally { if (job === current) { job = null; render(); } }
  };
  return {
    sync(shown, model, session, busy) {
      if (visible !== shown || epoch !== session || kind !== model) {
        job?.control.abort();
        job = draft = null;
        kind = model;
        progress();
        status('');
        q('record').textContent = '';
        if (shown && model === 'legend') queueMicrotask(async () => {
          if (job || epoch !== session || !visible) return;
          try {
            const current = await run(d => readT1(d), new AbortController(), false);
            if (current.learning) throw Error('Previous calibration did not finish. Release triggers and replug controller.');
            if (!job && epoch === session && visible) q('record').textContent = 'Current travel  ' + describeT1(current.bounds);
          } catch (e) { if (epoch === session && visible && !job) status(e.message, true); }
        });
      }
      visible = shown; kind = model; epoch = session; locked = busy;
      render();
    }
  };
}
