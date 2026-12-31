import { defaultFeel, normalizeSampleSelection, selectSample, syncSampleChoice, sampleName, changeRate, stickSettings, matchingMode, bindStickSliders, expertControls, rateControls, stickModesPanel, stickModes, syncGrades, chooseGrade, syncFilterMode, filterTitle, filterName } from './stick-controls.js?v=47';
export { stickModes };
import { pulsePacket, batchesPerMs, FIRMWARE_NAME, firmwareVersion, readKeyboardVersion, tuningVersion, ratesFor, BANDS, BANDS11, DEFAULTS, DEFAULTS09, DEFAULTS11, DEFAULTS18, SHIFT_DEFAULTS, SHIFT_TRIGGER_OPTIONS, sameSettings, validSettings, validThreshold, encodeSettings, decodeSettings } from './legend-codec.js?v=47';
import { decodeTrace06 } from './lab-trace.js';
import { sourceFrame } from './legend-extension.js?v=47';
import { legendBridgeFamily } from './u2-codec.js?v=47';
import { mountMeasure, mountLiveMetrics } from './u2-measure.js?v=47';
import { readShape, sameShape, supportsLatency, requestFactory, transfer } from './legend-shape.js?v=47';
import { mountMotors } from './legend-motors.js?v=47';
import { mountLab07 } from './u2-lab-ui.js?v=47';
import { factoryBusy } from './calibration-ui.js?v=47';
import { linkedProfiles, linkProfile, currentProfile } from './legend-light.js?v=47';
import { mountProfiles, readProfiles, changeProfile, applyBoundary } from './legend-profiles.js?v=47';
import { readT1, verifyT1 } from './legend-trigger-t1.js?v=47';
import { diagnostic, saveFailure, saveNotice } from './legend-save-diagnostics.js?v=47';
import { guardWrite, isReadOnlyLocked, confirmDestructive } from './safety.js';

const filterFields = ['Window', 'Threshold', 'Radial', 'Turn'];
const stickFields = ['', ...filterFields, 'Step', 'Snap', 'FlipX', 'FlipY'];
const stepChoices = new Map([
  [1, 'Ultra-Fine'], [2, 'Fine'], [4, 'Smooth'], [8, 'Balanced'], [16, 'Stable'], [32, 'Coarse'], [64, 'Heavy Coarse']
]);

const sides = ['left', 'right'];
const editSides = [...sides, 'shiftRight'];
const names = { left: 'Left Stick', right: 'Right Stick', shiftRight: 'Shift Right Stick' };
const labels = { shiftEnabled: 'Shift Layer', shiftTrigger: 'Hold Trigger', shiftRight: 'Shift Base Grade', shiftRightSample: 'Shift Sampling Algorithm', shiftRightWindow: 'Shift Smoothing Window', shiftRightThreshold: 'Shift Flick Bypass Threshold', leftSample: 'Left Sampling Algorithm', rightSample: 'Right Sampling Algorithm', lowLatency: 'Low-Latency Mode', batchFilter: 'Low-Latency Mode 2.0', motorLeft: 'Left Motor', motorRight: 'Right Motor', rate: 'Stick Sampling Rate', usbHz: 'USB Polling Rate', left: 'Left Stick Grade', right: 'Right Stick Grade' };
for (const [suffix, label] of Object.entries({ Window: 'Smoothing Window', Threshold: 'Flick Bypass Threshold', Step: 'Step', Snap: 'Anti-Snapback', Radial: 'Radial Stability', Turn: 'Angular Stability', FlipX: 'X-Axis Flip', FlipY: 'Y-Axis Flip' }))
  for (const side of sides) labels[side + suffix] = names[side] + ' ' + label;

export function feelChanges(before, after) {
  return [...Object.keys(DEFAULTS18), ...Object.keys(SHIFT_DEFAULTS), 'motorLeft', 'motorRight', 'lowLatency', 'batchFilter', 'leftSample', 'rightSample']
    .filter(k => before[k] !== after[k])
    .map(k => {
      const unit = k === 'rate' ? ' kHz' : k === 'usbHz' ? ' Hz' : k.startsWith('motor') ? '%' : '';
      if (k.endsWith('Sample')) return labels[k] + ' ' + sampleName(before[k]) + ' → ' + sampleName(after[k]);
      if (k === 'batchFilter') return filterName(before) + ' → ' + filterName(after);
      if (typeof after[k] === 'boolean') return labels[k] + (after[k] ? ' ON' : ' OFF');
      return (labels[k] ?? k) + ' ' + (before[k] === 'NONE' ? 'None' : before[k]) + ' → ' + (after[k] === 'NONE' ? 'None' : after[k]) + unit;
    }).join(', ');
}

export function verifyFeel(write, read) {
  if (read.token !== write.token || read.result !== 1 ||
      read.revision !== ((write.revision + 1) >>> 0) || !sameSettings(write.config, read.config))
    throw new Error('Stick feel readback mismatch. Please reconnect and verify.');
}

const filters = [0x2104, 0xce05].map(productId => ({ vendorId: 0x413d, productId, usagePage: 0xff40, usage: 4 }));
export const isBoard = d => filters.some(f => d.vendorId === f.vendorId && d.productId === f.productId &&
  d.collections?.some(c => c.usagePage === f.usagePage && c.usage === f.usage &&
    [5, 6].every(id => c.featureReports?.some(r => r.reportId === id))));
const supports07 = d => d.collections.some(c => c.usagePage === 0xff40 && c.usage === 4 &&
  [5, 6, 7, 8, 9].every(id => c.featureReports?.some(r => r.reportId === id)));
const metrics = ['Stick Sampling Rate', 'Updates / sec', 'Actual Polling Rate', 'Processing Time', 'Peak Time', 'Internal Latency'];

function editor(side, name = names[side], shift = false) {
  const snapHint = side === 'left'
    ? 'Reduces character snapback on release.'
    : 'Reduces reticle kickback on release.';
  return `<section class="tune-side">
    ${stickModesPanel(side, name, stickModes)}
    ${expertControls(side, name, { sampleAlgorithm: shift })}
    <div class="tune-inputs motion09" hidden>
      <div class="exp-row exp-slider-row">
        <div class="exp-label"><label for="${side}StepRange">Step</label></div>
        <div class="exp-control exp-slider-inline stick-step">
          <input id="${side}StepRange" type="range" min="1" max="255" step="1" aria-label="${name} Step (Output Hysteresis)">
          <select id="${side}StepChoice" class="exp-native" aria-label="${name} Step" aria-describedby="${side}StepHint">
            ${Array.from(stepChoices, ([value, label]) => `<option value="${value}">${label} · ${value}</option>`).join('')}
            <option value="custom">Custom</option>
          </select>
          <input id="${side}Step" aria-label="${name} Step Value" aria-describedby="${side}StepHint"
            type="number" min="1" max="255" step="1" inputmode="numeric" placeholder="1–255">
        </div>
        <small id="${side}StepHint" class="exp-sr"></small>
      </div>
      <div class="exp-row">
        <div class="exp-label"><label for="${side}Snap">Anti-Snapback</label></div>
        <div class="exp-control">
          <div class="exp-segs" role="group" aria-label="${name} Anti-Snapback" data-seg-group="${side}Snap">
            <button type="button" data-seg-for="${side}Snap" data-seg-val="0" aria-pressed="false">Off</button>
            <button type="button" data-seg-for="${side}Snap" data-seg-val="1" aria-pressed="false">Light</button>
            <button type="button" data-seg-for="${side}Snap" data-seg-val="2" aria-pressed="false">Adaptive</button>
            <button type="button" data-seg-for="${side}Snap" data-seg-val="3" aria-pressed="false">Strong</button>
          </div>
          <select id="${side}Snap" class="exp-native" aria-label="${name} Anti-Snapback" aria-describedby="${side}SnapHint">
            <option value="0">Off</option><option value="1">Light</option><option value="2">Adaptive</option><option value="3">Strong</option>
          </select>
        </div>
        <small id="${side}SnapHint" class="exp-sr">${snapHint} Too strong may slow direction reversals.</small>
      </div>
    </div>
    <div class="axis-flips" role="group" aria-label="${name} orientation" hidden>
      <label class="axis-flip"><input id="${side}FlipX" type="checkbox" disabled><span class="flip-pill" aria-hidden="true"></span><span>X Flip</span></label>
      <label class="axis-flip"><input id="${side}FlipY" type="checkbox" disabled><span class="flip-pill" aria-hidden="true"></span><span>Y Flip</span></label>
      <small class="exp-sr"></small>
    </div>
  </section>`;
}

function shiftLayerEditor() {
  return `<section class="shift-layer" id="shiftLayerPanel" hidden>
    <p class="shift-layer-unavailable" id="shiftUnavailable" role="status" hidden></p>
    <div class="shift-layer-options">
      <label class="shift-layer-enable"><input id="shiftEnabled" type="checkbox"><span>Enable Shift Layer</span></label>
      <label class="shift-trigger-label" for="shiftTrigger">Hold Trigger
        <select id="shiftTrigger">${SHIFT_TRIGGER_OPTIONS}</select>
      </label>
    </div>
    <button type="button" class="button button-outline" id="shiftDefaults" hidden>Restore Shift Defaults Only</button>
    <p class="shift-layer-hint">Hold the selected button to switch the Right Stick to the Shift settings below; release to return to Base Feel. <span id="shiftStorage"></span></p>
    ${editor('shiftRight', 'Shift Right Stick', true)}
  </section>`;
}

