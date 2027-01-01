import { GAMEPAD_OUTPUTS, KEYBOARD_OUTPUTS } from './protocol.js?v=48';

const rows = [
  [15, 16, 17, 18],
  [19, 20, 9, 10],
  [11, 12, 13, 14],
  [23, 24, 21, 22]
];
const directions = { 11: 'D-Pad Up', 12: 'D-Pad Right', 13: 'D-Pad Down', 14: 'D-Pad Left' };

export function gamepadLabel(code) {
  return directions[code] || (code === 0 ? 'Disabled' : GAMEPAD_OUTPUTS[code]);
}

const keyboardGroups = [
  ['Main Keys', [
    [53,30,31,32,33,34,35,36,37,38,39,45,46,42],
    [43,20,26,8,21,23,28,24,12,18,19,47,48,49],
    [57,4,22,7,9,10,11,13,14,15,51,52,40],
    [225,29,27,6,25,5,17,16,54,55,56,229],
    [224,227,226,44,230,231,101,228]
  ]],
  ['Function & Arrows', [
    [41,70,72], [58,59,60,61,62,63], [64,65,66,67,68,69],
    [73,74,75,76,77,78], [80,82,81,79]
  ]],
  ['Numpad', [
    [83,84,85,86], [95,96,97,87], [92,93,94], [89,90,91], [98,99,88]
  ]]
];

export function pickKeyboard({source, firstKey, secondKey, allowPair, saveLabel = 'Save', onSave}) {
  const dialog = document.getElementById('keyboardDialog');
  const pair = dialog.querySelector('#keyboardPair');
  const groups = dialog.querySelector('#keyboardGroups');
  const keys = dialog.querySelector('#keyboardKeys');
  const save = dialog.querySelector('#keyboardSave');
  const clear = dialog.querySelector('#keyboardClear');
  const selected = [firstKey, allowPair && secondKey].filter(code => KEYBOARD_OUTPUTS[code]);
  dialog.querySelector('#keyboardSource').textContent = source;
  pair.parentElement.hidden = !allowPair;
  pair.checked = selected.length === 2;
  if (save) save.textContent = saveLabel;

  function refresh() {
    const labels = selected.map(code => KEYBOARD_OUTPUTS[code]);
    if (pair.checked && labels.length === 1) labels.push('Choose another key');
    dialog.querySelector('output').textContent = labels.join(' + ') || 'Select a key';
    clear.disabled = !selected.length;
    if (save) save.disabled = selected.length !== (pair.checked ? 2 : 1);
    for (const button of keys.querySelectorAll('button'))
      button.setAttribute('aria-pressed', String(selected.includes(Number(button.dataset.usage))));
  }

  function choose(code) {
    const index = selected.indexOf(code);
    if (index !== -1) selected.splice(index, 1);
    else if (pair.checked && selected.length) selected[1] = code;
    else selected[0] = code;
    refresh();
  }

  function showGroup(index) {
    for (const [i, button] of [...groups.children].entries())
      button.setAttribute('aria-pressed', String(i === index));
    keys.dataset.group = index;
    keys.replaceChildren(...keyboardGroups[index][1].map(row => {
      const line = document.createElement('div');
      for (const code of row) {
        const button = document.createElement('button');
        button.dataset.usage = code;
        if (code >= 224 || [40,42,43,57].includes(code)) button.className = 'wide';
        if (code >= 45 && code <= 56) button.className = 'symbol';
        button.textContent = KEYBOARD_OUTPUTS[code].replace('Numpad ', '');
        button.setAttribute('aria-label', KEYBOARD_OUTPUTS[code]);
        button.onclick = () => choose(code);
        line.append(button);
      }
      return line;
    }));
    refresh();
  }

  groups.replaceChildren(...keyboardGroups.map(([name], index) => {
    const button = document.createElement('button');
    button.textContent = name;
    button.onclick = () => showGroup(index);
    return button;
  }));
  clear.onclick = () => { selected.length = 0; refresh(); };
  pair.onchange = () => { if (!pair.checked) selected.splice(1); refresh(); };
  dialog.querySelector('#keyboardCancel').onclick = () => dialog.close();
  if (save) {
    save.onclick = () => {
      if (save.disabled) return;
      dialog.close();
      onSave(selected[0], selected[1] || 0);
    };
  }
  const current = keyboardGroups.findIndex(([, rows]) => rows.some(row => row.includes(selected[0])));
  showGroup(Math.max(0, current));
  dialog.showModal();
}

// Both editors use the same output codes. Physical key IDs belong to the caller.
export function mountOutputPicker(root, tools, onPick) {
  const grid = document.createElement('div');
  grid.className = 'binding-grid';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', 'Output buttons');
  const choices = new Map();
  function choice(code) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.output = code;
    button.setAttribute('aria-label', gamepadLabel(code));
    button.textContent = code === 0 ? 'Disabled' : GAMEPAD_OUTPUTS[code];
    button.onclick = () => onPick(code);
    choices.set(code, button);
    return button;
  }
  for (const row of rows) {
    for (const code of row) grid.append(choice(code));
  }
  const axes = document.createElement('select');
  axes.setAttribute('aria-label', 'Stick direction');
  axes.append(new Option('Stick direction', ''));
  axes.options[0].disabled = true;
  for (let code = 1; code <= 8; code++) axes.append(new Option(gamepadLabel(code), String(code)));
  axes.onchange = () => { if (axes.value) onPick(Number(axes.value)); };
  tools.prepend(axes);
  tools.append(choice(0));
  root.replaceChildren(grid);
  return (selected, enabled, second = null) => {
    for (const [code, button] of choices) {
      button.disabled = !enabled;
      button.setAttribute('aria-pressed', String(code === selected || code === second));
    }
    axes.disabled = !enabled;
    axes.value = selected >= 1 && selected <= 8 ? String(selected) : '';
    axes.classList.toggle('selected', !!axes.value);
  };
}
