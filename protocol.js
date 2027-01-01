import {crc16, decodeSettings, firmwareVersion, keyboardVersion, classicWebVersion, hasButtonReport, numberedReport} from './u2-codec.js?v=48';
import {transfer} from './u2-lab07.js?v=48';
import {assertWritable} from './safety.js';

// Original implementation based on the public CE40U WebHID wire format.
// References and hardware validation limits are documented in README.md.
const HEADER = [0x10, 0x55, 0xaa];
const READ = 0x50;
const WRITE = 0x51;
const SUB = { INFO: 1, MAPPING: 2, STICK: 9, TRIGGER: 10, VIBRATION: 12, STEP: 13, LIGHT: 0x10, FUNCTION: 20, RATE: 17, CALIBRATION: 0x13, CALIBRATION_3D: 0x15 };
export const STICK_CALIBRATION_AXES = Object.freeze([
  Object.freeze({ index: 0, label: 'Left Stick X' }),
  Object.freeze({ index: 1, label: 'Left Stick Y' }),
  Object.freeze({ index: 2, label: 'Right Stick X' }),
  Object.freeze({ index: 3, label: 'Right Stick Y' })
]);
export const EXTRA_KEYS = Object.freeze({ 0: 'M1', 1: 'M2', 4: 'LM', 5: 'RM', 6: 'LK', 7: 'RK' });
const MACRO = 0x05, MACRO_LOOP = 0x12, CURVE = 0x16;
// USB codes are transport-specific. The legacy generic enum uses a different map.
export const USB_RATES = Object.freeze({ 1: 250, 2: 500, 3: 1000, 4: 2000, 5: 4000, 6: 8000 });
// Companion U2 109 maps code 0 to the official factory path and 1..6 to A..F.
// Code 7 remains the safe F fallback. UI must require explicit U2 109 image confirmation.
export const U2_PROCESSING_PROFILES = Object.freeze({
  OFFICIAL: Object.freeze({ id: 'OFFICIAL', code: 0, label: 'Factory Default' }),
  A: Object.freeze({ id: 'A', code: 1, label: 'A · Firmest' }),
  B: Object.freeze({ id: 'B', code: 2, label: 'B · Firm' }),
  C: Object.freeze({ id: 'C', code: 3, label: 'C · Balanced' }),
  D: Object.freeze({ id: 'D', code: 4, label: 'D · Smooth' }),
  E: Object.freeze({ id: 'E', code: 5, label: 'E · Responsive' }),
  F: Object.freeze({ id: 'F', code: 6, label: 'F · Smoothest' })
});
const U2_PROFILE_BY_CODE = Object.freeze(Object.fromEntries(
  Object.values(U2_PROCESSING_PROFILES).map(profile => [profile.code, profile])
));
const FUNCTION_SETTINGS = Object.freeze({
  oversampling: { bit: 0x10, snapshot: 'oversamplingSnapshot',
    readFirst: 'Please read the current function toggle first and reconfirm device state.',
    conflict: 'Another app changed function toggles. Please read again.',
    mismatch: 'Function toggle readback did not match the requested setting.', label: 'Oversampling' },
  antiJitter: { bit: 0x01, snapshot: 'antiJitterSnapshot',
    readFirst: 'Please read the current anti-jitter toggle first and reconfirm device state.',
    conflict: 'Another app changed function toggles. Please re-read the anti-jitter toggle.',
    mismatch: 'Anti-jitter toggle readback did not match the requested setting.', label: 'Stick Anti-Jitter' },
  processingProfile: { snapshot: 'processingProfileSnapshot',
    readFirst: 'Please read the current stick feel first.',
    conflict: 'Another app changed function toggles. Please re-read stick feel.',
    mismatch: 'Stick feel readback did not match the requested setting.', label: 'Stick Feel' }
});
export function decodeU2ProcessingProfile(flags) {
  const code = (Number(flags) >>> 5) & 0x07;
  return U2_PROFILE_BY_CODE[code] || U2_PROCESSING_PROFILES.F;
}
export const GAMEPAD_OUTPUTS = Object.freeze({
  "0": "None / Unbound",
  "1": "Left Stick Left",
  "2": "Left Stick Right",
  "3": "Left Stick Up",
  "4": "Left Stick Down",
  "5": "Right Stick Left",
  "6": "Right Stick Right",
  "7": "Right Stick Up",
  "8": "Right Stick Down",
  "9": "LT",
  "10": "RT",
  "11": "↑",
  "12": "→",
  "13": "↓",
  "14": "←",
  "15": "A",
  "16": "B",
  "17": "X",
  "18": "Y",
  "19": "LB",
  "20": "RB",
  "21": "Back",
  "22": "Start",
  "23": "LS",
  "24": "RS"
});
export const KEYBOARD_OUTPUTS = Object.freeze({
  "41": "Esc",
  "58": "F1",
  "59": "F2",
  "60": "F3",
  "61": "F4",
  "62": "F5",
  "63": "F6",
  "64": "F7",
  "65": "F8",
  "66": "F9",
  "67": "F10",
  "68": "F11",
  "69": "F12",
  "70": "Print Screen",
  "72": "Pause",
  "42": "Backspace",
  "43": "Tab",
  "57": "Caps",
  "40": "Enter",
  "44": "Space",
  "73": "Insert",
  "76": "Delete",
  "74": "Home",
  "77": "End",
  "75": "PgUp",
  "78": "PgDn",
  "80": "←",
  "82": "↑",
  "79": "→",
  "81": "↓",
  "4": "A",
  "5": "B",
  "6": "C",
  "7": "D",
  "8": "E",
  "9": "F",
  "10": "G",
  "11": "H",
  "12": "I",
  "13": "J",
  "14": "K",
  "15": "L",
  "16": "M",
  "17": "N",
  "18": "O",
  "19": "P",
  "20": "Q",
  "21": "R",
  "22": "S",
  "23": "T",
  "24": "U",
  "25": "V",
  "26": "W",
  "27": "X",
  "28": "Y",
  "29": "Z",
  "39": "0",
  "30": "1",
  "31": "2",
  "32": "3",
  "33": "4",
  "34": "5",
  "35": "6",
  "36": "7",
  "37": "8",
  "38": "9",
  "45": "-",
  "46": "=",
  "47": "[",
  "48": "]",
  "49": "\\",
  "51": ";",
  "52": "'",
  "53": "`",
  "54": ",",
  "55": ".",
  "56": "/",
  "224": "Left Ctrl",
  "225": "Left Shift",
  "226": "Left Alt",
  "227": "Left Win",
  "228": "Right Ctrl",
  "229": "Right Shift",
  "230": "Right Alt",
  "231": "Right Win",
  "101": "Menu",
  "83": "Num Lock",
  "84": "Numpad /",
  "85": "Numpad *",
  "86": "Numpad -",
  "87": "Numpad +",
  "88": "Numpad Enter",
  "89": "Numpad 1",
  "90": "Numpad 2",
  "91": "Numpad 3",
  "92": "Numpad 4",
  "93": "Numpad 5",
  "94": "Numpad 6",
  "95": "Numpad 7",
  "96": "Numpad 8",
  "97": "Numpad 9",
  "98": "Numpad 0",
  "99": "Numpad ."
});
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const copy = value => JSON.parse(JSON.stringify(value));

export function frame(id, sub, payload = []) {
  const bytes = new Uint8Array(64);
  bytes.set([...HEADER, id, sub, ...payload]);
  return bytes;
}