const layout = '<div class="tune-status" id="tuneStatus" role="status"></div>' +
  '<div id="u2Lab07" hidden></div><div id="u2Base">' +
  rateControls({ latency: true }) +
  '<div class="tune-pair" id="stickFeel">' + sides.map(side => editor(side)).join('') + '</div>' + shiftLayerEditor() +
  '<div class="tune-row tune-footer"><div><strong id="tuneDraft" role="status"></strong>' +
  '<p id="legendDiff" hidden></p></div><div class="tune-actions">' +
  '<button class="button button-outline" id="legendRestore" hidden>Load Connect-Time Feel</button>' +
  '<button class="button button-ghost" id="tuneUndo">Undo Changes</button>' +
  '<button class="button button-outline" id="tuneReset">Restore Default Feel</button>' +
  '<button class="button button-accent" id="tuneApply">Apply Settings</button></div></div>' +
  '</div><section class="tune-rate" id="u2Profiles" hidden></section><div id="u2Measure"></div>' +
  '<details id="tuneDetails"><summary>Live Telemetry</summary>' +
  '<div class="tune-metrics">' + metrics.map((m, i) => '<div><span>' + m + '</span><strong id="tuneM' + i + '">—</strong></div>').join('') + '</div>' +
  '<p><span id="tuneVersion"></span> · <span id="tuneFacts"></span></p>' +
  sides.map(side => '<p>' + names[side] + ' · <span id="' + side + 'Band"></span> · <span id="' + side + 'Time"></span></p>').join('') +
  '<p id="tracking13" hidden>At 64 or 128 kHz, ADC Hysteresis Grade F with Smoothing Window 32 delivers responsive micro-aim and a steady release. <span id="spike14" hidden>Flick Bypass Threshold 4–1024 also suppresses isolated spikes.</span></p></details>';

