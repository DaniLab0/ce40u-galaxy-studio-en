import {BANDS, RATES, USB_RATES, ratesFor} from './u2-codec.js';

export function rateControls() {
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
          ${ratesFor(16,true).map(rate =>
            `<button data-khz="${rate}" aria-pressed="false">${rate}<small> kHz</small></button>`
          ).join('')}
        </div>
        <p id="sampleNote"></p>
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
        return `<button data-stick-mode="${i}" data-side="${side}" aria-pressed="false">
          <span class="mode-key">${letter}</span> <span>${title}<small>${mode[side]}</small></span>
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

export function expertControls(side, name) {
  return `<details class="stick-fine" id="${side}Fine">
    <summary aria-label="${name} Expert Mode">
      <span class="fine-icon" aria-hidden="true"></span>Expert Mode
      <span class="fine-warning" aria-hidden="true">!</span>
    </summary>
    <div class="tune-row grade-title"><strong>ADC Hysteresis Grade</strong><span id="${side}Actual"></span></div>
    <div class="tune-choices" role="group" aria-label="${name} ADC Hysteresis Grade" aria-describedby="${side}GradeHint">
      ${Object.keys(BANDS).map(grade =>
        `<button data-u2side="${side}" data-grade="${grade}" aria-pressed="false">${grade}</button>`
      ).join('')}
    </div>
    <div class="tune-scale" id="${side}GradeHint"><span>A Most Damped</span><span>F Most Raw</span></div>
    <div class="fine-sliders">
      <div class="fine-control">
        <label for="${side}WindowRange">Smoothing Window</label>
        <select id="${side}Window" aria-label="${name} Smoothing Window Value" aria-describedby="${side}WindowHint">
          ${RATES.map(n => `<option>${n}</option>`).join('')}
        </select>
        <input id="${side}WindowRange" type="range" aria-label="${name} Smoothing Window"
          min="0" max="${RATES.length-1}" step="1" aria-describedby="${side}WindowHint">
        <small id="${side}WindowHint">Lower is snappier; higher is steadier.</small>
      </div>
      <div class="fine-control">
        <label for="${side}ThresholdRange">Flick Bypass Threshold</label>
        <input id="${side}Threshold" aria-label="${name} Flick Bypass Threshold Value" aria-describedby="${side}ThresholdHint"
          type="number" min="0" max="1024" step="1" inputmode="numeric">
        <input id="${side}ThresholdRange" type="range" aria-label="${name} Flick Bypass Threshold"
          min="0" max="${thresholdPosition(1024)}" step="any" aria-describedby="${side}ThresholdHint">
        <small id="${side}ThresholdHint">Lower triggers bypass sooner on fast flicks; 0 turns off.</small>
      </div>
    </div>
    <div class="tune-inputs polar18" hidden>
      ${stability(side+'Radial',name,'Radial Stability','Higher steadies circles; push/pull feels slightly softer.')}
      ${stability(side+'Turn',name,'Angular Stability','Higher keeps straight pushes straighter; micro-turns feel slightly softer.')}
    </div>
  </details>`;
}

function showPosition(range, position, text) {
  range.valueAsNumber = position;
  range.setAttribute('aria-valuetext', text);
  range.style.setProperty('--progress', (100 * position / range.max) + '%');
}

export function bindStickSliders(el, side) {
  const smoothing = el(side+'Window');
  const threshold = el(side+'Threshold');
  const smoothRange = el(side+'WindowRange');
  const fastRange = el(side+'ThresholdRange');
  const hint = el(side+'ThresholdHint');
  const description = hint.textContent;
  smoothRange.oninput = () => {
    smoothing.value = RATES[smoothRange.valueAsNumber];
    smoothing.dispatchEvent(new Event('change', {bubbles:true}));
  };
  function setThreshold(value) {
    threshold.valueAsNumber = value;
    threshold.dispatchEvent(new Event('input', {bubbles:true}));
  }
  fastRange.oninput = () => {
    const position = fastRange.valueAsNumber;
    const value = Math.round(position <= knee ? position : knee + (position - knee) * scale);
    setThreshold(value < 2 ? 0 : Math.max(4, value));
  };
  fastRange.onkeydown = event => {
    const delta = {ArrowLeft:-1, ArrowDown:-1, ArrowRight:1, ArrowUp:1}[event.key];
    if (!delta) return;
    event.preventDefault();
    const value = Math.round(threshold.valueAsNumber) || 0;
    if (delta > 0) setThreshold(Math.min(1024, Math.max(4, value+1)));
    else setThreshold(value <= 4 ? 0 : Math.min(1024, value-1));
  };
  return () => {
    showPosition(smoothRange, smoothing.selectedIndex, smoothing.value);
    const invalid = threshold.getAttribute('aria-invalid') === 'true';
    hint.textContent = invalid ? 'Enter 0 or an integer from 4 to 1024.' : description;
    if (invalid) return;
    const value = threshold.valueAsNumber;
    showPosition(fastRange, thresholdPosition(value), value === 0 ? 'Off' : threshold.value);
  };
}
