import {snapshotT1} from './legend-trigger-t1.js?v=43';
import {validTriggers, readExtension, applyTriggers} from './legend-extension.js?v=43';
import {guardWrite} from './safety.js';

export function mountTriggers(root, withDevice) {
  root.innerHTML = `
    <div class="tune-row"><h2>Trigger Deadzone</h2><button data-read class="button button-outline">Read Again</button></div>
    <div class="segmented" aria-label="Select trigger"><button data-lt>Left Trigger LT</button><button data-rt>Right Trigger RT</button></div>
    <div data-travel class="segmented" aria-label="Trigger travel" hidden><button data-long>Long Travel</button><button data-short>Short Travel</button></div>
    <div class="arc-fields">${['Start', 'End'].map((name, i) => `
      <label><strong>${name}</strong>
        <input type="range" min="0" max="99" step="1" aria-label="${name} deadzone">
        <span><input type="number" min="0" max="99" step="1" aria-label="${name} percent"> %</span>
      </label>`).join('')}
    </div>
    <div class="arc-bar" aria-hidden="true"><div></div></div>
    <p data-response-note></p>
    <label class="toggle-row"><strong>Sync Left &amp; Right Triggers</strong><input type="checkbox" data-sync><span class="toggle" aria-hidden="true"></span></label>
    <div class="tune-row"><span data-values></span><button data-reset class="button button-ghost">Reset This Side</button></div>
    <div class="tune-row tune-footer"><span role="status"></span><button class="button button-accent" data-apply>Apply &amp; Verify</button></div>
    <p data-help>Applies to physical triggers only. Test gently in Button Test after applying. Save in Stick Feel to persist across power cycles.</p>`;
  const q = s => root.querySelector(s), fields = [...root.querySelectorAll('.arc-fields label')];
  const apply = q('[data-apply]'), sync = q('[data-sync]'), read = q('[data-read]'), status = q('[role=status]');
  let link = null, shown = false, locked = false, waiting = false, side = 0, current = null, draft = [0, 0, 0, 0], generation = 0, timer;
  const t1 = () => !!link?.snapshot.extension.triggerT1;
  const display = (row, axis = side) => t1() ? [row[axis] & 127, 100 - row[axis + 1]] : row.slice(axis, axis + 2);

  function draw(fill = false) {
    apply.hidden = t1();
    q('[data-help]').textContent = t1()
      ? 'Changes save automatically to the active profile when you release the slider or confirm a value (requires Read-Only Lock OFF). Calibrated travel limits are preserved.'
      : 'Applies to physical triggers only. Save in Stick Feel to persist across power cycles.';
    const [lo, hi] = display(draft), valid = validTriggers(draft, t1());
    q('[data-travel]').hidden = !t1();
    q('[data-reset]').hidden = t1();
    q('[data-sync]').closest('label').hidden = t1();
    for (const [i, btn] of [q('[data-long]'), q('[data-short]')].entries()) {
      const on = (draft[side] >> 7) === i;
      btn.classList.toggle('selected', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    for (const node of root.querySelectorAll('input,button')) node.disabled = locked || waiting || !current;
    read.disabled = locked || waiting || !link?.writable;
    apply.disabled = apply.disabled || !valid || String(current) === String(draft);
    for (const [i, btn] of [q('[data-lt]'), q('[data-rt]')].entries()) {
      btn.classList.toggle('selected', i * 2 === side);
      btn.setAttribute('aria-pressed', String(i * 2 === side));
    }
    for (const [i, row] of fields.entries()) {
      const [r, n] = row.querySelectorAll('input'), v = display(draft)[i];
      const label = t1() ? ['Start Position', 'Full Output'][i] : ['Start', 'End'][i];
      row.querySelector('strong').textContent = label;
      r.max = n.max = t1() ? 100 : 99;
      r.setAttribute('aria-label', label + (t1() ? '' : ' deadzone'));
      n.setAttribute('aria-label', label + ' percent');
      if (fill) n.value = Number.isFinite(v) ? v : '';
      r.value = Number.isFinite(v) ? v : 0;
      r.style.setProperty('--progress', 100 * (+r.value) / r.max + '%');
      n.setAttribute('aria-invalid', String(!valid));
    }
    q('.arc-bar div').style.cssText = valid ? 'margin-left:' + lo + '%;width:' + (t1() ? hi - lo : 100 - lo - hi) + '%' : 'width:0';
    q('[data-response-note]').textContent = t1() && lo === 100
      ? 'Triggers only at full press'
      : valid
        ? 'Active output range  ' + lo + '% – ' + (t1() ? hi : 100 - hi) + '%'
        : 'Start and end must be non-negative integers totaling under 100% per side.';
    q('[data-values]').textContent = current && t1()
      ? [0, 2].map(i => (i ? 'RT' : 'LT') + ' ' + (current[i] & 128 ? 'Short' : 'Long') + ' ' + display(current, i).join('% – ') + '%').join('   ')
      : current
        ? 'Current (Start / End)  LT ' + current[0] + '% / ' + current[1] + '%  RT ' + current[2] + '% / ' + current[3] + '%'
        : '';
  }
  function edit(fill = true) {
    if (!t1() && sync.checked) draft.splice(2 - side, 2, ...draft.slice(side, side + 2));
    status.textContent = String(draft) === String(current) ? 'In sync' : 'Unapplied changes';
    draw(fill);
  }
  function queueSave() {
    clearTimeout(timer);
    if (!t1() || !validTriggers(draft, t1()) || String(draft) === String(current)) return;
    const schedule = () => {
      if (!shown || !current || waiting || !validTriggers(draft, t1()) || String(draft) === String(current)) return;
      if (locked) { timer = setTimeout(schedule, 100); return; }
      run(true);
    };
    schedule();
  }
  async function run(write) {
    clearTimeout(timer);
    if (write && !guardWrite()) {
      status.textContent = 'Read-Only Lock is ON — unlock it in the top bar before saving trigger changes.';
      return;
    }
    if (!shown || !link?.writable || waiting || locked) return;
    const id = generation, prev = current, next = draft.slice();
    waiting = true;
    status.textContent = write ? 'Applying and verifying both triggers…' : 'Reading triggers…';
    draw();
    try {
      const save = write && t1();
      const result = await withDevice(async d => {
        if (!write) return readExtension(d);
        if (!save) return applyTriggers(d, prev, next);
        const previous = await snapshotT1(d);
        const res = await applyTriggers(d, prev, next);
        if (!res.triggerT1) throw Error('Firmware changed. Please reconnect.');
        return {...res, t1Save: true, previous: {...previous, zones: next}};
      }, save);
      if (id !== generation) return;
      if (!result.arc128) throw Error('Trigger tuning is not available on this firmware.');
      current = result.triggers;
      draft = current.slice();
      if (!write) sync.checked = false;
      status.textContent = save
        ? 'Verified both triggers and saved to Profile ' + result.savedSlot + '.'
        : write
          ? 'Applied and verified (save your profile to keep after unplugging).'
          : 'Read both trigger settings.';
    } catch (e) {
      if (id === generation) { current = null; status.textContent = e.message; }
    } finally {
      if (id === generation) { waiting = false; draw(true); }
    }
  }
  fields.forEach((row, i) => {
    const [range, number] = row.querySelectorAll('input');
    function setPosition(node) {
      let [start, end] = display(draft);
      const value = Math.max(0, Math.min(100, Number.parseInt(node.value, 10) || 0));
      if (i === 0) start = Math.min(end, value); else end = Math.max(start, value);
      draft[side] = (draft[side] & 128) | start;
      draft[side + 1] = 100 - end;
    }
    for (const node of [range, number]) {
      node.oninput = () => {
        if (t1()) {
          // As on the vendor panel, only a slider previews during editing.
          if (node === number) return;
          setPosition(node);
        } else draft[side + i] = node.valueAsNumber;
        edit(node === range);
      };
      node.onchange = () => {
        if (t1()) {
          setPosition(node);
          const [start, end] = display(draft);
          // The R3 algorithm clips coincident limits to a 1% span except at 100%.
          if (start === end && start < 100) draft[side + 1] = 99 - start;
          edit();
        }
        queueSave();
      };
    }
  });
  for (const [i, btn] of [q('[data-long]'), q('[data-short]')].entries()) btn.onclick = () => {
    if (!t1()) return;
    draft[side] = (draft[side] & 127) | (i << 7);
    edit(); queueSave();
  };
  sync.onchange = () => { edit(); queueSave(); };
  q('[data-reset]').onclick = () => { draft.splice(side, 2, 4, 0); edit(); queueSave(); };
  q('[data-lt]').onclick = () => { side = 0; draw(true); };
  q('[data-rt]').onclick = () => { side = 2; draw(true); };
  apply.onclick = () => run(true);
  read.onclick = () => run(false);
  return (device, busy, visible) => {
    locked = busy;
    const active = !!(visible && device?.snapshot.extension.arc128 && device.writable);
    if (link !== device || active !== shown) {
      clearTimeout(timer); generation++; link = device; shown = active; waiting = false; side = 0; current = null;
      draft = [0, 0, 0, 0]; sync.checked = false;
      status.textContent = active ? 'Reading…' : 'Enable tuning first.';
      draw(true);
      if (active) queueMicrotask(() => run(false));
    } else if (active) draw();
  };
}
