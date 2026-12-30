import { GAMEPAD_OUTPUTS, KEYBOARD_OUTPUTS } from './protocol.js?v=43';

const BUTTONS = Object.freeze([
  { index: 6, label: 'LT', group: 'Triggers', x: 23.1, y: 2.9, w: 8, h: 5.7, trigger: true },
  { index: 7, label: 'RT', group: 'Triggers', x: 76.9, y: 2.9, w: 8, h: 5.7, trigger: true },
  { index: 4, label: 'LB', group: 'Bumpers', x: 26.5, y: 10.3, w: 11, h: 5.7 },
  { index: 5, label: 'RB', group: 'Bumpers', x: 73.5, y: 10.3, w: 11, h: 5.7 },
  { index: 8, label: 'Back', group: 'Menu', x: 40.6, y: 30.1, w: 5.2, h: 5.2 },
  { index: 9, label: 'Start', group: 'Menu', x: 59.4, y: 30.1, w: 5.2, h: 5.2 },
  { index: 16, label: 'Home', group: 'Menu', x: 50, y: 26.7, w: 7, h: 6 },
  { index: 0, label: 'A', group: 'Face Buttons', x: 74.8, y: 43, w: 7, h: 7 },
  { index: 1, label: 'B', group: 'Face Buttons', x: 81.5, y: 33.2, w: 7, h: 7 },
  { index: 2, label: 'X', group: 'Face Buttons', x: 68.2, y: 33.3, w: 7, h: 7 },
  { index: 3, label: 'Y', group: 'Face Buttons', x: 74.8, y: 23.5, w: 7, h: 7 },
  { index: 12, label: '↑', group: 'D-Pad', x: 37.2, y: 47.6, w: 7.5, h: 8.5 },
  { index: 13, label: '↓', group: 'D-Pad', x: 37.2, y: 61.5, w: 7.5, h: 8.5 },
  { index: 14, label: '←', group: 'D-Pad', x: 32.6, y: 54.5, w: 8.5, h: 7.5 },
  { index: 15, label: '→', group: 'D-Pad', x: 41.6, y: 54.5, w: 8.5, h: 7.5 },
  { index: 10, label: 'LS', group: 'Stick Clicks', x: 24.6, y: 33.8, w: 19.8, h: 19.8 },
  { index: 11, label: 'RS', group: 'Stick Clicks', x: 62.8, y: 55.9, w: 21.2, h: 21.2 }
]);

const byIndex = new Map(BUTTONS.map(button => [button.index, button]));
const finite = value => typeof value === 'number' && Number.isFinite(value);

export function readButtonState(pad) {
  const buttons = Array.from(pad?.buttons || []);
  const standard = pad?.mapping === 'standard';
  const active = [];
  const values = {};
  const unknown = [];
  buttons.forEach((button, index) => {
    const value = finite(button?.value) ? Math.max(0, Math.min(1, button.value)) : (button?.pressed ? 1 : 0);
    values[index] = value;
    const pressed = !!button?.pressed || value >= (byIndex.get(index)?.trigger ? 0.06 : 0.5);
    if (!pressed) return;
    const descriptor = standard ? byIndex.get(index) : null;
    if (descriptor) active.push({ index, label: descriptor.label, group: descriptor.group, value });
    else unknown.push(index);
  });
  return { standard, active, unknown, values, buttonCount: buttons.length };
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value;
    else if (value !== null && value !== undefined) node.setAttribute(key, String(value));
  }
  node.append(...children);
  return node;
}

// Bit positions in the two game reports, in standard Gamepad button order.
// XInput has analog triggers only. DS4 carries a hat and omits PS from F5.
const XINPUT_BITS = [12, 13, 14, 15, 8, 9, -1, -1, 5, 4, 6, 7, 0, 1, 2, 3, 10];
const DS4_BITS = [5, 6, 4, 7, 8, 9, 10, 11, 12, 13, 14, 15];
const HAT_DIRECTIONS = [1, 9, 8, 10, 2, 6, 4, 5, 0]; // up, down, left, right bits

