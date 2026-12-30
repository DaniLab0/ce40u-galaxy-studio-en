import {usbGamepad} from './button-test-ui.js';

const messages = {
  1: 'Calibrating using controller buttons — finish on the controller.',
  2: 'Saving calibration…',
  3: 'Saving calibration…',
  4: 'Waiting for controller confirmation — stay connected.',
  5: 'No valid stick travel recorded. Please start again.',
  6: 'Calibration interrupted. Replug and try again.',
  7: 'Failed to save calibration. Reconnect and try again.',
  8: 'Calibration complete — verified values returned by the controller.',
  9: 'Returned travel does not match this calibration. Please recalibrate.',
  10: 'Starting calibration — release both sticks.',
  11: 'When done spinning, release both sticks and click Finish Calibration.',
  12: 'Saving calibration…',
  13: 'Calibration canceled.'
};

export const factoryBusy = state => [1,2,3,4,10,11,12].includes(state);

export function mountFactory(root, legend, run) {
  const name = legend ? 'Ultimate Legend' : 'Classic Equation Ultra (CE40U)';
  root.innerHTML = `
    <div class="factory-stage">
      <div class="factory-pad ${legend ? 'legend-pad' : ''}">
        <img src="./${legend ? 'legend' : 'ce40u'}-front.png" alt="${name} front view">
        <span class="factory-stick" aria-hidden="true"><i hidden></i></span>
        <span class="factory-stick" aria-hidden="true"><i hidden></i></span>
      </div>
    </div>
    <div class="factory-guide">
      <h3 tabindex="-1">Stick Calibration</h3>
      <p id="labUpgrade" hidden>Install Galaxy Firmware with factory calibration support from Firmware Updates first.</p>
      <div id="labFactoryGuide">
        <p id="labFactoryTip"></p>
        <p id="labFactoryReset" hidden>After Factory Calibration succeeds, Custom Center, Advanced Center, and measured outer rim values are reset across all four profiles.</p>
        <div class="factory-actions">
          <button type="button" class="button button-accent" id="labFactoryStart">Start Calibration</button>
          <button type="button" class="button button-outline" id="labFactoryCancel" hidden>Cancel</button>
        </div>
      </div>
      <p id="labFactoryStatus" role="status"></p>
    </div>`;
  const find = id => root.querySelector('#lab' + id);
  const start = find('FactoryStart'), cancel = find('FactoryCancel');
  const dots = root.querySelectorAll('.factory-stick i');
  let hardware, locked, dirty, pending, error = '';

  function showInput(trace) {
    const axes = usbGamepad(trace)?.axes;
    dots.forEach((dot, i) => {
      dot.hidden = !axes;
      if (!axes) return;
      const x = axes[2*i], y = axes[2*i+1];
      const scale = 35 / Math.max(1, Math.hypot(x,y));
      dot.style.left = (50 + x*scale) + '%';
      dot.style.top = (50 + y*scale) + '%';
    });
  }

  function render() {
    const state = hardware?.state || 0;
    const scanning = state === 11;
    const active = factoryBusy(state);
    const waiting = active && !scanning;
    const busy = locked || !!pending;
    root.classList.toggle('is-scanning', scanning);
    find('Upgrade').hidden = !!hardware?.web || active;
    find('FactoryGuide').hidden = !hardware?.web || state === 1;
    find('FactoryTip').textContent = scanning
      ? 'Push both sticks all the way to the rim and spin 3 full circles each. You can do one stick at a time.'
      : 'Release both sticks first. After starting, spin each stick 3 full circles along the outer rim.';
    start.textContent = scanning ? 'Finish Calibration' : state === 10 ? 'Starting…' :
      waiting ? 'Saving…' : state === 8 ? 'Recalibrate' : 'Start Calibration';
    start.disabled = busy || waiting || (!scanning && dirty);
    cancel.hidden = !scanning && state !== 10;
    cancel.disabled = busy;
    const status = find('FactoryStatus');
    let hint = messages[state] || '';
    if (state === 8 && hardware.coverage === 15) hint = 'Left stick calibrated. Right stick did not confirm new travel.';
    if (state === 8 && hardware.coverage === 240) hint = 'Right stick calibrated. Left stick did not confirm new travel.';
    status.textContent = error || (dirty && !active ? 'Finish applying or undoing Stick Feel changes first.' : hint);
    status.classList.toggle('tune-invalid', !!error || [5,6,7,9].includes(state));
  }

  async function send(action) {
    if (!hardware?.web || locked || pending) return;
    const request = pending = {};
    error = '';
    render();
    try {
      await run(action);
    } catch (e) {
      if (request === pending) error = e.message || 'Operation failed. Please reconnect the controller.';
    } finally {
      if (request === pending) {
        pending = null;
        render();
      }
    }
  }
  start.onclick = () => send(hardware?.state === 11 ? 'finish' : 'start');
  cancel.onclick = () => send('cancel');
  return {
    showInput,
    sync(next, busy, changed, layered = false) {
      if (hardware?.state !== next?.state) error = '';
      if (!next) {
        pending = null;
        error = '';
        showInput(null);
      }
      find('FactoryReset').hidden = !layered;
      hardware = next;
      locked = busy;
      dirty = changed;
      render();
    }
  };
}