// Keep the original 8-bit brightness when only the power, effect or color changes.
function homeLightBytes({ enabled, effect, brightness, color }) {
  if (typeof enabled !== 'boolean' || ![1, 2, 3, 4].includes(effect) ||
      !Number.isInteger(brightness) || brightness < 0 || brightness > 255 ||
      typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))
    throw new Error('Please check the lighting effect, brightness, and color.');
  const rgb = [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16));
  return [0, Number(enabled), effect, brightness, ...rgb];
}

function percent(value, label) {
  if (!Number.isInteger(value) || value < 0 || value > 100) {
    throw new Error(`${label} must be an integer between 0 and 100.`);
  }
  return value;
}

function sameTravel(a, b) {
  return a.inner === b.inner && a.outer === b.outer;
}

function changedTriggers(requested, previous) {
  const changed = [];
  for (const [index, side] of ['left', 'right'].entries()) {
    const zone = requested[side];
    if (sameTravel(zone, previous[side])) continue;
    const start = percent(zone.inner, 'Start deadzone');
    const full = percent(zone.outer, 'Full-scale position');
    if (start >= full) throw new Error('Start and end deadzones must total less than 100%.');
    changed.push({ index, side, zone });
  }
  return changed;
}

export function validateSettings(settings, hasVibration, keysOnly = false) {
  if (!settings || typeof settings !== 'object') throw new Error('Invalid configuration format.');
  const result = keysOnly ? {} : { stick: {}, trigger: {}, vibration: null };
  for (const kind of keysOnly ? [] : ['stick', 'trigger']) {
    for (const side of ['left', 'right']) {
      const pair = settings[kind]?.[side];
      result[kind][side] = {
        inner: percent(pair?.inner, `${kind}.${side}.inner`),
        outer: percent(pair?.outer, `${kind}.${side}.outer`)
      };
    }
  }
  if (hasVibration) {
    result.vibration = {
      left: percent(settings.vibration?.left, 'Left motor strength'),
      right: percent(settings.vibration?.right, 'Right motor strength')
    };
  }
  if (settings.performance !== undefined) {
    result.performance = null;
    if (settings.performance !== null) {
      const { usbRate, stickStep } = settings.performance;
      if (usbRate !== null && (!Number.isInteger(usbRate) || usbRate < 0 || usbRate > 255)) {
        throw new Error('Invalid USB Polling Rate parameter format.');
      }
      if (stickStep !== null && (!Number.isInteger(stickStep) || stickStep < 1 || stickStep > 255)) {
        throw new Error('Stick Step (Output Hysteresis) must be an integer from 1 to 255.');
      }
      result.performance = { usbRate, stickStep };
    }
  }
  if (settings.mappings !== undefined) {
    result.mappings = null;
    if (settings.mappings !== null) {
      if (typeof settings.mappings !== 'object' || Array.isArray(settings.mappings)) throw new Error('Invalid button mapping format.');
      result.mappings = {};
      for (const [key, value] of Object.entries(settings.mappings)) {
        if (!/^(?:[1-9]|1[0-6])$/.test(key) || !value || typeof value !== 'object') throw new Error('Unsupported button ID.');
        const mapping = {};
        for (const field of ['type', 'secondKey', 'firstKey']) {
          if (!Number.isInteger(value[field]) || value[field] < 0 || value[field] > 255) throw new Error('Invalid button mapping byte value.');
          mapping[field] = value[field];
        }
        result.mappings[key] = mapping;
      }
    }
  }
  return result;
}

export function validateStickCalibration(value, index, { forWrite = false } = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid stick calibration data format.');
  if (!Number.isInteger(index) || index < 0 || index > 3) throw new Error('Unsupported calibration axis index.');
  if (value.index !== undefined && value.index !== index) throw new Error('Calibration axis index does not match data.');
  if (typeof value.calibrated !== 'boolean') throw new Error('Invalid calibration status flag.');
  for (const field of ['min', 'mid', 'max']) {
    if (!Number.isInteger(value[field]) || value[field] < 0 || value[field] > 0xffff) {
      throw new Error(`Calibration ${field} must be an integer between 0 and 65535.`);
    }
  }
  if (forWrite && !(value.min < value.mid && value.mid < value.max)) {
    throw new Error('Calibration range must satisfy Min < Center < Max.');
  }
  return { index, calibrated: value.calibrated, min: value.min, mid: value.mid, max: value.max };
}

export function isSupportedMapping(mapping) {
  if (!mapping || ![1, 2].includes(mapping.type)) return false;
  if (![mapping.firstKey, mapping.secondKey].every(key => Number.isInteger(key) && key >= 0 && key <= 255)) return false;
  const table = mapping.type === 1 ? GAMEPAD_OUTPUTS : KEYBOARD_OUTPUTS;
  const allowed = key => key === 0 || Object.prototype.hasOwnProperty.call(table, key);
  return allowed(mapping.firstKey) && allowed(mapping.secondKey)
    && (mapping.firstKey !== 0 || mapping.secondKey === 0);
}

export function validateCurve(points, editableEnd = false) {
  if (!Array.isArray(points) || points.length !== 8) throw new Error('Curve must contain 8 control points.');
  let previousX = -1, previousY = -1;
  const result = points.map(point => {
    const x = point?.x, y = point?.y;
    if (![x, y].every(value => Number.isInteger(value) && value >= 0 && value <= 1000)) {
      throw new Error('Curve coordinates must be 0–100% in 0.1% increments.');
    }
    if (x <= previousX) throw new Error('The 8 input magnitudes must strictly increase with no duplicates.');
    if (y < previousY) throw new Error('Output magnitude cannot decrease as input increases.');
    if (x === 0 && y !== 0) throw new Error('When input is 0, output must also be 0.');
    previousX = x; previousY = y;
    return { x, y };
  });
  if (!editableEnd && (result[7].x !== 1000 || result[7].y !== 1000)) throw new Error('The final point must be 100% input and 100% output.');
  return result;
}

function version(bytes, offset) {
  return `${bytes[offset]}.${String(bytes[offset + 1] * 10 + bytes[offset + 2]).padStart(2, '0')}`;
}

export function parseInfo(bytes, device) {
  if (bytes.length < 19) throw new Error('Incomplete device info response.');
  let name = '';
  for (let i = 11; i < Math.min(19, bytes.length); i++) {
    if (bytes[i] < 0x21 || bytes[i] > 0x7e) break;
    name += String.fromCharCode(bytes[i]);
  }
  const model = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!['ce40u', 'ce40ue'].includes(model)) {
    throw new Error(`This entry only supports Classic Equation Ultra (CE40U). Device returned: ${name || 'unknown model'}.`);
  }
  const mode = bytes[5];
  if (mode > 3) throw new Error('Device returned an unrecognized profile slot.');
  const rightStart = 11 + name.length;
  return {
    name, mode, version: version(bytes, 7),
    rightVersion: rightStart + 2 < bytes.length ? version(bytes, rightStart) : 'Unknown',
    vendorId: device.vendorId, productId: device.productId,
    capabilities: { vibration: model === 'ce40u', rates: [1, 2, 3, 4, 5, 6], stickStep: device.vendorId !== 0x054c }
  };
}

