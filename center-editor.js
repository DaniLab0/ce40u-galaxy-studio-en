import {advancedPair,sameLayers,sourceName,withLayers} from './center041.js?v=48';
import {isTen, decodeTen} from './u2-curves.js?v=48';
/* The original factory reference is (0,0) in oriented, normalized coordinates.
   F7 offsets are absolute, not deltas. No factory writes are issued here. */
const FULL = 32767, AXES = ['Left Stick X', 'Left Stick Y', 'Right Stick X', 'Right Stick Y'], SIDES = ['Left Stick', 'Right Stick'];
const ranges = [.25, .5, 1, 2, 3, 4, 5, 10, 20, 50, 100];

export function bindPlotZoom(canvas, getRange, setRange) {
  let lastStep = -Infinity, lastDirection = 0;
  canvas.title = 'Scroll up to zoom in, down to zoom out';
  canvas.addEventListener('wheel', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || !event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    event.preventDefault();
    const direction = Math.sign(event.deltaY);
    // Group small trackpad deltas without dropping individual mouse wheel notches.
    if (event.deltaMode === 0 && Math.abs(event.deltaY) < 40 && direction === lastDirection && event.timeStamp - lastStep < 100) return;
    const index = ranges.indexOf(getRange());
    const next = ranges[index + direction];
    if (index < 0 || next === undefined) return;
    lastStep = event.timeStamp;
    lastDirection = direction;
    setRange(next);
  }, { passive: false });
}

const num = n => n * 100 / FULL, fmt = n => num(n).toFixed(2) + '%', signed = n => (n > 0 ? '+' : '') + fmt(n);
const segment = (a, i) => a.slice(2 * i, 2 * i + 2);
const effective = s => s.flags & 1 ? [...s.center] : [0, 0, 0, 0];
const eq = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const median = arr => { const a = [...arr].sort((x, y) => x - y); return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2; };
const iround = n => Math.sign(n) * Math.round(Math.abs(n)) || 0;
export const centerLimit = (legend, shape) => shape?.center50 ? 16384 : Math.floor(FULL / (legend ? 10 : 20));

// Predict a stationary stick, in oriented Q15 units, without changing the response profile.
// Motion history, ADC noise and USB report quantization remain observable on the live trace.
export function centerModel(rest, base, side, legend, values, config = {}) {
  const limit = centerLimit(legend, base), original = segment(effective(base), side);
  // CE40U T2 keeps the original half-axis gain up to the signed 12-bit
  // saturation point. The center translation uses the full signed value.
  const spanShift = c => base.center50 ? Math.max(-2048, Math.min(2047, c)) : c;
  const row = values?.length === 46 ? values.slice(side * 23, side * 23 + 23) : [0, 0, 0, 100, 100, 0, 0];
  const [inner, outer, anti, gx, gy, bound, snap] = row, record = row.slice(7), points = isTen(record) ? decodeTen(record) : record;
  const axis = ['X', 'Y'].map(a => config[(side ? 'right' : 'left') + 'Flip' + a] ? -1 : 1);
  const gain = [gx, gy].map((n, i) => n * axis[i] / 100);
  const native = !bound && outer > 0, stretch = native ? 1 + .02 * outer : 1;
  const rim = !(base.flags & 4) ? 1 : native && !legend ? 1000 / 900 : FULL / 29439;
  const custom = base.rim[side].some(v => v !== 29439);
  const bz = points[14] === 66 && points[15] === 90 && points.slice(4, 14).every(n => !n);
  function curve(x) {
    if (!points.length) return x;
    if (bz) {
      const cubic = (i, t) => t * (3 * (1 - t) * ((1 - t) * points[i] + t * points[i + 2]) + 100 * t * t);
      let lo = 0, hi = 1;
      for (let k = 0; k < 22; k++) {
        const t = (lo + hi) / 2;
        if (cubic(0, t) < x) lo = t; else hi = t;
      }
      return cubic(1, (lo + hi) / 2);
    }
    let a = 0, b = 0;
    for (let i = 0; i < points.length; i += 2) {
      const u = points[i], v = points[i + 1];
      if (x < u) return b + (x - a) * (v - b) / (u - a);
      a = u; b = v;
    }
    return b;
  }
  function response(distance) {
    if (distance <= inner) return 0;
    const y = curve(Math.min(100, (distance - inner) * 100 / (100 - inner - (native ? 0 : outer))));
    return y > 0 ? anti + y * (1 - anti / 100) : 0;
  }
  // Near the center the non-default eight-direction rim only acts beyond half travel.
  function output(center) {
    const q = rest.map((p, i) => (p - center[i]) / (legend ? 1 : 1 - Math.sign(p - center[i]) * spanShift(center[i]) / FULL));
    const [x, y] = q.map(Math.abs), vertical = y > x;
    const length = response(num(Math.hypot(x, y)) * stretch * (custom && eq(original, center) ? 1 : rim)) * FULL / 100;
    if (!length) return [0, 0];
    const ratio = Math.max(0, (Math.min(x, y) / Math.max(x, y) - snap / 100) / (1 - snap / 100));
    const major = length / Math.hypot(1, ratio);
    let xy = (vertical ? [ratio, 1] : [1, ratio]).map((n, i) => Math.sign(q[i]) * n * major * gain[i]);
    const max = Math.max(...xy.map(Math.abs));
    if (bound && max) xy = xy.map(n => n * (1 + (Math.hypot(...xy) / max - 1) * (bound - 1) / 100));
    return xy.map(n => iround(Math.min(FULL, Math.max(-FULL, n))));
  }
  function solve(target) {
    if (!target.some(Boolean)) return rest.slice();
    const vector = target.map((v, i) => gain[i] ? v / gain[i] : 0);
    const major = Math.max(...vector.map(Math.abs));
    if (!major) return rest.slice();
    // Undo angular snap and per-axis gains, then solve the monotone radial response.
    const ray = vector.map(n => n ? Math.sign(n) * (snap / 100 + (1 - snap / 100) * Math.abs(n) / major) : 0);
    const length = Math.hypot(...ray), unit = ray.map(n => n / length);
    const square = bound ? 1 + (Math.hypot(...target) / Math.max(...target.map(Math.abs)) - 1) * (bound - 1) / 100 : 1;
    const desired = num(Math.hypot(...vector)) / square;
    const upper = Math.min(...unit.map((v, i) => v ? (limit + Math.sign(v) * rest[i]) / Math.abs(v) / (legend ? 1 : 1 - Math.sign(v) * spanShift(-Math.sign(v) * limit) / FULL) : Infinity));
    let lo = 0, hi = Math.max(0, upper);
    for (let k = 0; k < 24; k++) {
      const mid = (lo + hi) / 2;
      if (response(num(mid) * stretch * rim) < desired) lo = mid; else hi = mid;
    }
    const best = unit.map((v, i) => {
      const q = v * hi;
      if (legend) return iround(rest[i] - q);
      const raw = (rest[i] - q) / (1 - Math.abs(q) / FULL);
      return iround(rest[i] - q + Math.abs(q) * spanShift(raw) / FULL);
    });
    // Evaluate nearby integer centers, including the exact zero for unattainable anti-deadzone targets.
    let result = rest.slice(), error = Math.hypot(...target);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const c = [best[0] + dx, best[1] + dy];
      if (c.some(n => Math.abs(n) > limit)) continue;
      const v = output(c), d = Math.hypot(v[0] - target[0], v[1] - target[1]);
      if (d < error || (d === error && !dx && !dy && v.some(Boolean))) { result = c; error = d; }
    }
    return result;
  }
  return { solve, output };
}

