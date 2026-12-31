import {batchesPerMs} from './u2-codec.js?v=47';
import {capture07, sameShape, validFormat, writeShape, readShape} from './u2-lab07.js?v=47';
import {writeShape as writeLegend, readShape as readLegend} from './legend-shape.js?v=47';
import {checkCapture} from './u2-analysis.js?v=47';
import {bindPlotZoom, createCenterEditor} from './center-editor.js?v=47';
import {newSweep, sampleSweep, drawSweep} from './outer-test.js?v=47';
import {usbGamepad} from './button-test-ui.js';
import {assertWritable} from './safety.js';

// The active F7 shape is volatile. Only an explicit save goes through F10.
// Keep the entry snapshot intact until a verified save, including disabled bits and both rims.
export function mountCustomCenter(root, run, legend) {
  const editor = createCenterEditor(root, {
    mountScope,
    sample: () => execute('sample'),
    apply: next => execute('save', next),
    preview: queue,
    restore: () => restore()
  });
  let profile, tune, slot, job, locked = true, reason = '', baseline = null;
  let queued = null, timer = null, lastWrite = 0, failed = false, visible = false;
  const supported = () => profile?.labVersion === 16 && !profile.factoryOnly && !!slot &&
    (profile.shape.layers || tune?.firmware === '0.3' || (legend && profile.factoryState !== undefined) ||
      profile.shape.rim.flat().every(v => v === 29439));
  const equal = (a, b) => sameShape(a, b, legend);
  const matches = (a, b) => a.revision === b.revision && a.labVersion === b.labVersion &&
    a.shape.center50 === b.shape.center50 && a.factoryState === b.factoryState &&
    !!a.factoryOnly === !!b.factoryOnly && equal(a.shape, b.shape);
  const dirty = () => !!baseline && (editor.dirty || !!queued || !!job?.target || !equal(baseline, profile.shape));

  function cancelQueue() {
    clearTimeout(timer); timer = null; queued = null;
  }
  function clear() {
    cancelQueue(); job?.control.abort(); job = null; baseline = null; failed = false; editor.clear();
  }
  function update() {
    if (!baseline) return;
    // A pending volatile write must not cancel pointer capture, disable sliders or steal focus.
    editor.busy(job?.kind === 'preview' ? false : locked || !!job, reason);
    editor.live(profile.shape, !!queued || job?.kind === 'preview', failed);
  }
  function schedule() {
    if (!queued || job || timer || !baseline || root.hidden || reason || locked || failed) return;
    if (equal(queued, profile.shape)) { queued = null; update(); return; }
    timer = setTimeout(() => {
      timer = null;
      if (!queued || job || !baseline || root.hidden || reason || locked || failed) return;
      const next = queued; queued = null;
      if (equal(next, profile.shape)) { update(); return; }
      lastWrite = performance.now();
      execute('preview', next);
    }, Math.max(0, 55 - (performance.now() - lastWrite)));
  }
  function queue(next) {
    if (!baseline || root.hidden || reason || (job && job.kind !== 'preview')) return;
    failed = false; queued = next; update(); schedule();
  }
  async function restore() {
    if (job || locked || reason || !baseline) return false;
    cancelQueue();
    return execute('restore', baseline);
  }
  async function execute(kind, target = null) {
    if (!baseline || root.hidden || job || locked || reason || !supported()) return false;
    if ((kind === 'sample' || kind === 'save') && (queued || failed)) return false;
    if (target) {
      try { assertWritable(); }
      catch (error) {
        cancelQueue(); failed = true; editor.message(error.message, true); update(); return false;
      }
      if (!validFormat(target, profile.labVersion, legend)) {
        failed = true; editor.message('Center or rim values are outside the controller range.', true); update(); return false;
      }
    }
    const source = profile, settings = tune, rate = settings.config.rate, destination = slot;
    const task = job = { control: new AbortController(), kind, target };
    const { signal } = task.control;
    const persist = kind === 'save';
    if (kind !== 'preview') {
      editor.message(persist ? 'Saving and verifying profile…' : target ? 'Restoring previous settings…' : 'Release both sticks and hold still for ~2 seconds.');
    }
    update();
    try {
      const data = await run(async device => {
        if (signal.aborted || root.hidden || destination !== slot || reason || !supported()) {
          throw new DOMException('Cancelled', 'AbortError');
        }
        if (target) {
          assertWritable();
          const live = await (legend ? readLegend : readShape)(device, signal);
          if (signal.aborted || root.hidden || destination !== slot || reason || !supported() || settings.revision !== tune.revision ||
              !matches(profile, source) || !matches(live, source) || live.factoryOnly || (persist && !equal(live.shape, target))) {
            throw Object.assign(Error('Controller calibration state changed. Write stopped — please read again.'), { rejected: true, centerConflict: true });
          }
          if (equal(live.shape, target)) return live;
          return (legend ? writeLegend : writeShape)(device, target, source.revision, signal, source.labVersion);
        }
        return capture07(device, {
          rate, stride: 4 * batchesPerMs(rate), revision: source.revision,
          tuneRevision: settings.revision, labVersion: source.labVersion, signal,
          isolated: !!source.shape.layers,
          onProgress: (phase, count) => {
            if (job === task && !signal.aborted) {
              editor.message((phase === 'reading' ? 'Reading resting capture' : 'Hands off sticks') + ' · ' + count + ' / 512');
            }
          }
        });
      }, task.control, persist ? true : target ? 'ram' : false);
      if (job !== task || signal.aborted || destination !== slot) return false;
      if (target) {
        if (!equal(data.shape, target) || !equal(profile.shape, target)) {
          throw Error('Controller readback mismatch. Reconnect and verify.');
        }
        failed = false;
        if (persist || kind === 'restore') {
          baseline = profile.shape; editor.applied(baseline, persist);
        }
      } else {
        if (checkCapture(data) !== 4 || data.trigger) throw Error('Resting capture sample interval mismatch. Please try again.');
        editor.setSample(data.frames.map(row => row.before), data.frames.map(row => row.after), source.shape);
      }
      return true;
    } catch (error) {
      if (job === task && !signal.aborted) {
        if (target) { cancelQueue(); failed = true; }
        editor.message(error.message, true);
      }
      return false;
    } finally {
      if (job === task) { job = null; update(); schedule(); }
    }
  }
  return {
    get supported() { return !!supported(); },
    get dirty() { return dirty(); },
    showTrace: editor.trace,
    leave() {
      if (job) return false;
      if (!dirty()) return true;
      if (!confirm('Live center adjustments are not saved yet. Restore previous center and rim before leaving this tab?')) return false;
      return restore();
    },
    sync(next, settings, busy, guard, targetSlot, calibrating, values) {
      const slotChanged = slot !== targetSlot;
      const changed = !profile || !matches(profile, next) || tune.revision !== settings.revision ||
        tune.config.rate !== settings.config.rate || slotChanged;
      const own = job?.target && !slotChanged && (job.kind === 'save' || tune?.revision === settings.revision) && equal(job.target, next.shape);
      const discarded = !!baseline && dirty();
      profile = next; tune = settings; slot = targetSlot; locked = busy;
      reason = calibrating ? 'Finish factory calibration first.' : !supported() ? 'This firmware does not support Custom Center.' : guard || '';
      const stale = baseline && ((changed && !own) || calibrating || !supported());
      if (stale) clear();
      if (root.hidden) { if (visible) editor.pause(); visible = false; return; }
      if (!baseline) {
        baseline = profile.shape; editor.load(baseline, legend, slot);
        if (stale && discarded) editor.message('Controller or profile changed — live adjustment stopped. Verify current profile and re-sample.', true);
      } else if (!visible) editor.enter();
      visible = true;
      editor.zones(values, settings.config);
      update(); schedule();
    },
    disconnect() { clear(); profile = tune = slot = null; locked = true; }
  };
}

