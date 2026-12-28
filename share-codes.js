// Compact, future-proof, version-gated profile Share Code codec (GS1- tagged binary).
// Zero DOM, zero HID side effects, physically cannot carry calibration fields.

import { RATES, USB_RATES, BANDS, POLAR_FIELDS, crc16, ratesFor } from './u2-codec.js?v=17';
import { validateCurve } from './protocol.js?v=17';
import { linear, bezierPoints, isBezier, validateBezier } from './u2-curves.js?v=17';
import { SOURCES, SLOTS, PAD_KEYS, KEY_KEYS, LIMIT_STEPS } from './legend-native-protocol.js';
import { DEFAULT_TRIGGER_DEADZONE } from './legend-trigger-settings.js';

export const SHARE_SCHEMA = 1;
export const SHARE_PREFIX = `GS${SHARE_SCHEMA}-`;

export const SUPPORTED_MAX_FW = Object.freeze({
  CE40U: '0.4',
  ZDU01: '0.4'
});
export const SUPPORTED_MAX_PROFILE_FORMAT = 27;

export const MODEL_LABELS = Object.freeze({
  CE40U: 'CE40U',
  ZDU01: 'Ultimate Legend'
});

const MODEL_IDS = { CE40U: 0, ZDU01: 1 };
const MODEL_BY_ID = ['CE40U', 'ZDU01'];
const GRADE_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const ALL_RATES = ratesFor(16, true); // [1,2,4,8,16,32,64,128]
const FLIP_FIELDS = ['leftFlipX', 'leftFlipY', 'rightFlipX', 'rightFlipY'];
const DEFAULT_LEGEND_SLOTS = { 0: 9, 1: 10, 2: 40, 3: 41, 4: 23, 5: 24, 6: 19, 7: 20 };

const TAG_STICK_FEEL = 0x01;
const TAG_LEFT_STICK = 0x02;
const TAG_RIGHT_STICK = 0x03;
const TAG_TRIGGERS = 0x04;
const TAG_NAME = 0x05;
const TAG_TURBO = 0x06;
const TAG_MAPPINGS_LEGEND = 0x07;
const TAG_MAPPINGS_CLASSIC = 0x08;
const TAG_LEFT_STICK_BASE = 0x09;
const TAG_RIGHT_STICK_BASE = 0x0a;
const TAG_CURVES = 0x0b;

const NAME_ENCODER = new TextEncoder();
const NAME_DECODER = new TextDecoder('utf-8', { fatal: true });

const isPlain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const isOneDecimal = (v, min, max) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max &&
  Math.abs(v * 10 - Math.round(v * 10)) < 1e-6;
const tenths = v => Math.round(v * 10);
const clone = v => JSON.parse(JSON.stringify(v));
const isLinear = pts => pts.length === linear.length && pts.every((n, i) => n === linear[i]);

function versionParts(v) {
  const parts = String(v || '0').split('.').map(n => parseInt(n, 10) || 0);
  // Galaxy 0.3 is release 30 after 0.29.x; treat 0.3–0.5 as 30–50 while preserving historical 0.6–0.9.
  if (parts[0] === 0 && parts[1] >= 3 && parts[1] <= 5) parts[1] *= 10;
  return parts;
}

export function compareVersions(a, b) {
  const pa = versionParts(a);
  const pb = versionParts(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0, db = pb[i] || 0;
    if (da !== db) return da < db ? -1 : 1;
  }
  return 0;
}