export function makeCenterShape(old, draft, legend, goals = []) {
  const limit = centerLimit(legend, old);
  if (!Array.isArray(draft) || draft.length !== 4 || !draft.every(n => Number.isInteger(n) && Math.abs(n) <= limit)) {
    throw Error('Center offset value exceeds the supported range for this controller.');
  }
  const before = effective(old), moved = [0, 1].filter(i => !eq(segment(before, i), segment(draft, i)));
  const shape = { ...old, center: [...old.center], soft: [...old.soft], rim: old.rim.map(a => [...a]) };
  if (old.layers) {
    const manual = old.layers.manual.slice();
    const changed = [];
    for (const i of [0, 1]) {
      const prior = manual[i];
      if (goals[i] === false) manual[i] = null;
      else if (goals[i] || moved.includes(i)) manual[i] = segment(draft, i);
      if (String(prior) !== String(manual[i])) changed.push(i);
    }
    if (!changed.length) return { shape: old, changed, custom: [] };
    for (const i of moved) shape.rim[i].fill(29439);
    const next = withLayers(shape, { manual });
    if (!(next.flags & 5)) next.flags |= 4;
    return { shape: next, changed, custom: moved.filter(i => old.rim[i].some(x => x !== 29439)) };
  }
  const changed = [0, 1].filter(i => moved.includes(i) || !!(goals[i] && old.soft[i]));
  if (moved.length) {
    shape.center = [...draft];
    shape.flags |= 1;
    for (const i of moved) shape.rim[i].fill(29439);
  }
  for (const i of changed) shape.soft[i] = 0;
  if (changed.length && !shape.soft.some(Boolean)) shape.flags &= ~2;
  return { shape, changed, custom: moved.filter(i => old.rim[i].some(x => x !== 29439)) };
}

export function parseFactory(bytes) {
  if (bytes.length !== 29 || bytes[0] !== 85 || bytes[1] !== 172 || bytes[2] !== 4 || !bytes[4]) {
    throw Error('Please select a valid 29-byte AC04 factory readback frame.');
  }
  const get = i => bytes[i] + 256 * bytes[i + 1];
  return AXES.map((axis, i) => {
    const a = [5, 13, 21].map(p => get(p + 2 * i));
    if (!(a[0] < a[1] && a[1] < a[2] && a[2] <= 4095 * 8)) throw Error(axis + ' has invalid low, center, or high calibration values.');
    return a;
  });
}

export function analyzeStill(points) {
  if (!Array.isArray(points) || points.length !== 512 || !points.every(a => Array.isArray(a) && a.length === 4 && a.every(n => Number.isInteger(n) && Math.abs(n) <= FULL))) {
    throw Error('Resting capture must contain 512 valid 4-axis frames.');
  }
  const mid = [], stable = [];
  for (let j = 0; j < 4; j++) {
    const a = points.map(v => v[j]), c = iround(median(a)), dev = a.map(v => Math.abs(v - c)).sort((x, y) => x - y);
    mid.push(c);
    stable.push(Math.abs(median(a.slice(0, 128)) - median(a.slice(-128))) <= .0025 * FULL &&
      dev[511] <= .0075 * FULL && dev[Math.floor(512 * .95)] <= .004 * FULL);
  }
  return { points, mid, stable };
}

const icons = {
  target: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.3"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>',
  reset: '<path d="M3 4v6h6M3 10a9 9 0 1 1 2 8"/>',
  undo: '<path d="M9 5 3 11l6 6M3 11h11q7 0 7 8"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  sample: '<path d="M2 12h4l3-8 5 16 3-8h5"/>',
  upload: '<path d="M4 15v5h16v-5M12 3v12m-5-7 5-5 5 5"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  axis: '<path d="M3 12h18m-4-4 4 4-4 4m-10 0-4-4 4-4"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  zoom: '<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>'
};
const ic = k => `<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[k]}</svg>`;

