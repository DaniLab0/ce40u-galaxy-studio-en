import { GAMEPAD_OUTPUTS, KEYBOARD_OUTPUTS } from './protocol.js?v=48';
import { readExtension } from './legend-extension.js?v=48';
import { LEGEND_M4_TAG, LEGEND_RESET_TAGS, legendBridgeFamily } from './u2-codec.js?v=48';
import { assertWritable } from './safety.js';

// ZDU01 original U1 configuration transport.
const READ = 0x50, WRITE = 0x51, INFO = 0x01, MAPPING = 0x02, MACRO = 0x05, TURBO = 0x0e, LOOP = 0x12;
const MAX_STEPS = 20;
const EMPTY = Object.freeze({ keyType: 0, keyCode: 0, durationMs: 0, delayMs: 0 });
export const SOURCES = Object.freeze([
  ['↑',11], ['→',12], ['↓',13], ['←',14], ['A',15], ['B',16], ['X',17], ['Y',18],
  ['LB',19], ['RB',20], ['BACK',21], ['START',22], ['LS',23], ['RS',24], ['LT',9], ['RT',10]
].map(([label, output], i) => Object.freeze({ id: i + 1, label, output })));
export const SLOTS = Object.freeze([
  { id: 0, label: 'M1', output: 9 }, { id: 1, label: 'M2', output: 10 },
  { id: 2, label: 'M3', output: 40, side: 'Left Triangle' }, { id: 3, label: 'M4', output: 41, side: 'Right Triangle' },
  { id: 4, label: 'LM', output: 23 }, { id: 5, label: 'RM', output: 24 },
  { id: 6, label: 'LK', output: 19 }, { id: 7, label: 'RK', output: 20 }
].map(Object.freeze));
export const PAD_KEYS = Object.freeze({
  ...GAMEPAD_OUTPUTS, 0: 'None', 21: 'BACK', 22: 'START', 40: 'Toggle Lights', 41: 'NS Screenshot'
});
export const KEY_KEYS = Object.freeze({
  ...KEYBOARD_OUTPUTS, 71: 'Scroll Lock', 83: 'Num Lock', 101: 'Menu'
});
export const LIMIT_STEPS = MAX_STEPS;
const canSwitchProfile = tag => ['LC6', 'LC7'].includes(legendBridgeFamily(tag));
export const nativeCapabilities = (bridge = false, keyboardBridge = false, fullBridge = false, bridgeTag) => ({
  keyboard: !bridge || keyboardBridge,
  multiStep: !bridge || fullBridge,
  turboWrite: !bridge || fullBridge,
  switchProfile: !bridge || canSwitchProfile(bridgeTag),
  triangles: !bridge || (fullBridge && legendBridgeFamily(bridgeTag) === 'LC7'),
  restorePhoto: !bridge || (fullBridge && [LEGEND_M4_TAG, ...LEGEND_RESET_TAGS].includes(bridgeTag)),
  specialTargets: !bridge
});
export const onWireStep = (keyType, keyCode, durationMs = 20, delayMs = 40) =>
  ({ keyType, keyCode, durationMs, delayMs });
export function triangleDefault(id) {
  const slot = SLOTS.find(s => s.id === id && s.side);
  return slot ? { steps: [onWireStep(0, slot.output, 50, 50)], mode: { triggerMode: 0, loopMode: 0 } } : null;
}

const between = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const same = (a, b, keys) => keys.every(key => a[key] === b[key]);
const mapKeys = ['type', 'firstKey', 'secondKey'];
const stepKeys = ['keyType', 'keyCode', 'durationMs', 'delayMs'];
const modeKeys = ['triggerMode', 'loopMode'];
const turboKeys = ['mode', 'rate'];
const TURBO_WRITE = [2, 0, 3];
// A34 converts the stored mode to 0/1/2 on a READ (0xc638..0xc650).
// Only a WRITE carries the native 2/0/3 encoding.
const UNKNOWN_TURBO = 'Unrecognized turbo configuration.';