export function mountU2Tune(root, { onDisconnect, onLock, openFactoryCalibration, testingButtons, watchKeys, onKeys, preview = false }) {
  root.innerHTML = layout;
  const el = id => root.querySelector('#' + id);
  const syncSliders = Object.fromEntries(editSides.map(side => [side, bindStickSliders(el, side)]));
  const apply = el('tuneApply'), reset = el('tuneReset'), undo = el('tuneUndo');
  let measuring = false;
  let feelLayer = 'base';
  const measure = mountMeasure(el('u2Measure'), value => { measuring = value; refresh(); });
  const lab = mountLab07(el('u2Lab07'), el('u2Base'), el('u2Measure'), el('u2Profiles'), exclusive, runFactory, true);
  const all = q => root.querySelectorAll(q);
  let draft = { ...DEFAULTS }, session = null, active = null, locked = false;
  const saveNote = document.getElementById('legendSaveStatus');
  let saving = false;
  const slotOf = s => s.activeSlot || s.profiles?.boot || 1;
  const protectedSlot = s => !!s?.protectedSlot && s.protectedSlot === slotOf(s);
  const guardText = 'Active profile or calibration is unconfirmed — auto-overwrite paused. Release both sticks and go to Feel → Stick Feel → Reload Current Profile (discards unsaved changes).';
  const receiptKey = 'galaxy.legend.confirmed.v1';
  function receipt(state, tune, shape) {
    if (!state.boot || !state.token || state.result !== 1 || state.token !== tune.token ||
        state.revision !== tune.revision || tune.result !== 1 || !shape) return null;
    return JSON.stringify([state.token, state.revision, state.boot, state.mask, shape.revision, shape.token]);
  }
  function rememberConfirmed(result, slot) {
    if (result.state.boot !== slot || !result.tune.persistentShift) return;
    const value = receipt(result.state, result.tune, result.shape);
    if (value) try { sessionStorage.setItem(receiptKey, value); } catch { /* recheck on reconnect */ }
  }
  function matchesReceipt(state, tune, shape) {
    const value = receipt(state, tune, shape);
    try { return !!value && sessionStorage.getItem(receiptKey) === value; } catch { return false; }
  }
  function protect(s, slot, uncertain = false) {
    s.protectedSlot = slot;
    if (uncertain) s.uncertainSlot = slot;
    s.savedSlot = 0;
    clearTimeout(s.profileSaveTimer);
    s.profileSaveQueued = false;
    s.waitForDraft = false;
  }
  function pendingSave(s) {
    return !!(s?.device.legend && active?.persistentShift && (s.feelPending || s.write ||
      s.profileEditing || s.profileSaving || s.profileSaveQueued || s.job?.writes === true ||
      s.manualSave || s.factorySaving));
  }
  function linkWarning(s) {
    const link = s?.device.profileLink;
    if (!link || !s.profiles || (link.confirmed && link.slot === slotOf(s))) return '';
    if (protectedSlot(s)) return 'Reload the current profile before syncing the onboard slot.';
    if (s.profiles.boot && s.profiles.boot !== slotOf(s))
      return 'Galaxy Profile ' + slotOf(s) + ' is active for this session only. Save to Controller first, then sync the onboard slot.';
    return 'Galaxy Profile ' + slotOf(s) + ' · ' + (link.actual ? 'Onboard slot ' + link.actual : 'Onboard slot unconfirmed') +
      '. Sync the onboard slot under Controller Profiles.';
  }
  async function alignSlot(s, slot, signal) {
    if (!linkedProfiles(s.device) || session !== s) return;
    try { await linkProfile(s.device, slot, true, signal); }
    catch { /* Keep unconfirmed link visible to block unsafe edits. */ }
  }
  function retryLink() {
    if (!guardWrite()) return Promise.reject(Object.assign(new Error('Read-Only Lock is ON — unlock in top bar to sync slot.'), { readOnlyBlocked: true }));
    const s = session, slot = slotOf(s);
    const control = new AbortController();
    return exclusive(async () => {
      if (slot !== slotOf(s) || (s.profiles.boot && s.profiles.boot !== slot) || protectedSlot(s))
        throw Error('Reload the current profile first.');
      await alignSlot(s, slot, control.signal);
      if (linkWarning(s)) throw Error('Onboard slot could not be confirmed. Check connection and retry.');
    }, control);
  }
  function reportSave() {
    const s = session;
    const pending = pendingSave(s);
    if (pending !== saving) {
      saving = pending;
      onLock(locked);
    }
    if (!saveNote) return;
    let phase = '', text = '';
    if (pending) {
      phase = 'pending';
      text = 'Saving profile — do not unplug or close this tab.';
    } else if (protectedSlot(s)) {
      phase = 'blocked';
      text = '[PF-101] ' + guardText;
    } else if (s?.profileDraft && active?.persistentShift) {
      phase = 'draft';
      text = 'Unapplied Stick Feel or curve edits remain — fix inputs or undo changes.';
    } else if (s?.profileSaveFailed) {
      phase = 'failed';
      text = '[' + s.saveCode + '] Save unconfirmed — keep connected and verify active profile before saving.';
    } else if (linkWarning(s)) {
      phase = 'blocked';
      text = linkWarning(s);
    } else if (s?.savedSlot && !s.unsavedProfile) {
      phase = 'saved';
      text = 'Profile ' + s.savedSlot + ' saved to controller and verified by readback.';
    }
    saveNote.hidden = !text;
    saveNote.dataset.phase = phase;
    if (saveNote.textContent !== text) saveNote.textContent = text;
  }
  function savedTo(s, slot) {
    clearTimeout(s.savedTimer);
    s.savedSlot = slot;
    s.savedTimer = setTimeout(() => {
      s.savedSlot = 0;
      if (s === session) reportSave();
    }, 3500);
  }
  async function verifySaveShape(s, expected, signal) {
    const actual = await readShape(s.device, signal);
    if (session !== s) throw Error('Disconnected.');
    if (factoryBusy(actual.factoryState) || actual.revision !== expected.revision || !sameShape(expected.shape, actual.shape)) {
      protect(s, slotOf(s));
      throw Object.assign(diagnostic('PF-101', guardText), { beforeSave: true });
    }
    return actual;
  }
  function verifySavedSettings(tune, shape, result) {
    if (!sameSettings(tune.config, result.tune.config)) throw diagnostic('PF-151', 'Stick feel read back after saving differed from applied settings.');
    if (!sameShape(shape.shape, result.shape.shape)) throw diagnostic('PF-152', 'Stick calibration read back after saving differed.');
  }
  const syncProfiles = mountProfiles(el('u2Profiles'), async (op, slot, values, manual = false) => {
    if (!guardWrite()) throw Object.assign(new Error('Read-Only Lock is ON — unlock in top bar to write to controller.'), { readOnlyBlocked: true });
    const s = session;
    if (!s?.profiles || active.revision !== s.profiles.revision) throw new Error('Updating device parameters.');
    if (op === 2 && !manual && slot === s.protectedSlot) throw diagnostic('PF-101', guardText);
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), 3500);
    const expectedShape = s.shape;
    s.manualSave = op === 2;
    const progress = op === 2 ? { action: 'Save Profile', slot, phase: 'PF-100' } : null;
    s.savedSlot = 0;
    try {
      const result = await exclusive(async device => {
        if (op === 2 && active.persistentShift) {
          await verifySaveShape(s, expectedShape, control.signal);
          if (!manual && slot === s.protectedSlot) throw Object.assign(diagnostic('PF-101', guardText), { beforeSave: true });
        }
        if (op === 1 && device.legend) return applyBoundary(device, s.profiles, s.shape, values, control.signal);
        const next = await changeProfile(device, s.profiles, s.shape.revision, op, slot, values, control.signal, progress || undefined);
        if (op === 2) verifySavedSettings(active, s.shape, next);
        if (linkedProfiles(device) && (op === 2 || op === 3)) {
          if (next.state.boot !== slot) device.profileLink = { slot, actual: device.profileLink?.actual, confirmed: false };
          else if (op === 3 || manual || s.profiles.boot !== slot) await alignSlot(s, slot, control.signal);
        }
        return next;
      }, control, false, false, progress);
      if (session !== s) throw new Error('Disconnected — please verify.');
      s.profiles = result.state;
      if (op === 2 || op === 3) {
        clearTimeout(s.profileSaveTimer);
        s.waitForDraft = false;
        s.profileSaveQueued = s.profileSaveFailed = false;
        s.activeSlot = slot;
        s.unsavedProfile = false;
        if (slot === s.protectedSlot) s.protectedSlot = 0;
        s.uncertainSlot = 0;
        rememberConfirmed(result, slot);
        if (op === 2) savedTo(s, slot);
        else s.savedSlot = 0;
      } else if (op === 1 || op === 4) s.unsavedProfile = true;
      s.shape = result.shape;
      active = result.tune;
      if (s.latency) active.latency = true;
      if (s.device.galaxy) active.firmware = s.device.galaxyVersion;
      else if (s.keyboardVersion) active.firmware = s.keyboardVersion;
      if (!s.feelPending) draft = { ...active.config };
      measure.reset();
      refresh(!s.feelPending);
      if (op === 1 || op === 4) queueProfileSave(s);
      message('');
    } catch (error) {
      if (session === s && op === 3 && error.loadFailure && slot === slotOf(s)) {
        protect(s, slot, true);
        refresh();
      }
      if (session === s && op === 2 && !error.readOnlyBlocked) {
        clearTimeout(s.profileSaveTimer);
        s.profileSaveQueued = false;
        error = saveFailure(error, progress.phase);
        s.saveCode = error.diagnosticCode;
        s.profileSaveFailed = true;
        refresh();
      }
      if (session === s && (op === 2 || op === 3) && !error.rejected && !error.beforeSave && !error.readOnlyBlocked)
        stop('Profile switch result could not be confirmed. Unplug and reconnect the controller. ' + error.message, error, progress);
      if (session === s) message(error.loadFailure ? '' : error.message, !error.loadFailure);
      throw error;
    } finally {
      clearTimeout(timer);
      s.manualSave = false;
      if (s === session) reportSave();
    }
  }, openFactoryCalibration, (editing, dirty) => {
    const s = session;
    if (s && (s.profileEditing !== editing || s.profileDraft !== dirty)) {
      s.profileEditing = editing;
      s.profileDraft = dirty;
      if (editing || dirty) s.savedSlot = 0;
      if (s.waitForDraft && !editing && !dirty) {
        s.waitForDraft = false;
        queueMicrotask(() => {
          if (session !== s || s.profileSaveQueued || !s.unsavedProfile || s.profileSaveFailed ||
              protectedSlot(s) || s.profileSaving || s.profileDraft || s.profileEditing || isReadOnlyLocked()) return;
          s.profileSaveQueued = true;
          s.profileSaveTimer = setTimeout(() => saveCurrentProfile(s), 120);
          refresh();
        });
      }
      reportSave();
    }
  });
  function feelEdited(fill = false, delay = 32) {
    normalizeSampleSelection(draft);
    const s = session;
    if (s?.device.live && !isReadOnlyLocked() && active?.persistentShift) {
      s.savedSlot = 0;
      s.feelPending = true;
      clearTimeout(s.feelTimer);
      s.feelTimer = setTimeout(() => flushFeel(s), delay);
    }
    refresh(fill);
  }
  document.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || !session?.device.live || !active?.persistentShift || isReadOnlyLocked()) return;
    if (!e.target.closest('#u2Profiles [data-dot], #u2Profiles input[type=range], #u2Base input[type=range], #legendMotors input[type=range]')) return;
    session.dragPointer = e.pointerId;
  }, true);
  function finishDrag(e) {
    const s = session;
    if (s?.dragPointer == null || (e.type !== 'blur' && s.dragPointer !== e.pointerId)) return;
    s.dragPointer = null;
    if (!pendingSave(s)) return;
    s.releasedAt = performance.now();
    if (s.feelPending) {
      clearTimeout(s.feelTimer);
      s.feelTimer = setTimeout(() => flushFeel(s), 0);
    }
    if (s.profileSaveQueued) {
      clearTimeout(s.profileSaveTimer);
      s.profileSaveTimer = setTimeout(() => saveCurrentProfile(s), 120);
    }
  }
  window.addEventListener('pointerup', finishDrag, true);
  window.addEventListener('pointercancel', finishDrag, true);
  window.addEventListener('blur', finishDrag);
  function queueProfileSave(s) {
    if (session !== s || !s.device.legend || !active?.persistentShift || !s.profiles || isReadOnlyLocked()) return;
    if (protectedSlot(s)) {
      clearTimeout(s.profileSaveTimer);
      s.profileSaveQueued = false;
      s.saveCode = 'PF-101';
      s.profileSaveFailed = true;
      refresh();
      message(diagnostic('PF-101', guardText).message, true);
      return;
    }
    s.profileSaveRevision = s.profiles.revision;
    s.profileSaveShape = s.shape;
    s.waitForDraft = false;
    s.savedSlot = 0;
    s.profileSaveQueued = true;
    s.profileSaveFailed = false;
    clearTimeout(s.profileSaveTimer);
    const released = s.releasedAt != null && performance.now() - s.releasedAt < 500;
    s.releasedAt = null;
    s.profileSaveTimer = setTimeout(() => saveCurrentProfile(s), released ? 120 : 420);
    refresh();
  }
  async function saveCurrentProfile(s) {
    if (session !== s || !s.profileSaveQueued) return;
    if (isReadOnlyLocked()) {
      s.profileSaveQueued = false;
      refresh();
      return;
    }
    if (s.write || s.job || s.pending || s.feelPending || s.profileEditing || s.dragPointer != null || measuring) {
      s.profileSaveTimer = setTimeout(() => saveCurrentProfile(s), 60);
      return;
    }
    if (s.profileDraft) {
      s.profileSaveQueued = false;
      s.waitForDraft = true;
      refresh();
      return;
    }
    if (!s.unsavedProfile || s.profiles?.revision !== s.profileSaveRevision ||
        active?.revision !== s.profileSaveRevision || !active.persistentShift) {
      s.profileSaveQueued = false;
      s.saveCode = 'PF-103';
      s.profileSaveFailed = !!s.unsavedProfile;
      refresh();
      if (s.unsavedProfile) message(diagnostic('PF-103', 'Profile changed — auto-save stopped. Reload to verify.').message, true);
      return;
    }
    const slot = s.activeSlot || s.profiles?.boot || 1;
    const control = new AbortController();
    const timeout = setTimeout(() => control.abort(), 3500);
    s.profileSaveQueued = false;
    s.profileSaving = true;
    const progress = { action: 'Auto-Save Profile', slot, phase: 'PF-100' };
    refresh();
    try {
      await exclusive(async device => {
        const shape = await verifySaveShape(s, s.profileSaveShape, control.signal);
        if (protectedSlot(s)) throw diagnostic('PF-101', guardText);
        const saved = await changeProfile(device, s.profiles, s.shape.revision, 2, slot, undefined, control.signal, progress);
        if (session !== s) throw new Error('Disconnected — please verify.');
        verifySavedSettings(active, shape, saved);
        if (s.profiles.boot !== slot) await alignSlot(s, slot, control.signal);
        if (session !== s) return;
        s.profiles = saved.state;
        s.shape = saved.shape;
        active = { ...saved.tune, latency: s.latency, firmware: s.device.galaxyVersion };
        s.unsavedProfile = false;
        rememberConfirmed(saved, slot);
        if (!s.feelPending) draft = { ...active.config };
        measure.reset();
      }, control, false, false, progress);
      if (session !== s) return;
      s.profileSaving = false;
      savedTo(s, slot);
      refresh();
      message('Applied and auto-saved to Profile ' + slot + '.');
    } catch (error) {
      if (session !== s) return;
      s.profileSaving = false;
      if (error.readOnlyBlocked) { refresh(); return; }
      const failure = saveFailure(error, progress.phase);
      s.saveCode = failure.diagnosticCode;
      s.profileSaveFailed = true;
      refresh();
      message('Profile ' + slot + ' auto-save not confirmed. ' + failure.message, true);
    } finally {
      clearTimeout(timeout);
    }
  }
  function flushFeel(s) {
    if (session !== s || !s.feelPending) return;
    if (isReadOnlyLocked()) { s.feelPending = false; refresh(); return; }
    if (s.write || s.job || measuring) {
      s.feelTimer = setTimeout(() => flushFeel(s), 40);
      return;
    }
    s.feelPending = false;
    if (!active || sameSettings(draft, active.config) || !validSettings(draft, tuningVersion(active), s.fastSampling, active.supportsAxisFlip, !!active.supportsLowLatency, !!active.supportsShift)) return refresh();
    commit(false, true);
  }
  function fillFilters(side) {
    for (const field of filterFields) {
      const key = side + field;
      if (Object.hasOwn(draft, key)) el(key).value = draft[key];
    }
  }
  const motorsHost = document.getElementById('legendMotors');
  const motors = motorsHost ? mountMotors(motorsHost, (changes, delay) => {
    if (!active?.supportsMotors || !session?.device.live) return;
    Object.assign(draft, changes);
    feelEdited(false, delay);
  }, async side => {
    if (!guardWrite()) throw Error('Read-Only Lock is ON — unlock in top bar to test motors.');
    const s = session;
    if (!active?.motorStatus || active.mode !== 10 || !s?.device.live)
      throw Error('Connect Rumble R2 firmware and enable tuning first.');
    if (s.feelPending || s.profileSaving || s.profileSaveQueued || s.write)
      throw Error('Rumble strength is still saving — try again shortly.');
    const control = new AbortController();
    const pkt = pulsePacket(side);
    await exclusive(async device => {
      const live = decodeSettings(await transfer(() => device.receiveFeatureReport(6), control.signal));
      if (s !== session || !live.motorStatus || live.mode !== 10 || live.revision !== active.revision)
        throw Error('Controller state changed. Please read again.');
      if (side === 1 ? live.motorStatus.leftMuted || !live.config.motorLeft : live.motorStatus.rightMuted || !live.config.motorRight)
        throw Error('That motor is muted or set to 0%.');
      const previous = live.motorStatus.pulse;
      await transfer(() => device.sendFeatureReport(6, pkt.slice(1)), control.signal);
      for (let i = 0; i < 5; i++) {
        await new Promise(resolve => setTimeout(resolve, 75));
        if (s !== session) throw Error('Controller disconnected.');
        const response = decodeSettings(await transfer(() => device.receiveFeatureReport(6), control.signal));
        if (response.motorStatus && response.motorStatus.pulse !== previous) {
          active.motorStatus = response.motorStatus;
          motors?.update(response.motorStatus, s);
          return;
        }
      }
      throw Error('No pulse confirmation received. Check firmware version.');
    }, control);
  }) : null;
  const hasSample034 = () => !!(active?.filterTest && session?.sample034);
  const hasSample033 = () => preview || !!(active?.filterTest && session?.sample033);
  const hasPresets032 = () => !!(active?.filterTest && session?.presets032);
  function chooseMode(side, mode) {
    if (mode.experimental && !active?.supportsLowLatency) return;
    Object.assign(draft, stickSettings(draft, side, mode, hasPresets032() || hasSample033()));
    fillFilters(side);
    feelEdited();
  }
  for (const button of all('[data-stick-mode]')) button.onclick = () => {
    const { side, stickMode } = button.dataset;
    chooseMode(side, stickModes[stickMode]);
  };
  function message(text, alert = false, detail = '') {
    el('tuneStatus').hidden = !text;
    el('tuneStatus').textContent = text;
    el('tuneStatus').title = detail;
    el('tuneStatus').classList.toggle('tune-alert', alert);
  }
  function displayVersion() {
    if (session?.shape?.buildVersion) return session.shape.buildVersion;
    return session?.shape?.shape?.center50 ? '0.36 Center T2' : session?.device?.snapshot?.extension?.triggerT1 ? '0.35 Rumble R2 · Trigger T1' : active?.motorStatus ? '0.35 Rumble R2' : active?.persistentShift ? '0.35' : active?.customShift ? '0.34.4 Shift Custom Beta' : active?.supportsShift ? '0.34.3 Shift Beta' : session?.defaultPrecision ? '0.34.2' : session?.precision ? '0.34.1' : hasSample034() ? '0.34' : hasSample033() ? '0.33' : hasPresets032() ? '0.32' : firmwareLabel();
  }
  function refresh(fill = false) {
    const device = session?.device;
    const busy = !!session && (!active || !!session.write || !!session.job || !!session.profileSaving);
    const reply = session?.shape?.factoryState;
    const state = reply === 14 || reply === 15 ? 8 : reply;
    const coverage = reply === 14 ? 15 : reply === 15 ? 240 : undefined;
    const calibrating = factoryBusy(state);
    const blockEditor = (busy && !session?.write?.live) || calibrating;
    measure.block(busy || calibrating);
    const nextLock = busy || measuring || calibrating;
    if (nextLock !== locked) {
      locked = nextLock;
      onLock(locked);
    }
    el('tuneVersion').textContent = session?.device.galaxy ? 'Ultimate Legend ' + firmwareLabel() : active ? FIRMWARE_NAME + ' ' + firmwareLabel() : '';
    const extended = !!active?.config.usbHz;
    const polar = active?.config.leftRadial !== undefined;
    const experimental = !!active?.supportsLowLatency;
    const filterTest = !!active?.filterTest;
    syncFilterMode(el, active, draft, blockEditor || measuring);
    el('latencyControls').hidden = !experimental || filterTest;
    el('lowLatency').disabled = !experimental || filterTest || blockEditor || measuring;
    el('lowLatency').setAttribute('aria-checked', String(!!draft.lowLatency));
    el('latencyHint').textContent = !draft.lowLatency
      ? 'Keeps 0.3 stick processing with 64 and 128 kHz optimizations.'
      : !active?.highSpeed ? 'Current connection does not support 8000 Hz; keeps 0.3 behavior.'
      : draft.usbHz !== 8000 ? 'Set USB Polling Rate to 8000 Hz to activate low-latency mode.'
      : draft.rate === 128 ? '128 kHz already includes adaptive sync and USB pacing.'
      : 'Adaptive sampling sync enabled; USB prioritizes fresh stick samples.';
    for (const node of all('.polar18')) node.hidden = !polar || !!node.closest('#shiftLayerPanel');
    for (const node of all('.axis-flips')) {
      node.hidden = !active?.supportsAxisFlip || !!node.closest('#shiftLayerPanel');
      node.querySelector('small').textContent = active?.persistentShift && device?.live && !isReadOnlyLocked()
        ? 'Orientation applies and auto-saves to the current profile slot.'
        : active?.persistentAxisFlip
          ? 'To keep orientation across power cycles, select a profile below and click "Save to Controller".'
          : 'On this firmware, axis flip applies for this power cycle only and cannot be saved.';
    }
    for (const node of all('.motion09')) node.hidden = !extended || !!node.closest('#shiftLayerPanel');
    for (const b of all('[data-usb-hz]')) {
      b.disabled = blockEditor || !extended || (!active.highSpeed && +b.dataset.usbHz > 1000);
      b.setAttribute('aria-pressed', String(+b.dataset.usbHz === draft.usbHz));
    }
    if (extended) {
      el('usbActual').textContent = 'Current ' + active.config.usbHz + ' Hz';
      const updates = 1000 * batchesPerMs(draft.rate);
      el('usbNote').textContent = !active.highSpeed ? 'Current connection supports 1000 Hz only.' :
        draft.usbHz > updates ? 'USB Polling Rate exceeds stick update rate; some reports will repeat.' : 'Higher values send updates to the PC more frequently.';
    }
    el('tuneRateActive').textContent = active ? 'Current ' + active.config.rate + ' kHz' : '';
    el('tuneRateTitle').textContent = active && !extended ? 'Stick Sampling Rate' : 'Sampling & Polling Rate';
    el('tuneRateSummary').textContent = active ? draft.rate + ' kHz' + (extended ? ' · ' + draft.usbHz + ' Hz' : '') +
      (filterTest ? ' · ' + filterName(draft) : experimental && draft.lowLatency ? (draft.usbHz === 8000 ? ' · Low-Latency' : ' · Low-Latency Pending') : '') : '';
    const version = active ? session?.shape?.labVersion ?? 6 : 16;
    el('tracking13').hidden = version < 13;
    if (el('tracking13').firstChild) el('tracking13').firstChild.nodeValue = 'At ' + (session?.fastSampling ? '64 or 128' : '64') + ' kHz, ADC Hysteresis Grade F with Smoothing Window 32 delivers responsive micro-aim and a steady release. ';
    el('spike14').hidden = !!session?.device.galaxy || version < 14 || ['0.16.2', '0.16.3', '0.17', '0.18', '0.19', '0.20', '0.21', '0.22', '0.23', '0.24', '0.25', '0.26', '0.27'].includes(firmwareLabel());
    const bands = version >= 11 ? BANDS11 : BANDS;
    const fastSampling = !!session?.fastSampling;
    el('sampleNote').textContent = draft.rate === 128
      ? 'At the same window size, response is faster (half the duration of 64 kHz) and may reveal slightly more raw jitter.'
      : 'Higher rates sample stick position more frequently.';
    for (const b of all('[data-khz]')) {
      b.hidden = !ratesFor(version, fastSampling).includes(+b.dataset.khz);
      b.setAttribute('aria-pressed', String(!!active && +b.dataset.khz === draft.rate));
    }
    const shiftUnavailable = el('shiftUnavailable');
    shiftUnavailable.hidden = feelLayer !== 'shift' || !!active?.supportsShift;
    shiftUnavailable.textContent = active ? 'This firmware does not support Shift Layer. Update to 0.41 to configure it.' : 'Connect Ultimate Legend 0.4+ to configure Shift Layer.';
    const showShift = feelLayer === 'shift';
    el('stickFeel').hidden = showShift;
    el('shiftLayerPanel').hidden = !showShift;
    if (!active?.supportsShift) for (const control of all('#shiftLayerPanel input,#shiftLayerPanel select,#shiftLayerPanel button')) control.disabled = true;
    if (active?.supportsShift) {
      const storageHint = preview
        ? 'Preview only — changes are not written to hardware.'
        : protectedSlot(session) ? 'Auto-overwrite paused until you reload the active profile.'
        : active.persistentShift
          ? 'Changes apply and auto-save to the current profile slot (when Read-Only Lock is off).'
          : 'On this firmware, Shift Layer applies for this power cycle only.';
      const resetShift = el('shiftDefaults');
      resetShift.hidden = !active.persistentShift;
      resetShift.disabled = blockEditor || measuring || !active.persistentShift ||
        Object.keys(SHIFT_DEFAULTS).every(k => draft[k] === SHIFT_DEFAULTS[k]);
      const hint = el('shiftStorage');
      if (hint.textContent !== storageHint) hint.textContent = storageHint;
      el('shiftEnabled').checked = !!draft.shiftEnabled;
      const trigger = el('shiftTrigger');
      for (const option of trigger.options) {
        option.hidden = !active.customShift && (option.value === 'NONE' || option.hasAttribute('data-shift-extra'));
        option.disabled = option.hidden;
      }
      trigger.value = draft.shiftTrigger;
    }
    for (const side of editSides) {
      if (side !== 'left') syncSampleChoice(el, active, draft, hasSample033() && (side !== 'shiftRight' || !!active?.supportsShift), blockEditor || measuring, side);
      syncGrades(el, side, active && draft[side], experimental, !active || blockEditor || measuring);
      const w = side + 'Window', t = side + 'Threshold';
      const selected = active && matchingMode(draft, side, hasPresets032() || hasSample033());
      const dirty = active && (stickFields.some(field => draft[side + field] !== active.config[side + field]) ||
        (side === 'shiftRight' && draft.shiftRightSample !== active.config.shiftRightSample));
      const label = selected?.name ?? 'Custom';
      el(side + 'Mode').textContent = active ? (dirty ? 'Pending · ' : 'Current · ') + label : '';
      for (const button of all('[data-stick-mode][data-side="' + side + '"]')) {
        const index = Number(button.dataset.stickMode);
        button.hidden = !!stickModes[index].experimental && !experimental;
        button.disabled = button.hidden || !active || blockEditor || measuring;
        button.setAttribute('aria-pressed', String(stickModes[index] === selected));
      }
      if (extended && side !== 'shiftRight') {
        const step = el(side + 'Step'), choice = el(side + 'StepChoice');
        const value = draft[step.id];
        if (fill) {
          step.value = value;
          choice.value = stepChoices.has(value) ? String(value) : 'custom';
          el(side + 'Snap').value = draft[side + 'Snap'];
        }
        step.hidden = false;
        step.setAttribute('aria-invalid', String(!Number.isInteger(value) || value < 1 || value > 255));
        el(side + 'StepHint').textContent = !step.hidden ? 'Integer 1–255; smaller is finer.' :
          value === 1 ? 'Minimum 1 count; effective step depends on grade and push speed.' : 'Larger values cut micro-jitter but feel coarser during micro-aim.';
      }
      if (fill) fillFilters(side);
      if (fill && side !== 'shiftRight') {
        el(side + 'FlipX').checked = !!draft[side + 'FlipX'];
        el(side + 'FlipY').checked = !!draft[side + 'FlipY'];
      }
      const v = active?.config;
      const tracking = version >= 13 && draft.rate >= 64 && draft[side] === 'F' && draft[w] === 32;
      const gradeChanged = v && (draft[side] !== v[side] || draft.rate !== v.rate || draft[w] !== v[w]);
      el(side + 'Actual').textContent = v ? (gradeChanged ? 'Selected ' : 'Current ') + 'Grade ' + draft[side] + (tracking ? ' · Micro-tracking' : '') : '';
      if (side !== 'shiftRight') {
        const band = bands[draft[side]];
        el(side + 'Band').textContent = 'Grade ' + draft[side] + (band === undefined ? ' · experimental' : ' · hysteresis ' + band + ' counts');
        el(side + 'Time').textContent = 'Window ' + (draft[w] / draft.rate).toFixed(3) + ' ms · avg group delay ' + ((draft[w] - 1) / (2 * draft.rate)).toFixed(3) + ' ms';
      }
      el(t).setAttribute('aria-invalid', String(!validThreshold(draft[t])));
    }
    for (const node of all('#u2Base select,#u2Base input,[data-khz]')) node.disabled = !active || blockEditor || measuring;
    for (const side of editSides) syncSliders[side]();
    if (active?.customShift && draft.shiftTrigger === 'NONE') el('shiftEnabled').disabled = true;
    for (const node of all('.axis-flips input')) node.disabled = !active?.supportsAxisFlip || blockEditor || measuring;
    const changed = !sameSettings(draft, active?.config || DEFAULTS);
    const valid = validSettings(draft, active ? tuningVersion(active) : version, fastSampling, active?.supportsAxisFlip, !!active?.supportsLowLatency, !!active?.supportsShift);
    const legend = !!device?.legend && !!active;
    const readOnly = legend && !device.writable;
    const roLocked = isReadOnlyLocked();
    const restore = el('legendRestore');
    restore.hidden = !legend;
    restore.disabled = !legend || busy || measuring || sameSettings(draft, device.snapshot.settings.config);
    const diff = el('legendDiff');
    diff.hidden = !legend;
    if (legend) {
      const detail = changed && valid ? 'Pending: ' + feelChanges(active.config, draft) :
        'Device readback · Left Grade ' + active.config.left + ' · Right Grade ' + active.config.right + ' · ' + active.config.rate + ' kHz · ' + active.config.usbHz + ' Hz' +
        (filterTest ? ' · ' + filterName(active.config) : experimental ? ' · Low-Latency ' + (active.config.lowLatency ? (active.config.usbHz === 8000 ? 'ON' : 'Pending 8000 Hz') : 'OFF') : '');
      diff.textContent = detail + ' (rev ' + active.revision + ')';
    }
    apply.textContent = readOnly ? 'Enable Tuning First' : legend ? 'Apply & Verify' : 'Apply Settings';
    apply.disabled = busy || measuring || !active || !valid || !changed || readOnly;
    if (readOnly && !device.snapshot.latency) apply.disabled = true;
    undo.disabled = busy || !changed;
    reset.disabled = busy || measuring || !active || readOnly;
    el('tuneDraft').textContent = !valid ? (extended ? 'Step must be 1–255; Flick Bypass Threshold must be 0 or 4–1024.' : 'Flick Bypass Threshold must be 0 or 4–1024.') : session?.write ? 'Applying…' :
      !active ? '' : changed ? 'Unapplied changes' : protectedSlot(session) ? 'Auto-save paused' :
      session?.profileSaveFailed ? 'Save unconfirmed' : pendingSave(session) ? 'Saving — do not unplug' :
      session?.unsavedProfile ? 'Unsaved' : 'In sync';
    el('tuneDraft').classList.toggle('tune-invalid', !valid || protectedSlot(session) || !!session?.profileSaveFailed);
    el('tuneDetails').hidden = preview || !active;
    motors?.sync(active, draft, session, readOnly || blockEditor || measuring);
    syncProfiles(session?.profiles, nextLock || readOnly, changed, {
      link: device?.profileLink, linkWarning: linkWarning(session), retryLink,
      profile: legend ? session.shape : null, hasTriggers: fastSampling, factoryComplete: state === 8,
      live: !!device?.live && !roLocked, feelPending: session?.feelPending, writing: session?.write?.live,
      slot: session?.activeSlot, unsaved: session?.unsavedProfile,
      protectedSlot: session?.protectedSlot,
      temporaryShift: !!active?.supportsShift && !active.persistentShift,
      autoPersist: !!active?.persistentShift && !!device?.live && !roLocked,
      profileSaveQueued: !!session?.profileSaveQueued,
      profileSaving: !!session?.profileSaving,
      profileSaveFailed: !!session?.profileSaveFailed
    });
    lab.sync(session?.shape, active, busy || measuring || readOnly || !!session?.profileSaveQueued || !!session?.feelPending, changed, state === undefined ? null : { web: true, state, coverage },
      session?.activeSlot || session?.profiles?.boot || 1, session?.profiles?.values);
    if (preview || !active) el('u2Measure').hidden = true;
    reportSave();
  }
  el('lowLatency').onclick = () => {
    if (active?.supportsLowLatency && !el('lowLatency').disabled) { draft.lowLatency = !draft.lowLatency; feelEdited(); }
  };
  for (const button of all('[data-feel-tab]')) button.onclick = () => {
    if (button.disabled) return;
    feelLayer = button.dataset.feelTab;
    refresh();
  };
  el('shiftDefaults').onclick = () => {
    if (!active?.persistentShift || el('shiftDefaults').disabled) return;
    Object.assign(draft, SHIFT_DEFAULTS);
    fillFilters('shiftRight');
    feelEdited(true);
  };
  el('shiftEnabled').onchange = () => { draft.shiftEnabled = el('shiftEnabled').checked; feelEdited(); };
  el('shiftTrigger').onchange = () => {
    draft.shiftTrigger = el('shiftTrigger').value;
    if (draft.shiftTrigger === 'NONE') draft.shiftEnabled = false;
    feelEdited();
  };
  for (const b of all('[data-batch-filter]')) b.onclick = () => {
    if (active?.filterTest && !b.disabled) { draft.batchFilter = b.dataset.batchFilter === '1'; feelEdited(); }
  };
  for (const b of all('[data-sample-algorithm]')) b.onclick = () => {
    if (!b.disabled && selectSample(draft, b)) feelEdited();
  };
  for (const b of all('[data-usb-hz]')) b.onclick = () => { draft.usbHz = +b.dataset.usbHz; feelEdited(); };
  for (const b of all('[data-khz]')) b.onclick = () => {
    if (!b.disabled && changeRate(draft, +b.dataset.khz, hasPresets032() || hasSample033(), fillFilters)) feelEdited();
  };
  for (const b of all('[data-u2side]')) b.onclick = () => {
    const { u2side: side, grade } = b.dataset;
    if (b.disabled || !chooseGrade(draft, side, grade)) return;
    feelEdited();
  };
  for (const side of editSides) {
    const w = el(side + 'Window'), t = el(side + 'Threshold');
    const step = el(side + 'Step'), snap = el(side + 'Snap');
    const flipX = el(side + 'FlipX'), flipY = el(side + 'FlipY');
    const choice = el(side + 'StepChoice');
    if (choice) {
      choice.onchange = () => {
        if (choice.value === 'custom') { step.hidden = false; step.focus(); step.select(); }
        else { step.value = choice.value; draft[step.id] = step.valueAsNumber; }
        feelEdited();
      };
      step.oninput = () => { draft[step.id] = step.valueAsNumber; feelEdited(false, 220); };
    }
    for (const select of [snap, el(side + 'Radial'), el(side + 'Turn')].filter(Boolean))
      select.onchange = () => { draft[select.id] = +select.value; feelEdited(); };
    for (const flip of [flipX, flipY].filter(Boolean))
      flip.onchange = () => { draft[flip.id] = flip.checked; feelEdited(); };
    w.onchange = () => { draft[w.id] = +w.value; feelEdited(); };
    t.oninput = () => { draft[t.id] = t.valueAsNumber; feelEdited(false, 220); };
  }
  undo.onclick = () => { draft = { ...(active?.config || DEFAULTS) }; refresh(true); };
  el('legendRestore').onclick = () => {
    if (!session?.device.legend || !active || locked) return;
    draft = { ...session.device.snapshot.settings.config };
    feelEdited(true);
    if (session.device.live && !isReadOnlyLocked()) return;
    message('Loaded connect-time Stick Feel, sampling rate, and polling rate. Click Apply to take effect (deadzones, curves, and calibration unchanged).');
  };
  const showStats = mountLiveMetrics(el);

  const offline = 'Connect the controller via USB, then click "Connect Controller" at the top right.';
  async function stop(reason, problem, progress = session?.job?.progress) {
    const old = session;
    if (!old) return;
    const interrupted = pendingSave(old) || old.waitForDraft;
    if (!progress && interrupted && problem?.diagnosticCode?.startsWith('HID-'))
      progress = { action: 'Save Profile', slot: slotOf(old), phase: 'PF-000' };
    const notice = problem && progress ? saveNotice(problem, progress, displayVersion()) : null;
    session = null;
    clearTimeout(old.timer);
    clearTimeout(old.feelTimer);
    clearTimeout(old.profileSaveTimer);
    clearTimeout(old.savedTimer);
    clearTimeout(old.timeout);
    old.job?.control.abort();
    old.job?.reject(new DOMException('Disconnected', 'AbortError'));
    active = null;
    draft = { ...DEFAULTS };
    feelLayer = 'base';
    try {
      measure.reset();
      showStats(null);
      el('tuneDetails').open = false;
      el('tuneRates').open = true;
      for (const side of editSides) el(side + 'Fine').open = false;
      refresh(true);
    } finally {
      if (old.job?.auto) reason = 'Test interrupted. Please reconnect and check settings.';
      if (old.write || old.job?.writes) reason = 'Settings not confirmed. Please reconnect and verify.';
      if (notice) reason = notice.message;
      else if (interrupted) reason = 'Connection dropped before saving completed. The last edit may not be saved — reconnect and verify your profile.';
      message(reason || offline, !!reason);
      if (old.reject) old.reject(new Error(reason || 'Connection cancelled.'));
      else if (reason) onDisconnect(reason, notice?.title);
      if (old.device.opened) {
        try { await old.device.close(); } catch { /* already detached */ }
      }
    }
  }
  function exclusive(task, control, writes = false, auto = false, progress = null) {
    const s = session;
    if (writes && !guardWrite())
      return Promise.reject(Object.assign(new Error('Read-Only Lock is ON — unlock in top bar to write to controller.'), { readOnlyBlocked: true }));
    if (writes === true && protectedSlot(s)) return Promise.reject(diagnostic('PF-101', guardText));
    if (writes === true && s?.profileDraft && active?.persistentShift)
      return Promise.reject(diagnostic('PF-102', 'Fix or undo unapplied Stick Feel or curve changes first.'));
    if (s && writes) s.savedSlot = 0;
    if (s?.device.legend && !s.device.writable)
      return Promise.reject(new Error('Read-only connection cannot send tuning commands.'));
    if (!s?.shape || !active || measuring || s.job || s.write)
      return Promise.reject(new Error('Finish the current test first.'));
    return new Promise((resolve, reject) => {
      s.job = { task, control, writes, auto, progress, resolve, reject, tuneRevision: active.revision, revision: s.shape.revision };
      clearTimeout(s.timer);
      refresh();
      if (!s.pending) processJob(s);
    });
  }
  async function processJob(s) {
    const job = s.job;
    try {
      if (job.control.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      if (job.tuneRevision !== active.revision || job.revision !== s.shape.revision)
        throw new Error('Controller settings changed. Please retry.');
      const data = await job.task(s.device);
      if (session !== s) return;
      if (job.writes === 'ram') {
        s.shape = data;
        measure.reset();
      } else if (job.writes) {
        const slot = slotOf(s);
        const t1 = !!data.t1Save;
        let result;
        if (t1) {
          const progress = job.progress ??= { action: 'Trigger Calibration', slot, phase: 'TR-100' };
          if (!s.device.snapshot?.extension?.triggerT1) throw diagnostic('TR-101', 'Firmware does not support Trigger T1 calibration.');
          if (!s.profiles || s.profiles.revision !== data.previous.revision || progress.slot !== slot)
            throw diagnostic('TR-105', 'Profile or active slot changed. Please recapture.');
          if (factoryBusy(s.shape.factoryState)) throw diagnostic('TR-109', 'Stick calibration has not finished yet.');
          const clear = data.limits?.[0] === 65535;
          const expected = clear ? [0, 0, 0, 0] : data.limits || data.previous.bounds;
          for (let n = 0; n < (clear ? 2 : 1); n++) {
            if (clear) progress.pass = n + 1;
            progress.phase = 'PF-100';
            result = await changeProfile(s.device, result?.state || s.profiles, s.shape.revision, 2, slot,
              data.limits ? { t1: data.limits } : undefined, job.control.signal, progress);
            verifySavedSettings(active, s.shape, result);
            progress.phase = 'TR-200';
            const check = await readT1(s.device, job.control.signal);
            verifyT1(check, expected, data.previous.zones);
          }
          data.savedSlot = slot;
          clearTimeout(s.profileSaveTimer);
          s.profileSaveQueued = s.profileSaveFailed = false;
        } else {
          result = data.state ? data :
            await changeProfile(s.device, s.profiles, data.revision, 2, slot, undefined, job.control.signal);
        }
        if (session !== s) return;
        if (!sameSettings(active.config, result.tune.config))
          throw Error('Stick feel values changed after saving.');
        if (!t1 && !data.state && !sameShape(result.shape.shape, data.shape))
          throw Error('Stick calibration values changed after saving.');
        if (s.profiles.boot !== slot) await alignSlot(s, slot, job.control.signal);
        if (session !== s) return;
        s.profiles = result.state;
        s.unsavedProfile = false;
        s.profileSaveFailed = false;
        rememberConfirmed(result, slot);
        savedTo(s, slot);
        s.shape = result.shape;
        active = { ...result.tune, latency: s.latency, firmware: s.device.galaxyVersion };
        measure.reset();
      }
      job.resolve(data);
    } catch (err) {
      job.reject(err);
      if (job.writes && !err.centerConflict && session === s && !err?.readOnlyBlocked)
        stop('Calibration apply result could not be confirmed. ' + err.message + ' Please reconnect and verify.', err);
    } finally {
      if (session === s) {
        s.afterAuto = job.auto;
        if (job.auto) {
          measure.reset();
          message('Automated test finished. Re-reading controller settings.');
        }
        s.job = null;
        s.checked = 0;
        s.changed = performance.now();
        refresh();
        s.timer = setTimeout(() => poll(s), job.writes === 'ram' ? 0 : 20);
      }
    }
  }
  function checkFactorySave(s, next) {
    if (!s.factorySaving || factoryBusy(next.factoryState)) return;
    s.factorySaving = false;
    if ([8, 14, 15].includes(next.factoryState)) {
      s.factoryConfirmed = next;
      if (protectedSlot(s) && s.uncertainSlot !== slotOf(s)) {
        s.protectedSlot = 0;
        s.profileSaveFailed = false;
      }
    }
  }
  function runFactory(action) {
    if (!guardWrite()) return Promise.reject(Error('Read-Only Lock is ON — unlock in top bar to calibrate.'));
    const s = session;
    if (s?.shape?.factoryState === undefined) return Promise.reject(Error('Please update controller firmware first.'));
    if (action === 'start' && protectedSlot(s) &&
        !confirmDestructive('The boot profile was not fully loaded. Factory Calibration updates the stick baseline and may invalidate previous center offsets. Start anyway?'))
      return Promise.resolve();
    const control = new AbortController();
    return exclusive(async device => {
      if (action === 'start' || s.factorySlot === undefined) s.factorySlot = (linkedProfiles(device) ? slotOf(s) : s.profiles.boot || 1) - 1;
      if (linkedProfiles(device) && ['start', 'finish'].includes(action) &&
          await currentProfile(device) !== s.factorySlot) throw Error('Active slot changed — sync onboard slot first.');
      s.savedSlot = 0;
      s.factorySaving = action === 'finish';
      reportSave();
      try {
        const next = await requestFactory(device, action, s.factorySlot, control.signal);
        if (session === s) {
          s.shape = next;
          checkFactorySave(s, next);
        }
      } catch (error) {
        s.factorySaving = false;
        throw error;
      }
    }, control);
  }
  async function readTrace(s, mode) {
    const trace = decodeTrace06(await s.device.receiveFeatureReport(5));
    if (session !== s) return null;
    if (trace.mode !== mode) throw new Error('Controller mode switched. Please reconnect.');
    if (trace.snapshotCycles !== s.trace?.snapshotCycles || trace.generation !== s.trace?.generation)
      s.traceAt = performance.now();
    s.trace = trace;
    if (lab.factoryOpen || lab.centerOpen) lab.showInput(performance.now() - s.traceAt < 500 ? trace : null);
    const lc7 = s.device.legend && legendBridgeFamily(s.device.snapshot.extension.tag) === 'LC7';
    if (!lc7) s.outputTrace = trace;
    if (s.device.legend && (watchKeys?.() || (lc7 && testingButtons())) && !s.job && !s.write) {
      const source = sourceFrame(await s.device.receiveFeatureReport(11), true);
      if (session !== s) return null;
      if (source && (source.version !== s.device.snapshot.extension.version || source.tag !== s.device.snapshot.extension.tag))
        throw Error('Button firmware changed. Please reconnect.');
      if (lc7) {
        const now = performance.now();
        if (source && s.outputStamp !== source.stamp) {
          s.outputStamp = source.stamp;
          s.outputAt = now;
          s.outputTriggers = source.back;
        }
        const [lt, rt] = s.outputTriggers && now - s.outputAt < 100 && (trace.status & 3) === 3 && !trace.fault
          ? s.outputTriggers : [0, 0];
        s.outputTrace = { ...trace, lt, rt };
      }
      if (watchKeys?.()) onKeys(s.device, source, s.outputTrace);
    } else if (lc7) s.outputTrace = null;
    return trace;
  }
  async function poll(s) {
    if (session !== s || s.pending || s.job) return;
    s.pending = true;
    clearTimeout(s.timer);
    s.timeout = setTimeout(() => { if (session === s) stop('Controller stopped responding. Please reconnect.', diagnostic('HID-02', 'Controller poll timed out.')); }, 1500);
    try {
      const w = s.write;
      if (!w && active && (testingButtons() || watchKeys?.() || lab.factoryOpen || lab.centerOpen) && performance.now() - s.settingsAt < 200) {
        await readTrace(s, active.mode);
        return;
      }
      if (w && !w.sent) {
        if (!guardWrite()) {
          s.write = null;
          message('Read-Only Lock is ON — settings change was not sent.', true);
          refresh();
          return;
        }
        w.sent = true;
        await s.device.sendFeatureReport(6, encodeSettings(w.config, w.token, w.revision, tuningVersion(active), s.fastSampling, active?.supportsAxisFlip, !!active?.supportsLowLatency, !!active?.supportsShift));
        if (session !== s) return;
      }
      const v = decodeSettings(await s.device.receiveFeatureReport(6));
      if ((s.precision && v.config.leftSample) || ((v.config.leftSample || v.config.rightSample) && !s.sample033) ||
          ([v.config.leftSample, v.config.rightSample].includes('inc') && !s.sample034))
        throw new Error('Sampling algorithm does not match firmware version.');
      if (session !== s) return;
      if ((active && tuningVersion(active) !== tuningVersion(v)) || (!s.lab07 && v.config.usbHz))
        throw new Error('Controller settings changed. Please reconnect.');
      if (!!v.filterTest !== !!s.device.snapshot?.settings?.filterTest || !!v.supportsLowLatency !== !!s.device.snapshot?.settings?.supportsLowLatency)
        throw new Error('Experimental options changed. Please reconnect.');
      if (!!v.supportsMotors !== !!s.device.snapshot?.settings?.supportsMotors || !!v.motorStatus !== !!s.device.snapshot?.settings?.motorStatus)
        throw new Error('Rumble features changed. Please reconnect.');
      if (active && active.mode !== v.mode) throw new Error('Controller mode switched. Please reconnect.');
      if (v.config.leftRadial !== undefined && s.latency === undefined) {
        s.latency = s.device.legend ? s.device.snapshot.latency : await supportsLatency(s.device).catch(() => false);
        if (session !== s) return;
        s.keyboardVersion = s.device.legend ? false : await readKeyboardVersion(s.device).catch(() => false);
        if (session !== s) return;
        if (s.keyboardVersion) s.latency = true;
        if (!s.device.legend && !s.latency && s.device.productName === 'CE40U Performance 0.19') s.latency = true;
      }
      if (s.latency) v.latency = true;
      const now = performance.now();
      if (v.cycles !== active?.cycles) s.changed = now;
      if (now - s.changed >= 1200) throw new Error('Controller stopped responding. Please reconnect.');
      const previousShape = s.shapeBeforeSync || s.shape;
      let shapeChanged = false;
      if (s.lab07 && (!s.checked || lab.calibrationOpen || factoryBusy(s.shape?.factoryState) || now - s.checked >= 1000)) {
        const next = await readShape(s.device);
        if (session !== s) return;
        if (s.shape && (s.shape.labVersion !== next.labVersion || s.shape.linkedProfiles !== next.linkedProfiles)) throw new Error('Firmware version changed. Please reconnect.');
        if (s.shape && (s.shape.factoryState !== next.factoryState || s.shape.revision !== next.revision || !sameShape(s.shape.shape, next.shape))) {
          shapeChanged = true;
          measure.reset();
        }
        if ((next.labVersion >= 9 ? next.labVersion : 6) !== (v.labVersion ?? 6)) throw new Error('Failed to read calibration. Please reconnect.');
        s.shape = next;
        checkFactorySave(s, next);
        s.checked = now;
      }
      if (v.labVersion >= 15 && (s.profiles?.revision !== v.revision || shapeChanged || s.shapeBeforeSync)) {
        const state = await readProfiles(s.device);
        if (session !== s) return;
        if (state.labVersion !== v.labVersion) throw new Error('Failed to read profiles. Please reconnect.');
        if (state.revision !== v.revision) {
          if (shapeChanged) s.shapeBeforeSync = previousShape;
          s.outOfSyncSince ??= now;
          if (now - s.outOfSyncSince >= 1500) throw new Error('Settings sync failed. Please reconnect.');
          return;
        }
        shapeChanged = shapeChanged || !!s.shapeBeforeSync;
        s.shapeBeforeSync = null;
        const recalibrated = s.factoryConfirmed && s.factoryConfirmed.revision === s.shape.revision &&
          sameShape(s.factoryConfirmed.shape, s.shape.shape);
        if (v.persistentShift && state.boot) {
          const external = s.profiles && !w && (state.boot !== s.profiles.boot ||
            state.revision !== s.profiles.revision || state.token !== s.profiles.token);
          const warm = !s.profiles && (state.token || state.revision > 1 || s.shape?.token || s.shape?.revision > 1);
          const recovered = shapeChanged && s.profiles?.result === 6 && !s.profiles.token && !state.token &&
            state.result === 0 && s.profiles.boot === state.boot && s.shape.revision === 1;
          if (external) {
            s.activeSlot = state.boot;
            if (linkedProfiles(s.device)) s.device.profileLink = { slot: state.boot, actual: 0, confirmed: false };
            protect(s, state.boot, true);
          } else if (warm && !matchesReceipt(state, v, s.shape)) protect(s, state.boot, true);
          else if (!recalibrated && !state.token && [2, 6].includes(state.result)) protect(s, state.boot);
          else if (recovered && !s.uncertainSlot) {
            s.protectedSlot = 0;
            if (!s.unsavedProfile) s.profileSaveFailed = false;
          } else if (!recalibrated && shapeChanged &&
              (s.shape.revision !== previousShape?.revision || !sameShape(s.shape.shape, previousShape.shape)))
            protect(s, slotOf(s));
        }
        if (!s.profiles && linkedProfiles(s.device)) {
          const link = s.device.profileLink;
          if (!state.boot) s.activeSlot = link.slot;
          else if (link.slot !== state.boot) s.device.profileLink = { slot: state.boot, actual: 0, confirmed: false };
        }
        s.profiles = state;
      }
      if (s.profiles?.profileVersion >= 21) {
        s.keyboardVersion = '0.' + s.profiles.profileVersion;
        s.latency = v.latency = true;
      }
      if (s.device.galaxy) v.firmware = s.device.galaxyVersion;
      else if (s.keyboardVersion) v.firmware = s.keyboardVersion;
      s.outOfSyncSince = null;
      if (w) {
        if (v.token === w.token) {
          if (v.result === 2) throw new Error('Controller rejected these settings. Please read again.');
          if (v.result === 3) throw new Error('Profile was modified externally. Please read again.');
          verifyFeel(w, v);
          if (s.device.legend) {
            const check = decodeSettings(await s.device.receiveFeatureReport(6));
            if (session !== s) return;
            verifyFeel(w, check);
            if (check.mode !== v.mode || check.labVersion !== v.labVersion)
              throw new Error('Controller mode or version changed. Please reconnect.');
          }
          s.write = null;
          s.unsavedProfile = true;
          if (!s.feelPending) draft = { ...v.config };
          if (s.device.legend) {
            const changes = feelChanges(active.config, v.config);
            message(v.persistentShift ? 'Stick feel applied — auto-saving.' : 'Stick feel applied.', false,
              'Two readbacks match (rev ' + w.revision + ' → ' + v.revision + '). ' + changes);
          } else message((w.reset ? 'Default feel restored. ' : 'Settings applied. ') + (v.labVersion >= 15 ? 'To keep across power cycles, save to controller.' : 'Resets to default after power cycle.'));
        } else {
          if (now - w.start >= 1200 || v.revision !== w.revision)
            throw new Error('Settings not confirmed. Please reconnect and verify.');
          return;
        }
      }
      const updated = !active || active.revision !== v.revision || !sameSettings(active.config, v.config);
      if (updated) {
        if (!w) {
          if (s.afterAuto) message('Automated test finished; current settings refreshed.');
          else if (active) message('Controller settings were updated.', true);
          else message('');
        }
        measure.reset();
        if (!w || !s.feelPending) draft = { ...v.config };
      }
      s.afterAuto = false;
      const stateChanged = active?.status !== v.status;
      active = v;
      motors?.update(v.motorStatus, s);
      if (w && v.persistentShift) queueProfileSave(s);
      if (updated || w || shapeChanged || stateChanged) refresh((updated || !!w) && !s.feelPending);
      if (s.write || s.job) return;
      const t = await readTrace(s, v.mode);
      if (!t || session !== s) return;
      const rate = showStats(v, t);
      s.settingsAt = performance.now();
      if (s.resolve) {
        s.resolve(s.shape?.labVersion ?? 6);
        s.resolve = s.reject = null;
      }
      if (!s.write && !s.job) measure.feed({ ...t, firmware: firmwareLabel(), clockHz: v.clockHz, settings: v.config, revision: v.revision, rate });
    } catch (e) {
      if (session === s) {
        if (e?.readOnlyBlocked) {
          s.write = null;
          message(e.message || 'Read-Only Lock is ON — write blocked.', true);
          refresh();
        } else {
          stop(e instanceof DOMException ? 'Read failed. Please reconnect.' : e.message || 'Read failed. Please reconnect.', diagnostic('HID-03', e.message || 'Controller poll failed.'));
        }
      }
    } finally {
      clearTimeout(s.timeout);
      s.pending = false;
      if (session === s) {
        if (s.job) processJob(s);
        else {
          const delay = s.write || measure.tracingTravel() ? 40 : testingButtons() || lab.factoryOpen || lab.centerOpen ? 12 : watchKeys?.() ? 24 : 200;
          s.timer = setTimeout(() => poll(s), delay);
        }
      }
    }
  }
  function firmwareLabel() {
    if (session?.device.galaxy) return session.device.galaxyVersion;
    if (session?.device.legend && !session.latency) return 'Version unconfirmed';
    const version = session?.shape?.labVersion ?? 6;
    if (session?.keyboardVersion) return session.keyboardVersion;
    if (session?.latency) return '0.19';
    if (active?.config.leftRadial !== undefined) return '0.18';
    return firmwareVersion(session?.device, version);
  }
  function open(device) {
    if (session || (device.opened && !device.legend)) throw new Error('Controller is already in use. Close other tuning tabs first.');
    return new Promise((resolve, reject) => {
      const ext = device.snapshot?.extension;
      const s = session = { device, defaultPrecision: !!ext?.defaultPrecision, precision: !!ext?.precision, sample034: !!ext?.sample034, sample033: !!ext?.sample033, presets032: !!ext?.presets032, fastSampling: !!ext?.arc128, lab07: device.legend || supports07(device), resolve, reject };
      message('Reading settings…');
      refresh();
      s.timeout = setTimeout(() => { if (session === s) stop('Controller stopped responding. Please reconnect.'); }, 3000);
      device.open().then(() => {
        clearTimeout(s.timeout);
        if (session === s) return poll(s);
        if (session?.device !== device && device.opened) return device.close();
      }).catch(() => { if (session === s) stop('Connection failed. Please unplug and reconnect the controller.'); });
    });
  }
  function commit(restore, live = false) {
    const s = session, version = s?.shape?.labVersion ?? 6;
    if (!guardWrite()) return message('Read-Only Lock is ON — unlock in top bar to write to controller.', true);
    if (s?.device.legend && !s.device.writable) return message('Read-only connection — controller not modified.', true);
    const baseDef = active?.config.leftRadial !== undefined ? DEFAULTS18 : version >= 11 ? DEFAULTS11 : version >= 9 ? DEFAULTS09 : DEFAULTS;
    const config = restore ? defaultFeel(baseDef, hasSample033()) : { ...draft };
    if (restore && active?.supportsMotors)
      Object.assign(config, { motorLeft: active.config.motorLeft, motorRight: active.config.motorRight });
    if (restore && active?.supportsShift) Object.assign(config, SHIFT_DEFAULTS, active.customShift ? {} : { shiftTrigger: 'LB' });
    normalizeSampleSelection(config);
    if (restore && active?.supportsLowLatency) config[active.filterTest ? 'batchFilter' : 'lowLatency'] = false;
    if (preview) {
      if (!validSettings(config, 18, true, true, true, true)) return;
      active = { ...active, config };
      draft = { ...config };
      refresh(true);
      message('Preview settings applied.');
      return;
    }
    if (!s || !active || s.write || s.job || measuring || !validSettings(config, tuningVersion(active), s.fastSampling, active.supportsAxisFlip, !!active.supportsLowLatency, !!active.supportsShift)) return;
    const token = (crypto.getRandomValues(new Uint32Array(1))[0] || 1);
    s.feelPending = false;
    clearTimeout(s.feelTimer);
    s.write = { config, live, reset: restore, token: token === active.token ? (token + 1) >>> 0 || 1 : token,
      revision: active.revision, start: performance.now() };
    refresh();
    message('Applying…');
    poll(s);
  }
  apply.onclick = () => commit(false);
  reset.onclick = () => {
    if (!confirmDestructive('Restore default Stick Feel settings for both sticks?')) return;
    commit(true);
  };
  navigator.hid?.addEventListener('disconnect', e => {
    if (session && (session.device === e.device || session.device.raw === e.device))
      stop('Controller disconnected.', diagnostic('HID-01', 'Browser reported device disconnected before saving completed.'));
  });
  window.addEventListener('beforeunload', e => {
    if (session?.job?.auto || session?.waitForDraft || pendingSave(session)) { e.preventDefault(); e.returnValue = ''; }
  });
  document.addEventListener('click', e => {
    if (session?.job?.auto && e.target.closest('[data-page],[data-workbench-page]')) {
      e.preventDefault(); e.stopImmediatePropagation();
      message('Automated test running — click "Stop & Restore" before switching pages.', true);
    }
  }, true);
  window.addEventListener('pagehide', () => stop('Please reconnect the controller.'));
  showStats(null);
  if (preview) {
    active = { config: { ...DEFAULTS18, ...SHIFT_DEFAULTS, batchFilter: false, rightSample: true },
      supportsShift: true, customShift: true, persistentShift: true, supportsLowLatency: true, filterTest: true, supportsAxisFlip: true, persistentAxisFlip: true, highSpeed: true, tuneFormat: 18 };
    draft = { ...active.config };
    feelLayer = 'shift';
    message('UI Preview — changes apply locally only.');
  } else message(offline);
  refresh(true);
  return {
    open, stop, firmwareLabel,
    get centerT2() { return session?.shape?.shape?.center50 === true; },
    get displayVersion() { return displayVersion(); },
    get firmwareSuffix() { return active?.filterTest ? ' · ' + filterTitle : active?.supportsLowLatency ? ' Low-Latency Beta' : ''; },
    get supportsCustomCenter() { return lab.supportsCustomCenter; },
    leaveCenter: lab.leaveCenter,
    get centerDirty() { return lab.centerDirty; },
    setFeelLayer(layer) { feelLayer = layer === 'shift' ? 'shift' : 'base'; refresh(); },
    refreshAccess() { refresh(); },
    currentSnapshot() {
      const s = session;
      if (!s?.device.legend || !active || locked || !s.trace || s.profiles?.revision !== active.revision ||
          performance.now() - s.settingsAt > 1500) throw new Error('Syncing with controller. Please try again shortly.');
      return { settings: active, trace: s.trace, shape: s.shape, profiles: s.profiles, latency: s.latency,
        extension: s.device.lastMapping ?? s.device.snapshot.extension };
    },
    get buttonTrace() {
      if (!session?.trace || performance.now() - session.traceAt > 500) return null;
      return legendBridgeFamily(session.device.snapshot?.extension?.tag) === 'LC7' ? session.outputTrace : session.trace;
    },
    get supportsTurbo() { return session?.profiles?.profileVersion >= 22; },
    get factoryBuild() { return session?.shape?.factoryState !== undefined; },
    get locked() { return locked; },
    get saving() { return saving; },
    get unsavedChanges() { return !!(session?.waitForDraft || session?.unsavedProfile); },
    select(index) {
      lab.select(index);
      if (index === 0 && !el('tuneStatus').classList.contains('tune-alert')) message('');
      if (session?.profiles) refresh();
    },
    withDevice(task, control = new AbortController(), writes = false, operation) {
      const progress = writes === true && operation && session ? { ...operation, slot: slotOf(session) } : null;
      return exclusive(task, control, writes, false, progress);
    },
    withShareImport(task, control = new AbortController()) {
      const s = session;
      if (s && (s.edits || s.action || s.job || s.write))
        return Promise.reject(new Error('Wait for the current profile save to finish first.'));
      if (s && protectedSlot(s)) return Promise.reject(new Error(guardText));
      if (s?.device.legend && !s.device.writable)
        return Promise.reject(new Error('Read-only connection cannot send tuning commands.'));
      return exclusive(async device => {
        const data = await task(device);
        if (session !== s) return data;
        if (data?.state) s.profiles = data.state;
        if (data?.tune) active = { ...data.tune, ...(s.latency ? { latency: true } : {}), ...(s.device?.galaxy ? { firmware: s.device.galaxyVersion } : {}) };
        if (data?.shape) s.shape = data.shape;
        if (data?.savedSlot) {
          s.activeSlot = data.savedSlot;
          s.unsavedProfile = false;
          s.profileSaveFailed = false;
          if (s.protectedSlot === data.savedSlot) s.protectedSlot = 0;
          s.uncertainSlot = 0;
          rememberConfirmed({ state: data.state, tune: data.tune, shape: data.shape }, data.savedSlot);
          savedTo(s, data.savedSlot);
        }
        s.checked = 0;
        measure.reset();
        return data;
      }, control, false);
    }
  };
}