export class ControllerClient {
  constructor({ onDisconnect = () => {}, onLog = () => {} } = {}) {
    this.onDisconnect = onDisconnect;
    this.onLog = onLog;
    this.device = null;
    this.shared = false;
    this.numbered = false;
    this.buttonFeature = false;
    this.info = null;
    this.snapshot = null;
    this.curveSnapshot = {};
    this.extraSnapshot = {};
    this.calibrationSnapshot = null;
    this._clearFunctionSnapshots();
    this.pending = null;
    this.tail = Promise.resolve();
    this.session = 0;
    this.connecting = false;
    this.hid = globalThis.navigator?.hid;
    this.handleReport = event => {
      if (event.target !== this.device) return;
      let b = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
      if (this.numbered) {
        if (this.buttonFeature || event.reportId !== 0x30) return;
        if (b.length === 63) b = Uint8Array.of(0x30, ...b);
        else if (b.length !== 64) return;
      }
      if (b.length < 5 || b[0] !== 0x30 || b[1] !== 0x55 || b[2] !== 0xaa) return;
      const pending = this.pending;
      if (!pending || b[4] !== pending.sub) return;
      if (b[3] === 0xd4) { pending.reject(new Error(`Controller rejected command 0x${b[4].toString(16)}.`)); return; }
      if (b[3] !== 0xd0 || b.length < pending.minLength) return;
      if (pending.mode !== undefined && b[5] !== pending.mode) return;
      if (pending.accept && !pending.accept(b)) return;
      pending.resolve(new Uint8Array(b));
    };
    this.handleDisconnect = event => {
      if (event.device === this.device) {
        this._release();
        this.onDisconnect();
      }
    };
  }

  _enqueue(task) {
    const session = this.session;
    const next = this.tail.then(() => {
      if (session !== this.session) throw new Error('Connection changed. Please read settings again.');
      return task();
    });
    this.tail = next.catch(() => {});
    return next;
  }

  _assertOpen() {
    if (!this.device?.opened) throw new Error('Controller not connected. Please connect the device first.');
  }

  _context() { return { session: this.session, device: this.device }; }

  _assertSession(context) {
    if (context.session !== this.session || context.device !== this.device) {
      throw new Error('Connection changed. Please read settings again.');
    }
    this._assertOpen();
  }

  _send(device, data) {
    return this.numbered ? device.sendReport(data[0], data.subarray(1)) : device.sendReport(0, data);
  }

  async _buttonRequest(context, data) {
    if (data[3] === WRITE) assertWritable();
    this._assertSession(context);
    const token = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
    const request = new DataView(data.buffer);
    data[0] = 11;
    request.setUint32(56, token, true);
    request.setUint16(62, crc16(data.subarray(0, 62)), true);
    try {
      await transfer(() => context.device.sendFeatureReport(11, data.subarray(1)));
    } catch {
      this._assertSession(context);
      throw new Error('Failed to send button request. Please reconnect the controller.');
    }

    const deadline = performance.now() + 900;
    while (performance.now() < deadline) {
      await delay(5);
      this._assertSession(context);
      let result;
      try {
        result = await transfer(() => context.device.receiveFeatureReport(11));
      } catch {
        this._assertSession(context);
        throw new Error('Unable to receive button data. Please reconnect the controller.');
      }
      this._assertSession(context);
      const view = numberedReport(result, 11);
      const bytes = new Uint8Array(view.buffer, view.byteOffset, 64);
      if (crc16(bytes.subarray(0, 62)) !== view.getUint16(62, true))
        throw new Error('Incomplete button data. Please read again.');
      if (view.getUint32(56, true) !== token) continue;
      const status = bytes[60];
      if (status === 1) continue;
      if (status === 2) {
        if (data[3] === WRITE) return;
        continue;
      }
      if (status === 3 && data[3] === READ) {
        // Strip the transport token before comparing or backing up a binding.
        const reply = new Uint8Array(64);
        reply.set(bytes.subarray(1, 32), 1);
        reply[0] = 0x30;
        if (data[4] === SUB.INFO) {
          reply[55] = bytes[55];
          reply[61] = bytes[61];
        }
        return reply;
      }
      const reasons = {
        4: 'Controller rejected this setting.',
        5: data[4] === SUB.INFO ? 'The controller did not return the active profile.' : 'The controller did not return button settings.',
        6: 'Failed to forward button request. Please unplug and reconnect the controller.',
        7: 'The button data transfer was interrupted. Please read again.',
        8: 'The controller returned unexpected data. Please read again.',
        9: 'No button input detected. Please unplug and reconnect the controller.'
      };
      const error = new Error(reasons[status] || 'The controller returned invalid button data.');
      error.retryRead = status === 5 || status === 7 || status === 8;
      throw error;
    }
    throw new Error('The controller did not confirm the button request. Please reconnect.');
  }

  async _read(sub, payload = [], minLength = 10, mode, context = this._context(), accept) {
    const read = async () => {
      this._assertSession(context);
      if (!this.buttonFeature) return this._readInput(sub, payload, minLength, mode, context, accept);
      const b = await this._buttonRequest(context, frame(READ, sub, payload));
      if (b[1] !== 0x55 || b[2] !== 0xaa || b[4] !== sub || b[3] !== 0xd0 ||
          (mode !== undefined && b[5] !== mode) || (accept && !accept(b)))
        throw new Error('The returned profile or button does not match. Please read again.');
      return b;
    };
    try {
      return await read();
    } catch (error) {
      if (!error.retryRead) throw error;
      await delay(15);
      return read();
    }
  }

  _readInput(sub, payload, minLength, mode, context, accept) {
    return new Promise((resolve, reject) => {
      const finish = (error, bytes) => {
        clearTimeout(timer);
        if (this.pending === pending) this.pending = null;
        if (error) reject(error); else resolve(bytes);
      };
      const pending = { sub, minLength, mode, accept,
        resolve: bytes => finish(null, bytes), reject: error => finish(error) };
      const timer = setTimeout(() => {
        const message = sub === SUB.INFO ? 'The controller did not return the active profile.' : 'The controller did not return button settings.';
        const error = new Error(this.numbered ? message + ' Please update to firmware 0.16.1 and retry.' :
          'Controller response timed out. Please close other configuration tabs and retry.');
        error.retryRead = this.numbered;
        finish(error);
      }, this.numbered ? 600 : 1500);
      this.pending = pending;
      try { this._send(context.device, frame(READ, sub, payload)).catch(pending.reject); }
      catch (error) { pending.reject(error); }
    }).then(bytes => { this._assertSession(context); return bytes; });
  }

  requestDevices() {
    if (!this.hid || globalThis.isSecureContext === false)
      throw new Error('Please open this web tool in a current version of Edge or Chrome.');
    return this.hid.requestDevice({ filters: [
      { vendorId: 0x413d, productId: 0x2104 }, { vendorId: 0x054c },
      { vendorId: 0x413d, productId: 0xce05, usagePage: 0xff40, usage: 4 }
    ] });
  }

