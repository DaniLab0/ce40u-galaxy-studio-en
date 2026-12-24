import {guardWrite} from './safety.js';

const palette = [
  ['Mint Green', '#56d5ae'], ['Sky Blue', '#39bcff'], ['Indigo', '#536dff'], ['Purple', '#bb83ff'],
  ['Pink', '#ff75bf'], ['Red', '#ff5252'], ['Orange', '#ff9a42'], ['White', '#ffffff']
];

export function mountLight({ state, client, withButtons, firmware, setBusy }) {
  const panel = document.getElementById('homeLight');
  const byId = name => document.getElementById('light' + name);
  const power = byId('Power');
  const options = byId('Options');
  const level = byId('Level');
  const picker = byId('Color');
  const reload = byId('Reload');
  const status = byId('Status');
  const modes = panel.querySelectorAll('[data-effect]');
  let current = null;

  const colors = palette.map(([name, color]) => {
    const button = document.createElement('button');
    button.setAttribute('aria-label', name);
    button.dataset.color = color;
    button.style.backgroundColor = color;
    button.onclick = () => save({ color });
    byId('Palette').append(button);
    return button;
  });

  function preview(value) {
    const percent = Math.round(value.brightness * 100 / 255);
    panel.style.setProperty('--lamp', value.effect > 2 ? '#39bcff' : value.color);
    panel.style.setProperty('--intensity', value.enabled ? value.brightness / 255 : 0);
    panel.dataset.effect = value.enabled ? value.effect : 0;
    power.setAttribute('aria-checked', String(value.enabled));
    level.value = percent;
    level.style.setProperty('--progress', percent + '%');
    byId('Percent').textContent = percent + '%';
    picker.value = value.color;
    byId('Colors').hidden = value.effect > 2;
    for (const button of modes)
      button.setAttribute('aria-pressed', String(Number(button.dataset.effect) === value.effect));
    for (const button of colors)
      button.setAttribute('aria-pressed', String(button.dataset.color === value.color));
  }

  function render(message, busy = false, failed = false) {
    status.textContent = message;
    status.classList.toggle('failed', failed);
    power.disabled = busy || !current;
    options.disabled = power.disabled || !current?.enabled;
    options.hidden = !current;
    reload.disabled = busy;
    reload.hidden = false;
    if (current) preview(current);
    else {
      panel.dataset.effect = 0;
      panel.style.setProperty('--intensity', 0);
      power.setAttribute('aria-checked', 'false');
    }
  }

  async function sync(request) {
    if (state.busy || state.page !== 'lighting') return;
    if (state.kind !== 'connected') return;
    if (request && !guardWrite()) return;
    if (state.tuning && state.tuning < 16) {
      render('Please update Galaxy Firmware before adjusting lighting.');
      reload.hidden = true;
      return;
    }
    const epoch = state.epoch;
    setBusy(true);
    render(request ? 'Saving…' : 'Reading…', true);
    if (request) preview(request);
    try {
      const actual = await withButtons(() => client.homeLight(request));
      if (epoch !== state.epoch) return;
      current = actual;
      render(request ? 'Saved to controller' : '');
    } catch (error) {
      if (epoch !== state.epoch) return;
      current = null;
      if (client.numbered && client.info && !client.info.capabilities.homeLight) {
        render(firmware() === '0.27'
          ? 'Please upgrade to Galaxy Firmware 0.28 before adjusting lighting.'
          : 'Please update Galaxy Firmware before adjusting lighting.');
        reload.hidden = true;
      } else {
        const reason = !error?.message || error.message.toLowerCase().includes('button') ? 'Lighting settings could not be confirmed. Please read again.' : error.message;
        render(reason, false, true);
      }
    } finally {
      if (epoch === state.epoch) setBusy(false);
    }
  }

  function save(change) {
    if (current) sync({ ...current, ...change });
  }
  power.onclick = () => save({ enabled: !current.enabled });
  for (const button of modes) button.onclick = () => save({ effect: Number(button.dataset.effect) });
  const brightness = () => Math.round(level.valueAsNumber * 255 / 100);
  level.oninput = () => current && preview({ ...current, brightness: brightness() });
  level.onchange = () => save({ brightness: brightness() });
  picker.oninput = () => current && preview({ ...current, color: picker.value });
  picker.onchange = () => save({ color: picker.value });
  reload.onclick = () => sync();
  return {
    open() {
      current = null;
      return sync();
    },
    reset() { current = null; render(''); }
  };
}
