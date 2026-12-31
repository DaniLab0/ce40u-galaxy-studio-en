import {BANDS, RATES, USB_RATES, ratesFor} from './u2-codec.js?v=46';

// The board stores these five values per stick. Style letters are UI shortcuts.
// Keep D on the high-rate micro tracker. E/F use a shorter window for reversals.
export const stickModes = [
  {name:'A Steady', left:'Straight pushes', right:'Less aim jitter', grade:'D', Window:32, Threshold:64, Radial:3, Turn:3},
  {name:'B Precise', left:'Small nudges', right:'Fine micro-aim', grade:'E', Window:32, Threshold:48, Radial:3, Turn:2},
  {name:'C Balanced', left:'Everyday move', right:'Aim + turning', grade:'E', Window:32, Threshold:40, Radial:1, Turn:1},
  {name:'D Tracking', left:'Smooth strafe', right:'Steady tracking', grade:'F', Window:32, Threshold:32, Radial:0, Turn:0},
  {name:'E Agile', left:'Fast strafes', right:'Quick flips', grade:'D', Window:16, Threshold:32, Radial:2, Turn:1},
  {name:'F Snappy', left:'Instant stops', right:'Wide flicks', grade:'F', Window:16, Threshold:24, Radial:2, Turn:2},
  {name:'G Smooth', left:'Smooth glide', right:'Lighter micro-feel', grade:'G', Window:16, Threshold:24, Radial:0, Turn:0, experimental:true},
  {name:'H Smooth+', left:'Steadier glide', right:'Smoother micro-feel', grade:'H', Window:16, Threshold:24, Radial:0, Turn:0, experimental:true}
];
const extraGrades = stickModes.filter(mode => mode.experimental).map(mode => mode.grade);

const filterFields = ['Window', 'Threshold', 'Radial', 'Turn'];

export function stickSettings(config, side, mode, presets032 = false) {
  if (presets032 && config.rate === 128 && mode.experimental) {
    mode = {...mode, Window: 32, Threshold: 80};
  }
  const settings = {[side]: mode.grade};
  for (const field of filterFields) {
    const key = side + field;
    if (side === 'shiftRight' && (field === 'Radial' || field === 'Turn')) continue;
    if (Object.hasOwn(config, key)) settings[key] = mode[field];
  }
  return settings;
}

export function matchingMode(config, side, presets032 = false) {
  return stickModes.find(mode => {
    const settings = stickSettings(config, side, mode, presets032);
    return Object.keys(settings).every(key => config[key] === settings[key]);
  });
}

// Only explicit rate changes may convert an exact G/H preset. Never migrate on read.
export function changeRate(draft, rate, presets032, fillFilters) {
  if (draft.rate === rate) return false;
  const convert = presets032 && (draft.rate === 128 || rate === 128);
  const pairs = convert
    ? ['left', 'right', ...(Object.hasOwn(draft, 'shiftRight') ? ['shiftRight'] : [])].map(s => [s, matchingMode(draft, s, true)])
    : [];
  draft.rate = rate;
  for (const [side, mode] of pairs) if (mode?.experimental) {
    Object.assign(draft, stickSettings(draft, side, mode, true));
    fillFilters(side);
  }
  return true;
}

// Expert grades change only the base grade. Full presets use stickSettings.
export function chooseGrade(draft, side, grade) {
  if (draft[side] === grade) return false;
  draft[side] = grade;
  return true;
}

export function syncGrades(el, side, grade, experimental, disabled) {
  for (const b of el(side + 'Fine').querySelectorAll('[data-grade]')) {
    b.hidden = !experimental && extraGrades.includes(b.dataset.grade);
    b.disabled = b.hidden || disabled;
    b.setAttribute('aria-pressed', String(!b.hidden && b.dataset.grade === grade));
  }
  el(side + 'GradeHint').lastElementChild.textContent = experimental ? 'G / H Experimental' : 'F Off (0)';
}