export function usbGamepad(trace, model = 'CE40U') {
  if (!trace || (trace.status & 3) !== 3 || trace.fault) return null;
  const ds4 = trace.mode === 11;
  const axes = trace.candidate.map((value, index) => {
    if (ds4) return (value - 128) / (value < 128 ? 128 : 127);
    const axis = value / (value < 0 ? 32768 : 32767);
    return index % 2 === 1 && axis !== 0 ? -axis : axis;
  });
  const buttons = (ds4 ? DS4_BITS : XINPUT_BITS).map(bit => ({
    pressed: bit >= 0 && !!(trace.buttons & (1 << bit))
  }));
  buttons[6].value = trace.lt / 255;
  buttons[7].value = trace.rt / 255;
  if (ds4) {
    const directions = HAT_DIRECTIONS[trace.buttons & 15] || 0;
    for (const mask of [1, 2, 4, 8]) buttons.push({ pressed: !!(directions & mask) });
  }
  const id = model + ' · USB Direct · ' + (ds4 ? 'DS4' : 'XInput');
  return { index: -1, id, mapping: 'standard', axes, buttons };
}

export function getPads() {
  try {
    return Array.from(navigator.getGamepads?.() || []).filter(pad => pad && pad.connected !== false);
  } catch {
    return [];
  }
}

function padKey(pad) {
  return pad.index + ':' + pad.id;
}

function padName(pad) {
  if (pad.index === -1) return pad.id;
  const name = (pad.id || 'Controller').replace(/\s*\(standard gamepad[^)]*\)/i, '').trim();
  return (pad.index + 1) + ' · ' + name;
}