  // The tuning session owns the shared device and its disconnect listener.
  async connect(selected, { tuningVersion, detectLegend = false } = {}) {
    const shared = tuningVersion !== undefined;
    if (this.device || this.connecting) throw new Error('Connection in progress. Please wait.');
    this.connecting = true;
    const session = this.session;
    try {
      const devices = selected ?? await this.requestDevices();
      if (session !== this.session) throw new Error('Connection request canceled. Please reconnect.');
      if (!devices.length) throw new Error('No device selected. Connect the controller via USB and switch to Xbox mode, then retry.');
      const failures = [];
      if (!shared) this.hid.addEventListener('disconnect', this.handleDisconnect);
      for (const device of devices) {
        const lab = device.collections?.find(c => c.usagePage === 0xff40 && c.usage === 4);
        const numbered = !!lab && device.vendorId === 0x413d &&
          [0xce05, 0x2104].includes(device.productId) &&
          lab.featureReports?.some(r => r.reportId === 10) &&
          (hasButtonReport(device) || (lab.inputReports?.some(r => r.reportId === 0x30) &&
            lab.outputReports?.some(r => r.reportId === 0x10)));
        if (!numbered && (shared || lab || device.productId === 0xce05 || /^CE40U Performance Lab /.test(device.productName || ''))) {
          failures.push('This controller does not support button remapping.');
          continue;
        }
        this.shared = shared;
        this.device = device;
        this.numbered = !!numbered;
        this.buttonFeature = this.numbered && hasButtonReport(device);
        try {
          if (shared && !device.opened) throw new Error('Controller disconnected.');
          if (!device.opened) await device.open();
          this._assertSession({ session, device });
          if (this.numbered) {
            const version = shared ? tuningVersion : decodeSettings(await device.receiveFeatureReport(6)).labVersion;
            this._assertSession({ session, device });
            if (version !== 16) throw new Error('Button remapping requires firmware 0.16.');
          }
          if (!this.buttonFeature) device.addEventListener('inputreport', this.handleReport);
          const bytes = await this._read(SUB.INFO, [], 19);
          // Keep the ZDU01 probe closed for installation. Only the explicit
          // factory mapping action may open it again in the Legend editor.
          // The first byte after the model can be padding or the U2 version's major byte.
          const modelTag = String.fromCharCode(...bytes.slice(11, 16));
          if (detectLegend && !shared && !numbered && bytes[5] <= 3 &&
              (modelTag === 'ZDU01' || modelTag === 'ZDDS4') && [0, 1].includes(bytes[16])) {
            this._release();
            await device.close().catch(() => {});
            return { factoryModel: modelTag, device, version: version(bytes, 7) };
          }
          this.info = parseInfo(bytes, device);
          if (this.numbered) {
            const detected = this.buttonFeature && keyboardVersion(bytes[61]);
            const keyboard = !!detected;
            this.info.rightVersion = detected || firmwareVersion(device, 16);
            const featureFlags = ['0.27', '0.28', '0.29', '0.3'].includes(detected) ? bytes[55] : 0;
            const homeLight = !!(featureFlags & 1);
            const triggerZones = !!(featureFlags & 2);
            const webVersion = classicWebVersion(featureFlags, detected);
            const webCalibration = !!webVersion;
            if (webVersion) this.info.rightVersion = webVersion;
            this.info.capabilities = { keysOnly: true, keyboard, homeLight, triggerZones, webCalibration, extraPair: ['0.26','0.27','0.28','0.29','0.3','0.4','0.41'].includes(detected), vibration: false, stickStep: false, rates: [] };
          }
          this.onLog(`Identified ${this.info.name}, active profile ${this.info.mode + 1}`);
          return copy(this.info);
        } catch (error) {
          failures.push(error instanceof DOMException ? 'Failed to send button request. Please reconnect the controller.' : error.message);
          if (session !== this.session) throw new Error('Controller disconnected.');
          device.removeEventListener('inputreport', this.handleReport);
          if (!shared && device.opened) {
            try { await device.close(); } catch (_) { /* detached */ }
            if (session !== this.session) throw new Error('Controller disconnected.');
          }
          if (this.device === device) this.device = null;
        }
      }
      this.info = null;
      this.hid.removeEventListener('disconnect', this.handleDisconnect);
      throw new Error(failures.join('\n') || 'Please select a Classic Equation Ultra (CE40U) controller.');
    } finally { this.connecting = false; }
  }

  async _checkIdentity(context = this._context()) {
    this._assertSession(context);
    const info = parseInfo(await this._read(SUB.INFO, [], 19, undefined, context), context.device);
    if (info.name !== this.info?.name || info.mode !== this.info?.mode) {
      this.snapshot = null;
      this._clearFunctionSnapshots();
      throw new Error('Controller model or profile slot changed. Please disconnect and reconnect.');
    }
  }

  factoryDefaults(profile, onSend) {
    return this._enqueue(async () => {
      if (profile !== undefined) assertWritable();
      const context = this._context();
      const info = await this._read(SUB.INFO, [], 19, undefined, context);
      const current = parseInfo(info, context.device);
      if (current.name !== this.info?.name || current.mode !== this.info.mode ||
          (profile !== undefined && current.mode !== profile))
        throw Error('Controller or profile slot changed. Reconnect before restoring defaults.');
      if (this.numbered && !(this.buttonFeature && info[61] === 29 &&
          info[52] === 82 && info[53] === 83 && info[54] === 1))
        throw Error('Restoring defaults on Classic CE40U requires RS1 firmware.');
      if (profile === undefined) return current.mode;
      const request = frame(WRITE, 4, [profile]);
      this._assertSession(context);
      onSend();
      if (this.buttonFeature) await this._buttonRequest(context, request);
      else await this._send(context.device, request);
      await delay(500);
      await this._checkIdentity(context);
      const mappings = await this._readMappings(context);
      await this._checkIdentity(context);
      return mappings;
    });
  }

  async _readMappings(context) {
    const mode = this.info.mode;
    const mappings = {};
    let mappingFailures = 0;
    for (let key = 1; key <= 16; key++) {
      try {
        const b = await this._read(SUB.MAPPING, [mode, key], 10, mode, context, reply => reply[6] === key);
        mappings[key] = { type: b[7], secondKey: b[8], firstKey: b[9] };
        mappingFailures = 0;
      } catch (error) {
        this._assertSession(context);
        if (this.numbered) throw error;
        this.onLog(`Button ${key} not read: ${error.message}`);
        // An older firmware may not support this command at all. Avoid 16 timeouts.
        if (++mappingFailures >= 2) break;
      }
    }
    return mappings;
  }

  async _readSettings(context = this._context()) {
    await this._checkIdentity(context);
    const mode = this.info.mode;
    if (this.numbered) {
      const mappings = await this._readMappings(context);
      await this._checkIdentity(context);
      this.snapshot = { visible: { mappings: Object.keys(mappings).length ? mappings : null } };
      return copy(this.snapshot.visible);
    }
    const stick = await this._read(SUB.STICK, [mode], 10, mode, context);
    const trigger = await this._readTriggerZones(context);
    const motor = this.info.capabilities.vibration
      ? await this._read(SUB.VIBRATION, [mode], 11, mode, context) : null;
    // Older firmware may not answer these additions. Keep existing features usable,
    // but never invent a default or enable writing an unread setting.
    const optionalRead = async (sub, minLength) => {
      try { return await this._read(sub, [mode], minLength, mode, context); }
      catch (error) {
        this._assertSession(context);
        this.onLog(`Extended parameter 0x${sub.toString(16)} not read: ${error.message}`);
        return null;
      }
    };
    const rates = await optionalRead(SUB.RATE, 9);
    const stepReply = this.info.capabilities.stickStep ? await optionalRead(SUB.STEP, 7) : null;
    const step = stepReply && stepReply[6] >= 1 ? stepReply[6] : null;
    const performance = rates || step !== null ? { usbRate: rates ? rates[6] : null, stickStep: step } : null;
    const mappings = await this._readMappings(context);
    await this._checkIdentity(context);
    const visible = validateSettings({
      stick: { left: { inner: stick[6], outer: stick[8] }, right: { inner: stick[7], outer: stick[9] } },
      trigger: trigger.zones,
      vibration: motor ? { left: motor[6], right: motor[7] } : null,
      performance,
      mappings: Object.keys(mappings).length ? mappings : null
    }, this.info.capabilities.vibration);
    this.snapshot = {
      visible,
      short: trigger.short,
      motorExtra: motor ? [motor[8], motor[9], motor[10]] : null,
      rateExtra: rates ? [rates[7], rates[8]] : null
    };
    return copy(visible);
  }