function bytesToBase64Url(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(str) {
  if (!/^[A-Za-z0-9_-]+$/.test(str)) throw Error('Share code contains invalid characters.');
  const pad = str.length % 4 ? '='.repeat(4 - (str.length % 4)) : '';
  const bin = atob(str.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

class Writer {
  constructor() { this.bytes = []; }
  u8(v) { this.bytes.push(v & 0xff); }
  u16(v) { this.bytes.push(v & 0xff, (v >>> 8) & 0xff); }
  varint(v) {
    let n = v >>> 0;
    while (n >= 0x80) {
      this.bytes.push((n & 0x7f) | 0x80);
      n >>>= 7;
    }
    this.bytes.push(n);
  }
  raw(arr) { for (const b of arr) this.bytes.push(b & 0xff); }
  tlv(tag, fn) {
    const inner = new Writer();
    fn(inner);
    this.u8(tag);
    this.varint(inner.bytes.length);
    this.raw(inner.bytes);
  }
  toUint8() { return new Uint8Array(this.bytes); }
}

class Reader {
  constructor(bytes, start = 0, end = bytes.length) {
    this.bytes = bytes;
    this.pos = start;
    this.end = end;
  }
  left() { return this.end - this.pos; }
  u8() {
    if (this.pos >= this.end) throw Error('Share code is truncated.');
    return this.bytes[this.pos++];
  }
  u16() {
    const lo = this.u8();
    const hi = this.u8();
    return lo | (hi << 8);
  }
  varint() {
    let val = 0, shift = 0;
    for (let i = 0; i < 4; i++) {
      const b = this.u8();
      val |= (b & 0x7f) << shift;
      if (!(b & 0x80)) return val >>> 0;
      shift += 7;
    }
    throw Error('Corrupted varint in share code.');
  }
  slice(len) {
    if (len < 0 || this.pos + len > this.end) throw Error('Share code is truncated.');
    const out = this.bytes.subarray(this.pos, this.pos + len);
    this.pos += len;
    return out;
  }
}

export function rowToStickBase(row) {
  return {
    inner: row[0],
    outer: row[1],
    anti: row[2],
    sensX: row[3],
    sensY: row[4],
    squareness: row[5],
    axialSnap: row[6]
  };
}

export function rowToStickObject(row) {
  return { ...rowToStickBase(row), points: row.slice(7, 23) };
}

export function stickObjectToRow(obj) {
  return [obj.inner, obj.outer, obj.anti, obj.sensX, obj.sensY, obj.squareness, obj.axialSnap, ...obj.points];
}

function validateStickName(text) {
  if (typeof text !== 'string' || /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text)) {
    throw Error('Profile name contains invalid characters.');
  }
  const trimmed = text.trim();
  if (NAME_ENCODER.encode(trimmed).length > 24) throw Error('Profile name exceeds 24 UTF-8 bytes.');
  return trimmed;
}

function parseFw(fw) {
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?(?:-([A-Za-z0-9]+))?$/.exec(String(fw || ''));
  if (!m) throw Error('Share code contains an invalid firmware version string.');
  const major = Number(m[1]), minor = Number(m[2]), patch = Number(m[3] || 0);
  if (major > 255 || minor > 255 || patch > 255) throw Error('Firmware version out of range.');
  return { major, minor, patch, label: m[3] !== undefined ? `${major}.${minor}.${patch}` : `${major}.${minor}` };
}

function formatFw(major, minor, patch) {
  return patch ? `${major}.${minor}.${patch}` : `${major}.${minor}`;
}

function validateStickFeel(raw) {
  if (!isPlain(raw)) throw Error('Invalid Stick Feel section.');
  if (!ALL_RATES.includes(raw.rate)) throw Error('Invalid stick sampling rate in share code.');
  for (const side of ['left', 'right']) {
    if (!GRADE_KEYS.includes(raw[side])) throw Error(`Invalid ADC grade for ${side} stick.`);
    if (!RATES.includes(raw[side + 'Window'])) throw Error(`Invalid smoothing window for ${side} stick.`);
    const thr = raw[side + 'Threshold'];
    if (!(thr === 0 || isInt(thr, 4, 1024))) throw Error(`Invalid flick bypass threshold for ${side} stick.`);
  }
  const out = {
    rate: raw.rate,
    left: raw.left,
    right: raw.right,
    leftWindow: raw.leftWindow,
    rightWindow: raw.rightWindow,
    leftThreshold: raw.leftThreshold,
    rightThreshold: raw.rightThreshold
  };
  if (raw.usbHz !== undefined) {
    if (!USB_RATES.includes(raw.usbHz)) throw Error('Invalid USB polling rate in share code.');
    out.usbHz = raw.usbHz;
  }
  for (const side of ['left', 'right']) {
    if (raw[side + 'Step'] !== undefined) {
      if (!isInt(raw[side + 'Step'], 1, 255)) throw Error(`Invalid Step value for ${side} stick.`);
      out[side + 'Step'] = raw[side + 'Step'];
    }
    if (raw[side + 'Snap'] !== undefined) {
      if (!isInt(raw[side + 'Snap'], 0, 3)) throw Error(`Invalid Anti-Snapback value for ${side} stick.`);
      out[side + 'Snap'] = raw[side + 'Snap'];
    }
  }
  if (POLAR_FIELDS.some(k => raw[k] !== undefined)) {
    for (const k of POLAR_FIELDS) {
      if (!isInt(raw[k], 0, 3)) throw Error(`Invalid polar stability value "${k}".`);
      out[k] = raw[k];
    }
  }
  if (FLIP_FIELDS.some(k => raw[k] !== undefined)) {
    for (const k of FLIP_FIELDS) {
      if (typeof raw[k] !== 'boolean') throw Error(`Invalid axis flip flag "${k}".`);
      out[k] = raw[k];
    }
  }
  return out;
}

function validateStickBase(raw, label) {
  if (!isPlain(raw)) throw Error(`Invalid ${label} section.`);
  for (const k of ['inner', 'outer', 'anti']) {
    if (!isOneDecimal(raw[k], 0, 99.9)) throw Error(`${label} ${k} deadzone must be 0–99.9.`);
  }
  if (tenths(raw.inner) + tenths(raw.outer) >= 1000) throw Error(`${label}: Inner + Outer deadzone must stay under 100%.`);
  if (!isInt(raw.sensX, 0, 200) || !isInt(raw.sensY, 0, 200)) throw Error(`${label} sensitivity must be 0–200%.`);
  if (!isInt(raw.squareness, 0, 101)) throw Error(`${label} squareness must be 0–101%.`);
  if (!isInt(raw.axialSnap, 0, 40)) throw Error(`${label} axial snap must be 0–40%.`);
  return {
    inner: tenths(raw.inner) / 10,
    outer: tenths(raw.outer) / 10,
    anti: tenths(raw.anti) / 10,
    sensX: raw.sensX,
    sensY: raw.sensY,
    squareness: raw.squareness,
    axialSnap: raw.axialSnap
  };
}

function validateCurvePoints(pts, label) {
  if (!Array.isArray(pts) || pts.length !== 16) throw Error(`${label} curve points must contain 16 numbers.`);
  if (isBezier(pts)) {
    validateBezier(pts);
  } else {
    if (!pts.every(n => isOneDecimal(n, 0, 100))) throw Error(`${label} curve points must be 0–100 (max 1 decimal).`);
    validateCurve(Array.from({ length: 8 }, (_, i) => ({ x: tenths(pts[2 * i]), y: tenths(pts[2 * i + 1]) })), true);
  }
  return pts.slice();
}

function validateCurves(raw) {
  if (!isPlain(raw)) throw Error('Invalid Response Curves section.');
  const out = {};
  if (raw.left !== undefined) out.left = validateCurvePoints(raw.left, 'Left Curve');
  if (raw.right !== undefined) out.right = validateCurvePoints(raw.right, 'Right Curve');
  if (!out.left && !out.right) throw Error('Response Curves section is empty.');
  return out;
}

function validateStickResponse(raw, label) {
  return { ...validateStickBase(raw, label), points: validateCurvePoints(raw?.points, label) };
}

function validateTriggers(raw) {
  if (!isPlain(raw)) throw Error('Invalid triggers section.');
  const out = {};
  for (const side of ['left', 'right']) {
    const z = raw[side];
    if (!isPlain(z) || !isInt(z.inner, 0, 99) || !isInt(z.outer, 0, 99)) throw Error(`Invalid ${side} trigger deadzone.`);
    if (z.inner + z.outer >= 100) throw Error(`${side} trigger Start + End must sum below 100%.`);
    out[side] = { inner: z.inner, outer: z.outer };
  }
  return out;
}

function validateLegendMappings(raw, stripDefaults = false) {
  const out = { protocol: 'legend-u1', ordinary: {}, slots: {} };
  const validSourceMap = new Map(SOURCES.map(s => [String(s.id), s.output]));
  const validSlotIds = new Set(SLOTS.map(s => String(s.id)));
  const validTarget = (type, code) => isInt(code, 0, 255) && Object.hasOwn(type === 0 ? PAD_KEYS : KEY_KEYS, code);
  if (raw.ordinary !== undefined) {
    if (!isPlain(raw.ordinary)) throw Error('Invalid standard button mappings.');
    for (const [id, entry] of Object.entries(raw.ordinary)) {
      if (!validSourceMap.has(id) || !isPlain(entry) || !isPlain(entry.mapping)) throw Error(`Invalid Legend mapping "${id}".`);
      const m = entry.mapping;
      if (!isInt(m.type, 1, 2) || !validTarget(m.type - 1, m.firstKey) || !validTarget(m.type - 1, m.secondKey)) {
        throw Error(`Invalid target button on Legend input #${id}.`);
      }
      const turbo = entry.turbo != null ? entry.turbo : null;
      if (turbo && (!isPlain(turbo) || !isInt(turbo.mode, 0, 2) || !isInt(turbo.rate, 1, 30))) {
        throw Error(`Invalid turbo config on Legend input #${id}.`);
      }
      const isDefaultMap = m.type === 1 && m.firstKey === validSourceMap.get(id) && m.secondKey === 0;
      const isDefaultTurbo = !turbo || turbo.mode === 0;
      if (stripDefaults && isDefaultMap && isDefaultTurbo) continue;
      const clean = { mapping: { type: m.type, firstKey: m.firstKey, secondKey: m.secondKey } };
      if (turbo && turbo.mode > 0) clean.turbo = { mode: turbo.mode, rate: turbo.rate };
      else if (turbo && !stripDefaults) clean.turbo = { mode: turbo.mode, rate: turbo.rate };
      out.ordinary[id] = clean;
    }
  }
  if (raw.slots !== undefined) {
    if (!isPlain(raw.slots)) throw Error('Invalid extra button macros.');
    for (const [id, entry] of Object.entries(raw.slots)) {
      if (!validSlotIds.has(id) || !isPlain(entry) || !Array.isArray(entry.steps) || !isPlain(entry.mode)) {
        throw Error(`Invalid Legend extra-button entry "${id}".`);
      }
      if (entry.steps.length > LIMIT_STEPS) throw Error(`Macro on slot #${id} exceeds ${LIMIT_STEPS} steps.`);
      if (!isInt(entry.mode.triggerMode, 0, 1) || !isInt(entry.mode.loopMode, 0, 1)) {
        throw Error(`Invalid trigger/loop mode on slot #${id}.`);
      }
      const steps = entry.steps.map((s, idx) => {
        if (!isPlain(s) || !isInt(s.keyType, 0, 1) || !s.keyCode || !validTarget(s.keyType, s.keyCode)) {
          throw Error(`Invalid macro key at slot #${id} step ${idx + 1}.`);
        }
        if (!isInt(s.durationMs, 2, 30000) || (s.durationMs % 2) || !isInt(s.delayMs, 0, 60000) || (s.delayMs % 2)) {
          throw Error(`Invalid macro timing at slot #${id} step ${idx + 1}.`);
        }
        return { keyType: s.keyType, keyCode: s.keyCode, durationMs: s.durationMs, delayMs: s.delayMs };
      });
      const defCode = DEFAULT_LEGEND_SLOTS[id];
      const defTrigger = (id === '2' || id === '3') ? 0 : 1;
      const isDefaultSlot = steps.length === 1 && steps[0].keyType === 0 && steps[0].keyCode === defCode &&
        entry.mode.triggerMode === defTrigger && entry.mode.loopMode === 0;
      if (stripDefaults && isDefaultSlot) continue;
      out.slots[id] = { steps, mode: { triggerMode: entry.mode.triggerMode, loopMode: entry.mode.loopMode } };
    }
  }
  return out;
}

function validateClassicMappings(raw, stripDefaults = false) {
  if (!isPlain(raw.buttons)) throw Error('Invalid CE40U button mappings.');
  const defaultOut = new Map(SOURCES.map(s => [String(s.id), s.output]));
  const buttons = {};
  for (const [id, b] of Object.entries(raw.buttons)) {
    if (!/^(?:[1-9]|1[0-6])$/.test(id) || !isPlain(b)) throw Error(`Invalid CE40U button ID "${id}".`);
    if (!isInt(b.type, 0, 255) || !isInt(b.firstKey, 0, 255) || !isInt(b.secondKey, 0, 255)) {
      throw Error(`Invalid CE40U mapping value on button #${id}.`);
    }
    if (stripDefaults && b.type === 1 && b.firstKey === defaultOut.get(id) && b.secondKey === 0) continue;
    buttons[id] = { type: b.type, firstKey: b.firstKey, secondKey: b.secondKey };
  }
  return { protocol: 'classic-ce40u', buttons };
}

function encodeStickFeel(w, sf) {
  const hasUsb = sf.usbHz !== undefined;
  const hasStep = sf.leftStep !== undefined;
  const hasSnap = sf.leftSnap !== undefined;
  const hasPolar = sf.leftRadial !== undefined;
  const hasFlips = sf.leftFlipX !== undefined;
  const flags = (hasUsb ? 1 : 0) | (hasStep ? 2 : 0) | (hasSnap ? 4 : 0) | (hasPolar ? 8 : 0) | (hasFlips ? 16 : 0);
  w.u8(flags);
  const rateIdx = ALL_RATES.indexOf(sf.rate);
  const usbIdx = hasUsb ? USB_RATES.indexOf(sf.usbHz) : 0;
  w.u8(rateIdx | (usbIdx << 3));
  w.u8((GRADE_KEYS.indexOf(sf.left) << 4) | GRADE_KEYS.indexOf(sf.right));
  w.u8((RATES.indexOf(sf.leftWindow) << 4) | RATES.indexOf(sf.rightWindow));
  w.varint(sf.leftThreshold);
  w.varint(sf.rightThreshold);
  if (hasStep) { w.u8(sf.leftStep); w.u8(sf.rightStep); }
  const flipBits = hasFlips ? FLIP_FIELDS.reduce((acc, k, i) => acc | (sf[k] ? (1 << i) : 0), 0) : 0;
  if (hasSnap) w.u8(sf.leftSnap | (sf.rightSnap << 2) | (flipBits << 4));
  else if (hasFlips) w.u8(flipBits);
  if (hasPolar) w.u8(sf.leftRadial | (sf.leftTurn << 2) | (sf.rightRadial << 4) | (sf.rightTurn << 6));
}

function decodeStickFeel(r) {
  const flags = r.u8();
  if (flags & 0xe0) throw Error('Stick Feel contains newer flags. Update this page first.');
  const b1 = r.u8();
  if (b1 & 0xe0) throw Error('Invalid Stick Feel encoding.');
  const rate = ALL_RATES[b1 & 7];
  const usbIdx = (b1 >>> 3) & 3;
  const g = r.u8();
  const win = r.u8();
  const out = {
    rate,
    left: GRADE_KEYS[g >>> 4],
    right: GRADE_KEYS[g & 15],
    leftWindow: RATES[win >>> 4],
    rightWindow: RATES[win & 15],
    leftThreshold: r.varint(),
    rightThreshold: r.varint()
  };
  if (flags & 1) out.usbHz = USB_RATES[usbIdx];
  if (flags & 2) { out.leftStep = r.u8(); out.rightStep = r.u8(); }
  if (flags & 4) {
    const sf = r.u8();
    out.leftSnap = sf & 3;
    out.rightSnap = (sf >>> 2) & 3;
    if (flags & 16) FLIP_FIELDS.forEach((k, i) => { out[k] = !!((sf >>> (4 + i)) & 1); });
  } else if (flags & 16) {
    const f = r.u8();
    FLIP_FIELDS.forEach((k, i) => { out[k] = !!((f >>> i) & 1); });
  }
  if (flags & 8) {
    const p = r.u8();
    out.leftRadial = p & 3;
    out.leftTurn = (p >>> 2) & 3;
    out.rightRadial = (p >>> 4) & 3;
    out.rightTurn = (p >>> 6) & 3;
  }
  if (r.left() !== 0) throw Error('Unexpected extra bytes in Stick Feel section.');
  return validateStickFeel(out);
}

function encodeStickBase(w, st) {
  const flags =
    (st.inner !== 0 ? 1 : 0) |
    (st.outer !== 0 ? 2 : 0) |
    (st.anti !== 0 ? 4 : 0) |
    ((st.sensX !== 100 || st.sensY !== 100) ? 8 : 0) |
    (st.squareness !== 0 ? 16 : 0) |
    (st.axialSnap !== 0 ? 32 : 0);
  w.u8(flags);
  if (flags & 1) w.varint(tenths(st.inner));
  if (flags & 2) w.varint(tenths(st.outer));
  if (flags & 4) w.varint(tenths(st.anti));
  if (flags & 8) { w.u8(st.sensX); w.u8(st.sensY); }
  if (flags & 16) w.u8(st.squareness);
  if (flags & 32) w.u8(st.axialSnap);
}

function decodeStickBase(r, label) {
  const flags = r.u8();
  if (flags & 0xc0) throw Error(`${label} contains newer flags. Update this page first.`);
  const out = {
    inner: (flags & 1) ? r.varint() / 10 : 0,
    outer: (flags & 2) ? r.varint() / 10 : 0,
    anti: (flags & 4) ? r.varint() / 10 : 0,
    sensX: (flags & 8) ? r.u8() : 100,
    sensY: (flags & 8) ? r.u8() : 100,
    squareness: (flags & 16) ? r.u8() : 0,
    axialSnap: (flags & 32) ? r.u8() : 0
  };
  if (r.left() !== 0) throw Error(`Unexpected extra bytes in ${label} section.`);
  return validateStickBase(out, label);
}

function encodeCurve(w, pts) {
  const mode = isLinear(pts) ? 0 : isBezier(pts) ? 1 : pts.slice(0, 14).every(Number.isInteger) ? 2 : 3;
  w.u8(mode);
  if (mode === 1) {
    for (let i = 0; i < 4; i++) w.varint(tenths(pts[i]));
  } else if (mode === 2) {
    for (let i = 0; i < 14; i++) w.u8(pts[i]);
  } else if (mode === 3) {
    for (let i = 0; i < 14; i++) w.varint(tenths(pts[i]));
  }
}

function decodeCurve(r, label) {
  const mode = r.u8();
  let pts;
  if (mode === 0) pts = linear.slice();
  else if (mode === 1) pts = bezierPoints(r.varint() / 10, r.varint() / 10, r.varint() / 10, r.varint() / 10);
  else if (mode === 2) {
    const arr = [];
    for (let i = 0; i < 14; i++) arr.push(r.u8());
    pts = [...arr, 100, 100];
  } else if (mode === 3) {
    const arr = [];
    for (let i = 0; i < 14; i++) arr.push(r.varint() / 10);
    pts = [...arr, 100, 100];
  } else {
    throw Error(`Unknown curve mode ${mode} in ${label}.`);
  }
  return validateCurvePoints(pts, label);
}

function encodeStickResponse(w, st) {
  const pts = st.points;
  const curveMode = isLinear(pts) ? 0 : isBezier(pts) ? 1 : pts.slice(0, 14).every(Number.isInteger) ? 2 : 3;
  const flags =
    (st.inner !== 0 ? 1 : 0) |
    (st.outer !== 0 ? 2 : 0) |
    (st.anti !== 0 ? 4 : 0) |
    ((st.sensX !== 100 || st.sensY !== 100) ? 8 : 0) |
    (st.squareness !== 0 ? 16 : 0) |
    (st.axialSnap !== 0 ? 32 : 0) |
    (curveMode << 6);
  w.u8(flags);
  if (flags & 1) w.varint(tenths(st.inner));
  if (flags & 2) w.varint(tenths(st.outer));
  if (flags & 4) w.varint(tenths(st.anti));
  if (flags & 8) { w.u8(st.sensX); w.u8(st.sensY); }
  if (flags & 16) w.u8(st.squareness);
  if (flags & 32) w.u8(st.axialSnap);
  if (curveMode === 1) {
    for (let i = 0; i < 4; i++) w.varint(tenths(pts[i]));
  } else if (curveMode === 2) {
    for (let i = 0; i < 14; i++) w.u8(pts[i]);
  } else if (curveMode === 3) {
    for (let i = 0; i < 14; i++) w.varint(tenths(pts[i]));
  }
}

function decodeStickResponse(r, label) {
  const flags = r.u8();
  const curveMode = (flags >>> 6) & 3;
  const out = {
    inner: (flags & 1) ? r.varint() / 10 : 0,
    outer: (flags & 2) ? r.varint() / 10 : 0,
    anti: (flags & 4) ? r.varint() / 10 : 0,
    sensX: (flags & 8) ? r.u8() : 100,
    sensY: (flags & 8) ? r.u8() : 100,
    squareness: (flags & 16) ? r.u8() : 0,
    axialSnap: (flags & 32) ? r.u8() : 0,
    points: linear.slice()
  };
  if (curveMode === 1) {
    out.points = bezierPoints(r.varint() / 10, r.varint() / 10, r.varint() / 10, r.varint() / 10);
  } else if (curveMode === 2) {
    const arr = [];
    for (let i = 0; i < 14; i++) arr.push(r.u8());
    out.points = [...arr, 100, 100];
  } else if (curveMode === 3) {
    const arr = [];
    for (let i = 0; i < 14; i++) arr.push(r.varint() / 10);
    out.points = [...arr, 100, 100];
  }
  if (r.left() !== 0) throw Error(`Unexpected extra bytes in ${label} section.`);
  return validateStickResponse(out, label);
}

function encodeLegendMappings(w, data) {
  const ord = Object.entries(data.ordinary || {});
  const slots = Object.entries(data.slots || {});
  w.u8(ord.length);
  for (const [idStr, entry] of ord) {
    const m = entry.mapping;
    const hasSecond = m.secondKey !== 0;
    const hasTurbo = !!entry.turbo && entry.turbo.mode > 0;
    w.u8(Number(idStr));
    w.u8((m.type === 2 ? 1 : 0) | (hasSecond ? 2 : 0) | (hasTurbo ? 4 : 0));
    w.u8(m.firstKey);
    if (hasSecond) w.u8(m.secondKey);
    if (hasTurbo) w.u8((entry.turbo.mode << 6) | entry.turbo.rate);
  }
  w.u8(slots.length);
  for (const [idStr, entry] of slots) {
    w.u8(Number(idStr));
    w.u8((entry.mode.triggerMode & 1) | ((entry.mode.loopMode & 1) << 1) | (entry.steps.length << 2));
    for (const s of entry.steps) {
      const defTiming = s.durationMs === 20 && s.delayMs === 40;
      w.u8((s.keyType & 1) | (defTiming ? 2 : 0));
      w.u8(s.keyCode);
      if (!defTiming) {
        w.varint(s.durationMs / 2);
        w.varint(s.delayMs / 2);
      }
    }
  }
}

function decodeLegendMappings(r) {
  const ordCount = r.u8();
  const ordinary = {};
  for (let i = 0; i < ordCount; i++) {
    const id = r.u8();
    const meta = r.u8();
    if (meta & 0xf8) throw Error('Invalid Legend mapping flags.');
    const type = (meta & 1) ? 2 : 1;
    const firstKey = r.u8();
    const secondKey = (meta & 2) ? r.u8() : 0;
    const entry = { mapping: { type, firstKey, secondKey } };
    if (meta & 4) {
      const tb = r.u8();
      entry.turbo = { mode: tb >>> 6, rate: tb & 0x3f };
    }
    ordinary[String(id)] = entry;
  }
  const slotCount = r.u8();
  const slots = {};
  for (let i = 0; i < slotCount; i++) {
    const id = r.u8();
    const meta = r.u8();
    const triggerMode = meta & 1;
    const loopMode = (meta >>> 1) & 1;
    const stepCount = meta >>> 2;
    const steps = [];
    for (let k = 0; k < stepCount; k++) {
      const kf = r.u8();
      if (kf & 0xfc) throw Error('Invalid macro step flags.');
      const keyType = kf & 1;
      const keyCode = r.u8();
      const defTiming = !!(kf & 2);
      const durationMs = defTiming ? 20 : r.varint() * 2;
      const delayMs = defTiming ? 40 : r.varint() * 2;
      steps.push({ keyType, keyCode, durationMs, delayMs });
    }
    slots[String(id)] = { steps, mode: { triggerMode, loopMode } };
  }
  if (r.left() !== 0) throw Error('Unexpected extra bytes in Legend mappings section.');
  return validateLegendMappings({ protocol: 'legend-u1', ordinary, slots }, false);
}

export async function encodeShareCode({ model, fw, minFw = null, profileFormat = null, sections }) {
  if (!Object.hasOwn(MODEL_IDS, model)) throw Error(`Unsupported controller model "${model}".`);
  const fwInfo = parseFw(fw || SUPPORTED_MAX_FW[model]);
  if (compareVersions(fwInfo.label, SUPPORTED_MAX_FW[model]) > 0) {
    throw Error(`Firmware ${fwInfo.label} exceeds supported limit ${SUPPORTED_MAX_FW[model]}.`);
  }
  const w = new Writer();
  w.u8(SHARE_SCHEMA);
  const hflags = MODEL_IDS[model] | (profileFormat != null ? 4 : 0) | (minFw ? 8 : 0);
  w.u8(hflags);
  w.u8(fwInfo.major); w.u8(fwInfo.minor); w.u8(fwInfo.patch);
  if (minFw) {
    const mf = parseFw(minFw);
    w.u8(mf.major); w.u8(mf.minor); w.u8(mf.patch);
  }
  if (profileFormat != null) {
    if (!isInt(profileFormat, 1, 255)) throw Error('Invalid profileFormat version.');
    w.u8(profileFormat);
  }

  let count = 0;
  if (sections?.stickFeel !== undefined) {
    const sf = validateStickFeel(sections.stickFeel);
    w.tlv(TAG_STICK_FEEL, inner => encodeStickFeel(inner, sf));
    count++;
  }
  if (sections?.leftStick !== undefined) {
    if (sections.leftStick.points !== undefined) {
      const ls = validateStickResponse(sections.leftStick, 'Left Stick');
      w.tlv(TAG_LEFT_STICK, inner => encodeStickResponse(inner, ls));
    } else {
      const ls = validateStickBase(sections.leftStick, 'Left Stick');
      w.tlv(TAG_LEFT_STICK_BASE, inner => encodeStickBase(inner, ls));
    }
    count++;
  }
  if (sections?.rightStick !== undefined) {
    if (sections.rightStick.points !== undefined) {
      const rs = validateStickResponse(sections.rightStick, 'Right Stick');
      w.tlv(TAG_RIGHT_STICK, inner => encodeStickResponse(inner, rs));
    } else {
      const rs = validateStickBase(sections.rightStick, 'Right Stick');
      w.tlv(TAG_RIGHT_STICK_BASE, inner => encodeStickBase(inner, rs));
    }
    count++;
  }
  if (sections?.curves !== undefined) {
    const cv = validateCurves(sections.curves);
    w.tlv(TAG_CURVES, inner => {
      const mask = (cv.left ? 1 : 0) | (cv.right ? 2 : 0);
      inner.u8(mask);
      if (cv.left) encodeCurve(inner, cv.left);
      if (cv.right) encodeCurve(inner, cv.right);
    });
    count++;
  }
  if (sections?.triggers !== undefined) {
    const tr = validateTriggers(sections.triggers);
    w.tlv(TAG_TRIGGERS, inner => {
      inner.u8(tr.left.inner); inner.u8(tr.left.outer);
      inner.u8(tr.right.inner); inner.u8(tr.right.outer);
    });
    count++;
  }
  if (sections?.name !== undefined) {
    const nm = validateStickName(sections.name);
    w.tlv(TAG_NAME, inner => inner.raw(NAME_ENCODER.encode(nm)));
    count++;
  }
  if (sections?.turbo !== undefined) {
    if (!isInt(sections.turbo, 0, 0xfff)) throw Error('Invalid U2 turbo value.');
    w.tlv(TAG_TURBO, inner => inner.u16(sections.turbo));
    count++;
  }
  if (sections?.mappings !== undefined) {
    if (sections.mappings.protocol === 'legend-u1') {
      const m = validateLegendMappings(sections.mappings, true);
      w.tlv(TAG_MAPPINGS_LEGEND, inner => encodeLegendMappings(inner, m));
      count++;
    } else if (sections.mappings.protocol === 'classic-ce40u') {
      const m = validateClassicMappings(sections.mappings, true);
      w.tlv(TAG_MAPPINGS_CLASSIC, inner => {
        const entries = Object.entries(m.buttons);
        inner.u8(entries.length);
        for (const [idStr, b] of entries) {
          inner.u8(Number(idStr)); inner.u8(b.type); inner.u8(b.firstKey); inner.u8(b.secondKey);
        }
      });
      count++;
    } else {
      throw Error(`Unsupported mapping protocol "${sections.mappings.protocol}".`);
    }
  }
  if (!count) throw Error('Share code does not contain any importable sections.');

  const body = w.toUint8();
  const crc = crc16(body);
  const full = new Uint8Array(body.length + 2);
  full.set(body);
  full[body.length] = crc & 0xff;
  full[body.length + 1] = (crc >>> 8) & 0xff;
  return SHARE_PREFIX + bytesToBase64Url(full);
}

export async function decodeShareCode(input) {
  const text = String(input ?? '').replace(/\s+/g, '');
  if (!text) throw Error('Paste a share code first.');
  const m = /^GS(\d+)-(.+)$/.exec(text);
  if (!m) throw Error('Unrecognized share code format. Codes start with GS1-.');
  const prefixVer = Number(m[1]);
  if (prefixVer > SHARE_SCHEMA) {
    throw Error(`This code uses a newer share-code format (v${prefixVer}). This page supports up to v${SHARE_SCHEMA}.`);
  }
  if (prefixVer < 1) throw Error('Invalid share code version.');

  const raw = base64UrlToBytes(m[2]);
  if (raw.length < 7) throw Error('Share code is too short or truncated.');
  const body = raw.subarray(0, raw.length - 2);
  const expectedCrc = raw[raw.length - 2] | (raw[raw.length - 1] << 8);
  if (crc16(body) !== expectedCrc) {
    throw Error('Checksum mismatch — the code was altered or cut off. Copy it again and retry.');
  }

  const r = new Reader(body);
  const schema = r.u8();
  if (schema > SHARE_SCHEMA) {
    throw Error(`This code uses a newer share-code format (v${schema}). This page supports up to v${SHARE_SCHEMA}.`);
  }
  if (schema !== 1) throw Error('Unsupported share code schema.');
  const hflags = r.u8();
  if (hflags & 0xf0) throw Error('This code uses newer header flags. Update this page first.');
  const model = MODEL_BY_ID[hflags & 3];
  if (!model) throw Error('Unsupported controller model in share code.');
  const fw = formatFw(r.u8(), r.u8(), r.u8());
  if (compareVersions(fw, SUPPORTED_MAX_FW[model]) > 0) {
    throw Error(`This code was made for newer ${MODEL_LABELS[model]} firmware (${fw}). This page supports up to ${SUPPORTED_MAX_FW[model]}.`);
  }
  let minFw = null;
  if (hflags & 8) {
    minFw = formatFw(r.u8(), r.u8(), r.u8());
    if (compareVersions(minFw, SUPPORTED_MAX_FW[model]) > 0) {
      throw Error(`This code requires ${MODEL_LABELS[model]} firmware ${minFw}+, which this page does not support yet.`);
    }
  }
  let profileFormat = null;
  if (hflags & 4) {
    profileFormat = r.u8();
    if (profileFormat > SUPPORTED_MAX_PROFILE_FORMAT) {
      throw Error(`This code uses newer profile format ${profileFormat}. This page supports up to ${SUPPORTED_MAX_PROFILE_FORMAT}.`);
    }
  }

  const sections = {};
  const seen = new Set();
  while (r.left() > 0) {
    const tag = r.u8();
    const len = r.varint();
    if (seen.has(tag)) throw Error(`Duplicate section tag 0x${tag.toString(16)} in share code.`);
    seen.add(tag);
    const sub = new Reader(r.slice(len));
    if (tag === TAG_STICK_FEEL) sections.stickFeel = decodeStickFeel(sub);
    else if (tag === TAG_LEFT_STICK) {
      if (seen.has(TAG_LEFT_STICK_BASE) || seen.has(TAG_CURVES)) throw Error('Conflicting Left Stick sections in share code.');
      const { points, ...base } = decodeStickResponse(sub, 'Left Stick');
      sections.leftStick = base;
      sections.curves = { ...(sections.curves || {}), left: points };
    } else if (tag === TAG_RIGHT_STICK) {
      if (seen.has(TAG_RIGHT_STICK_BASE) || seen.has(TAG_CURVES)) throw Error('Conflicting Right Stick sections in share code.');
      const { points, ...base } = decodeStickResponse(sub, 'Right Stick');
      sections.rightStick = base;
      sections.curves = { ...(sections.curves || {}), right: points };
    } else if (tag === TAG_LEFT_STICK_BASE) {
      if (seen.has(TAG_LEFT_STICK)) throw Error('Conflicting Left Stick sections in share code.');
      sections.leftStick = decodeStickBase(sub, 'Left Stick');
    } else if (tag === TAG_RIGHT_STICK_BASE) {
      if (seen.has(TAG_RIGHT_STICK)) throw Error('Conflicting Right Stick sections in share code.');
      sections.rightStick = decodeStickBase(sub, 'Right Stick');
    } else if (tag === TAG_CURVES) {
      if (seen.has(TAG_LEFT_STICK) || seen.has(TAG_RIGHT_STICK)) throw Error('Conflicting curve sections in share code.');
      const mask = sub.u8();
      if (mask & 0xfc) throw Error('Response Curves contains newer flags. Update this page first.');
      const cv = {};
      if (mask & 1) cv.left = decodeCurve(sub, 'Left Curve');
      if (mask & 2) cv.right = decodeCurve(sub, 'Right Curve');
      if (sub.left() !== 0) throw Error('Unexpected extra bytes in Response Curves section.');
      sections.curves = validateCurves(cv);
    } else if (tag === TAG_TRIGGERS) {
      if (sub.left() !== 4) throw Error('Invalid triggers section length.');
      sections.triggers = validateTriggers({
        left: { inner: sub.u8(), outer: sub.u8() },
        right: { inner: sub.u8(), outer: sub.u8() }
      });
    } else if (tag === TAG_NAME) {
      let str;
      try { str = NAME_DECODER.decode(sub.slice(sub.left())); }
      catch { throw Error('Corrupted profile name in share code.'); }
      sections.name = validateStickName(str);
    } else if (tag === TAG_TURBO) {
      if (sub.left() !== 2) throw Error('Invalid turbo section length.');
      const t = sub.u16();
      if (t > 0xfff) throw Error('Invalid turbo value.');
      sections.turbo = t;
    } else if (tag === TAG_MAPPINGS_LEGEND) {
      sections.mappings = decodeLegendMappings(sub);
    } else if (tag === TAG_MAPPINGS_CLASSIC) {
      const count = sub.u8();
      const buttons = {};
      for (let i = 0; i < count; i++) {
        buttons[String(sub.u8())] = { type: sub.u8(), firstKey: sub.u8(), secondKey: sub.u8() };
      }
      if (sub.left() !== 0) throw Error('Unexpected extra bytes in CE40U mappings section.');
      sections.mappings = validateClassicMappings({ protocol: 'classic-ce40u', buttons }, false);
    } else {
      throw Error(`This code contains a newer section (0x${tag.toString(16).padStart(2, '0')}). Update or refresh this page first.`);
    }
  }
  if (!Object.keys(sections).length) throw Error('Share code does not contain any importable sections.');

  return {
    schema,
    model,
    fw,
    ...(minFw ? { minFw } : {}),
    ...(profileFormat != null ? { profileFormat } : {}),
    sections
  };
}

// Evaluates cross-model / firmware compatibility per section without mutating anything.
export function planShareImport(decoded, target, selected, { clampLegendTriggers = true } = {}) {
  const sectionStatus = {};
  const warnings = [];
  const blockers = [];
  const normalized = {};

  if (!target?.connected) {
    for (const key of ['stickFeel', 'leftStick', 'rightStick', 'curves', 'triggers', 'name', 'turbo', 'mappings']) {
      const present = decoded.sections[key] !== undefined;
      sectionStatus[key] = present ? { available: true } : { available: false, reason: 'Not in code' };
      if (present && selected[key]) normalized[key] = clone(decoded.sections[key]);
    }
    return { crossModel: false, sectionStatus, warnings, blockers, normalized, allowed: false };
  }

  const crossModel = decoded.model !== target.model;
  if (crossModel) {
    warnings.push(`Cross-model code (${MODEL_LABELS[decoded.model]} → ${MODEL_LABELS[target.model]}). Only compatible fields are imported; unsupported model-specific fields are skipped.`);
  }

  const checkStick = (key, label) => {
    const data = decoded.sections[key];
    if (!data) { sectionStatus[key] = { available: false, reason: 'Not in code' }; return; }
    if (!target.supportsResponse) {
      sectionStatus[key] = { available: false, reason: 'Not supported on this controller/firmware' };
      return;
    }
    const hasDecimalDz = ['inner', 'outer', 'anti'].some(k => !Number.isInteger(data[k]));
    if (hasDecimalDz && (target.profileFormat ?? 0) < 27) {
      sectionStatus[key] = { available: false, reason: 'Decimal deadzones need firmware 0.27+' };
      if (selected[key]) blockers.push(`${label} uses decimal deadzones, which your firmware does not support.`);
      return;
    }
    sectionStatus[key] = { available: true };
    if (selected[key]) normalized[key] = clone(data);
  };

  if (!decoded.sections.curves) {
    sectionStatus.curves = { available: false, reason: 'Not in code' };
  } else if (!target.supportsResponse) {
    sectionStatus.curves = { available: false, reason: 'Not supported on this controller/firmware' };
  } else {
    const allPts = [decoded.sections.curves.left, decoded.sections.curves.right].filter(Boolean);
    const hasBezier = allPts.some(pts => isBezier(pts));
    const hasDecimalPts = allPts.some(pts => !isBezier(pts) && pts.some(n => !Number.isInteger(n)));
    if (hasBezier && (target.profileFormat ?? 0) < 23) {
      sectionStatus.curves = { available: false, reason: 'Cubic Bezier needs firmware 0.23+' };
      if (selected.curves) blockers.push('Response Curves use Cubic Bezier, which your firmware does not support.');
    } else if (hasDecimalPts && (target.profileFormat ?? 0) < 21) {
      sectionStatus.curves = { available: false, reason: 'Decimal curve points need firmware 0.21+' };
      if (selected.curves) blockers.push('Response Curves use decimal coordinates, which your firmware does not support.');
    } else {
      sectionStatus.curves = { available: true };
      if (selected.curves) normalized.curves = clone(decoded.sections.curves);
    }
  }

  if (!decoded.sections.stickFeel) {
    sectionStatus.stickFeel = { available: false, reason: 'Not in code' };
  } else if (!target.supportsStickFeel) {
    sectionStatus.stickFeel = { available: false, reason: 'Not supported on this controller/firmware' };
  } else {
    sectionStatus.stickFeel = { available: true };
    if (selected.stickFeel) {
      const sf = clone(decoded.sections.stickFeel);
      const targetRates = target.supportedRates || ratesFor(target.labVersion || 16, !!target.fastSampling);
      for (const side of ['left', 'right']) {
        if (['G', 'H'].includes(sf[side]) && compareVersions(target.fw, '0.4') < 0) {
          warnings.push(`${side === 'left' ? 'Left' : 'Right'} Stick grade ${sf[side]} requires firmware 0.4+ — adjusted to F.`);
          sf[side] = 'F';
        }
      }
      if (!targetRates.includes(sf.rate)) {
        const lower = targetRates.filter(r => r <= sf.rate).pop() ?? targetRates[targetRates.length - 1];
        warnings.push(`Stick Sampling Rate ${sf.rate} kHz is not supported on this controller — adjusted to ${lower} kHz.`);
        sf.rate = lower;
      }
      if ((target.labVersion ?? 16) < 9) {
        if (sf.usbHz !== undefined || sf.leftStep !== undefined || sf.leftSnap !== undefined) {
          warnings.push('USB polling rate, Step, and Anti-Snapback skipped (firmware below 0.9).');
        }
        delete sf.usbHz; delete sf.leftStep; delete sf.rightStep; delete sf.leftSnap; delete sf.rightSnap;
      }
      if ((target.labVersion ?? 16) < 16) {
        if (POLAR_FIELDS.some(k => sf[k] !== undefined)) warnings.push('Radial & Angular Stability skipped (firmware below 0.16).');
        for (const k of POLAR_FIELDS) delete sf[k];
      }
      if (target.model !== 'ZDU01' || !target.supportsAxisFlip) {
        if (FLIP_FIELDS.some(k => sf[k] !== undefined)) {
          warnings.push(`Axis Flip (X/Y) skipped (${target.model === 'CE40U' ? 'not supported on CE40U' : 'not supported on this firmware'}).`);
        }
        for (const k of FLIP_FIELDS) delete sf[k];
      }
      if (sf.usbHz !== undefined && sf.usbHz > 1000 && target.highSpeed === false) {
        warnings.push(`USB Polling Rate ${sf.usbHz} Hz needs High-Speed USB — adjusted to 1000 Hz.`);
        sf.usbHz = 1000;
      }
      normalized.stickFeel = sf;
    }
  }

  checkStick('leftStick', 'Left Stick');
  checkStick('rightStick', 'Right Stick');

  if (!decoded.sections.triggers) {
    sectionStatus.triggers = { available: false, reason: 'Not in code' };
  } else if (!target.supportsTriggers) {
    sectionStatus.triggers = { available: false, reason: 'Not supported on this controller/firmware' };
  } else {
    sectionStatus.triggers = { available: true };
    if (selected.triggers) {
      const trig = clone(decoded.sections.triggers);
      if (target.model === 'ZDU01') {
        const low = [];
        for (const side of ['left', 'right']) {
          if (trig[side].inner < DEFAULT_TRIGGER_DEADZONE) low.push(`${side.toUpperCase()} ${trig[side].inner}%`);
        }
        if (low.length) {
          if (clampLegendTriggers) {
            for (const side of ['left', 'right']) {
              if (trig[side].inner < DEFAULT_TRIGGER_DEADZONE) {
                trig[side].inner = DEFAULT_TRIGGER_DEADZONE;
                if (trig[side].inner + trig[side].outer >= 100) trig[side].outer = 99 - trig[side].inner;
              }
            }
            warnings.push(`Legend micro-switch triggers can self-fire below ${DEFAULT_TRIGGER_DEADZONE}% — clamped Start DZ (${low.join(', ')}) to ${DEFAULT_TRIGGER_DEADZONE}%.`);
          } else {
            warnings.push(`Warning: imported Start DZ (${low.join(', ')}) is below ${DEFAULT_TRIGGER_DEADZONE}%. Legend micro-switch triggers may auto-trigger with no input.`);
          }
        }
      }
      normalized.triggers = trig;
    }
  }

  if (decoded.sections.name === undefined) {
    sectionStatus.name = { available: false, reason: 'Not in code' };
  } else if ((target.profileFormat ?? 0) < 27) {
    sectionStatus.name = { available: false, reason: 'Profile names need firmware 0.27+' };
  } else {
    sectionStatus.name = { available: true };
    if (selected.name) normalized.name = decoded.sections.name;
  }

  if (decoded.sections.turbo === undefined) {
    sectionStatus.turbo = { available: false, reason: 'Not in code' };
  } else if (!target.supportsTurbo) {
    sectionStatus.turbo = { available: false, reason: 'Not supported on this controller/firmware' };
  } else {
    sectionStatus.turbo = { available: true };
    if (selected.turbo) normalized.turbo = decoded.sections.turbo;
  }

  if (!decoded.sections.mappings) {
    sectionStatus.mappings = { available: false, reason: 'Not in code' };
  } else if (crossModel) {
    sectionStatus.mappings = { available: false, reason: `Cannot cross-import mappings (${MODEL_LABELS[decoded.model]} → ${MODEL_LABELS[target.model]})` };
  } else if (!target.supportsMappings) {
    sectionStatus.mappings = { available: false, reason: 'Not available in current connection mode' };
  } else if (decoded.sections.mappings.protocol === 'legend-u1' && target.model === 'ZDU01') {
    const caps = target.nativeCaps || {};
    const src = decoded.sections.mappings;
    const hasKeyboard = Object.values(src.ordinary).some(e => e.mapping.type === 2) ||
      Object.values(src.slots).some(e => e.steps.some(s => s.keyType === 1));
    const hasMulti = Object.values(src.slots).some(e => e.steps.length > 1);
    const hasTurbo = Object.values(src.ordinary).some(e => e.turbo && e.turbo.mode > 0);
    const hasSpecial = Object.values(src.ordinary).some(e => e.mapping.type === 1 && (e.mapping.firstKey > 24 || e.mapping.secondKey > 24)) ||
      Object.values(src.slots).some(e => e.steps.some(s => s.keyType === 0 && s.keyCode > 24));
    if (hasSpecial && caps.specialTargets === false) {
      sectionStatus.mappings = { available: false, reason: 'Contains stock-only Toggle Lights / Screenshot targets' };
    } else if (hasKeyboard && caps.keyboard === false) {
      sectionStatus.mappings = { available: false, reason: 'Keyboard mappings not supported on this Legend bridge' };
    } else if (hasMulti && caps.multiStep === false) {
      sectionStatus.mappings = { available: false, reason: 'Multi-step macros need LC5/LC6/LC7/L94/L9M/L9R/L95/L30 or stock ZDU01' };
    } else {
      sectionStatus.mappings = { available: true };
      if (hasTurbo && caps.turboWrite === false) {
        warnings.push('Native turbo speeds will be skipped (not supported on this Legend bridge).');
      }
      if (selected.mappings) normalized.mappings = clone(src);
    }
  } else if (decoded.sections.mappings.protocol === 'classic-ce40u' && target.model === 'CE40U') {
    sectionStatus.mappings = { available: true };
    if (selected.mappings) normalized.mappings = clone(decoded.sections.mappings);
  } else {
    sectionStatus.mappings = { available: false, reason: 'Mapping protocol does not match target controller' };
  }

  return {
    crossModel,
    sectionStatus,
    warnings,
    blockers,
    normalized,
    allowed: blockers.length === 0 && Object.keys(normalized).length > 0
  };
}

export function summarizeStickFeel(sf) {
  if (!sf) return '—';
  const parts = [`${sf.rate} kHz`];
  if (sf.usbHz) parts.push(`${sf.usbHz} Hz`);
  parts.push(`L:${sf.left}/W${sf.leftWindow}/B${sf.leftThreshold}`, `R:${sf.right}/W${sf.rightWindow}/B${sf.rightThreshold}`);
  if (sf.leftStep !== undefined) parts.push(`Step ${sf.leftStep}/${sf.rightStep}`);
  if (sf.leftSnap !== undefined) parts.push(`Snap ${sf.leftSnap}/${sf.rightSnap}`);
  if (sf.leftRadial !== undefined) parts.push(`Polar L(${sf.leftRadial},${sf.leftTurn}) R(${sf.rightRadial},${sf.rightTurn})`);
  if (sf.leftFlipX !== undefined) {
    const flips = FLIP_FIELDS.filter(k => sf[k]).map(k => k.replace('left', 'L ').replace('right', 'R ').replace('Flip', ''));
    if (flips.length) parts.push(`Flip: ${flips.join(', ')}`);
  }
  return parts.join(' · ');
}

export function summarizeStickResponse(r) {
  if (!r) return '—';
  return `DZ ${r.inner}%/${r.outer}% · Anti ${r.anti}% · Sens ${r.sensX}%/${r.sensY}% · Sq ${r.squareness}% · Snap ${r.axialSnap}%`;
}

function curveLabel(pts) {
  if (!pts) return '—';
  return isLinear(pts) ? 'Linear'
    : isBezier(pts) ? `Bezier (${pts[0]},${pts[1]})–(${pts[2]},${pts[3]})`
    : '8-Point Curve';
}

export function summarizeCurves(c) {
  if (!c) return '—';
  const parts = [];
  if (c.left) parts.push(`L: ${curveLabel(c.left)}`);
  if (c.right) parts.push(`R: ${curveLabel(c.right)}`);
  return parts.join(' · ') || '—';
}

export function summarizeTriggers(t) {
  if (!t) return '—';
  return `LT ${t.left.inner}%/${t.left.outer}% · RT ${t.right.inner}%/${t.right.outer}%`;
}

export function summarizeMappings(m) {
  if (!m) return '—';
  if (m.protocol === 'legend-u1') {
    const std = Object.keys(m.ordinary || {}).length;
    const ext = Object.keys(m.slots || {}).length;
    const macros = Object.values(m.slots || {}).filter(s => s.steps.length > 1).length;
    return std || ext ? `${std} custom button(s) · ${ext} extra (${macros} multi-step)` : 'Factory defaults';
  }
  const count = Object.keys(m.buttons || {}).length;
  return count ? `${count} custom button(s)` : 'Factory defaults';
}
