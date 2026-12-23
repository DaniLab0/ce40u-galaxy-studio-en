import {liveSync} from './live-sync.js';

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
  let current = null, draft = null;
  const writes = liveSync(() => {
    if (!draft || !current) return;
    if (Object.keys(draft).every(k => draft[k] === current[k])) return render('Synced');
    return sync({ ...draft });
  }, () => state.busy);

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
    reload.disabled = busy || writes.pending;
    reload.hidden = false;
    if (current) preview(draft || current);
    else {
      panel.dataset.effect = 0;
      panel.style.setProperty('--intensity', 0);
      power.setAttribute('aria-checked', 'false');
    }
  }

  async function sync(request) {
    if (state.busy || state.page !== 'lighting') return;
    if (state.kind !== 'connected') return;
    if (state.tuning && state.tuning < 16) {
      render('Please update Galaxy Firmware before adjusting lighting.');
      reload.hidden = true;
      return;
    }
    const epoch = state.epoch;
    setBusy(true);
    render(request ? 'Saving…' : 'Reading…', !request);
    reload.disabled = true;
    if (request) preview(request);
    try {
      const actual = await withButtons(() => client.homeLight(request));
      if (epoch !== state.epoch) return;
      current = actual;
      if (!writes.pending) draft = { ...actual };
      render(writes.pending ? 'Syncing…' : request ? 'Saved to controller' : '');
    } catch (error) {
      if (epoch !== state.epoch) return;
      current = draft = null;
      writes.reset();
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

  function save(change, delay = 0) {
    if (!current || !draft) return;
    Object.assign(draft, change);
    writes.schedule(delay);
    render(writes.pending ? 'Syncing…' : 'Read-Only Lock is ON — unlock in top bar to change LED.');
  }
  power.onclick = () => save({ enabled: !draft.enabled });
  for (const button of modes) button.onclick = () => save({ effect: Number(button.dataset.effect) });
  const brightness = () => Math.round(level.valueAsNumber * 255 / 100);
  level.oninput = () => save({ brightness: brightness() }, 90);
  picker.oninput = () => save({ color: picker.value }, 90);
  reload.onclick = () => sync();
  return {
    drain: writes.drain,
    open() {
      writes.reset();
      current = draft = null;
      return sync();
    },
    reset() { writes.reset(); current = draft = null; render(''); }
  };
}