  readSettings() {
    return this._enqueue(async () => {
      this.snapshot = null;
      return this._readSettings();
    });
  }

  async _write(sub, payload, context) {
    assertWritable();
    this._assertSession(context);
    // Firmware persists each setting immediately; there is no extra save command.
    const light = sub === SUB.LIGHT && this.info?.capabilities.homeLight;
    const trigger = sub === SUB.TRIGGER && this.info?.capabilities.triggerZones;
    if (this.numbered && !light && !trigger && ![SUB.MAPPING, MACRO, MACRO_LOOP].includes(sub))
      throw new Error('Adjust stick settings under Stick Feel.');
    const data = frame(WRITE, sub, payload);
    if (this.buttonFeature) await this._buttonRequest(context, data);
    else await this._send(context.device, data);
    await delay(150);
    this._assertSession(context);
  }

  setStickCalibration(action) {
    return this._enqueue(async () => {
      assertWritable();
      const context = this._context();
      this._assertSession(context);
      if (!this.buttonFeature || !this.info?.capabilities.webCalibration)
        throw new Error('Please update controller firmware first.');
      if (!['start', 'finish', 'cancel'].includes(action)) throw new Error('Invalid calibration action.');
      if (action === 'start') await this._checkIdentity(context);
      // A18 expects the active controller profile and the stick selector.
      // U2 handles cancel locally and forwards a normal stop to A18.
      const code = { start: 1, finish: 0, cancel: 2 }[action];
      await this._buttonRequest(context, frame(WRITE, SUB.CALIBRATION, [this.info.mode, 0, code]));
    });
  }

  async _readTriggerZones(context) {
    const mode = this.info.mode;
    const b = await this._read(SUB.TRIGGER, [mode], 12, mode, context);
    // Keep the original draft format. "outer" is the full-scale position
    // (100 minus the end deadzone shown in Studio), in RT, LT wire order.
    return {
      zones: { left: { inner: b[6], outer: b[9] }, right: { inner: b[7], outer: b[8] } },
      short: [b[10], b[11]]
    };
  }

  _writeTriggerZone(index, zone, short, context) {
    return this._write(SUB.TRIGGER, [this.info.mode, index, zone.inner, zone.outer, short], context);
  }

  async triggerZones(settings) {
    if (settings !== undefined && (!settings?.left || !settings?.right))
      throw new Error('Please check the left and right trigger settings.');
    const requested = settings && copy(settings);
    const sides = ['left', 'right'];
    return this._enqueue(async () => {
      if (requested) assertWritable();
      this._assertOpen();
      if (!this.info.capabilities.triggerZones)
        throw new Error('Please install Galaxy Firmware with trigger deadzone support first.');
      const context = this._context();
      const previous = this.triggerSnapshot;
      this.triggerSnapshot = null;
      await this._checkIdentity(context);
      let current = await this._readTriggerZones(context);
      if (sides.some((side, i) => current.zones[side].inner > 100 ||
          current.zones[side].outer > 100 || current.short[i] > 1))
        throw new Error('Invalid trigger data. Please read again.');
      await this._checkIdentity(context);
      if (requested) {
        if (!previous || sides.some(side => !sameTravel(previous[side], current.zones[side])))
          throw new Error('Trigger settings changed. Please read again.');
        for (const { index, side, zone } of changedTriggers(requested, previous)) {
          const expected = { ...current.zones, [side]: zone };
          await this._writeTriggerZone(index, zone, current.short[index], context);
          const actual = await this._readTriggerZones(context);
          if (sides.some((key, n) => !sameTravel(actual.zones[key], expected[key]) || actual.short[n] !== current.short[n]))
            throw new Error('Trigger settings did not match readback from the controller. Please read again.');
          await this._checkIdentity(context);
          current = actual;
        }
      }
      this.triggerSnapshot = current.zones;
      return copy(current.zones);
    });
  }

  async _readHomeLight(context) {
    const mode = this.info.mode;
    const b = await this._read(SUB.LIGHT, [mode, 0], 13, mode, context, reply => reply[6] === 0);
    if (b[7] > 1 || b[8] > 4) throw new Error('Unrecognized lighting settings. Please read again.');
    return {
      enabled: b[7] === 1 && b[8] !== 0,
      effect: b[8] || 1,
      brightness: b[9],
      color: '#' + Array.from(b.slice(10, 13), n => n.toString(16).padStart(2, '0')).join('')
    };
  }

  async homeLight(settings) {
    const requested = settings === undefined ? null : homeLightBytes(settings);
    return this._enqueue(async () => {
      if (requested) assertWritable();
      this._assertOpen();
      if (this.numbered && !this.info.capabilities.homeLight)
        throw new Error('Please install Galaxy Firmware with lighting support first.');
      const context = this._context();
      const previous = this.lightSnapshot;
      this.lightSnapshot = null;
      await this._checkIdentity(context);
      let current = await this._readHomeLight(context);
      if (requested) {
        const bytes = homeLightBytes(current);
        if (!previous || bytes.some((value, index) => value !== previous[index]))
          throw new Error('Lighting settings changed. Please read again.');
        if (bytes.some((value, index) => value !== requested[index])) {
          await this._write(SUB.LIGHT, [this.info.mode, ...requested], context);
          current = await this._readHomeLight(context);
          if (homeLightBytes(current).some((value, index) => value !== requested[index]))
            throw new Error('Controller lighting readback did not match your selection. Please read again.');
        }
      }
      await this._checkIdentity(context);
      this.lightSnapshot = homeLightBytes(current);
      return current;
    });
  }