function check(value, message) { if (!value) throw Error(message); }
function targetAllowed(type, code) {
  return between(code, 0, 255) && Object.hasOwn(type === 0 ? PAD_KEYS : KEY_KEYS, code);
}
function normalizedStep(step) {
  check(step && between(step.keyType, 0, 1) && step.keyCode && targetAllowed(step.keyType, step.keyCode), 'Please select a valid macro button.');
  check(between(step.durationMs, 2, 30000) && between(step.delayMs, 0, 60000) &&
    !(step.durationMs % 2) && !(step.delayMs % 2), 'Macro timings must be multiples of 2 ms and within the allowed range.');
  return Object.fromEntries(stepKeys.map(key => [key, step[key]]));
}

export function createLegendMappingPort(raw, { numbered = false, keyboardBridge = false, fullBridge = false, bridgeTag, timeoutMs = 1000, settleMs = 30, signal } = {}) {
  const caps = nativeCapabilities(numbered, keyboardBridge, fullBridge, bridgeTag);
  const slots = SLOTS.filter(slot => !slot.side || caps.triangles);
  function ensure() {
    signal?.throwIfAborted();
    check(raw?.opened, 'Controller disconnected. Please reconnect.');
  }
  function packet(action, sub, payload) {
    const bytes = new Uint8Array(64);
    bytes.set([0x10, 0x55, 0xaa, action, sub, ...payload]);
    return numbered ? [0x10, bytes.subarray(1)] : [0, bytes];
  }
  async function send(action, sub, payload) {
    if (action === WRITE) assertWritable();
    ensure();
    let timer, abort;
    try {
      const interrupted = new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('Controller send timed out. Reconnect and read current settings.')), timeoutMs);
        abort = () => reject(signal.reason);
        signal?.addEventListener('abort', abort, { once: true });
      });
      await Promise.race([interrupted, Promise.resolve().then(() => {
        ensure();
        return raw.sendReport(...packet(action, sub, payload));
      })]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
    ensure();
  }
  async function query(sub, payload = [], minLength = 6, match = () => true) {
    ensure();
    let timer, listener, abort;
    const reply = new Promise((resolve, reject) => {
      listener = event => {
        if ((event.reportId !== 0x30 && (numbered || event.reportId !== 0)) || !event.data) return;
        const view = event.data;
        let b = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
        if (event.reportId === 0x30 && b[0] === 0x55 && b[1] === 0xaa) b = Uint8Array.of(0x30, ...b);
        if (b.length < 5 || b[0] !== 0x30 || b[1] !== 0x55 || b[2] !== 0xaa || b[4] !== sub) return;
        if (b[3] === 0xd4) { reject(Error('Controller rejected the factory configuration command.')); return; }
        if (b[3] === 0xd0 && b.length >= minLength && match(b)) resolve(b.slice());
      };
      timer = setTimeout(() => reject(Error('No factory configuration readback received. Check the cable and reload.')), timeoutMs);
      abort = () => reject(signal.reason);
      signal?.addEventListener('abort', abort, { once: true });
    });
    raw.addEventListener('inputreport', listener);
    try {
      const [, b] = await Promise.all([send(READ, sub, payload), reply]);
      ensure();
      return b;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      raw.removeEventListener('inputreport', listener);
    }
  }
  const write = async (sub, payload) => {
    assertWritable();
    await send(WRITE, sub, payload);
    if (settleMs) await delay(settleMs);
    ensure();
  };
  async function getProfile() {
    const b = await query(INFO, [], 17);
    check(['ZDU01', 'ZDDS4'].includes(String.fromCharCode(...b.slice(11, 16))) && [0, 1].includes(b[16]) &&
      between(b[5], 0, 3), 'Device did not return Ultimate Legend (ZDU01) or ZDDS4 factory configuration.');
    return b[5];
  }
  async function assertProfile(profile) {
    check(between(profile, 0, 3) && await getProfile() === profile, 'Controller profile slot changed. Please reload before editing.');
  }
  async function checkBridge() {
    ensure();
    if (!numbered) return false;
    const extension = await readExtension(raw);
    ensure();
    check(extension.tag === bridgeTag, 'Controller firmware changed. Please reconnect.');
    return extension.keys.some(Boolean);
  }
  async function beforeWrite() {
    assertWritable();
    check(!(await checkBridge()), 'Legacy U2 mapping detected; writes paused. Power-cycle, reconnect, and reload.');
  }
  const at = (p, id) => b => b[5] === p && b[6] === id;
  async function mapping(p, id) {
    const b = await query(MAPPING, [p, id], 10, at(p, id));
    return { type: b[7], firstKey: b[9], secondKey: b[8] };
  }
  async function turbo(p, id) {
    const b = await query(TURBO, [p, id], 9, at(p, id));
    return { mode: between(b[7], 0, 2) ? b[7] : -1, rate: b[8] };
  }
  async function macroStep(p, id, i) {
    const b = await query(MACRO, [p, id, i], 16, b => at(p, id)(b) && b[7] === i);
    check(b[13] <= 2 && b[14] <= 1 && b[15] <= 2, 'Unrecognized macro step marker. Please reload.');
    check(!b[14] || !b[8], 'Macro end marker conflicts with key data. Read stopped.');
    return { keyCode: b[8], durationMs: (b[9] << 8) | b[10], delayMs: (b[11] << 8) | b[12],
      keyType: b[13] ? 1 : 0, end: b[14] === 1 || !b[8] };
  }
  async function loop(p, id) {
    const b = await query(LOOP, [p, id], 9, at(p, id));
    check(b[7] <= 1 && b[8] <= 1, 'Unrecognized trigger or loop mode. Please reload.');
    return { triggerMode: b[7], loopMode: b[8] };
  }
  async function fullMacro(p, id) {
    const steps = [];
    for (let i = 0; i < MAX_STEPS; i++) {
      const { end, ...step } = await macroStep(p, id, i);
      if (!step.keyCode) break;
      steps.push(step);
      if (end) break;
    }
    return { steps, mode: await loop(p, id) };
  }
  function sameMacro(a, b) {
    return same(a.mode, b.mode, modeKeys) && a.steps.length === b.steps.length &&
      a.steps.every((step, i) => same(step, b.steps[i], stepKeys));
  }
  async function verifiedRead(read, equal, errorMessage) {
    for (let attempt = 0; attempt < 2; attempt++) {
      let actual;
      try { actual = await read(); }
      catch (error) { ensure(); if (attempt) throw error; }
      if (actual && equal(actual)) return actual;
      if (!attempt && settleMs) await delay(settleMs);
    }
    throw Error(errorMessage);
  }

  return Object.freeze({
    getProfile,
    async restoreDefaults(profile, onSend) {
      assertWritable();
      check(!numbered || LEGEND_RESET_TAGS.includes(bridgeTag), 'Update Ultimate Legend to Galaxy Firmware 0.3 before restoring defaults.');
      await beforeWrite();
      await assertProfile(profile);
      onSend();
      await send(WRITE, 0x04, [profile]);
      await delay(500);
      const result = await this.overview();
      check(result.profile === profile && !Object.keys(result.errors).length, 'Incomplete readback after restoring defaults.');
      return result.ordinary;
    },
    async overview() {
      const profile = await getProfile();
      const ordinary = {};
      const extended = {};
      const errors = {};
      for (const { id } of SOURCES) {
        try { ordinary[id] = await mapping(profile, id); }
        catch (error) { ensure(); errors['key' + id] = error.message; }
      }
      for (const { id } of slots) {
        try {
          const first = await macroStep(profile, id, 0);
          const second = first.keyCode && !first.end ? await macroStep(profile, id, 1) : null;
          extended[id] = { first, multi: !!second?.keyCode };
        } catch (error) { ensure(); errors['slot' + id] = error.message; }
      }
      const u2Overrides = await checkBridge().catch(() => null);
      await assertProfile(profile);
      return { profile, ordinary, extended, errors, u2Overrides };
    },
    async switchProfile(from, to) {
      assertWritable();
      await assertProfile(from);
      check(between(to, 0, 3), 'Invalid factory profile slot.');
      if (from !== to) {
        check(!numbered || canSwitchProfile(bridgeTag), 'This firmware does not support switching profile slots from the web tool. Switch on the controller, then click Reload.');
        await beforeWrite();
        await assertProfile(from);
        await write(INFO, [to]);
        await verifiedRead(async () => ({ profile: await getProfile() }), a => a.profile === to, 'Profile switch failed readback verification. Please reload.');
      }
    },
    async readMapping(p, id) {
      check(SOURCES.some(key => key.id === id), 'Invalid standard button.');
      await assertProfile(p);
      const current = await mapping(p, id);
      const currentTurbo = await turbo(p, id).catch(() => null);
      await assertProfile(p);
      return { mapping: current, turbo: currentTurbo };
    },
    async writeMapping(p, id, requested, before) {
      assertWritable();
      check(SOURCES.some(key => key.id === id), 'Invalid standard button.');
      const { mapping: desired, turbo: desiredTurbo } = requested;
      check(between(desired?.type, 1, 2) && targetAllowed(desired.type - 1, desired.firstKey) &&
        (desired.secondKey === 0 || (desired.firstKey && desired.firstKey !== desired.secondKey &&
          targetAllowed(desired.type - 1, desired.secondKey))), 'Please select valid, distinct target buttons.');
      if (numbered) check((!desiredTurbo || fullBridge) && (desired.type === 1
        ? desired.firstKey <= 24 && desired.secondKey <= 24 : keyboardBridge),
        fullBridge ? 'Current Galaxy firmware factory channel only accepts standard gamepad or keyboard targets.'
          : 'Current Galaxy firmware factory channel only accepts standard gamepad targets.');
      if (desiredTurbo) {
        check(before.turbo && between(before.turbo.mode,0,2) && between(desiredTurbo.mode, 0, 2) && between(desiredTurbo.rate, 1, 30), UNKNOWN_TURBO);
      }
      await assertProfile(p);
      const current = await mapping(p, id);
      check(same(current, before.mapping, mapKeys), 'This button was changed externally. Close and reload.');
      let currentTurbo = before.turbo;
      if (desiredTurbo) {
        currentTurbo = await turbo(p, id);
        check(currentTurbo && same(currentTurbo, before.turbo, turboKeys), 'Turbo settings changed externally. Please reload.');
      }
      await beforeWrite();
      await assertProfile(p);
      let confirmed = current;
      if (!same(current, desired, mapKeys)) {
        await write(MAPPING, [p, id, desired.type, desired.secondKey, desired.firstKey]);
        confirmed = await verifiedRead(() => mapping(p, id), b => same(b, desired, mapKeys), 'Standard mapping readback mismatch; writes stopped.');
      }
      if (desiredTurbo && !same(currentTurbo, desiredTurbo, turboKeys)) {
        await assertProfile(p);
        await write(TURBO, [p, TURBO_WRITE[desiredTurbo.mode], desiredTurbo.rate, id]);
        currentTurbo = await verifiedRead(() => turbo(p, id), b => same(b, desiredTurbo, turboKeys), 'Turbo readback mismatch. Please reload.');
      }
      await assertProfile(p);
      return { mapping: confirmed, turbo: currentTurbo };
    },
    async readMacro(p, id) {
      check(slots.some(key => key.id === id), 'Invalid extra button slot.');
      await assertProfile(p);
      const data = await fullMacro(p, id);
      await assertProfile(p);
      return data;
    },
    async writeMacro(p, id, requested, before) {
      assertWritable();
      check(slots.some(key => key.id === id), 'Invalid extra button slot.');
      check(Array.isArray(requested.steps) && requested.steps.length <= MAX_STEPS &&
        between(requested.mode?.triggerMode, 0, 1) && between(requested.mode?.loopMode, 0, 1), 'Invalid macro settings.');
      const editSteps = requested.steps.length !== before.steps.length ||
        requested.steps.some((step, i) => !same(step, before.steps[i], stepKeys));
      const desired = { steps: editSteps ? requested.steps.map(normalizedStep) : before.steps, mode: requested.mode };
      if (numbered && fullBridge && editSteps) {
        // A special output is valid only as the entire factory preset for its own slot.
        // Keyboard usages 40/41 (Enter/Escape) are independent of the pad codes.
        const preset = triangleDefault(id);
        const restore = preset && (id !== 3 || caps.restorePhoto) && sameMacro(desired, preset);
        check(restore || desired.steps.every(step =>
          step.keyType === 0 ? step.keyCode <= 24 : targetAllowed(1, step.keyCode)),
          'Custom macros accept only standard gamepad or keyboard keys. Restore Toggle Lights / NS Screenshot from the corresponding triangle button menu.');
      }
      if (numbered && !fullBridge && editSteps) check(desired.steps.length <= 1 && desired.steps.every(step =>
        (step.keyType === 0 ? step.keyCode <= 24 : keyboardBridge && step.keyType === 1) &&
        step.durationMs === 20 && step.delayMs === 40),
        'Current Galaxy firmware factory channel only accepts one gamepad step with 20 ms hold and 40 ms delay.');
      await assertProfile(p);
      const current = await fullMacro(p, id);
      check(sameMacro(current, before), 'This macro was changed externally. Close and reload.');
      await beforeWrite();
      await assertProfile(p);
      if (editSteps) {
        const end = desired.steps.length;
        const marker = async index => {
          await assertProfile(p);
          await write(MACRO, [p, 0, id, index, 0, 0, 0, 0, 0, 0, 2]);
        };
        // Match the factory edit sequence. A zero at index 0 clears this
        // slot, so only send it for an explicit clear, never for a preamble.
        if (end && (!numbered || fullBridge)) await marker(end);
        for (const [i, step] of desired.steps.entries()) {
          const { keyType, keyCode, durationMs, delayMs } = step;
          await assertProfile(p);
          // A34 replaces the slot at step 0. Each subsequent accepted write
          // increments its stored step count, so retry reads rather than writes.
          await write(MACRO, [p, keyType, id, i, keyCode, durationMs >> 8, durationMs & 255, delayMs >> 8, delayMs & 255, 0, 2]);
          await verifiedRead(() => macroStep(p, id, i), b => same(b, step, stepKeys), `Macro step ${i + 1} readback mismatch; writes stopped.`);
        }
        if (!end || !numbered || fullBridge) await marker(end);
        if (!numbered || fullBridge) await marker(end + 1);
        if (!end) await verifiedRead(() => macroStep(p, id, 0), b => same(b, EMPTY, stepKeys), 'Macro clear readback mismatch; writes stopped.');
      }
      // A34's valid 05 step arms the per-profile bit only. Both save
      // workers skip the entire macro pass unless the common flag is set.
      // A final 12 sets that flag even when trigger and loop did not change.
      // An explicit second confirmation can also finish a pending LC5 edit.
      if (editSteps || !same(current.mode, desired.mode, modeKeys) || !numbered || fullBridge) {
        await assertProfile(p);
        await write(LOOP, [p, id, desired.mode.triggerMode, desired.mode.loopMode]);
        // The bridge has no nonvolatile-write acknowledgement. Keep the UI
        // busy for a short settling interval before re-reading the whole slot.
        if (settleMs) await delay(500);
        await assertProfile(p);
      }
      const data = await verifiedRead(() => fullMacro(p, id), value => sameMacro(value, desired),
        'Full macro readback mismatch. Please reload.');
      await assertProfile(p);
      return data;
    }
  });
}