// Local high-resolution point for tuning. The outer test follows the same USB
// report, Y convention, peak storage, drawing and scoring as the full test.
function mountScope(host) {
  host.insertAdjacentHTML('beforeend', `
    <aside class="cm-scope" aria-label="Live stick and outer-ring test">
      <div class="cm-row cm-scope-head"><h3 data-cm-stick>Left Stick</h3><span><i></i><span data-scale>Live position · ±100%</span></span></div>
      <div class="cm-scope-plot outer-plot">
        <canvas width="720" height="720" role="img" aria-label="Stick position and outer-ring radius deviation. Scroll to zoom. Outer circle matches the current zoom range."></canvas>
        <i class="cm-cursor" hidden></i>
        <div class="cm-results" hidden>Outer error<strong>—</strong><span>Min reach —</span></div>
      </div>
      <output class="cm-coords"><span>X <b>—</b></span><span>Y <b>—</b></span><span>r <b>—</b></span></output>
      <div class="cm-sweep">
        <div class="cm-row"><strong>Outer-Ring Test</strong><span data-cover>0 / 32 dirs</span></div>
        <div class="outer-key">Radius error <span>0%</span><i></i><span>15%+</span></div>
        <small data-guide>Click Start, then trace one slow circle along the outer rim.</small>
        <div class="cm-scope-actions">
          <button type="button" data-sweep>Start Outer Test</button>
          <button type="button" data-wipe>Clear</button>
        </div>
      </div>
    </aside>`);
  const root = host.querySelector('.cm-scope'), $ = s => root.querySelector(s);
  const ctx = $('canvas').getContext('2d'), cursor = $('.cm-cursor'), toggle = $('[data-sweep]'), wipe = $('[data-wipe]');
  const coords = root.querySelectorAll('output b'), results = $('.cm-results'), score = $('.cm-results strong'), minimumText = $('.cm-results span');
  let tracks = [newSweep(), newSweep()], side = 0, recording = false, last, ready = false, blocked = false, animation = 0;
  let local = null, usb = null, zoom = 100;
  bindPlotZoom(ctx.canvas, () => zoom, range => {
    zoom = range;
    redraw();
  });
  function draw() {
    animation = 0;
    const peaks = tracks[side], testing = recording || peaks.some(Boolean), point = testing ? usb : local;
    const [x, y] = point || [0, 0];
    const range = zoom / 100, distance = Math.hypot(x, y);
    const outside = zoom < 100 && distance > range;
    const showUsb = testing && !outside;
    const { count, error, minimum } = drawSweep(ctx, peaks, showUsb ? x : 0, showUsb ? y : 0, range);
    $('[data-scale]').textContent = (testing ? 'USB outer ring' : 'Live position') + ' · ±' + zoom + '%';
    cursor.hidden = !point || (testing && !outside);
    if (!cursor.hidden) {
      const scale = 140 / 3.6 / (outside ? distance : range);
      cursor.style.left = 50 + x * scale + '%';
      cursor.style.top = 50 + y * scale + '%';
      cursor.classList.toggle('cm-outside', outside);
      cursor.style.transform = outside ? 'translate(-50%,-50%) rotate(' + Math.atan2(y, x) + 'rad)' : '';
    }
    [x, -y, distance].forEach((v, i) => coords[i].textContent = point ? v.toFixed(5) : '—');
    results.hidden = !testing;
    score.textContent = error === null ? '—' : error.toFixed(1) + '%';
    minimumText.textContent = 'Min reach ' + (minimum === null ? '—' : minimum.toFixed(1) + '%');
    $('[data-cover]').textContent = count + ' / ' + peaks.length + ' dirs';
    toggle.textContent = recording ? 'Pause Test' : count ? 'Resume Test' : 'Start Outer Test';
    toggle.setAttribute('aria-pressed', String(recording));
    toggle.disabled = blocked || (!ready && !recording);
    wipe.disabled = blocked || (!count && !recording);
    $('[data-guide]').textContent = !ready ? 'Waiting for controller stick position.' :
      !recording && count ? 'Paused. Clear to return to the live dot view.' :
      count === peaks.length ? 'All 32 directions covered. Keep rotating to update peaks.' :
      recording ? 'Trace slowly along the outer rim to fill empty sectors.' :
      'Click Start, then trace one slow circle along the outer rim.';
  }
  function redraw() { if (!animation) animation = requestAnimationFrame(draw); }
  toggle.onclick = () => { recording = !recording; redraw(); };
  wipe.onclick = () => { tracks[side] = newSweep(); recording = false; redraw(); };
  function show(xy, index, report, busy) {
    if (side !== index) {
      recording = false; side = index;
      $('[data-cm-stick]').textContent = side ? 'Right Stick' : 'Left Stick';
    }
    const clamp = n => Math.max(-1, Math.min(1, n));
    local = xy ? [clamp(xy[0] / 32767), clamp(-xy[1] / 32767)] : null;
    const axes = xy && usbGamepad(report)?.axes;
    usb = axes && axes.length === 4 && axes.every(Number.isFinite) ? axes.slice(2 * side, 2 * side + 2).map(clamp) : null;
    ready = !!usb; blocked = busy;
    const duplicate = report === last || (report?.generation != null && report.generation === last?.generation && report.snapshotCycles === last?.snapshotCycles);
    if (recording && !busy && usb && !duplicate) sampleSweep(tracks[side], ...usb);
    last = report; redraw();
  }
  return {
    show,
    invalidate(i) { tracks[i] = newSweep(); if (i === side) { recording = false; redraw(); } },
    pause() { recording = false; show(null, side, null, true); },
    clear() { tracks = [newSweep(), newSweep()]; recording = false; zoom = 100; show(null, 0, null, true); }
  };
}
