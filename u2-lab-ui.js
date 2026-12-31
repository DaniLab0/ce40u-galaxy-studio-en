import {batchesPerMs, LEGACY_HZ} from './u2-codec.js?v=47';
import {mountFactory, factoryBusy} from './calibration-ui.js?v=47';
import {mountAdvanced} from './advanced-calibration.js?v=47';
import {mountCustomCenter} from './center-calibration.js?v=47';
import {mountLatency} from './u2-latency.js';
import {mountAuto} from './u2-auto.js?v=47';
import {capture07, captureTimeline, freshRate} from './u2-lab07.js?v=47';
import {axisSteps} from './u2-analysis.js?v=47';

const axes = ['Left X', 'Left Y', 'Right X', 'Right Y'];
const fmt = n => n < 1000 ? Math.round(n) + ' ms' : (n / 1000).toFixed(2) + ' s';
const layout = `
  <section id="labFactoryPanel" hidden></section>
  <section id="labAdvanced" hidden></section>
  <div id="labCenterDraft" class="tune-row" hidden>
    <span id="labDraftNote" role="status"></span>
    <div class="tune-actions">
      <button type="button" id="labDraftUndo" class="button button-ghost">Discard Draft</button>
      <button type="button" id="labDraftApply" class="button button-accent">Apply Advanced Calibration</button>
    </div>
  </div>
  <section id="labCustomCenter" aria-label="Custom Center" hidden></section>
  <p id="labGuard" class="tune-invalid" hidden></p>
  <section id="labBurst" hidden>
    <div class="tune-row"><h3>High-Speed Recording</h3><span>512 samples</span></div>
    <p>When using a stick trigger, release both sticks first and wait for the prompt before pushing.</p>
    <div class="lab-opts">
      <label>Recording Start Trigger<select id="labTrigger">
        <option value="0">Start immediately</option><option value="3277">Any axis &gt; 10%</option>
        <option value="16384">Any axis &gt; 50%</option><option value="26214">Any axis &gt; 80%</option>
      </select></label>
      <label>Sample Interval<select id="labStride">
        ${[1, 2, 4, 8, 16, 32, 64, 128].map(n => `<option value="${n}">${n === 1 ? 'Every sample' : 'Every ' + n + ' samples'}</option>`).join('')}
      </select></label>
      <button class="button button-accent" id="labRecord">Start Recording</button>
    </div>
    <p id="labETA"></p>
  </section>
  <section id="labAuto" hidden></section>
  <section id="labLatency" hidden></section>
  <div id="labRunning" hidden>
    <div class="tune-row"><strong id="labPhase" role="status"></strong><button class="button button-outline" id="labCancel">Cancel</button></div>
    <progress id="labProgress" max="512" value="0"></progress>
  </div>
  <div id="labNote" role="status" hidden></div>
  <section id="labResult" hidden>
    <div class="tune-row"><h3 id="labResultTitle"></h3>
      <button class="button button-outline" id="labSave">Export 512-Frame CSV</button>
    </div>
    <p id="labResultInfo"></p>
    <div class="tune-row lab-key"><span><i></i>Before &nbsp;<i></i>After</span>
      <div role="group" aria-label="View recorded axis">${axes.map((name, i) => `<button data-lab-axis="${i}">${name}</button>`).join('')}</div>
    </div>
    <p id="labStepsInfo"></p>
    <div id="labPlot"></div>
    <p id="labSaveHint"></p>
  </section>`;