  writeSettings(settings) {
    const requested = copy(settings);
    return this._enqueue(async () => {
      assertWritable();
      this._assertOpen();
      const context = this._context();
      if (!this.snapshot) throw new Error('Read the complete controller settings before applying changes.');
      if (this.numbered && Object.keys(requested).some(key => key !== 'mappings'))
        throw new Error('This connection only accepts button mappings.');
      if (!this.numbered && requested.performance === undefined) requested.performance = copy(this.snapshot.visible.performance);
      if (requested.mappings === undefined) requested.mappings = copy(this.snapshot.visible.mappings);
      const desired = validateSettings(requested, this.info.capabilities.vibration, this.numbered);
      const baseline = copy(this.snapshot);
      const triggerWrites = this.numbered ? [] : changedTriggers(desired.trigger, baseline.visible.trigger);
      await this._checkIdentity(context);
      try {
        // Read immediately before writing: preserve hidden short-travel and motor fields.
        await this._readSettings(context);
        if (JSON.stringify(baseline.visible) !== JSON.stringify(this.snapshot.visible)) {
          throw new Error('Device settings were modified by another program. Please read again before adjusting.');
        }
        const current = this.snapshot;
        const m = this.info.mode;
        const performance = desired.performance;
        const previousPerformance = current.visible.performance;
        const mappingWrites = [];
        if (JSON.stringify(desired.mappings) !== JSON.stringify(current.visible.mappings)) {
          if (!desired.mappings || !current.visible.mappings ||
              Object.keys(desired.mappings).join(',') !== Object.keys(current.visible.mappings).join(',')) {
            throw new Error('Only buttons that were read successfully can be modified. Please re-read mappings.');
          }
          for (const [key, mapping] of Object.entries(desired.mappings)) {
            if (JSON.stringify(mapping) === JSON.stringify(current.visible.mappings[key])) continue;
            if (this.numbered && mapping.type === 2 && !this.info.capabilities.keyboard)
              throw new Error('Current firmware supports gamepad outputs only. Please update to 0.20.');
            if (this.numbered && mapping.type === 2 && !mapping.firstKey)
              throw new Error('Please choose a keyboard key.');
            if (!isSupportedMapping(mapping)) {
              throw new Error('Only verified gamepad or keyboard single-key/chord mappings are supported in this version. Existing macros or unknown mappings can be kept.');
            }
            mappingWrites.push([m, Number(key), mapping.type, mapping.secondKey, mapping.firstKey]);
          }
        }
        if (JSON.stringify(performance) !== JSON.stringify(previousPerformance)) {
          if (!performance || !previousPerformance) throw new Error('Performance settings were not read completely. Please read again.');
          if (performance.usbRate !== previousPerformance.usbRate &&
              (previousPerformance.usbRate === null || !USB_RATES[performance.usbRate])) {
            throw new Error('Cannot write an unread or unknown USB Polling Rate.');
          }
          if (performance.stickStep !== previousPerformance.stickStep &&
              (previousPerformance.stickStep === null || performance.stickStep === null || !this.info.capabilities.stickStep)) {
            throw new Error('Stick Step (Output Hysteresis) is not adjustable in this mode. Switch to Xbox mode and reconnect.');
          }
        }
        if (JSON.stringify(desired.stick) !== JSON.stringify(current.visible.stick)) {
          await this._write(SUB.STICK, [m, desired.stick.left.inner, desired.stick.right.inner,
            desired.stick.left.outer, desired.stick.right.outer], context);
        }
        for (const { index, zone } of triggerWrites) {
          await this._writeTriggerZone(index, zone, current.short[index], context);
        }
        if (desired.vibration && JSON.stringify(desired.vibration) !== JSON.stringify(current.visible.vibration)) {
          await this._write(SUB.VIBRATION, [m, desired.vibration.left, desired.vibration.right, ...current.motorExtra], context);
        }
        for (const payload of mappingWrites) {
          await this._write(SUB.MAPPING, payload, context);
          const key = payload[1];
          const b = await this._read(SUB.MAPPING, [m, key], 10, m, context, reply => reply[6] === key);
          if (b[7] !== payload[2] || b[8] !== payload[3] || b[9] !== payload[4]) {
            throw new Error(`Readback mismatch for button ${key}. Remaining writes stopped.`);
          }
        }
        if (performance && previousPerformance && performance.stickStep !== previousPerformance.stickStep) {
          await this._write(SUB.STEP, [m, performance.stickStep], context);
        }
        if (performance && previousPerformance && performance.usbRate !== previousPerformance.usbRate) {
          // Apply last: firmware may re-enumerate USB. Never continue writing after it.
          await this._write(SUB.RATE, [m, performance.usbRate, ...current.rateExtra], context);
          await delay(350);
          this._assertSession(context);
        }
        const actual = await this._readSettings(context);
        if (JSON.stringify(actual) !== JSON.stringify(desired)) throw new Error('Readback did not match draft.');
        this.onLog('Changes written and verified by readback.');
        return actual;
      } catch (error) {
        if (context.session === this.session) this.snapshot = null;
        throw new Error(`${error.message} Some settings may have been written. Click "Read Again" to verify.`);
      }
    });
  }

  _clearFunctionSnapshots() {
    for (const setting of Object.values(FUNCTION_SETTINGS)) this[setting.snapshot] = null;
  }

  _functionValue(kind, flags) {
    if (kind === 'processingProfile') {
      const profile = decodeU2ProcessingProfile(flags);
      return { flags, profile: profile.id, code: profile.code };
    }
    return { flags, enabled: !!(flags & FUNCTION_SETTINGS[kind].bit) };
  }

  _syncFunctionSnapshots(kind, flags) {
    // A shared flags byte does not establish a firmware capability. Only keep
    // settings already read by their own API in sync; do not authorize another.
    for (const [name, setting] of Object.entries(FUNCTION_SETTINGS)) {
      if (name === kind || this[setting.snapshot]) {
        this[setting.snapshot] = copy(this._functionValue(name, flags));
      }
    }
    return this._functionValue(kind, flags);
  }

  _readFunctionSetting(kind) {
    return this._enqueue(async () => {
      const context = this._context();
      try {
        await this._checkIdentity(context);
        if (this.device.vendorId === 0x054c) throw new Error(`${FUNCTION_SETTINGS[kind].label} is not supported in DS4 mode.`);
        const mode = this.info.mode;
        const b = await this._read(SUB.FUNCTION, [mode], 7, mode, context);
        await this._checkIdentity(context);
        return this._syncFunctionSnapshots(kind, b[6]);
      } catch (error) {
        if (context.session === this.session) this._clearFunctionSnapshots();
        throw error;
      }
    });
  }

  _writeFunctionSetting(kind, value, expectedFlags) {
    return this._enqueue(async () => {
      assertWritable();
      const context = this._context();
      const setting = FUNCTION_SETTINGS[kind];
      try {
        const profile = kind === 'processingProfile' ? U2_PROCESSING_PROFILES[value] : null;
        if (kind === 'processingProfile' && !profile) throw new Error('Unknown stick feel profile.');
        if (kind !== 'processingProfile' && typeof value !== 'boolean') throw new Error('Function toggle must be enabled or disabled.');
        await this._checkIdentity(context);
        if (this.device.vendorId === 0x054c) throw new Error(`${setting.label} cannot be modified in DS4 mode.`);
        if (!this[setting.snapshot] || !Number.isInteger(expectedFlags) || expectedFlags < 0 || expectedFlags > 255
          || this[setting.snapshot].flags !== expectedFlags) throw new Error(setting.readFirst);
        const mode = this.info.mode;
        const current = await this._read(SUB.FUNCTION, [mode], 7, mode, context);
        if (current[6] !== expectedFlags) throw new Error(setting.conflict);
        // Preserve every unrelated bit, including official anti-jitter bit 0,
        // oversampling bit 4 and the companion firmware's A-F bits 5..7.
        const nextFlags = profile ? (expectedFlags & 0x1f) | (profile.code << 5)
          : value ? expectedFlags | setting.bit : expectedFlags & ~setting.bit;
        if (nextFlags !== expectedFlags) await this._write(SUB.FUNCTION, [mode, nextFlags], context);
        const actual = await this._read(SUB.FUNCTION, [mode], 7, mode, context);
        await this._checkIdentity(context);
        if (actual[6] !== nextFlags) throw new Error(setting.mismatch);
        return this._syncFunctionSnapshots(kind, actual[6]);
      } catch (error) {
        if (context.session === this.session) this._clearFunctionSnapshots();
        throw error;
      }
    });
  }