function setText(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

function coordinate(value) {
  return Math.abs(value) < 0.005 ? '0.00' : value.toFixed(2);
}

// The cap has a circular gate. The plot retains both independent axis values,
// including the corners of a square output profile. Gamepad Y increases down.
function renderStick(stick, axes, offset, standard) {
  const x = axes?.[offset];
  const y = axes?.[offset + 1];
  const available = finite(x) && finite(y);
  if (stick.x === x && stick.y === y && stick.available === available && stick.standard === standard) return;
  Object.assign(stick, { x, y, available, standard });
  const dx = available ? Math.max(-1, Math.min(1, x)) : 0;
  const dy = available ? Math.max(-1, Math.min(1, y)) : 0;
  const radius = Math.hypot(dx, dy);
  const travel = standard ? 48 / Math.max(1, radius) : 0;
  stick.cap.style.transform = 'translate(' + dx * travel + '%, ' + dy * travel + '%)';
  stick.gate.classList.toggle('moving', standard && radius > 0.015);
  stick.plot.classList.toggle('unavailable', !available);
  stick.plot.style.setProperty('--dx', dx * 50 + '%');
  stick.plot.style.setProperty('--dy', dy * 50 + '%');
  stick.vector.style.width = radius * 50 + '%';
  stick.vector.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
  setText(stick.valueX, available ? coordinate(dx) : '—');
  setText(stick.valueY, available ? coordinate(dy) : '—');
}

function createStick(name, side, gate) {
  const cap = gate.firstElementChild;
  const vector = el('i', { class: 'stick-vector' });
  const plot = el('div', { class: 'stick-plot', 'aria-hidden': true },
    vector, el('i', { class: 'stick-dot' }));
  const valueX = el('b');
  const valueY = el('b');
  const title = el('h3', {}, name);
  const view = el('section', { class: 'stick-readout', 'data-side': side },
    title, plot,
    el('div', { class: 'stick-values', id: side === 'left' ? 'buttonTestLeftAxis' : 'buttonTestRightAxis' },
      el('span', {}, 'X ', valueX), el('span', {}, 'Y ', valueY)));
  return { view, title, gate, cap, plot, vector, valueX, valueY };
}

// Standard Gamepad order → the same output codes used by both pickers.
const OUTPUT_CODES = [15, 16, 17, 18, 19, 20, 9, 10, 21, 22, 23, 24, 11, 13, 14, 12];
const keyboardCodes = {
  40: 'Enter', 41: 'Escape', 42: 'Backspace', 43: 'Tab', 44: 'Space', 45: 'Minus',
  46: 'Equal', 47: 'BracketLeft', 48: 'BracketRight', 49: 'Backslash', 51: 'Semicolon',
  52: 'Quote', 53: 'Backquote', 54: 'Comma', 55: 'Period', 56: 'Slash', 57: 'CapsLock',
  70: 'PrintScreen', 72: 'Pause', 73: 'Insert', 74: 'Home', 75: 'PageUp', 76: 'Delete',
  77: 'End', 78: 'PageDown', 79: 'ArrowRight', 80: 'ArrowLeft', 81: 'ArrowDown',
  82: 'ArrowUp', 83: 'NumLock', 84: 'NumpadDivide', 85: 'NumpadMultiply',
  86: 'NumpadSubtract', 87: 'NumpadAdd', 88: 'NumpadEnter', 99: 'NumpadDecimal',
  101: 'ContextMenu', 224: 'ControlLeft', 225: 'ShiftLeft', 226: 'AltLeft', 227: 'MetaLeft',
  228: 'ControlRight', 229: 'ShiftRight', 230: 'AltRight', 231: 'MetaRight'
};

function keyboardCode(usage) {
  if (usage >= 4 && usage <= 29) return 'Key' + KEYBOARD_OUTPUTS[usage];
  if (usage >= 30 && usage <= 39) return 'Digit' + KEYBOARD_OUTPUTS[usage];
  if (usage >= 89 && usage <= 98) return 'Numpad' + ((usage - 88) % 10);
  return keyboardCodes[usage] || KEYBOARD_OUTPUTS[usage];
}

function mappingFeedback(getKeyboardOutputs) {
  const caption = el('span');
  const keys = el('div', { id: 'mappingPressed', class: 'button-test-pressed' });
  const row = el('div', { class: 'mapping-feedback', 'aria-live': 'polite' }, caption, keys);
  const keyboard = new Map();
  let gameKeys = [];
  let directions = [];
  let current = [];
  let recent = [];
  let timer;

  function clearRecent() {
    clearTimeout(timer);
    row.classList.remove('recent');
    caption.textContent = '';
    keys.replaceChildren();
  }

  function paint() {
    const labels = [...gameKeys, ...directions, ...keyboard.values()];
    if (labels.length === current.length && labels.every((label, i) => label === current[i])) return;
    // The two releases in a chord can arrive in different frames.
    if (labels.some(label => !current.includes(label))) recent = labels;
    current = labels;
    clearRecent();
    if (!labels.length) {
      caption.textContent = 'Recent';
      row.classList.add('recent');
      timer = setTimeout(clearRecent, 1600);
    } else caption.textContent = 'Pressed';
    const shown = labels.length ? labels : recent;
    keys.replaceChildren(...shown.map(label => el('span', { class: 'button-test-key' }, label)));
  }

  function buttons(snapshot) {
    gameKeys = snapshot.active.map(({ index, label }) => GAMEPAD_OUTPUTS[OUTPUT_CODES[index]] || label);
    gameKeys.push(...snapshot.unknown.map(index => 'Button ' + (index + 1)));
    const active = new Set(snapshot.active.map(({ index }) => OUTPUT_CODES[index]));
    for (const button of document.querySelectorAll('#mappingPage .binding-grid [data-output]'))
      button.classList.toggle('live-output', active.has(Number(button.dataset.output)));
    paint();
  }

  function sticks(pad) {
    const next = [];
    if (pad?.mapping === 'standard') {
      for (let i = 0; i < 4; i++) {
        const value = pad.axes?.[i];
        if (finite(value) && Math.abs(value) >= 0.5)
          next.push(GAMEPAD_OUTPUTS[i * 2 + (value < 0 ? 1 : 2)]);
      }
    }
    if (next.length === directions.length && next.every((name, i) => name === directions[i])) return;
    directions = next;
    paint();
  }

  function reset() {
    keyboard.clear();
    gameKeys = [];
    directions = [];
    current = [];
    recent = [];
    clearRecent();
    for (const button of document.querySelectorAll('#mappingPage .live-output')) button.classList.remove('live-output');
  }

  // Only show configured keys while testing on this page. Never consume keyboard events.
  window.addEventListener('keydown', event => {
    if (row.hidden || document.hidden || !event.isTrusted || event.repeat || event.isComposing ||
        event.target.closest?.('input, textarea, select, [contenteditable], dialog, [role="dialog"]') ||
        document.querySelector('dialog[open], #mappingDialog:not([hidden])')) return;
    const usage = getKeyboardOutputs().find(code => keyboardCode(code) === event.code);
    if (!usage) return;
    keyboard.set(event.code, 'Key ' + KEYBOARD_OUTPUTS[usage]);
    paint();
  });
  window.addEventListener('keyup', event => {
    if (keyboard.delete(event.code)) paint();
  });
  window.addEventListener('blur', () => {
    if (!keyboard.size) return;
    keyboard.clear();
    paint();
    if (!current.length) clearRecent();
  });
  return { row, buttons, sticks, reset, clearRecent() { if (!current.length) clearRecent(); } };
}

export function mountButtonTest(getTrace = () => undefined, getKeyboardOutputs = () => [], getModel = () => 'CE40U') {
  const root = document.getElementById('buttonTest');
  const select = el('select', { id: 'buttonTestDevice', 'aria-label': 'Select controller' });
  const status = el('span', { class: 'button-test-status', role: 'status' });
  const refresh = el('button', { type: 'button', class: 'button button-outline' }, 'Refresh Devices');
  const feedback = mappingFeedback(getKeyboardOutputs);
  const expand = el('button', { type: 'button', class: 'button button-outline', 'aria-controls': 'buttonDiagram' });
  const toolbar = el('div', { class: 'button-test-toolbar' }, status, feedback.row, select, refresh, expand);
  const image = el('img', { alt: '', title: 'Controller diagram courtesy of ZDonGaming', draggable: false });
  const art = el('div', { class: 'button-test-art', role: 'img', 'aria-label': 'Controller buttons and stick positions' }, image);
  const markers = new Map();
  for (const button of BUTTONS) {
    const marker = el('div', {
      class: 'button-hit', 'data-button-index': button.index,
      'data-group': button.group, 'aria-label': button.label,
      style: '--w:' + button.w + '%;--h:' + button.h + '%;'
    }, el('span', {}, button.label));
    markers.set(button.index, marker);
    art.append(marker);
  }
  const left = createStick('Left Stick', 'left', markers.get(10));
  const right = createStick('Right Stick', 'right', markers.get(11));
  const triggers = el('div', { class: 'trigger-readouts', id: 'buttonTestTriggers' });
  const meters = [6, 7].map(index => {
    const fill = el('i');
    const value = el('b');
    triggers.append(el('div', { class: 'trigger-row' },
      el('span', {}, byIndex.get(index).label), el('div', { class: 'trigger-track' }, fill), value));
    return { index, fill, value };
  });
  const pressed = el('div', { class: 'button-test-pressed', id: 'buttonTestPressed', 'aria-live': 'polite' });
  const side = el('aside', { class: 'button-test-side' },
    el('div', { class: 'stick-readouts' }, left.view, right.view),
    triggers, el('section', { class: 'pressed-section' }, el('h3', {}, 'Pressed'), pressed));
  const stage = el('div', { class: 'button-test-stage' }, art);
  const diagram = el('div', { id: 'buttonDiagram', class: 'button-test-layout' }, stage, side);
  root.replaceChildren(el('section', { class: 'card button-test-card' }, toolbar, diagram));

  let devices = [];
  let selected = '';
  let manualSelection = false;
  let lastTrace = null;
  let direct = null;
  let lastPressed = '';
  let lastValues = [];
  let wasStandard = null;
  let page;
  let source;
  function setExpanded(expanded) {
    diagram.hidden = !expanded;
    root.classList.toggle('compact-input', !expanded);
    expand.setAttribute('aria-expanded', String(expanded));
    expand.textContent = expanded ? 'Hide Diagram' : 'Show Diagram';
  }
  expand.onclick = () => setExpanded(diagram.hidden);

  function setPage(next) {
    if (page === next) return;
    page = next;
    const mapping = page === 'mapping';
    root.hidden = !mapping && page !== 'buttonTest';
    feedback.row.hidden = expand.hidden = !mapping;
    refresh.hidden = mapping;
    setExpanded(!mapping);
    feedback.reset();
    wasStandard = null;
    if (mapping) manualSelection = false;
    render(true);
  }

  function updateDevices(pads) {
    devices = pads.map(padKey);
    if (!devices.includes(selected)) manualSelection = false;
    if (!manualSelection && direct) selected = padKey(direct);
    else if (!devices.includes(selected)) selected = devices.length === 1 ? devices[0] : '';
    const options = pads.map(pad => new Option(padName(pad), padKey(pad)));
    if (!selected) {
      const placeholder = new Option(pads.length ? 'Select controller' : 'Waiting for controller input', '');
      placeholder.disabled = true;
      options.unshift(placeholder);
    }
    select.replaceChildren(...options);
    select.disabled = !pads.length;
    select.value = selected;
    select.title = pads.find(pad => padKey(pad) === selected)?.id || '';
  }

  function paint(pad) {
    const key = pad && padKey(pad);
    if (source !== key) {
      source = key;
      feedback.reset();
      wasStandard = null;
    }
    const standard = pad?.mapping === 'standard';
    const raw = !!pad && !standard;
    const message = !devices.length && typeof navigator.getGamepads !== 'function' ? 'Open in Edge or Chrome'
      : !devices.length ? 'Press any button on the controller'
      : !pad ? 'Select a controller to test'
      : raw ? 'Showing raw button and axis indices' : 'Live Input';
    if (status.textContent !== message) {
      setText(status, message);
      status.classList.toggle('live', standard);
      art.classList.toggle('inactive', !standard);
      setText(left.title, raw ? 'Axis 1 / 2' : 'Left Stick');
      setText(right.title, raw ? 'Axis 3 / 4' : 'Right Stick');
    }
    if (!diagram.hidden) {
      renderStick(left, pad?.axes, 0, standard);
      renderStick(right, pad?.axes, 2, standard);
    }
    if (page === 'mapping') feedback.sticks(pad);
    const buttons = pad?.buttons || [];
    // Browser gamepad objects may be reused. Compare the values, not their references.
    if (lastValues.length === buttons.length && wasStandard === standard &&
        lastValues.every((item, index) => item.pressed === buttons[index]?.pressed && item.value === buttons[index]?.value)) return;
    lastValues = Array.from(buttons, button => ({ pressed: button?.pressed, value: button?.value }));
    wasStandard = standard;
    const snapshot = readButtonState(pad);
    if (page === 'mapping') feedback.buttons(snapshot);
    const active = new Set(snapshot.active.map(item => item.index));
    for (const [index, marker] of markers) {
      marker.classList.toggle('active', active.has(index));
    }
    for (const meter of meters) {
      const value = standard ? snapshot.values[meter.index] : undefined;
      const percent = Math.round((value || 0) * 100) + '%';
      setText(meter.value, finite(value) ? percent : '—');
      meter.fill.style.width = percent;
      markers.get(meter.index).style.setProperty('--fill', percent);
    }
    const labels = snapshot.active.map(item => item.label).concat(snapshot.unknown.map(index => 'Button ' + (index + 1)));
    const signature = labels.join(',');
    if (lastPressed !== signature) {
      lastPressed = signature;
      pressed.replaceChildren(...labels.map(label => el('span', { class: 'button-test-key' }, label)));
    }
  }

  function render(force = false) {
    if (root.hidden || document.hidden) return;
    const trace = getTrace();
    if (trace !== lastTrace) {
      lastTrace = trace;
      direct = usbGamepad(trace, getModel());
    }
    // While configuring a USB device, a stale report must not switch the
    // live result to another controller plugged into the computer.
    const pads = page === 'mapping' && trace !== undefined ? [] : getPads();
    if (direct) pads.unshift(direct);
    if (force || pads.length !== devices.length || pads.some((pad, i) => padKey(pad) !== devices[i])) {
      updateDevices(pads);
    }
    paint(pads.find(pad => padKey(pad) === selected));
  }
  select.onchange = () => {
    selected = select.value;
    manualSelection = true;
    render(true);
  };
  refresh.onclick = () => render(true);
  function reset(layout) {
    image.src = layout?.image || 'zdongaming-ce40u-controller.png';
    art.classList.toggle('legend', !!layout);
    for (const [index, marker] of markers) {
      const { x, y } = layout?.positions[index] || byIndex.get(index);
      marker.style.setProperty('--x', x + '%');
      marker.style.setProperty('--y', y + '%');
    }
    selected = '';
    manualSelection = false;
    lastTrace = direct = null;
    feedback.reset();
    updateDevices([]);
    paint(null);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      feedback.reset();
      wasStandard = null;
    }
  });
  reset();
  return { render, reset, setPage, clearRecent: feedback.clearRecent };
}

export const BUTTON_TEST_MAP = BUTTONS;