export function burstCsv({capture, tune, profile, kind, includeTiming = profile.labVersion >= 10, includeUsbTrace = profile.labVersion >= 12}) {
  const {frames, rate, stride, trigger, peak, drops} = capture;
  const {shape, revision} = profile, cfg = tune.config;
  const keys = ['lx', 'ly', 'rx', 'ry'];
  const head = ['test', 'frame', 'cycles', 'elapsed_us', 'adc4', 'adc5', 'adc7', 'adc8',
    ...keys.map(k => k + '_before_q15'), ...keys.map(k => k + '_after_q15'),
    'mode', 'adc_khz', 'stride', 'trigger_q15', 'dropped_min', 'peak_us', 'revision',
    'left', 'right', 'left_window', 'right_window', 'left_threshold', 'right_threshold',
    'shape_revision', 'flags', ...keys.map(k => k + '_center_q15'), 'left_soft_q15', 'right_soft_q15',
    ...['left', 'right'].flatMap(side => Array.from({length: 8}, (_, i) => side + '_rim_' + i + '_q15'))];
  const params = [tune.mode, rate, stride, trigger, drops, peak, tune.revision,
    cfg.left, cfg.right, cfg.leftWindow, cfg.rightWindow, cfg.leftThreshold, cfg.rightThreshold,
    revision, shape.flags, ...shape.center, ...shape.soft, ...shape.rim.flat()];
  if (cfg.usbHz) {
    head.push('usb_target_hz', 'left_step_q15', 'right_step_q15', 'left_snap', 'right_snap',
      'usb_window_cycles', 'usb_completed', 'usb_repeated_batches', 'usb_completed_hz');
    params.push(cfg.usbHz, cfg.leftStep, cfg.rightStep, cfg.leftSnap, cfg.rightSnap,
      capture.usbCycles, capture.usbCompleted, capture.usbRepeated, capture.usbHz);
  }
  if (cfg.leftRadial !== undefined) {
    head.push('left_radial', 'left_turn', 'right_radial', 'right_turn');
    params.push(cfg.leftRadial, cfg.leftTurn, cfg.rightRadial, cfg.rightTurn);
  }
  const clockHz = capture.clockHz ?? LEGACY_HZ;
  const timeline = captureTimeline(frames);
  if (includeTiming) {
    head.push('clock_hz', 'processed_batches', 'mean_us', 'fresh_hz_window', 'lab_version');
    params.push(clockHz, capture.processed, capture.mean,
      freshRate(capture).toFixed(2), tune.firmware ?? (tune.latency ? '0.19' : cfg.leftRadial !== undefined ? '0.18' : '0.' + profile.labVersion));
    keys.forEach((name, axis) => {
      const steps = axisSteps(frames, axis);
      head.push(name + '_changes', name + '_min_delta_q15', name + '_mode_delta_q15', name + '_mode_count');
      params.push(steps.changes, steps.minimum, steps.mode, steps.mode === null ? null : steps.frequency);
    });
  }
  const trace = capture.timing;
  if (includeUsbTrace) {
    head.push('usb_stream_valid', 'usb_waited', 'usb_wait_fresh', 'usb_jump_count', 'usb_skipped_batches',
      'usb_max_repeat_run', 'usb_mean_age_us', 'usb_peak_age_us', 'usb_mean_ready_us', 'usb_peak_wait_us',
      'usb_window_start', 'usb_event_count', 'event_number', 'event_batch', 'event_delta', 'event_sample_cycles',
      'event_publish_cycles', 'event_queue_cycles', 'event_complete_cycles', 'event_wait_cycles');
    params.push(trace?.valid, trace?.waited, trace?.recovered, trace?.jumps, trace?.skipped,
      trace?.longest, trace?.meanAge, trace?.peakAge, trace?.meanReady, trace?.peakWait, trace?.start, trace?.events.length);
  }
  // Event order is independent of the decimated stick samples in the same CSV.
  function eventColumns(i) {
    if (!includeUsbTrace) return [];
    const e = trace?.events[i];
    return e ? [i + 1, e.id, e.delta, e.sample, e.published, e.queued, e.completed, e.wait] : Array(8).fill('');
  }
  const rows = frames.map(({cycles, raw, before, after}, i) => [
    kind, i + 1, cycles, (timeline[i] / (clockHz / 1e6)).toFixed(3),
    ...raw, ...before, ...after, ...params, ...eventColumns(i)].join(','));
  return [head.join(','), ...rows].join('\r\n') + '\r\n';
}

// Plot the real pre/post samples at their capture times, even across a DWT wrap.
function drawPlot(el, {frames, elapsed}, axis) {
  const times = captureTimeline(frames);
  const limit = times.at(-1) || 1;
  const values = frames.flatMap(f => [f.before[axis], f.after[axis]]);
  const range = Math.max(0.01, Math.ceil(Math.max(...values.map(Math.abs)) * 100 / 32767) / 100);
  const points = key => frames.map((f, i) =>
    (60 + times[i] / limit * 819).toFixed(2) + ',' + (104 - f[key][axis] * 84 / 32767 / range).toFixed(2)).join(' ');
  const max = Math.round(range * 100) + '%';
  el.innerHTML = `<svg viewBox="0 0 900 226" role="img" aria-label="${axes[axis]} before and after capture, vertical range plus/minus ${max}">
    <path class="lab-grid" d="M60 20H879 M60 104H879 M60 188H879 M265 20V188 M470 20V188 M674 20V188"/>
    <g text-anchor="end"><text x="50" y="25">+${max}</text><text x="50" y="109">0</text><text x="50" y="193">−${max}</text></g>
    <text x="60" y="217">0 ms</text><text x="879" y="217" text-anchor="end">${fmt(elapsed)}</text>
    <polyline class="lab-pre" points="${points('before')}"/>
    <polyline class="lab-post" points="${points('after')}"/>
  </svg>`;
}