  readOversampling() { return this._readFunctionSetting('oversampling'); }
  writeOversampling(enabled, expectedFlags) { return this._writeFunctionSetting('oversampling', enabled, expectedFlags); }
  // Firmware support is confirmed separately by the user in the UI. A flags
  // value or U1/U2 version alone never enables this control automatically.
  readAntiJitter() { return this._readFunctionSetting('antiJitter'); }
  writeAntiJitter(enabled, expectedFlags) { return this._writeFunctionSetting('antiJitter', enabled, expectedFlags); }
  readProcessingProfile() { return this._readFunctionSetting('processingProfile'); }
  writeProcessingProfile(profileId, expectedFlags) { return this._writeFunctionSetting('processingProfile', profileId, expectedFlags); }

  async _readStickCalibrationAxis(index, context) {
    const reply = await this._read(SUB.CALIBRATION_3D, [0x00, index], 14, 0, context, packet => packet[6] === index);
    if (reply[7] !== 0x00 && reply[7] !== 0x01) throw new Error(`Invalid calibration status flag for axis ${index}.`);
    const value = {
      index: reply[6],
      calibrated: reply[7] === 0x01,
      min: reply[8] | (reply[9] << 8),
      mid: reply[10] | (reply[11] << 8),
      max: reply[12] | (reply[13] << 8)
    };
    return validateStickCalibration(value, index);
  }

  readStickCalibration() {
    return this._enqueue(async () => {
      const context = this._context();
      await this._checkIdentity(context);
      const values = [];
      try {
        for (const axis of STICK_CALIBRATION_AXES) values.push(await this._readStickCalibrationAxis(axis.index, context));
        await this._checkIdentity(context);
        this.calibrationSnapshot = copy(values);
        return copy(values);
      } catch (error) {
        this.calibrationSnapshot = null;
        throw error;
      }
    });
  }

  writeStickCalibration(index, requested) {
    const desired = validateStickCalibration(requested, index, { forWrite: true });
    return this._enqueue(async () => {
      assertWritable();
      const context = this._context();
      await this._checkIdentity(context);
      if (!this.calibrationSnapshot || !this.calibrationSnapshot[index]) {
        throw new Error('Please read all 4 stick calibration axes first.');
      }
      const baseline = copy(this.calibrationSnapshot[index]);
      const current = await this._readStickCalibrationAxis(index, context);
      if (JSON.stringify(current) !== JSON.stringify(baseline)) {
        this.calibrationSnapshot = null;
        throw new Error('Controller calibration values were modified by another program. Please read again.');
      }
      const flag = desired.calibrated ? 0x01 : 0x00;
      try {
        await this._write(SUB.CALIBRATION_3D, [
          0x00, index, flag,
          desired.min & 0xff, (desired.min >> 8) & 0xff,
          desired.mid & 0xff, (desired.mid >> 8) & 0xff,
          desired.max & 0xff, (desired.max >> 8) & 0xff
        ], context);
        const actual = await this._readStickCalibrationAxis(index, context);
        await this._checkIdentity(context);
        if (JSON.stringify(actual) !== JSON.stringify(desired)) throw new Error(`Calibration readback mismatch for axis ${index}.`);
        this.calibrationSnapshot[index] = copy(actual);
        return copy(actual);
      } catch (error) {
        this.calibrationSnapshot = null;
        throw new Error(`${error.message} Calibration may have been written. Please read again to confirm.`);
      }
    });
  }

  _curveSide(side) {
    if (!['left', 'right'].includes(side)) throw new Error('Please choose left or right stick.');
    return side === 'left' ? [0, 1] : [2, 3];
  }

  async _readCurve(side, context) {
    const points = [];
    for (const index of this._curveSide(side)) {
      const b = await this._read(CURVE, [this.info.mode, index], 23, this.info.mode, context, reply => reply[6] === index);
      for (let i = 0; i < 4; i++) {
        const p = 7 + 4 * i;
        points.push({ x: b[p] | (b[p + 1] << 8), y: b[p + 2] | (b[p + 3] << 8) });
      }
    }
    return points; // Read raw coordinates faithfully, even if they fail authoring rules.
  }

  readCurves() {
    return this._enqueue(async () => {
      const context = this._context();
      await this._checkIdentity(context);
      this.curveSnapshot = {};
      const result = { left: null, right: null };
      for (const side of ['left', 'right']) {
        try {
          result[side] = await this._readCurve(side, context);
          this.curveSnapshot[side] = copy(result[side]);
        } catch (error) {
          this._assertSession(context);
          this.onLog(`Failed to read ${side} curve: ${error.message}`);
        }
      }
      await this._checkIdentity(context);
      return result;
    });
  }

  writeCurve(side, points, expectedPoints) {
    const requested = copy(points), expected = copy(expectedPoints);
    return this._enqueue(async () => {
      assertWritable();
      const context = this._context();
      const indices = this._curveSide(side), valid = validateCurve(requested);
      if (!this.curveSnapshot[side] || JSON.stringify(this.curveSnapshot[side]) !== JSON.stringify(expected)) {
        throw new Error('Read the complete curve for this side before writing.');
      }
      await this._checkIdentity(context);
      const fresh = await this._readCurve(side, context);
      if (JSON.stringify(fresh) !== JSON.stringify(expected)) {
        delete this.curveSnapshot[side];
        throw new Error('Device curve changed. Please read again before editing.');
      }
      if (JSON.stringify(valid) === JSON.stringify(fresh)) return copy(fresh);
      try {
        for (let half = 0; half < 2; half++) {
          const payload = [this.info.mode, indices[half]];
          for (const point of valid.slice(half * 4, half * 4 + 4)) {
            payload.push(point.x & 255, point.x >> 8, point.y & 255, point.y >> 8);
          }
          await this._write(CURVE, payload, context);
        }
        const actual = await this._readCurve(side, context);
        await this._checkIdentity(context);
        if (JSON.stringify(actual) !== JSON.stringify(valid)) throw new Error('Full curve readback mismatch.');
        this.curveSnapshot[side] = copy(actual);
        return actual;
      } catch (error) {
        if (context.session === this.session) delete this.curveSnapshot[side];
        throw new Error(`${error.message} Only half the curve may have been written. Please read again before making further edits.`);
      }
    });
  }

  _extraKey(id) {
    if (!Number.isInteger(id) || !Object.prototype.hasOwnProperty.call(EXTRA_KEYS, id)) throw new Error('Unsupported extra button ID for this model.');
    return id;
  }

  async _readMacroStep(id, seq, context) {
    const mode = this.info.mode;
    // Echo positions are an expected layout. Fail closed rather than accepting a
    // different key/step; real hardware must confirm this layout before writes.
    const b = await this._read(MACRO, [mode, id, seq], 16, mode, context, reply => reply[6] === id && reply[7] === seq);
    return {
      seq, keyCode: b[8], durationMs: (b[9] << 8) | b[10], delayMs: (b[11] << 8) | b[12],
      keyType: b[13], endFlag: b[14], dataFlag: b[15], raw: Array.from(b)
    };
  }

  async _readMacroLoop(id, context) {
    const b = await this._read(MACRO_LOOP, [this.info.mode, id], 9, this.info.mode, context, reply => reply[6] === id);
    return { triggerMode: b[7], loopMode: b[8], raw: Array.from(b) };
  }