// Keep unmodified reports for readback verification. Translate old settings
// on an explicit edit only. Merely connecting must not write a profile.
export function normalizeSampleSelection(draft) {
  delete draft.leftSample;
  if (draft.rightSample === 'inc') draft.rightSample = true;
}

// Only an explicit reset uses the new default. A missing rightSample on
// an existing profile means the user chose Standard.
export function defaultFeel(defaults, supportsSample) {
  return supportsSample ? {...defaults, rightSample: true} : {...defaults};
}

export function selectSample(draft, button) {
  const id = button.dataset.sampleAlgorithm;
  const side = button.dataset.sampleSide;
  if (!['right', 'shiftRight'].includes(side) || !['0', '1'].includes(id)) return false;
  const precise = id === '1';
  const key = side + 'Sample';
  if ((draft[key] ?? false) === precise) return false;
  normalizeSampleSelection(draft);
  if (precise || side === 'shiftRight') draft[key] = precise;
  else delete draft[key];
  return true;
}

export function syncSampleChoice(el, active, draft, enabled, locked, side = 'right') {
  const box = el(side + 'SampleControls');
  box.hidden = !enabled;
  const selection = draft[side + 'Sample'] ? '1' : '0';
  for (const button of box.querySelectorAll('[data-sample-algorithm]')) {
    button.disabled = !enabled || locked;
    button.setAttribute('aria-pressed', String(enabled && button.dataset.sampleAlgorithm === selection));
  }
  el(side + 'SampleActual').textContent = enabled ? 'Active: ' + sampleName(active.config[side + 'Sample']) : '';
  // Only Precision sampling gives G and H distinct feel on the Right Stick.
  const standard = enabled && !draft[side + 'Sample'];
  const panel = box.closest('.tune-side');
  if (panel) {
    for (const button of panel.querySelectorAll('[data-stick-mode]')) {
      const mode = stickModes[button.dataset.stickMode];
      if (!mode || (mode.grade !== 'G' && mode.grade !== 'H')) continue;
      const hint = button.querySelector('small');
      if (!hint) continue;
      const text = standard ? 'Needs Precision' : mode.right;
      if (hint.textContent !== text) hint.textContent = text;
    }
  }
}

export const sampleName = value => value === 'inc' ? 'Legacy' : value ? 'Precision' : 'Standard';

export const filterTitle = 'Low-Latency Mode 2.0';
export const filterName = cfg => cfg.batchFilter ? 'Low-Latency' : 'Standard';

export function syncFilterMode(el, active, draft, locked) {
  const enabled = !!active?.filterTest;
  el('filterControls').hidden = !enabled;
  for (const button of el('filterControls').querySelectorAll('[data-batch-filter]')) {
    const grouped = button.dataset.batchFilter === '1';
    button.disabled = !enabled || locked;
    button.setAttribute('aria-pressed', String(enabled && grouped === draft.batchFilter));
  }
  if (!enabled) return;
  el('filterActual').textContent = 'Active: ' + filterName(active.config);
}