export function mountLab07(root, base, measure, profiles, run, runFactory, legend = false) {
  root.innerHTML = layout;
  const el = id => root.querySelector('#lab' + id);
  const group = q => [...root.querySelectorAll(q)];
  const factory = mountFactory(el('FactoryPanel'), legend, runFactory);
  const plots = group('[data-lab-axis]');
  let tab = 2, axis = 0, profile, tune, busy, tuneDirty, last, operation, hardware, slot, responseValues;
  const advanced = mountAdvanced(el('Advanced'), run, legend, (record, name) => {
    if (!record && last?.kind === 'burst') return;
    last = record;
    el('Result').hidden = !record || tab !== 8;
    if (record) results(name);
  });
  let draftError = '';
  el('DraftUndo').onclick = () => {
    if (!advanced.hasDraft || !confirm('Discard pending Advanced Calibration changes? Saved calibration stays intact.')) return;
    advanced.undo();
    render();
  };
  el('DraftApply').onclick = async () => {
    draftError = '';
    const error = await advanced.apply();
    draftError = error || '';
    render();
  };
  const latency = mountLatency(el('Latency'), run);
  const customCenter = mountCustomCenter(el('CustomCenter'), run, legend);
  const auto = mountAuto(el('Auto'), run, burstCsv);

  function graph() {
    plots.forEach((b, i) => b.setAttribute('aria-pressed', String(i === axis)));
    if (!last) return;
    const c = last.capture;
    drawPlot(el('Plot'), c, axis);
    const info = el('StepsInfo');
    info.hidden = last.kind !== 'burst';
    if (info.hidden) return;
    const steps = axisSteps(c.frames, axis);
    const mode = steps.mode === null ? 'tie' : steps.mode + ' counts (' + steps.frequency + '×)';
    const delta = steps.changes ? steps.changes + ' changes · min nonzero step ' + steps.minimum + ' counts · most common ' + mode : 'no changes';
    info.textContent = axes[axis] + ' · step-to-step change · ' + delta +
      (c.stride > 1 ? '. Select "Every sample" to inspect sample by sample.' : '') + (c.drops ? ' Dropped samples detected — retest.' : '');
  }
  function results(name = 'High-Speed Recording') {
    const c = last.capture;
    el('ResultTitle').textContent = name + ' · 512 frames';
    el('ResultInfo').textContent = fmt(c.elapsed) +
      (c.usbHz === undefined ? '' : ' · Polling ' + c.usbHz + ' Hz · Effective updates ' + Math.round(freshRate(c)) + ' Hz') +
      (c.drops ? ' · Incomplete capture — retest.' : '');
    graph();
  }
  function render() {
    if (!profile) return;
    const lock = busy || !!operation || factoryBusy(hardware?.state);
    const ok = tune.status === 7, rate = tune.config.rate;
    el('FactoryPanel').hidden = tab !== 0;
    factory.sync(hardware, busy, tuneDirty, !!profile.shape.layers);
    el('Burst').hidden = tab !== 1;
    base.hidden = tab !== 2;
    profiles.hidden = profile.labVersion < 15 || (tab !== 2 && tab !== 5 && tab !== 7);
    profiles.querySelector('[data-editor]').hidden = tab !== 5;
    profiles.querySelector('[data-turbo-editor]').hidden = tab !== 7;
    measure.hidden = tab !== 3;
    el('Latency').hidden = tab !== 6;
    latency.sync(profile, tune, lock, tuneDirty);
    el('Auto').hidden = tab !== 4;
    const reason = !ok ? 'Waiting for controller to be ready.' : tuneDirty ? 'Apply or revert Stick Feel changes first.' : '';
    el('Advanced').hidden = tab !== 8;
    advanced.sync(profile, tune, lock, reason, slot, factoryBusy(hardware?.state));
    el('CustomCenter').hidden = tab !== 9;
    const hasDraft = tab === 9 && advanced.hasDraft;
    el('CenterDraft').hidden = !hasDraft;
    if (!hasDraft) draftError = '';
    if (hasDraft) {
      el('DraftUndo').disabled = lock;
      el('DraftApply').disabled = !advanced.canApply;
      const note = el('DraftNote');
      if (lock) note.textContent = 'Applying Advanced Calibration…';
      else if (draftError || reason) note.textContent = draftError || reason;
      else if (advanced.canApply) note.textContent = 'Advanced Calibration has unsaved changes. Apply or discard before adjusting Custom Center.';
      else note.textContent = 'Finish the remaining steps in Advanced Calibration, or discard the draft.';
    }
    const centerGuard = hasDraft ? 'Finish or discard the Advanced Calibration draft above first.' : reason;
    customCenter.sync(profile, tune, lock, centerGuard, slot, factoryBusy(hardware?.state), responseValues);
    if (tab === 4 && profile.labVersion >= 9) auto.sync({profile, tune, lock, compact: legend, reason});
    el('Result').hidden = !last || tab !== (last.kind === 'burst' ? 1 : 8);
    el('Record').disabled = lock || !!reason;
    el('Trigger').disabled = el('Stride').disabled = lock;
    el('ETA').textContent = 'At ' + rate + ' kHz/axis, estimated capture is ' + fmt(512 * Number(el('Stride').value) / batchesPerMs(rate)) +
      '. ' + (+el('Trigger').value ? 'Waits up to 10 s for raw stick movement before recording.' : 'Starts immediately when clicked.');
    el('Guard').hidden = tab !== 1 || !reason;
    el('Guard').textContent = reason;
    el('Note').hidden = tab !== 1 || !el('Note').textContent;
    el('Running').hidden = !operation;
    el('Cancel').disabled = !!operation?.signal.aborted;
  }
  function progress(phase, n, total) {
    el('Phase').textContent = phase === 'waiting' ? 'Waiting for stick trigger…' :
      phase === 'recording' ? 'Recording on device · ' + n + ' / ' + total :
      phase === 'reading' ? 'Capture complete — you can release sticks. Reading · ' + n + ' / ' + total : phase;
    if (n === undefined || phase === 'waiting') el('Progress').removeAttribute('value');
    else { el('Progress').max = total; el('Progress').value = n; }
  }
  el('Record').onclick = async () => {
    if (!profile || busy || operation || tuneDirty) return;
    const controller = operation = new AbortController();
    const {signal} = controller, current = profile, prev = tune;
    const trigger = +el('Trigger').value, stride = +el('Stride').value;
    const note = el('Note');
    note.textContent = '';
    progress('Preparing capture…');
    render();
    try {
      const capture = await run(device => capture07(device, {
        stride, rate: prev.config.rate, labVersion: current.labVersion, revision: current.revision,
        tuneRevision: prev.revision, trigger, signal,
        onProgress: (...args) => { if (controller === operation && !signal.aborted) progress(...args); }
      }), controller);
      if (controller !== operation) return;
      signal.throwIfAborted();
      last = {kind: 'burst', capture, tune: prev, profile: current};
      results();
      note.textContent = 'Read back all 512 frames. Select an axis to inspect or export CSV.';
      note.classList.remove('tune-invalid');
    } catch (e) {
      if (controller !== operation) return;
      note.textContent = signal.aborted ? 'Capture cancelled.' : e.message;
      note.classList.toggle('tune-invalid', !signal.aborted);
    } finally {
      if (controller === operation) { operation = null; render(); }
    }
  };
  plots.forEach((b, i) => b.onclick = () => { axis = i; graph(); });
  el('Stride').onchange = el('Trigger').onchange = render;
  el('Cancel').onclick = () => {
    operation?.abort();
    progress('Cancelling capture…');
    render();
  };
  el('Save').onclick = () => {
    if (!last) return;
    const link = document.createElement('a');
    const url = URL.createObjectURL(new Blob([burstCsv(last)], {type: 'text/csv;charset=utf-8'}));
    link.href = url;
    link.download = (legend ? 'ZDU01' : 'CE40U') + '-U2-' + last.kind + '-512-' + Date.now() + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return {
    showInput(trace) { if (tab === 9) customCenter.showTrace(trace); else factory.showInput(trace); },
    get centerOpen() { return tab === 9 && this.calibrationOpen && !document.hidden; },
    get centerDirty() { return customCenter.dirty; },
    get factoryOpen() { return tab === 0 && this.calibrationOpen && !!hardware?.web && !document.hidden; },
    get calibrationOpen() { return (tab === 0 || tab === 8 || tab === 9) && !!profile && !root.closest('[hidden]'); },
    get supportsCustomCenter() { return customCenter.supported; },
    leaveCenter: customCenter.leave,
    select(index) {
      if (profile && tab !== index) {
        tab = index;
        render();
      }
    },
    sync(snapshot, v, locked, changed, physical, targetSlot, values) {
      responseValues = values;
      root.hidden = !snapshot;
      profile = snapshot;
      tune = v;
      hardware = physical;
      slot = targetSlot;
      busy = locked;
      tuneDirty = changed;
      if (!profile) {
        factory.sync(null, true, false);
        el('CenterDraft').hidden = true;
        advanced.disconnect();
        customCenter.disconnect();
        operation?.abort();
        auto.disconnect();
        latency.disconnect();
        operation = last = null;
        el('Note').textContent = '';
        axis = 0;
        tab = 2;
        base.hidden = measure.hidden = false;
        return;
      }
      render();
    }
  };
}