  async _readExtra(id, context) {
    const steps = [];
    let loop = null, complete = false, error = '';
    try {
      // Official editor supports 20 nonterminal steps, plus its terminal record.
      for (let seq = 0; seq <= 20; seq++) {
        const step = await this._readMacroStep(id, seq, context);
        steps.push(step);
        if (step.keyCode === 0 || step.endFlag === 1) { complete = true; break; }
      }
      if (!complete) error = 'Exceeds the 20 steps supported by this version; terminator record not found.';
      loop = await this._readMacroLoop(id, context);
    } catch (cause) {
      this._assertSession(context);
      complete = false; error = cause.message;
    }
    complete = complete && !!loop;
    const active = steps.filter(step => step.keyCode !== 0 && step.endFlag !== 1);
    const first = active[0];
    const pair = this.info.capabilities.extraPair && complete && steps.length === 3 &&
      active.length === 2 && active[0].delayMs === 0 && active[1].delayMs === 40 &&
      first.keyCode !== active[1].keyCode && active.every(step => step.durationMs === 20 &&
        step.keyType === first.keyType && [0, 1].includes(step.keyType));
    const binding = pair ? { type: first.keyType + 1, keyCode: first.keyCode, secondKey: active[1].keyCode }
      : complete && active.length === 0
      ? { type: 1, keyCode: 0 }
      : complete && active.length === 1 && [0, 1].includes(first.keyType) && first.durationMs === 20 && first.delayMs === 40
        ? { type: first.keyType === 0 ? 1 : 2, keyCode: first.keyCode } : null;
    return {
      binding,
      backup: { model: this.info.name, profile: this.info.mode, trigger: id, steps, loop },
      complete, ...(error ? { error } : {})
    };
  }

  readExtras() {
    return this._enqueue(async () => {
      const context = this._context();
      await this._checkIdentity(context);
      this.extraSnapshot = {};
      const result = {};
      for (const key of Object.keys(EXTRA_KEYS)) {
        const id = Number(key);
        result[id] = await this._readExtra(id, context);
        if (result[id].complete) this.extraSnapshot[id] = copy(result[id].backup);
      }
      await this._checkIdentity(context);
      return result;
    });
  }

  async _writeMacroStep(id, seq, step, context) {
    const payload = [this.info.mode, step.keyType, id, seq, step.keyCode,
      step.durationMs >> 8, step.durationMs & 255, step.delayMs >> 8, step.delayMs & 255, 0, 2];
    let reason = '';
    const attempts = this.buttonFeature ? 1 : 3;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        await this._write(MACRO, payload, context);
        const actual = await this._readMacroStep(id, seq, context);
        if (['keyCode', 'durationMs', 'delayMs', 'keyType'].every(field => actual[field] === step[field])) return;
        reason = 'readback field mismatch';
      } catch (error) {
        this._assertSession(context);
        reason = error.message;
      }
      this.onLog(`${EXTRA_KEYS[id]} step ${seq} verification failed (${attempt}/${attempts})`);
    }
    throw new Error(`Failed to write ${EXTRA_KEYS[id]} step ${seq}: ${reason}.`);
  }

  writeExtraBinding(id, binding, expectedBackup) {
    const requested = copy(binding), expected = copy(expectedBackup);
    return this._enqueue(async () => {
      assertWritable();
      id = this._extraKey(id);
      const context = this._context();
      if (this.numbered && requested.type === 2 && !this.info.capabilities.keyboard)
        throw new Error('Current firmware supports gamepad outputs only. Please update to 0.20.');
      if (this.numbered && requested.type === 2 && !requested.keyCode)
        throw new Error('Please choose a keyboard key.');
      const secondKey = requested.secondKey ?? 0;
      if (secondKey && !this.info.capabilities.extraPair) throw new Error('Back paddle chords require Galaxy Firmware 0.26.');
      if (secondKey && secondKey === requested.keyCode) throw new Error('Please select two different buttons.');
      if (!isSupportedMapping({ type: requested.type, firstKey: requested.keyCode, secondKey })) {
        throw new Error('Please select a supported gamepad button or keyboard key.');
      }
      if (!this.extraSnapshot[id] || JSON.stringify(this.extraSnapshot[id]) !== JSON.stringify(expected)) {
        throw new Error('Please re-read this button before editing.');
      }
      const triggerMode = requested.triggerMode ?? expected.loop?.triggerMode;
      const loopMode = requested.loopMode ?? expected.loop?.loopMode;
      if (![0, 1].includes(triggerMode) || ![0, 1].includes(loopMode)) throw new Error('Unrecognized trigger or loop mode. Please read again.');
      await this._checkIdentity(context);
      const current = await this._readExtra(id, context);
      if (!current.complete || JSON.stringify(current.backup) !== JSON.stringify(expected)) {
        delete this.extraSnapshot[id];
        throw new Error('Original binding changed or read was incomplete. Please read again.');
      }
      const empty = { keyCode: 0, durationMs: 0, delayMs: 0, keyType: 0 };
      const output = requested.keyCode === 0 ? empty : {
        keyCode: requested.keyCode, durationMs: 20, delayMs: secondKey ? 0 : 40, keyType: requested.type === 1 ? 0 : 1
      };
      try {
        // A18 replaces the entire sequence on step zero. Clearing step one
        // first would leave an old multi-step binding in place on that path.
        if (this.numbered) {
          const sameKey = current.binding?.type === requested.type && current.binding.keyCode === requested.keyCode &&
            (current.binding.secondKey ?? 0) === secondKey;
          if (!sameKey) {
            await this._writeMacroStep(id, 0, output, context);
            if (secondKey) await this._writeMacroStep(id, 1, {...output, keyCode: secondKey, delayMs: 40}, context);
          }
        } else {
          await this._writeMacroStep(id, 1, empty, context);
          await this._writeMacroStep(id, 0, output, context);
          await this._writeMacroStep(id, 1, empty, context);
          await this._writeMacroStep(id, 2, empty, context);
        }
        await this._write(MACRO_LOOP, [this.info.mode, id, triggerMode, loopMode], context);
        const result = await this._readExtra(id, context);
        await this._checkIdentity(context);
        const first = result.backup.steps[0];
        if (!result.complete || !first ||
            !['keyCode', 'durationMs', 'delayMs', 'keyType'].every(field => first[field] === output[field]) ||
            result.backup.loop.triggerMode !== triggerMode || result.backup.loop.loopMode !== loopMode ||
            (result.binding?.secondKey ?? 0) !== secondKey ||
            (output.keyCode !== 0 && (first.endFlag === 1 || result.backup.steps.length !== (secondKey ? 3 : 2)))) {
          throw new Error('Readback mismatch for button binding or loop settings.');
        }
        this.extraSnapshot[id] = copy(result.backup);
        return result;
      } catch (error) {
        if (context.session === this.session) delete this.extraSnapshot[id];
        throw new Error(`${error.message} This button may be only partially saved. Please read again to verify.`);
      }
    });
  }

  _release() {
    this.session++;
    this.lightSnapshot = null;
    this.triggerSnapshot = null;
    this.pending?.reject(new Error('Controller disconnected.'));
    this.pending = null;
    this.device?.removeEventListener('inputreport', this.handleReport);
    this.hid?.removeEventListener('disconnect', this.handleDisconnect);
    this.device = null;
    this.shared = false;
    this.numbered = false;
    this.buttonFeature = false;
    this.info = null;
    this.snapshot = null;
    this.curveSnapshot = {};
    this.extraSnapshot = {};
    this.calibrationSnapshot = null;
    this._clearFunctionSnapshots();
  }

  async disconnect() {
    const device = this.shared ? null : this.device;
    const numbered = this.numbered;
    this._release();
    if (device?.opened) {
      if (!numbered) try { await device.sendReport(0, frame(0x05, 0x01)); } catch (_) { /* best effort */ }
      try { await device.close(); } catch (_) { /* detached */ }
    }
  }
}