export function rateControls({latency = false} = {}) {
  return `<details id="tuneRates" open>
    <summary>
      <span id="tuneRateTitle">Sampling &amp; Polling Rates</span>
      <span id="tuneRateSummary"></span>
      <span class="rate-action" aria-hidden="true"></span>
    </summary>
    <div class="rate-settings">
      <div class="tune-rate">
        <div class="tune-row"><h3>Stick Sampling Rate</h3><span id="tuneRateActive"></span></div>
        <div class="tune-choices" role="group" aria-label="Stick Sampling Rate">
          ${ratesFor(16, true).map(rate =>
            `<button data-khz="${rate}" aria-pressed="false">${rate}<small> kHz</small></button>`
          ).join('')}
        </div>
        <p id="sampleNote"></p>
        ${latency ? `<div id="latencyControls" hidden>
          <button id="lowLatency" type="button" role="switch" aria-checked="false" aria-describedby="latencyHint" disabled>
            <span>Low-Latency Mode (Experimental)</span><span class="latency-track" aria-hidden="true"></span>
          </button>
          <p id="latencyHint"></p>
        </div>
        <div id="filterControls" hidden>
          <div class="tune-row"><h3 id="filterTitle">${filterTitle}</h3><span id="filterActual"></span></div>
          <div class="tune-choices" role="group" aria-labelledby="filterTitle">
            <button type="button" data-batch-filter="0" aria-pressed="false" disabled>${filterName({batchFilter: false})}</button>
            <button type="button" data-batch-filter="1" aria-pressed="false" disabled>${filterName({batchFilter: true})}</button>
          </div>
        </div>` : ''}
      </div>
      <div class="tune-rate motion09" hidden>
        <div class="tune-row"><h3>USB Polling Rate</h3><span id="usbActual"></span></div>
        <div class="tune-choices usbChoices" role="group" aria-label="USB Polling Rate">
          ${USB_RATES.map(rate =>
            `<button data-usb-hz="${rate}" aria-pressed="false">${rate}<small> Hz</small></button>`
          ).join('')}
        </div>
        <p id="usbNote"></p>
      </div>
    </div>
  </details>`;
}

export function stickModesPanel(side, name, modes) {
  return `<div class="tune-row stick-heading"><h3>${name}</h3><span id="${side}Mode" role="status"></span></div>
    <div class="tune-choices stick-modes" role="group" aria-label="${name} Feel Presets">
      ${modes.map((mode, i) => {
        const [letter, ...rest] = mode.name.split(' ');
        const title = rest.join(' ');
        return `<button data-stick-mode="${i}" data-side="${side}" aria-pressed="false"${mode.experimental ? ' hidden' : ''}>
          <span class="mode-key">${letter}</span> <span>${title}<small>${mode[side === 'shiftRight' ? 'right' : side]}</small></span>
        </button>`;
      }).join('')}
    </div>`;
}

function stability(id, name, label, hint) {
  return `<div>
    <label for="${id}">${label}</label>
    <select id="${id}" aria-label="${name} ${label}" aria-describedby="${id}Hint">
      <option value="0">Off</option><option value="1">Light</option>
      <option value="2">Medium</option><option value="3">Strong</option>
    </select>
    <small id="${id}Hint">${hint}</small>
  </div>`;
}

// Give the common 4–64 settings about half of the track. The number field
// and keyboard still address every valid threshold, including 0 (off).
const knee = 64;
const scale = 16;
const thresholdPosition = value => value <= knee ? value : knee + (value - knee) / scale;