export function createCenterEditor(root, opts = {}) {
  const demo = !!opts.demo, $ = s => root.querySelector(s), all = s => [...root.querySelectorAll(s)];
  const axes = ['X', 'Y'].map((axis, i) => `<div class="cm-axis" data-axis="${i}">
    <div class="cm-row"><label for="cm-${axis}"><b>${axis}</b>${i ? 'Vertical target' : 'Horizontal target'}</label>
    <div class="cm-stepper"><button type="button" data-dir="-1" aria-label="Decrease ${axis} offset">−</button>
    <span><input id="cm-${axis}" data-val type="text" inputmode="decimal" maxlength="9" autocomplete="off" aria-label="${axis} axis target percent"><i>%</i></span>
    <button type="button" data-dir="1" aria-label="Increase ${axis} offset">+</button></div></div>
    <input data-slide aria-label="${axis} axis target" type="range" step="1">
    <div class="cm-limits"><span></span><span>0</span><span></span></div>
  </div>`).join('');
  root.classList.add('cm-editor');
  root.innerHTML = `
   <div class="cm-title cm-row">
     <div><h2>Custom Center</h2><div class="cm-meta" data-info></div></div>
     <div class="cm-seg cm-sides" role="group" aria-label="Select stick">
       <button type="button" data-side="0"><b>L</b>Left Stick</button><button type="button" data-side="1"><b>R</b>Right Stick</button>
     </div>
   </div>
   <div class="cm-telemetry" data-live ${demo ? 'hidden' : ''}>
     <div><small>Target Output</small><strong data-confirmed>—</strong></div>
     <div><small><i class="cm-blue"></i>Live Output<span class="cm-oor" data-center-oor hidden>out of range</span></small><strong data-center-live>Waiting</strong></div>
     <div><small data-protocol>USB Candidate</small><strong data-candidate>—</strong></div>
     <div><small>Inner / Anti-Deadzone</small><strong data-zones>—</strong></div>
   </div>
   <div class="cm-msg cm-bad" data-unreachable hidden></div>
   <div class="cm-msg" role="status" aria-live="polite" data-message hidden></div>
   <div class="cm-end cm-row">
     <div class="cm-status"><span data-status role="status"></span><small data-note></small></div>
     <div class="cm-actions">
       <button type="button" data-quick class="cm-primary" ${demo ? 'hidden' : ''}>${ic('target')}Auto-Zero</button>
       <button type="button" data-sample>${ic(demo ? 'upload' : 'sample')}${demo ? 'Import CSV' : 'Sample Only'}</button>
       <button type="button" data-restore ${demo ? 'hidden' : ''}>Restore Previous</button>
       <button data-undo type="button">${ic('undo')}Undo</button><button type="button" data-save class="cm-primary">${ic('check')}<span></span></button>
     </div>
   </div>
   <div class="cm-work"><div class="cm-split">
     <div class="cm-field">
       <div class="cm-row cm-plothead"><span><b class="cm-lamp"></b><span data-origin>Resting capture</span></span>
       <div class="cm-zoom"><button type="button" data-wide hidden>±50%</button>${ic('zoom')}<select aria-label="Plot zoom range" data-zoom></select></div></div>
       <div class="cm-plane">
         <i class="cm-live-point" aria-hidden="true" hidden></i>
         <canvas aria-label="Center coordinate plot. Drag the green marker or use the controls on the right." role="img"></canvas>
       </div>
       <div class="cm-key"><span><i class="cm-ref"></i>Output zero</span><span><i class="cm-cloud"></i>${demo ? 'Initial estimate' : 'Sampled output'}</span><span><i class="cm-dot"></i>Target output</span><span ${demo ? 'hidden' : ''}><i class="cm-blue"></i>Live output</span></div>
       <div class="cm-caption" data-hint>Drag the green marker to set zero. Snaps near the white crosshair.</div>
       <button type="button" data-fit hidden>Fit all samples</button>
     </div>
     <div class="cm-panel">
       <div class="cm-row cm-top"><h3>Target Resting Output</h3><div class="cm-adjust">Step <select data-step aria-label="Fine adjustment step"><option value="0.01">0.01%</option><option value="0.05" selected>0.05%</option><option value="0.1">0.10%</option></select></div></div>
       ${axes}
       <div class="cm-shortcuts">
         <button data-align type="button">${ic('target')}Zero to Sample</button>
         <button data-zero type="button">${ic('reset')}Clear Offset</button>
       </div>
       <div class="cm-diff">
         <div class="cm-row"><span>Distance from zero</span><small>Resting offset</small></div>
         <div class="cm-metric"><div><b data-before>—</b><small>${demo ? 'Initial' : 'Last sample'}</small></div><span class="cm-arrow">→</span><div><b data-after>—</b><small>Target</small></div></div>
         <div class="cm-xy"><span>${demo ? 'Initial estimate' : 'Sampled output'}</span><strong data-rest>Not sampled</strong></div>
         <div class="cm-xy cm-gap"><span>Predicted output</span><strong data-gap>—</strong></div>
       </div>
     </div>
   </div>
   </div>
   <details class="cm-detail" data-checks hidden><summary>Compare return logs</summary>
     <div class="cm-tip">Shows the 5 most recent captures from this session (newest first). Resting position is the median before correction. Zero frames count frames where local X and Y are both 0; peak is max distance from zero. Re-sample after saving to verify.</div>
     <div data-runs></div>
   </details>
   <details class="cm-detail"><summary>View factory reference &amp; offsets</summary>
     <div class="cm-tip">After factory travel scaling, zero is fixed at (0, 0). This tab edits the advanced center offset without changing factory calibration. The green dot is your target resting output; the controller subtracts the offset below from the raw resting point, so the sign may be opposite to the drag direction. Predicted output estimates the result using the sampled rest point and active response settings — check the blue dot for live output.</div>
     <div data-table></div>
     <div class="cm-row cm-raw"><span>Factory ADC parameters · read-only</span><button type="button" data-bin>${ic('upload')}Import AC04 Frame</button></div>
     <div class="cm-tip" data-adc>The tuning interface does not expose factory ADC midpoints directly. You can load a local 29-byte AC04 binary readback frame for inspection.</div>
     <input data-frame type="file" accept=".bin,.dat" hidden>
   </details>
   <dialog class="cm-confirm" aria-label="Confirm center adjustment">
     <h3>Confirm Center Adjustment</h3><div data-review></div>
     <div class="cm-actions"><button type="button" data-cancel>Keep Editing</button><button type="button" class="cm-primary" data-yes>${demo ? 'Apply Preview' : 'Confirm Save'}</button></div>
   </dialog>`;
  const scope = opts.mountScope?.($('.cm-work'));
  const canvas = $('.cm-plane canvas'), ctx = canvas.getContext('2d'), dialog = $('dialog');
  let base, draft, sample, legend, side = 1, limit, zoom = 10, pending = false, lock = '', rev = 0, success = false, drag = null, slot = 1, frame = null;
  const clamp = n => Math.max(-limit, Math.min(limit, n)), history = [], runs = [];
  let goals = [null, null], config = {};
  let runNumber = 0, needsCheck = false, actual = null, sending = false, failed = false, trace = null, traceTimer, zoneValues;
  const dot = $('.cm-live-point'), out = $('[data-center-live]'), oor = $('[data-center-oor]'), candidate = $('[data-candidate]'), protocol = $('[data-protocol]');
  const pairText = (xy, format = String) => 'X ' + format(xy[0]) + '  Y ' + format(xy[1]);

  function refreshOutput() {
    if (demo || !base) return;
    const valid = trace && (trace.status & 7) === 7 && !trace.fault;
    const xy = valid ? segment(trace.local, side) : null;
    let outside = false;
    scope?.show(xy, side, trace, pending || !!lock || sending || failed);
    out.textContent = xy ? pairText(xy, signed) : pending ? 'Paused' : 'Waiting';
    candidate.textContent = valid ? pairText(segment(trace.candidate, side)) : '—';
    protocol.textContent = 'USB Candidate' + (valid ? (trace.mode === 11 ? ' · DS4 Raw' : ' · XInput') : '');
    dot.hidden = !xy;
    if (xy) {
      const { R } = view(), distance = Math.hypot(...xy);
      outside = distance > scale() + .5;
      const k = R / Math.max(scale(), distance);
      dot.classList.toggle('cm-outside', outside);
      dot.style.transform = 'translate(' + xy[0] * k + 'px,' + (-xy[1] * k) + 'px) rotate(' + Math.atan2(-xy[1], xy[0]) + 'rad)';
    }
    oor.hidden = !outside;
  }
  function showTrace(value) {
    clearTimeout(traceTimer);
    trace = value;
    refreshOutput();
    if (value) traceTimer = setTimeout(() => { trace = null; refreshOutput(); }, 500);
  }
  function showZones() {
    const index = 23 * side;
    $('[data-zones]').textContent = zoneValues?.length === 46 ? zoneValues[index] + '% / ' + zoneValues[index + 2] + '%' : '—';
  }
  function publish() {
    if (demo || !base) return;
    success = false;
    opts.preview?.(makeCenterShape(base, draft, legend, goals).shape);
  }
  function showRuns() {
    const box = $('[data-checks]');
    box.hidden = !runs.length;
    if (!runs.length) { $('[data-runs]').replaceChildren(); box.open = false; return; }
    const results = runs.map(r => r.sides[side]);
    const last = results[0];
    box.querySelector('summary').textContent = SIDES[side] + ' return log · Last zero frames ' + last.zeros + ' / 512' + (needsCheck ? ' · Re-sample pending' : '');
    const table = document.createElement('table');
    const head = table.createTHead().insertRow();
    for (const title of ['Run', 'Rest X / Y', 'Offset at capture X / Y', 'Zero frames', 'Peak']) {
      const th = document.createElement('th'); th.textContent = title; head.append(th);
    }
    const body = table.createTBody();
    const pair = xy => xy.map(signed).join(' / ');
    results.forEach((r, i) => {
      const row = body.insertRow();
      for (const value of ['#' + runs[i].n + (r.stable ? '' : ' unstable'), pair(r.mid), pair(r.center), r.zeros, fmt(r.peak)]) row.insertCell().textContent = value;
    });
    $('[data-runs]').replaceChildren(table);
  }
  const scale = () => zoom * FULL / 100;
  const view = () => { const w = canvas.clientWidth, h = canvas.clientHeight; return { w, h, x: w / 2, y: h / 2, R: Math.max(1, Math.min(w / 2 - 42, h * .421)) }; };
  const message = (text = '', bad = false) => {
    const e = $('[data-message]'); e.hidden = !text; e.textContent = text; e.classList.toggle('cm-bad', bad);
  };
  function pointInfo() {
    const raw = sample ? segment(sample.mid, side) : null;
    const model = raw ? centerModel(raw, base, side, legend, zoneValues, config) : null;
    const rest = sample ? segment(sample.output, side) : null;
    const center = segment(draft, side);
    const estimate = model ? (!goals[side] && eq(center, segment(sample.source, side)) ? rest : model.output(center)) : null;
    const c = goals[side] || estimate || [0, 0];
    const stable = sample && segment(sample.stable, side).every(Boolean);
    return { c, center, model, estimate, rest, stable, can: !!stable && raw.every(v => Math.abs(v) <= limit) };
  }
  function reference(points, outputs, source) {
    sample = analyzeStill(points);
    sample.source = effective(source);
    sample.cloud = outputs || points.map(row => [0, 1].flatMap(i =>
      centerModel(segment(row, i), source, i, legend, zoneValues, config).output(segment(sample.source, i))));
    sample.output = AXES.map((_, i) => iround(median(sample.cloud.map(a => a[i]))));
  }
  $('[data-zoom]').innerHTML = ranges.map(n => `<option value="${n}">±${n}%</option>`).join('');
  $('[data-zoom]').value = String(zoom);
  function fit() {
    const { c, rest } = pointInfo(), v = Math.max(num(Math.hypot(...c)), rest ? num(Math.hypot(...rest)) : 0);
    zoom = Math.max(2, ranges.find(n => n >= v * 1.16) || 100);
    $('[data-zoom]').value = String(zoom);
  }
  function paint() {
    if (!base) return;
    const { w, h, x, y, R } = view(); if (!w || !h) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const line = (a, b, c, d, col, weight = 1, dash = []) => {
      ctx.beginPath(); ctx.setLineDash(dash); ctx.lineWidth = weight; ctx.strokeStyle = col; ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); ctx.setLineDash([]);
    };
    const disc = (u, v, r, color, stroke, l = 1) => {
      ctx.beginPath(); ctx.arc(u, v, r, 0, 2 * Math.PI);
      if (color) { ctx.fillStyle = color; ctx.fill(); } if (stroke) { ctx.lineWidth = l; ctx.strokeStyle = stroke; ctx.stroke(); }
    };
    const label = (s, u, v, col = '#97a5ab', align = 'center') => { ctx.font = '500 11px "Segoe UI",sans-serif'; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillStyle = col; ctx.fillText(s, u, v); };
    const { c, rest } = pointInfo(), k = R / scale(), pos = a => [x + a[0] * k, y - a[1] * k];
    const [u, v] = pos(c), mint = '#7ee9c0', amber = '#ffc49f';
    const grad = ctx.createRadialGradient(x, y, 1, x, y, R * 1.2);
    grad.addColorStop(0, '#182742'); grad.addColorStop(1, '#0c1321');
    disc(x, y, R, grad);
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, R, 0, Math.PI * 2); ctx.clip();
    for (let i = -12; i <= 12; i++) {
      const off = i * R / 12, color = i % 3 ? '#ffffff0a' : '#89baff18';
      line(x + off, y - R, x + off, y + R, color); line(x - R, y + off, x + R, y + off, color);
    }
    for (let i = 1; i < 4; i++) { ctx.setLineDash([2, 4]); disc(x, y, i * R / 4, null, '#89baff3b'); ctx.setLineDash([]); }
    ctx.restore();
    disc(x, y, R, null, '#4d6a99', 1);
    for (let i = 0; i < 120; i++) {
      const a = i * Math.PI / 60, dx = Math.cos(a), dy = Math.sin(a), len = i % 5 ? 3 : 7;
      line(x + dx * (R - len), y + dy * (R - len), x + dx * R, y + dy * R, i % 5 ? '#3b4e6e' : '#7898cc', i % 5 ? 1 : 1.3);
    }
    line(x - R, y, x + R, y, '#627ea8'); line(x, y - R, x, y + R, '#627ea8');
    const quick = zoom === 50 ? 10 : 50;
    $('[data-wide]').textContent = '±' + quick + '%';
    $('[data-wide]').title = 'Switch view to ±' + quick + '%';
    const z = zoom + '%';
    label('+' + z, x, y - R - 14); label('−' + z, x, y + R + 15);
    const edgeY = Math.abs(v - y) < 14 && Math.abs(u - x) > R - 15 ? y - 20 : y;
    label('−' + z, x - R - 5, edgeY, '#98a5bc', 'right'); label('+' + z, x + R + 5, edgeY, '#98a5bc', 'left');
    if (R > 110) { label('Y', x + 11, y - R + 16); label('X', x + R - 17, y - 11); }
    if (rest) {
      const [sx, sy] = pos(rest);
      line(u, v, sx, sy, '#ffc49fad', 1.3, [3, 4]);
      for (const q of sample.cloud) {
        const [a, b] = pos(segment(q, side)); disc(a, b, 1.5, '#ffb75637');
      }
      disc(sx, sy, Math.hypot(sx - u, sy - v) < 4 ? 16 : 9, '#e9a7482e', amber, 1.6); disc(sx, sy, 3.3, amber);
    }
    line(u, y, u, v, '#7ee9c080', 1.2, [4, 3]); line(x, v, u, v, '#7ee9c080', 1.2, [4, 3]);
    const snap = !!drag?.snap;
    const col = snap ? '#d7fff0' : '#e9f0ff';
    const arm = snap ? 29 : Math.hypot(u - x, v - y) < 9 ? 21 : 8;
    if (snap) {
      ctx.save(); ctx.shadowBlur = 14; ctx.shadowColor = mint;
      disc(x, y, 24, '#7ee9c026', mint, 2);
      ctx.restore();
      label('Release to zero resting target', x, y - 43, '#c8ffea');
    }
    line(x - arm, y, x + arm, y, col, 2); line(x, y - arm, x, y + arm, col, 2);
    if (sample) {
      disc(u, v, 19, '#7ee9c01c'); disc(u, v, 11.5, '#0c1321cc', mint, 2);
      disc(u, v, 4.6, mint);
    }
    const off = zoom < 100 && Math.max(...c.map(Math.abs), ...(rest || []).map(Math.abs)) > scale() + .5;
    const hint = $('[data-hint]');
    hint.classList.toggle('cm-snap', snap);
    hint.textContent = snap ? 'Release to zero resting target, or move away to fine-tune' :
      !sample ? 'Sample first to drag the green target marker' :
      !pointInfo().can ? 'Resting sample unusable — please re-sample' :
      c.every(n => !n) ? 'Resting target is (0, 0). Drag the green marker to offset.' :
      'Drag the green marker to your desired resting output; release near the white crosshair to zero.';
    hint.hidden = off && !drag; $('[data-fit]').hidden = !hint.hidden;
    refreshOutput();
    canvas.setAttribute('aria-label', SIDES[side] + ' target output X ' + signed(c[0]) + ', Y ' + signed(c[1]) + '. Use inputs on the right for fine tuning.');
  }
  function rawTable() {
    const dest = $('[data-adc]');
    if (!frame) { dest.textContent = 'The tuning interface does not expose factory ADC midpoints directly. You can load a local 29-byte AC04 binary readback frame for inspection.'; return; }
    dest.innerHTML = '<div>External AC04 record · verify it matches this controller · values in ADC counts</div><table><thead><tr><th>Axis</th><th>Low</th><th>Factory Center</th><th>High</th></tr></thead><tbody>' + frame.map((row, i) => '<tr><td>' + AXES[i] + '</td>' + row.map(n => '<td>' + n / 8 + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  }
  const formatInput = n => (n > 0 ? '+' : '') + num(n).toFixed(2);
  function render() {
    if (!base) return;
    const { c, center, rest, can, stable, estimate } = pointInfo(), { changed, custom } = makeCenterShape(base, draft, legend, goals);
    const blocked = !!lock || pending;
    $('[data-info]').textContent = (opts.zdds4 ? 'ZDDS4' : legend ? 'Legend ZDU01' : 'Classic CE40U') + '  /  ' + (demo ? 'Offline Preview' : 'Profile ' + slot) + (base.center50 ? '  /  T2 · ±50% per axis' : '  /  Current firmware ±' + (legend ? 10 : 5) + '% · T2 adds ±50%');
    $('[data-wide]').hidden = !base.center50;
    $('[data-origin]').textContent = sample ? (stable ? 'Resting capture · 512 frames' : 'Resting capture unstable') : 'Waiting for sample';
    $('.cm-lamp').classList.toggle('cm-warn', !stable);
    all('[data-side]').forEach((b, i) => { b.setAttribute('aria-pressed', String(i === side)); b.classList.toggle('cm-edited', changed.includes(i)); });
    all('button:not(dialog button,.cm-scope button),select,input').forEach(e => e.disabled = blocked);
    all('[data-axis]').forEach((row, i) => {
      const input = row.querySelector('[data-val]'), slider = row.querySelector('[data-slide]');
      input.disabled = slider.disabled = blocked || !can;
      if (input !== document.activeElement) input.value = sample ? formatInput(c[i]) : '—';
      slider.min = -limit; slider.max = limit; slider.value = c[i]; slider.setAttribute('aria-valuetext', signed(c[i]));
      const r = (clamp(c[i]) / limit + 1) * 50;
      slider.style.setProperty('--lo', Math.min(r, 50) + '%'); slider.style.setProperty('--hi', Math.max(r, 50) + '%');
      row.querySelector('.cm-limits span:first-child').textContent = '−' + (base.center50 ? 50 : legend ? 10 : 5) + '%';
      row.querySelector('.cm-limits span:last-child').textContent = '+' + (base.center50 ? 50 : legend ? 10 : 5) + '%';
      row.querySelectorAll('[data-dir]').forEach(e => e.disabled = blocked || !can || c[i] * Number(e.dataset.dir) >= limit);
    });
    $('[data-before]').textContent = rest ? fmt(Math.hypot(...rest)) : '—';
    $('[data-after]').textContent = rest ? fmt(Math.hypot(...c)) : '—';
    $('[data-rest]').textContent = rest ? pairText(rest, signed) : 'Not sampled';
    $('[data-gap]').textContent = estimate ? pairText(estimate, signed) : '—';
    const missed = goals[side] && estimate && Math.hypot(c[0] - estimate[0], c[1] - estimate[1]) > 4;
    $('[data-unreachable]').hidden = !missed;
    $('[data-unreachable]').textContent = missed ? 'Current offset range, deadzone, or response curve limits this target. Check predicted and live output before saving.' : '';
    $('[data-align]').disabled = blocked || !can;
    const preview = makeCenterShape(base, draft, legend, goals).shape;
    const zero = $('[data-zero]');
    zero.lastChild.textContent = base.layers ? 'Clear Custom Center' : 'Clear Center Offset';
    zero.disabled = blocked || (base.layers ? !preview.layers.manual[side] : !center.some(Boolean) && !goals[side] && !base.soft[side]);
    if (base.layers) $('[data-info]').textContent += '  /  ' + SIDES[side] + ' · ' + sourceName(preview, side);
    const confirmed = actual ? effective(actual) : effective(base);
    const synced = !sending && !failed && eq(confirmed, draft) && (!actual || (sameLayers(actual, preview) && eq(actual.soft, preview.soft)));
    $('[data-confirmed]').textContent = rest ? pairText(c, signed) : 'Waiting';
    showZones();
    $('[data-quick]').disabled = $('[data-sample]').disabled = blocked || (!demo && !synced);
    $('[data-quick]').classList.toggle('cm-primary', !changed.length);
    $('[data-save]').classList.toggle('cm-primary', demo || !!changed.length);
    $('[data-restore]').hidden = demo || (!changed.length && synced);
    $('[data-undo]').hidden = !history.length;
    $('[data-restore]').disabled = blocked || sending || (!changed.length && synced);
    $('[data-save]').disabled = blocked || !changed.length || (!demo && !synced);
    $('[data-save] span').textContent = demo ? 'Apply Preview' : 'Save to Profile ' + slot;
    $('[data-undo]').disabled = blocked || !history.length;
    const status = $('[data-status]'), note = $('[data-note]');
    const names = changed.map(i => SIDES[i]).join(', ');
    if (demo) {
      status.textContent = pending ? 'Working…' : lock || (changed.length ? names + ' pending' : success ? 'Applied to preview' : 'Preview mode');
      note.textContent = custom.length ? 'Custom outer rim for ' + custom.map(i => SIDES[i]).join(', ') + ' will reset.' : 'Local preview only — nothing is written to hardware.';
    } else {
      if (pending) status.textContent = 'Working…';
      else if (lock) status.textContent = lock;
      else if (failed) status.textContent = 'Live change unconfirmed. Restore Previous and retry.';
      else if (sending) status.textContent = 'Syncing controller…';
      else if (changed.length) status.textContent = names + ' adjusted — save to Profile ' + slot + ' when ready';
      else if (success) status.textContent = 'Saved to Profile ' + slot + ' and verified by readback';
      else if (!sample) status.textContent = 'Release both sticks, click Auto-Zero, and wait 2 seconds';
      else if (!can) status.textContent = 'Release the stick and try again';
      else status.textContent = goals[side] ? 'Current offset is active; no save needed' : 'Drag the green marker to fine-tune';
      note.textContent = 'Adjusts ' + SIDES[side] + ' only. Use Sample Only to tune manually.';
      if (lock || pending || failed || success) note.textContent = '';
      else if (custom.length) note.textContent = 'Outer rim for ' + custom.map(i => SIDES[i]).join(', ') + ' will reset to default. Use Restore Previous to undo.';
      else if (changed.length) note.textContent = 'Saved values persist after power off.';
      else if (sample) note.textContent = 'Auto-Zero will re-sample ' + SIDES[side] + '.';
      if (base.layers && !pending && !failed && !lock) {
        const fallback = sourceName(withLayers(preview, { manual: [null, null] }), side);
        note.textContent += ' Clearing custom uses ' + fallback + '.';
      }
    }
    $('[data-table]').innerHTML = '<table><thead><tr><th>Axis</th><th>Before (Q15)</th><th>' + (demo ? 'Draft' : 'Readback') + ' (Q15)</th><th>Resting (Q15)</th></tr></thead><tbody>' + AXES.map((axis, i) => `<tr><td>${axis}</td><td>${effective(base)[i]}</td><td>${demo ? draft[i] : confirmed[i]}</td><td>${sample ? sample.mid[i] : '—'}</td></tr>`).join('') + '</tbody></table>';
    root.classList.toggle('cm-locked', blocked || !can);
    paint();
  }
  function edit(pair, record = true, clear = false) {
    if (lock || pending || !base) return false;
    const info = pointInfo();
    if (!clear && !info.can) return false;
    const fallback = base.layers ? advancedPair(base, side) : [0, 0];
    const goal = clear ? (info.model?.output(fallback) || [0, 0]) : pair.map(v => clamp(iround(v)));
    const p = clear ? fallback : info.model.solve(goal);
    if (!clear && eq(p, info.center) && goals[side] && eq(goals[side], goal)) return false;
    if (record) { history.push({ side, center: [...draft], goals: goals.slice() }); if (history.length > 100) history.shift(); }
    if (!drag && goal.some(n => Math.abs(n) > scale() + .5)) {
      zoom = base.center50 ? 50 : 10;
      $('[data-zoom]').value = String(zoom);
    }
    goals[side] = clear && base.layers ? false : goal; draft.splice(side * 2, 2, ...p); message(); success = false;
    render(); publish(); return true;
  }
  function nudge(i, d) {
    const step = Number($('[data-step]').value) * FULL / 100;
    const a = pointInfo().c.slice(); a[i] += d * step; edit(a);
  }
  function adjust(e) {
    if (!drag || drag.id !== e.pointerId || lock || pending) return;
    const rect = canvas.getBoundingClientRect(), { x, y, R } = view();
    const dx = e.clientX - rect.left - x, dy = y - e.clientY + rect.top;
    // Measure proximity on screen so precision is available at every zoom level.
    const snap = Math.hypot(dx, dy) <= drag.radius, repaint = drag.snap !== snap;
    drag.snap = snap;
    const p = [dx, dy].map(v => Math.min(scale(), Math.max(-scale(), v * scale() / R)));
    const gesture = drag;
    if (edit(p, !gesture.edited)) gesture.edited = true;
    else if (repaint) paint();
  }
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const gesture = drag; drag = null;
    if (e.type === 'pointerup' && gesture.snap) edit([0, 0], !gesture.edited);
    if (gesture.edited && history.length && eq(history.at(-1).center, draft) &&
      JSON.stringify(history.at(-1).goals) === JSON.stringify(goals)) history.pop();
    render();
  }
  canvas.onpointerdown = e => {
    if (!base || !pointInfo().can || pending || lock || drag || !e.isPrimary || e.button !== 0) return;
    e.preventDefault(); canvas.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, edited: false, snap: false, radius: e.pointerType === 'touch' ? 18 : 12 }; adjust(e);
  };
  canvas.onpointermove = e => adjust(e);
  canvas.onpointerup = canvas.onlostpointercapture = canvas.onpointercancel = endDrag;
  $('[data-fit]').onclick = () => { fit(); paint(); };
  $('[data-step]').onchange = render;
  function setZoom(range) {
    zoom = range;
    $('[data-zoom]').value = String(zoom);
    paint();
  }
  $('[data-zoom]').onchange = e => setZoom(Number(e.target.value));
  $('[data-wide]').onclick = () => setZoom(zoom === 50 ? 10 : 50);
  bindPlotZoom(canvas, () => zoom, range => {
    if (base && !drag && !pending && !lock) setZoom(range);
  });
  all('[data-axis]').forEach((row, i) => {
    const input = row.querySelector('[data-val]'), slider = row.querySelector('[data-slide]');
    row.querySelectorAll('[data-dir]').forEach(button => button.onclick = () => nudge(i, Number(button.dataset.dir)));
    let typed = false;
    input.onfocus = () => { typed = false; input.select(); };
    input.oninput = () => { typed = true; };
    input.onkeydown = e => {
      if (e.key === 'Enter') input.blur();
      else if (e.key === 'Escape') { typed = false; input.value = formatInput(pointInfo().c[i]); input.blur(); }
      else if (['ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); typed = false; nudge(i, e.key === 'ArrowUp' ? 1 : -1); input.value = formatInput(pointInfo().c[i]); }
    };
    input.onchange = () => {
      if (!typed || !draft) return;
      typed = false;
      const s = input.value.trim(), value = Number(s), p = pointInfo().c.slice();
      if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s) || !Number.isFinite(value) || Math.abs(value) > (base.center50 ? 50 : legend ? 10 : 5)) {
        message('Enter a number within ±' + (base.center50 ? 50 : legend ? 10 : 5) + '%.', true);
      } else { p[i] = value * FULL / 100; edit(p); }
      input.value = formatInput(pointInfo().c[i]);
    };
    input.onblur = () => render();
    let sliding = false;
    slider.oninput = () => { const p = pointInfo().c.slice(); p[i] = Number(slider.value); edit(p, !sliding); sliding = true; };
    slider.onchange = slider.onblur = () => { sliding = false; };
  });
  all('[data-side]').forEach((b, i) => b.onclick = () => { side = i; message(); render(); showRuns(); warn(); });
  $('[data-undo]').onclick = () => { const h = history.pop(); if (!h) return; draft = h.center; goals = h.goals; side = h.side; message(); render(); showRuns(); warn(); publish(); };
  $('[data-restore]').onclick = () => opts.restore?.();
  $('[data-zero]').onclick = () => edit([0, 0], true, true);
  $('[data-align]').onclick = () => edit([0, 0]);
  $('[data-sample]').onclick = () => opts.sample?.();
  $('[data-quick]').onclick = async () => {
    const entry = rev, selected = side;
    const sampled = await opts.sample();
    if (!sampled || entry !== rev || selected !== side || !base) return;
    // Reuse the manual alignment path only after a fresh, stable sample.
    edit([0, 0]);
  };
  $('[data-bin]').onclick = () => $('[data-frame]').click();
  $('[data-frame]').onchange = async e => {
    const f = e.target.files[0], v = rev; e.target.value = ''; if (!f) return;
    try {
      if (f.size !== 29) throw Error('Please select a 29-byte AC04 binary file.');
      const data = parseFactory(new Uint8Array(await f.arrayBuffer())); if (v !== rev) return;
      frame = data; rawTable(); message();
    } catch (err) { if (v === rev) { frame = null; rawTable(); message(err.message, true); } }
  };
  $('[data-save]').onclick = () => {
    if (lock || pending || sending || failed) return;
    const { shape, changed, custom } = makeCenterShape(base, draft, legend, goals);
    if (!changed.length) return;
    const prefix = demo ? 'this preview' : 'Profile ' + slot;
    const inactive = !(base.flags & 1) && base.center.some(Boolean);
    const large = changed.some(i => segment(draft, i).some(v => Math.abs(v) > (legend ? 3276 : 1638)));
    const singleZero = changed.length === 1 && goals[side] && goals[side].every(v => v === 0) && changed[0] === side;
    if (!demo && singleZero && !inactive && !large && !custom.length && !base.soft[side]) {
      opts.apply?.(shape);
      return;
    }
    $('[data-review]').innerHTML = changed.map(i => `<div><b>${SIDES[i]}</b>  ${sample && goals[i] ? 'Target output ' + pairText(goals[i], signed) : shape.layers ? 'Clear custom, restore ' + sourceName(shape, i) : 'Clear center offset'}</div>`).join('') +
      `<div>${custom.length ? 'Outer rim table for ' + custom.map(i => SIDES[i]).join(', ') + ' will reset to default and needs re-measuring. ' : ''}Factory calibration and other feel settings stay untouched.</div><div>${demo ? 'Updates this preview only; resets on refresh.' : 'Saves to ' + prefix + ' and persists after power off.'}</div>`;
    if (!demo && large) {
      const caution = document.createElement('div');
      caution.textContent = 'Large offsets can cause resting input and keep opposite-direction travel from reaching 100%. Clear and save custom and advanced center offsets on each slot before rolling back firmware.';
      $('[data-review]').append(caution);
    }
    if (inactive) {
      const text = document.createElement('div');
      text.textContent = 'Center offset was previously disabled. Enabling it clears old stored offsets on the unadjusted stick so it stays at zero.';
      $('[data-review]').append(text);
    }
    dialog.showModal();
  };
  $('[data-cancel]').onclick = () => dialog.close();
  $('[data-yes]').onclick = () => {
    dialog.close(); if (lock || pending) return;
    const { shape, changed } = makeCenterShape(base, draft, legend, goals);
    if (changed.length) opts.apply?.(shape);
  };
  function warn() {
    const p = pointInfo();
    if (sample && !p.can) message(p.stable ? 'Resting position exceeds this controller’s offset limit. Check factory calibration.' : 'Stick moved during capture — auto-align paused. Release both sticks and re-sample.', true);
  }
  const observer = new ResizeObserver(paint); observer.observe(canvas);
  return {
    load(shape, isLegend, target = 1, points = null) {
      this.clear(); actual = base = shape; draft = effective(shape); legend = isLegend; slot = target; limit = centerLimit(legend, shape); side = 1; zoom = 10; $('[data-zoom]').value = '10';
      makeCenterShape(base, draft, legend, goals);
      if (points) reference(points, null, base);
      render(); warn();
    },
    enter() { side = 1; zoom = 10; $('[data-zoom]').value = '10'; message(); render(); showRuns(); warn(); },
    trace: showTrace,
    pause() { if (trace || traceTimer) { clearTimeout(traceTimer); traceTimer = null; trace = null; scope?.pause(); } },
    zones(values, settings) { zoneValues = values; config = settings || {}; showZones(); },
    live(shape, waiting, error) {
      if (!base) return;
      if (actual === shape && sending === waiting && failed === error) return;
      if (actual !== shape && (!eq(effective(actual), effective(shape)) || !eq(actual.soft, shape.soft))) { needsCheck = true; showRuns(); }
      if (actual !== shape) for (const i of [0, 1]) {
        if (!eq(segment(effective(actual), i), segment(effective(shape), i)) ||
          actual.soft[i] !== shape.soft[i] || !eq(actual.rim[i], shape.rim[i])) scope?.invalidate(i);
      }
      actual = shape; sending = waiting; failed = error; render();
    },
    setSample(points, outputs, source = base) {
      reference(points, outputs, source); success = needsCheck = false;
      if (!this.dirty) goals = [null, null];
      if (!demo && outputs?.length === 512) {
        const sides = [0, 1].map(i => {
          const distances = outputs.map(q => Math.hypot(...segment(q, i)));
          return {
            mid: segment(sample.mid, i), stable: segment(sample.stable, i).every(Boolean),
            center: segment(effective(source), i), zeros: distances.filter(n => !n).length, peak: Math.max(...distances)
          };
        });
        runs.unshift({ n: ++runNumber, sides }); runs.splice(5); showRuns();
      }
      if (pointInfo().c.some(v => Math.abs(v) > scale() + .5)) fit();
      message(); render(); warn();
    },
    applied(shape, saved = true) {
      actual = base = shape; draft = effective(shape); history.length = 0; success = saved; failed = sending = false;
      if (!saved) needsCheck = true;
      if (!saved || shape.layers) goals = [null, null];
      if (saved && demo) reference(sample.points, null, base);
      message(saved ? '' : 'Previous center and outer rim restored.'); render(); showRuns(); warn();
    },
    busy(value, reason = '') { const next = !!value; if (next === pending && reason === lock) return; pending = next; lock = reason; if (pending) showTrace(null); if ((pending || lock) && dialog.open) dialog.close(); drag = null; render(); },
    clear() { rev++; scope?.clear(); goals = [null, null]; config = {}; clearTimeout(traceTimer); actual = trace = zoneValues = null; failed = sending = false; dot.hidden = true; if (dialog.open) dialog.close(); base = draft = sample = drag = frame = null; history.length = runs.length = runNumber = 0; success = needsCheck = pending = false; lock = ''; message(); rawTable(); showRuns(); $('[data-table]').replaceChildren(); ctx.clearRect(0, 0, canvas.width, canvas.height); },
    get dirty() { return !!base && makeCenterShape(base, draft, legend, goals).changed.length > 0; },
    get draft() { return draft?.slice(); },
    message
  };
}