export function expertControls(side, name, {sampleAlgorithm = false} = {}) {
  const sampleId = sampleAlgorithm ? side : 'right';
  return `<details class="stick-fine" id="${side}Fine">
    <summary aria-label="${name} Expert Mode">
      <span class="fine-icon" aria-hidden="true"></span>Expert Mode
      <span class="fine-warning" title="Flick Bypass Threshold must be 0 or an integer from 4 to 1024" aria-hidden="true">!</span>
    </summary>
    <div class="tune-row grade-title"><strong>ADC Hysteresis Grade</strong><span id="${side}Actual"></span></div>
    <div class="tune-choices" role="group" aria-label="${name} ADC Hysteresis Grade" aria-describedby="${side}GradeHint">
      ${[...Object.keys(BANDS), ...extraGrades].map(grade =>
        `<button data-u2side="${side}" data-grade="${grade}" aria-pressed="false"${extraGrades.includes(grade) ? ' hidden' : ''}>${grade}</button>`
      ).join('')}
    </div>
    <div class="tune-scale" id="${side}GradeHint"><span>A Firmest</span><span>F Off (0)</span></div>
    ${side === 'right' || sampleAlgorithm ? `<div class="sample-algorithm" id="${sampleId}SampleControls" hidden>
      <div class="tune-row"><strong>Sampling Algorithm</strong><span id="${sampleId}SampleActual"></span></div>
      <div class="tune-choices" role="group" aria-label="${name} Sampling Algorithm">
        <button type="button" data-sample-side="${sampleId}" data-sample-algorithm="0" aria-pressed="false" disabled>Standard</button>
        <button type="button" data-sample-side="${sampleId}" data-sample-algorithm="1" aria-pressed="false" disabled>Precision</button>
      </div>
    </div>` : ''}
    <div class="fine-sliders">
      <div class="fine-control">
        <label for="${side}WindowRange">Smoothing Window</label>
        <select id="${side}Window" aria-label="${name} Smoothing Window Value" aria-describedby="${side}WindowHint">
          ${RATES.map(n => `<option>${n}</option>`).join('')}
        </select>
        <input id="${side}WindowRange" type="range" aria-label="${name} Smoothing Window"
          min="0" max="${RATES.length - 1}" step="1" aria-describedby="${side}WindowHint">
        <small id="${side}WindowHint">Lower is faster; higher is steadier.</small>
      </div>
      <div class="fine-control">
        <label for="${side}ThresholdRange">Flick Bypass Threshold</label>
        <input id="${side}Threshold" aria-label="${name} Flick Bypass Threshold Value" aria-describedby="${side}ThresholdHint"
          type="number" min="0" max="1024" step="1" inputmode="numeric">
        <input id="${side}ThresholdRange" type="range" aria-label="${name} Flick Bypass Threshold"
          min="0" max="${thresholdPosition(1024)}" step="any" aria-describedby="${side}ThresholdHint">
        <small id="${side}ThresholdHint">Lower triggers raw output sooner on fast flicks. 0 = off.</small>
      </div>
    </div>
    <div class="tune-inputs polar18" hidden>
      ${stability(side + 'Radial', name, 'Radial Stability', 'Higher steadies circles; push/pull feels slightly softer.')}
      ${stability(side + 'Turn', name, 'Angular Stability', 'Higher keeps straight pushes straighter; micro-turns feel slightly softer.')}
    </div>
  </details>`;
}

function showPosition(range, position, text) {
  range.valueAsNumber = position;
  range.setAttribute('aria-valuetext', text);
  range.style.setProperty('--progress', (100 * position / range.max) + '%');
}

export function bindStickSliders(el, side) {
  const smoothing = el(side + 'Window');
  const threshold = el(side + 'Threshold');
  const smoothRange = el(side + 'WindowRange');
  const fastRange = el(side + 'ThresholdRange');
  const hint = el(side + 'ThresholdHint');
  const description = hint.textContent;
  smoothRange.oninput = () => {
    smoothing.value = RATES[smoothRange.valueAsNumber];
    smoothing.dispatchEvent(new Event('change', {bubbles: true}));
  };
  function setThreshold(value) {
    threshold.valueAsNumber = value;
    threshold.dispatchEvent(new Event('input', {bubbles: true}));
  }
  fastRange.oninput = () => {
    const position = fastRange.valueAsNumber;
    const value = Math.round(position <= knee ? position : knee + (position - knee) * scale);
    setThreshold(value < 2 ? 0 : Math.max(4, value));
  };
  fastRange.onkeydown = event => {
    const delta = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1}[event.key];
    if (!delta) return;
    event.preventDefault();
    const value = Math.round(threshold.valueAsNumber) || 0;
    if (delta > 0) setThreshold(Math.min(1024, Math.max(4, value + 1)));
    else setThreshold(value <= 4 ? 0 : Math.min(1024, value - 1));
  };
  return () => {
    showPosition(smoothRange, smoothing.selectedIndex, smoothing.value);
    const invalid = threshold.getAttribute('aria-invalid') === 'true';
    hint.textContent = invalid ? 'Enter 0 or an integer between 4 and 1024.' : description;
    if (invalid) return;
    const value = threshold.valueAsNumber;
    showPosition(fastRange, thresholdPosition(value), value === 0 ? 'Off' : threshold.value);
  };
}
