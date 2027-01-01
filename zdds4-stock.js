// Stock ZDDS4 (Wired Xbox mode) WebHID reader/editor and live input viewer.
// Firmware flashing is intentionally disabled on this static mirror.
// Every controller write is guarded by Read-Only Lock (./safety.js) and
// verified-version + pre/post readback checks.

import { assertWritable, isReadOnlyLocked } from './safety.js';

export const ZDDS4_STOCK_FILTER = Object.freeze({
  vendorId: 0x413d,
  productId: 0x2104,
  usagePage: 0xff7a,
  usage: 1
});

export const ZDDS4_GALAXY_FILTER = Object.freeze({
  vendorId: 0x413d,
  productId: 0xce05,
  usagePage: 0xff40,
  usage: 4
});

const RATES = Object.freeze({ 1: 250, 2: 500, 3: 1000, 4: 2000, 5: 4000, 6: 8000 });
const EFFECTS = Object.freeze({ 1: 'Solid', 2: 'Breathing', 3: 'Rainbow', 4: 'Flow' });
const ZONE_LABELS = ['Zone 0 · HOME', 'Zone 1 · Left', 'Zone 2 · Right'];
const STD_LABELS = [
  'D-Pad Up', 'D-Pad Right', 'D-Pad Down', 'D-Pad Left',
  'A', 'B', 'X', 'Y', 'LB', 'RB', 'BACK', 'START', 'LS', 'RS', 'LT', 'RT'
];
const EXTRA_LABELS = ['M1', 'M2', 'M3 (Left Triangle)', 'M4 (Right Triangle)', 'LM', 'RM', 'LK', 'RK'];

const PAD_NAMES = Object.freeze({
  0: 'None', 1: 'L Left', 2: 'L Right', 3: 'L Up', 4: 'L Down',
  5: 'R Left', 6: 'R Right', 7: 'R Up', 8: 'R Down',
  9: 'LT', 10: 'RT', 11: 'Up', 12: 'Right', 13: 'Down', 14: 'Left',
  15: 'A', 16: 'B', 17: 'X', 18: 'Y', 19: 'LB', 20: 'RB',
  21: 'BACK', 22: 'START', 23: 'LS', 24: 'RS',
  40: 'Toggle Lights', 41: 'NS Screenshot'
});

const KEY_NAMES = Object.freeze({
  4: 'A', 5: 'B', 6: 'C', 7: 'D', 8: 'E', 9: 'F', 10: 'G', 11: 'H', 12: 'I', 13: 'J',
  14: 'K', 15: 'L', 16: 'M', 17: 'N', 18: 'O', 19: 'P', 20: 'Q', 21: 'R', 22: 'S',
  23: 'T', 24: 'U', 25: 'V', 26: 'W', 27: 'X', 28: 'Y', 29: 'Z',
  30: '1', 31: '2', 32: '3', 33: '4', 34: '5', 35: '6', 36: '7', 37: '8', 38: '9', 39: '0',
  40: 'Enter', 41: 'Esc', 42: 'Backspace', 43: 'Tab', 44: 'Space',
  45: '-', 46: '=', 47: '[', 48: ']', 49: '\\', 51: ';', 52: "'", 53: '`', 54: ',', 55: '.', 56: '/',
  57: 'Caps', 58: 'F1', 59: 'F2', 60: 'F3', 61: 'F4', 62: 'F5', 63: 'F6', 64: 'F7', 65: 'F8',
  66: 'F9', 67: 'F10', 68: 'F11', 69: 'F12', 70: 'Print', 72: 'Pause',
  73: 'Insert', 74: 'Home', 75: 'PgUp', 76: 'Delete', 77: 'End', 78: 'PgDn',
  79: 'Right', 80: 'Left', 81: 'Down', 82: 'Up', 83: 'Num Lock',
  84: 'Num /', 85: 'Num *', 86: 'Num -', 87: 'Num +', 88: 'Num Enter',
  89: 'Num 1', 90: 'Num 2', 91: 'Num 3', 92: 'Num 4', 93: 'Num 5',
  94: 'Num 6', 95: 'Num 7', 96: 'Num 8', 97: 'Num 9', 98: 'Num 0', 99: 'Num .',
  101: 'Menu',
  224: 'Left Ctrl', 225: 'Left Shift', 226: 'Left Alt', 227: 'Left Win',
  228: 'Right Ctrl', 229: 'Right Shift', 230: 'Right Alt', 231: 'Right Win'
});

const REC_LEN = { 2: 4, 5: 10, 9: 4, 10: 6, 11: 5, 12: 5, 13: 1, 14: 3, 16: 7, 17: 3, 18: 3, 20: 1 };
const EXTRA_IDS = Array.from({ length: 8 }, (_, i) => i);
const BASE_KEYS = [
  '9', '10', '11', '12', '13', '17', '20', '16.0', '16.1', '16.2',
  ...[2, 14].flatMap(sub => Array.from({ length: 16 }, (_, i) => `${sub}.${i + 1}`)),
  ...EXTRA_IDS.map(id => `18.${id}`)
];

const sameArr = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const inRange = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const isBytes = a => Array.isArray(a) && a.every(v => inRange(v, 0, 255));
const fail = msg => { throw new Error(msg); };
const esc = s => String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function hasReport0(col, dir) {
  return (col[dir] ?? []).some(r =>
    r.reportId === 0 && (!r.items?.length || r.items.reduce((sum, i) => sum + i.reportSize * i.reportCount, 0) === 512)
  ) || !!col.children?.some(ch => hasReport0(ch, dir));
}

export function isStockZdds4Device(device) {
  return device?.vendorId === ZDDS4_STOCK_FILTER.vendorId &&
    device?.productId === ZDDS4_STOCK_FILTER.productId &&
    device?.collections?.some(c =>
      c.usagePage === ZDDS4_STOCK_FILTER.usagePage &&
      c.usage === ZDDS4_STOCK_FILTER.usage &&
      hasReport0(c, 'inputReports') &&
      hasReport0(c, 'outputReports')
    );
}

function asciiModel(bytes) {
  if (!isBytes(bytes) || bytes.length < 15) return '';
  const out = [];
  for (let i = 11; i < Math.min(bytes.length, 19); i++) {
    const b = bytes[i];
    if (b === 0 || b < 33 || b > 126) break;
    out.push(b);
  }
  return String.fromCharCode(...out);
}

function buildFrame(dir, payload) {
  if (!isBytes(payload) || payload.length > 60) fail('Invalid packet format.');
  const frame = new Uint8Array(64);
  frame.set([0x10, 0x55, 0xaa, dir, ...payload]);
  return frame;
}

function parseReply(bytes, sub, slot, args) {
  if (!isBytes(bytes) || bytes.length !== 64 || !sameArr(bytes.slice(0, 5), [0x30, 0x55, 0xaa, 0xd0, sub])) {
    fail('Unexpected response length or command header.');
  }
  if (sub === 1) {
    if (asciiModel(bytes) !== 'ZDDS4') fail('Device did not identify as stock ZDDS4.');
    return bytes;
  }
  if (!REC_LEN[sub] || bytes[5] !== slot || !sameArr(bytes.slice(6, 6 + args.length), args)) {
    fail('Profile slot, button, or step mismatch. Please reload.');
  }
  return bytes.slice(6, 6 + REC_LEN[sub]);
}

function validateRecord(key, oldVal, nextVal) {
  const [sub, idx] = key.split('.').map(Number);
  const steps = [];
  if (!BASE_KEYS.includes(key) || !isBytes(nextVal) || nextVal.length !== REC_LEN[sub] ||
      !isBytes(oldVal) || oldVal.length !== nextVal.length ||
      (idx !== undefined && (nextVal[0] !== idx || oldVal[0] !== idx))) {
    fail('Invalid record or target.');
  }
  const ok = s => {
    switch (sub) {
      case 9: return s[0] + s[2] < 100 && s[1] + s[3] < 100;
      case 10: return [0, 1].every(i => s[i] < s[3 - i] && s[3 - i] <= 100 && s[4 + i] <= 1);
      case 11: return s[0] <= 2 && s[1] <= 2 && s[2] <= 24 && s[3] <= 1 && s[4] <= 100;
      case 12: return s[0] <= 100 && s[1] <= 100 && (sameArr(s.slice(2), oldVal.slice(2)) || s.slice(2).every(v => v === 0));
      case 20: return ((s[0] ^ oldVal[0]) & -9) === 0;
      case 17: return Object.hasOwn(RATES, s[0]) && sameArr(s.slice(1), oldVal.slice(1));
      case 16: return s[1] <= 1 && inRange(s[2], 1, 4);
      case 2: {
        const [, kind, k1, k2] = s;
        const table = kind === 1 ? PAD_NAMES : KEY_NAMES;
        return inRange(kind, 1, 2) && (!k2 || Object.hasOwn(table, k2)) && (!k1 || (k1 !== k2 && Object.hasOwn(table, k1)));
      }
      case 14: return s[1] <= 2 && inRange(s[2], 1, 30);
      default: return false;
    }
  };
  if (!ok(oldVal) || !ok(nextVal)) fail('Values are out of range or include protected fields.');
  if (sameArr(oldVal, nextVal)) return steps;
  if (sub === 10) {
    const cur = oldVal.slice();
    for (const i of [0, 1]) {
      const idxs = [i, 3 - i, 4 + i];
      if (!idxs.every(k => oldVal[k] === nextVal[k])) {
        for (const k of idxs) cur[k] = nextVal[k];
        steps.push({ data: [i, ...idxs.map(k => nextVal[k])], expect: cur.slice() });
      }
    }
  } else {
    steps.push({ data: sub === 14 ? [[2, 0, 3][nextVal[1]], nextVal[2], idx] : nextVal, expect: nextVal });
  }
  return steps;
}

function decodeMacro(records, id) {
  const mode = records[`18.${id}`]?.slice(1) ?? [0, 0];
  const steps = [];
  for (let seq = 0; seq <= 20; seq++) {
    const row = records[`5.${id}.${seq}`];
    if (!row) break;
    const [, , code, durHi, durLo, delHi, delLo, keyType, endFlag] = row;
    if (!code || endFlag) break;
    steps.push({
      type: keyType ? 'Key' : 'Pad',
      label: keyType ? (KEY_NAMES[code] || `Key ${code}`) : (PAD_NAMES[code] || `Code ${code}`),
      durationMs: durHi * 256 + durLo,
      delayMs: delHi * 256 + delLo
    });
  }
  return { mode, steps };
}

class StockZdds4Client {
  constructor(device) {
    if (!isStockZdds4Device(device)) {
      fail('Selected device is not a stock ZDDS4 configuration interface. Switch to wired Xbox mode.');
    }
    this.device = device;
    this.closed = false;
    this.info = null;
  }

  get version() {
    return this.info ? `${this.info[7]}.${this.info[8]}.${this.info[9]}` : '—';
  }

  get verifiedVersion() {
    return !!this.info && sameArr(this.info.slice(7, 10), [1, 1, 0]);
  }

  async open() {
    if (this.device.opened) fail('This controller is already open in another tab or session.');
    await this.device.open();
    this.info = await this.read('1');
    if (!inRange(this.info[5], 0, 3)) fail('Detected stock ZDDS4, but active profile index is invalid.');
    await this.guard();
  }

  async close() {
    this.closed = true;
    if (this.device.opened) await this.device.close().catch(() => {});
  }

  async send(dir, payload, parser) {
    if (dir === 0x51) assertWritable();
    const dev = this.device;
    const alive = () => !this.closed && dev.opened;
    if (!alive()) fail('Controller disconnected.');
    let listener, timer;
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('Controller did not reply in time. Check the USB cable and reload.');
          err.name = 'TimeoutError';
          reject(err);
        }, 1300);
      });
      const reply = parser ? new Promise((resolve, reject) => {
        listener = ev => {
          if (ev.reportId !== 0 || !ev.data) return;
          const bytes = Array.from(new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength));
          if (bytes[0] !== 0x30 || bytes[1] !== 0x55 || bytes[2] !== 0xaa || bytes[4] !== payload[0] || bytes[3] === 0xd1) return;
          if (bytes[3] === 0xd4) {
            const err = new Error('Controller rejected reading this setting.');
            err.name = 'NotSupportedError';
            reject(err);
            return;
          }
          try { resolve(parser(bytes)); } catch (err) { reject(err); }
        };
        dev.addEventListener('inputreport', listener);
      }) : null;
      const frame = buildFrame(dir, payload);
      const [, result] = await Promise.race([Promise.all([dev.sendReport(0, frame), reply]), timeout]);
      await pause(dir === 0x50 ? 18 : 165);
      if (!alive()) fail('Controller disconnected.');
      return result;
    } finally {
      clearTimeout(timer);
      if (listener) dev.removeEventListener('inputreport', listener);
    }
  }

  async read(key, slot = 0) {
    if (key !== '1' && !BASE_KEYS.includes(key) && !/^5\.[0-7]\.(?:\d|1\d|2[01])$/.test(key)) {
      fail('Unknown read key.');
    }
    const [sub, ...args] = key.split('.').map(Number);
    if (!inRange(slot, 0, 3)) fail('Profile slot out of range.');
    const run = () => this.send(0x50, sub === 1 ? [1] : [sub, slot, ...args], bytes => parseReply(bytes, sub, slot, args));
    try {
      return await run();
    } catch (err) {
      if (err.name !== 'TimeoutError' || this.closed || !this.device.opened) throw err;
      await pause(50);
      return run();
    }
  }

  async guard(expectedSlot = this.info[5]) {
    const info = await this.read('1');
    if (!sameArr(info.slice(6, 10), this.info.slice(6, 10)) || info[5] !== expectedSlot) {
      fail('Controller or active profile changed. Please reload.');
    }
    return info;
  }

  assertCanWrite(slot) {
    assertWritable();
    if (slot !== this.info[5]) fail('Activate this profile slot before saving changes to it.');
    if (!this.verifiedVersion) fail('This stock firmware version is read-only on this mirror (verified edits require stock v1.1.0).');
  }

  async readSteps(records, id, slot) {
    for (let seq = 0; seq <= 20; seq++) {
      const k = `5.${id}.${seq}`;
      const row = records[k] = await this.read(k, slot);
      if (!row[2] || row[8]) break;
    }
  }

  async snapshot(slot = this.info[5], onProgress = () => {}) {
    await this.guard();
    const records = {};
    let done = 0;
    for (const key of BASE_KEYS) {
      try {
        records[key] = await this.read(key, slot);
      } catch (err) {
        if (key !== '11' || !['NotSupportedError', 'TimeoutError'].includes(err.name)) throw err;
        records[key] = null;
      }
      onProgress(++done);
    }
    for (const id of EXTRA_IDS) {
      await this.readSteps(records, id, slot);
      onProgress(++done);
    }
    await this.guard();
    return { slot, records };
  }

  async activate(slot) {
    assertWritable();
    if (!this.verifiedVersion) fail('Switching profiles requires verified stock v1.1.0 firmware.');
    if (!inRange(slot, 0, 3) || slot === this.info[5]) fail('Pick a different profile slot.');
    await this.guard();
    await this.send(0x51, [1, slot]);
    this.info = await this.guard(slot);
  }

  async saveRecord(snap, key, nextVal) {
    this.assertCanWrite(snap.slot);
    const steps = validateRecord(key, snap.records[key], nextVal);
    let cur = snap.records[key];
    const sub = Number(key.split('.')[0]);
    for (const step of steps) {
      await this.guard();
      if (!sameArr(await this.read(key, snap.slot), cur)) {
        fail('Setting changed externally. Please reload before saving.');
      }
      await this.send(0x51, [sub, snap.slot, ...step.data]);
      if (sub === 17) await pause(400);
      if (!sameArr(await this.read(key, snap.slot), step.expect)) {
        fail('Write readback mismatch. Stopped.');
      }
      cur = step.expect;
    }
    await this.guard();
    if (!sameArr(await this.read(key, snap.slot), nextVal)) {
      fail('Final readback mismatch. Please reload.');
    }
    snap.records[key] = nextVal.slice();
  }
}

export function mountZdds4Stock(host, { onClose, onOpenUpdater } = {}) {
  const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
  let client = null;
  let snap = null;
  let tab = 0;
  let lightZone = 0;
  let busy = false;
  let rafId = 0;
  let recording = false;
  let recorded = [];
  let recordStart = 0;
  let statusMsg = '';
  let statusError = false;

  const TABS = [
    'Overview', 'Buttons', 'Sticks', 'Triggers', 'Lights', 'Polling Rate', 'Live Input'
  ];

  shadow.innerHTML = `
    <link rel="stylesheet" href="./stock.css">
    <style>
      .z-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px;padding:14px 18px;border:1px solid var(--line);border-radius:16px;background:var(--card)}
      .z-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px}
      .z-tabs button{min-height:36px;padding:6px 14px;border-radius:10px;font-size:13px}
      .z-tabs button[aria-pressed="true"]{background:var(--selected);border-color:var(--selected-line);color:var(--a)}
      .z-slots{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
      .z-slots button{min-height:34px;padding:4px 12px;font-size:13px}
      .z-slots button[aria-pressed="true"]{background:var(--selected);border-color:var(--selected-line);color:var(--a)}
      .z-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:600;border:1px solid var(--line);background:var(--control)}
      .z-pill.is-warn{color:var(--warning);border-color:color-mix(in srgb,var(--warning) 40%,transparent)}
      .z-map-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;width:100%}
      .z-map-item{padding:11px 13px;border:1px solid var(--line);border-radius:11px;background:var(--control);font-size:13px}
      .z-map-item strong{display:block;color:var(--ink);margin-bottom:3px}
      .z-map-item span{color:var(--muted)}
      .z-macro-step{display:flex;justify-content:space-between;gap:8px;font-size:12px;padding:3px 0;border-top:1px dashed var(--line);color:var(--muted)}
      .z-svg-wrap{max-width:520px;margin:0 auto 14px;width:100%}
      .z-svg-wrap img{width:100%;height:auto;display:block}
      .z-note{font-size:12px;color:var(--muted);line-height:1.55}
    </style>
    <div id="tools"></div>
    <div id="message" role="status" aria-live="polite"></div>
    <div class="z-tabs" id="tabs" role="tablist"></div>
    <div id="body"></div>
  `;

  const $ = id => shadow.getElementById(id);

  function setMsg(text, isErr = false) {
    statusMsg = text;
    statusError = isErr;
    const el = $('message');
    el.textContent = text;
    el.classList.toggle('error', isErr);
  }

  function canEdit() {
    return !!client && !!snap && !busy && !isReadOnlyLocked() && client.verifiedVersion && snap.slot === client.info[5];
  }

  function stopLoop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    recording = false;
  }

  async function runTask(label, fn) {
    if (busy) return;
    busy = true;
    renderHeader();
    setMsg(label);
    try {
      await fn();
    } catch (err) {
      setMsg(err?.message || String(err), true);
    } finally {
      busy = false;
      renderAll();
    }
  }

  function formatPair(rec) {
    if (!rec) return 'Unreadable';
    const [, kind, k1, k2] = rec;
    const table = kind === 1 ? PAD_NAMES : KEY_NAMES;
    const a = k1 ? (table[k1] || `Code ${k1}`) : 'None';
    const b = k2 ? ` + ${table[k2] || `Code ${k2}`}` : '';
    return `${a}${b}`;
  }

  function formatTurbo(rec) {
    if (!rec) return '';
    const [, mode, rate] = rec;
    if (!mode) return 'Turbo off';
    return `${mode === 1 ? 'Semi-Auto' : 'Full-Auto'} · ${rate}/sec`;
  }

  function exportJson() {
    if (!snap || !client) return;
    const payload = {
      model: 'ZDDS4',
      version: client.version,
      slot: snap.slot + 1,
      activeSlot: client.info[5] + 1,
      exportedAt: new Date().toISOString(),
      records: snap.records
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ZDDS4-stock-slot${snap.slot + 1}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMsg('Exported current stock profile JSON.');
  }

  function exportCsv() {
    if (!recorded.length) return;
    const header = 'ms,LX,LY,RX,RY,LT,RT,buttons\n';
    const rows = recorded.map(r => r.join(',')).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ZDDS4-input-${Date.now()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderHeader() {
    if (!client) { $('tools').innerHTML = ''; return; }
    const active = client.info[5];
    const viewing = snap ? snap.slot : active;
    const locked = isReadOnlyLocked();
    const lockPill = locked
      ? '<span class="z-pill is-warn">Read-Only Lock: ON</span>'
      : (client.verifiedVersion ? '<span class="z-pill">Edits Unlocked (v1.1.0)</span>' : `<span class="z-pill is-warn">Read-Only (Stock v${esc(client.version)})</span>`);
    const slotBtns = [0, 1, 2, 3].map(i =>
      `<button type="button" data-slot="${i}" aria-pressed="${i === viewing}" ${busy ? 'disabled' : ''}>P${i + 1}${i === active ? ' •' : ''}</button>`
    ).join('');
    $('tools').innerHTML = `
      <div class="z-bar">
        <div class="actions">
          <strong>ZDDS4 · Stock v${esc(client.version)}</strong>
          ${lockPill}
        </div>
        <div class="z-slots">${slotBtns}</div>
        <div class="actions">
          ${viewing !== active && client.verifiedVersion && !locked ? `<button type="button" id="zActivate" class="primary" ${busy ? 'disabled' : ''}>Activate P${viewing + 1}</button>` : ''}
          <button type="button" id="zReload" ${busy ? 'disabled' : ''}>Reload</button>
          <button type="button" id="zExport" ${busy || !snap ? 'disabled' : ''}>Export JSON</button>
          <button type="button" id="zUpdater">Official Updater &#8599;</button>
          <button type="button" id="zClose">Disconnect</button>
        </div>
      </div>`;
    shadow.querySelectorAll('[data-slot]').forEach(btn => {
      btn.onclick = () => {
        const next = Number(btn.dataset.slot);
        runTask(`Reading ZDDS4 Profile ${next + 1}…`, async () => {
          snap = await client.snapshot(next);
          setMsg(`Loaded Profile ${next + 1}${next === client.info[5] ? ' (active)' : ' (preview — activate slot to edit)'}.`);
        });
      };
    });
    const actBtn = $('zActivate');
    if (actBtn) actBtn.onclick = () => runTask(`Activating Profile ${viewing + 1}…`, async () => {
      await client.activate(viewing);
      snap = await client.snapshot(viewing);
      setMsg(`Profile ${viewing + 1} is now active.`);
    });
    $('zReload').onclick = () => runTask('Reloading ZDDS4 settings…', async () => {
      client.info = await client.read('1');
      snap = await client.snapshot(snap ? snap.slot : client.info[5]);
      setMsg(`Reloaded Profile ${snap.slot + 1}.`);
    });
    $('zExport').onclick = exportJson;
    $('zUpdater').onclick = () => onOpenUpdater?.();
    $('zClose').onclick = () => disconnect();
  }

  function renderTabs() {
    $('tabs').innerHTML = TABS.map((name, i) =>
      `<button type="button" role="tab" data-tab="${i}" aria-pressed="${i === tab}">${name}</button>`
    ).join('');
    shadow.querySelectorAll('[data-tab]').forEach(btn => {
      btn.onclick = () => {
        stopLoop();
        tab = Number(btn.dataset.tab);
        renderTabs();
        renderBody();
      };
    });
  }

  function renderOverview(body) {
    const r = snap.records;
    const stick = r['9'] || [0, 0, 0, 0];
    const trig = r['10'] || [0, 0, 100, 100, 0, 0];
    const rate = r['17'] ? (RATES[r['17'][0]] ? `${RATES[r['17'][0]]} Hz` : `Code ${r['17'][0]}`) : '—';
    const modeLabel = v => v === 1 ? 'Short (Micro-Switch)' : 'Long (Linear)';
    body.innerHTML = `
      <div class="card hero">
        <div>
          <small>STOCK ZDDS4 · PROFILE ${snap.slot + 1}</small>
          <h2>ZDDS4</h2>
          <p>Active slot is <strong>Profile ${client.info[5] + 1}</strong>. Unlock Read-Only Lock in the top bar to edit verified stock v1.1.0 settings. Firmware flashing (Galaxy 0.42 D4) stays disabled on this static mirror &mdash; use Official Updater &#8599;.</p>
          <div class="actions"><button type="button" class="primary" id="zGoInput">Open Live Input</button></div>
        </div>
        <img src="zdds4.svg" alt="ZDDS4 button layout">
      </div>
      <div class="grid">
        <div class="card">
          <h2>Sticks &amp; Triggers</h2>
          <div class="line"><span>Stick Inner DZ (L / R)</span><strong>${stick[0]}% / ${stick[1]}%</strong></div>
          <div class="line"><span>Stick Outer DZ (L / R)</span><strong>${stick[2]}% / ${stick[3]}%</strong></div>
          <div class="line"><span>LT Travel / Range</span><strong>${modeLabel(trig[4])} · ${trig[0]}%–${trig[3]}%</strong></div>
          <div class="line"><span>RT Travel / Range</span><strong>${modeLabel(trig[5])} · ${trig[1]}%–${trig[2]}%</strong></div>
        </div>
        <div class="card">
          <h2>Hardware &amp; Polling</h2>
          <div class="line"><span>USB Polling Rate</span><strong>${rate}</strong></div>
          <div class="line"><span>Stock Firmware</span><strong>v${esc(client.version)}</strong></div>
          <div class="line"><span>HOME Light</span><strong>${r['16.0']?.[1] ? `${EFFECTS[r['16.0'][2]] || 'On'} (${r['16.0'][3]}/255)` : 'Off'}</strong></div>
          <div class="line"><span>Vibration (L / R)</span><strong>${r['12'] ? `${r['12'][0]}% / ${r['12'][1]}%` : '—'}</strong></div>
        </div>
      </div>`;
    $('zGoInput').onclick = () => { tab = 6; renderTabs(); renderBody(); };
  }

  function renderButtons(body) {
    const r = snap.records;
    const stdHtml = STD_LABELS.map((label, i) => `
      <div class="z-map-item">
        <strong>${esc(label)}</strong>
        <span>${esc(formatPair(r[`2.${i + 1}`]))}</span><br>
        <span>${esc(formatTurbo(r[`14.${i + 1}`]))}</span>
      </div>`).join('');
    const extraHtml = EXTRA_LABELS.map((label, id) => {
      const m = decodeMacro(r, id);
      const modeTxt = `${m.mode[0] ? 'Hold' : 'Tap'}${m.mode[1] ? ' · Loop' : ''}`;
      const stepsTxt = m.steps.length
        ? m.steps.map((s, idx) => `<div class="z-macro-step"><b>#${idx + 1} ${esc(s.type)}: ${esc(s.label)}</b><span>${s.durationMs}ms / ${s.delayMs}ms</span></div>`).join('')
        : '<span>Empty</span>';
      return `<div class="z-map-item"><strong>${esc(label)}</strong><span>${m.steps.length} step(s) · ${modeTxt}</span>${stepsTxt}</div>`;
    }).join('');
    body.innerHTML = `
      <div class="card">
        <h2>Button Layout &amp; Mappings (Profile ${snap.slot + 1})</h2>
        <div class="z-svg-wrap"><img src="zdds4.svg" alt="ZDDS4 button layout"></div>
        <h3>Standard Buttons (Read-Only Summary)</h3>
        <div class="z-map-grid" style="margin:12px 0 20px">${stdHtml}</div>
        <h3>Extra Buttons &amp; Macros</h3>
        <div class="z-map-grid" style="margin-top:12px">${extraHtml}</div>
      </div>`;
  }

  function renderSticks(body) {
    const cur = snap.records['9'];
    const editable = canEdit();
    body.innerHTML = `
      <div class="card">
        <h2>Stick Deadzones (Profile ${snap.slot + 1})</h2>
        <p class="z-note">Inner + Outer deadzone must stay under 100% on each stick.</p>
        <fieldset id="zForm" ${editable ? '' : 'disabled'}>
          <div class="grid" style="margin-top:16px">
            ${[0, 1].map(i => `
              <div>
                <h3>${i === 0 ? 'Left Stick' : 'Right Stick'}</h3>
                <div class="control"><span>Inner Deadzone</span><input id="in${i}" type="number" min="0" max="99" value="${cur[i]}"></div>
                <div class="control"><span>Outer Deadzone</span><input id="out${i}" type="number" min="0" max="99" value="${cur[i + 2]}"></div>
              </div>`).join('')}
          </div>
          <div class="end"><button type="button" id="zSave" class="primary">Save to Profile ${snap.slot + 1}</button></div>
        </fieldset>
      </div>`;
    $('zSave').onclick = () => runTask('Saving stick deadzones…', async () => {
      const next = [0, 1, 2, 3].map(i => Number($(i < 2 ? `in${i}` : `out${i - 2}`).value));
      await client.saveRecord(snap, '9', next);
      setMsg('Stick deadzones saved and verified.');
    });
  }

  function renderTriggers(body) {
    const cur = snap.records['10'];
    const editable = canEdit();
    body.innerHTML = `
      <div class="card">
        <h2>Triggers (Profile ${snap.slot + 1})</h2>
        <p class="z-note">Keeps stock ZDDS4 trigger scaling. Full Output must be greater than Start.</p>
        <fieldset id="zForm" ${editable ? '' : 'disabled'}>
          <div class="grid" style="margin-top:16px">
            ${[0, 1].map(i => `
              <div>
                <h3>${i === 0 ? 'LT (Left Trigger)' : 'RT (Right Trigger)'}</h3>
                <div class="control"><span>Travel Mode</span><select id="mode${i}"><option value="0" ${cur[4 + i] === 0 ? 'selected' : ''}>Long (Linear)</option><option value="1" ${cur[4 + i] === 1 ? 'selected' : ''}>Short (Micro-Switch)</option></select></div>
                <div class="control"><span>Start (%)</span><input id="start${i}" type="number" min="0" max="99" value="${cur[i]}"></div>
                <div class="control"><span>Full Output (%)</span><input id="full${i}" type="number" min="1" max="100" value="${cur[3 - i]}"></div>
              </div>`).join('')}
          </div>
          <div class="end"><button type="button" id="zSave" class="primary">Save to Profile ${snap.slot + 1}</button></div>
        </fieldset>
      </div>`;
    $('zSave').onclick = () => runTask('Saving trigger settings…', async () => {
      const next = [
        Number($('start0').value), Number($('start1').value),
        Number($('full1').value), Number($('full0').value),
        Number($('mode0').value), Number($('mode1').value)
      ];
      await client.saveRecord(snap, '10', next);
      setMsg('Trigger settings saved and verified.');
    });
  }

  function renderLights(body) {
    const key = `16.${lightZone}`;
    const cur = snap.records[key];
    const hex = '#' + cur.slice(4).map(v => v.toString(16).padStart(2, '0')).join('');
    const editable = canEdit();
    body.innerHTML = `
      <div class="card">
        <div class="row">
          <h2>Lighting (Profile ${snap.slot + 1})</h2>
          <select id="zZone">${ZONE_LABELS.map((l, i) => `<option value="${i}" ${i === lightZone ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </div>
        <fieldset id="zForm" ${editable ? '' : 'disabled'}>
          <div class="control"><span>Power</span><select id="zPow"><option value="0" ${cur[1] === 0 ? 'selected' : ''}>Off</option><option value="1" ${cur[1] === 1 ? 'selected' : ''}>On</option></select></div>
          <div class="control"><span>Effect</span><select id="zEff">${Object.entries(EFFECTS).map(([k, v]) => `<option value="${k}" ${Number(k) === cur[2] ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
          <div class="control"><span>Brightness (0–255)</span><input id="zBri" type="number" min="0" max="255" value="${cur[3]}"></div>
          <div class="control"><span>Color</span><input id="zCol" type="color" value="${hex}"></div>
          <div class="end"><button type="button" id="zSave" class="primary">Save to Profile ${snap.slot + 1}</button></div>
        </fieldset>
      </div>`;
    $('zZone').onchange = e => { lightZone = Number(e.target.value); renderBody(); };
    $('zSave').onclick = () => runTask('Saving lighting settings…', async () => {
      const rgb = $('zCol').value.slice(1).match(/../g).map(h => parseInt(h, 16));
      const next = [lightZone, Number($('zPow').value), Number($('zEff').value), Number($('zBri').value), ...rgb];
      await client.saveRecord(snap, key, next);
      setMsg('Lighting saved and verified.');
    });
  }

  function renderRate(body) {
    const cur = snap.records['17'];
    const editable = canEdit();
    body.innerHTML = `
      <div class="card">
        <h2>USB Polling Rate (Profile ${snap.slot + 1})</h2>
        <p class="z-note">Changing polling rate may briefly reconnect USB. If disconnected, reconnect to verify.</p>
        <fieldset id="zForm" ${editable ? '' : 'disabled'}>
          <div class="control"><span>Wired Polling Rate</span><select id="zRate">${Object.entries(RATES).map(([k, hz]) => `<option value="${k}" ${Number(k) === cur[0] ? 'selected' : ''}>${hz} Hz</option>`).join('')}</select></div>
          <div class="end"><button type="button" id="zSave" class="primary">Save to Profile ${snap.slot + 1}</button></div>
        </fieldset>
      </div>`;
    $('zSave').onclick = () => runTask('Saving USB polling rate…', async () => {
      await client.saveRecord(snap, '17', [Number($('zRate').value), ...cur.slice(1)]);
      setMsg('Polling rate saved and verified.');
    });
  }

  function renderLiveInput(body) {
    body.innerHTML = `
      <div class="card">
        <div class="row"><h2>Live Input (Browser Gamepad API)</h2><span id="zGpState" class="z-note">Press any button on the controller to start reading.</span></div>
        <div class="grid">
          <div class="center"><div class="axis"><span class="dot" id="zDot0" style="left:50%;top:50%"></span></div><output id="zStick0">L: 0.00, 0.00</output></div>
          <div class="center"><div class="axis"><span class="dot" id="zDot1" style="left:50%;top:50%"></span></div><output id="zStick1">R: 0.00, 0.00</output></div>
        </div>
        <div class="meters">
          <div class="meter"><span>LT</span><strong id="zLtVal">0%</strong><progress id="zLtBar" max="1" value="0"></progress></div>
          <div class="meter"><span>RT</span><strong id="zRtVal">0%</strong><progress id="zRtBar" max="1" value="0"></progress></div>
        </div>
        <div class="keys" id="zKeys">${STD_LABELS.slice(0, 16).map(l => `<span>${esc(l)}</span>`).join('')}</div>
        <div class="end">
          <span id="zRecCount" class="z-note"></span>
          <button type="button" id="zRecBtn">Start Recording</button>
          <button type="button" id="zCsvBtn" disabled>Export CSV</button>
        </div>
      </div>`;
    const keyEls = Array.from(shadow.querySelectorAll('#zKeys span'));
    const mapIdx = [12, 15, 13, 14, 0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 6, 7];
    $('zRecBtn').onclick = () => {
      recording = !recording;
      if (recording) { recorded = []; recordStart = performance.now(); }
      $('zRecBtn').textContent = recording ? 'Stop Recording' : 'Start Recording';
      $('zCsvBtn').disabled = recording || !recorded.length;
    };
    $('zCsvBtn').onclick = exportCsv;

    const tick = () => {
      const pads = Array.from(navigator.getGamepads?.() || []).filter(Boolean);
      const gp = pads[0];
      const stateEl = $('zGpState');
      if (!stateEl) return;
      if (!gp) {
        stateEl.textContent = 'Press any button on the controller to start reading.';
      } else if (pads.length > 1) {
        stateEl.textContent = 'Multiple controllers detected — keep only ZDDS4 plugged in.';
      } else {
        stateEl.textContent = gp.id;
        for (const s of [0, 1]) {
          const x = gp.axes[s * 2] ?? 0, y = gp.axes[s * 2 + 1] ?? 0;
          const dot = $(`zDot${s}`);
          if (dot) { dot.style.left = `${50 + x * 46}%`; dot.style.top = `${50 + y * 46}%`; }
          const out = $(`zStick${s}`);
          if (out) out.textContent = `${s ? 'R' : 'L'}: ${x.toFixed(3)}, ${(-y).toFixed(3)}`;
        }
        const lt = gp.buttons[6]?.value ?? 0, rt = gp.buttons[7]?.value ?? 0;
        $('zLtVal').textContent = `${Math.round(lt * 100)}%`; $('zLtBar').value = lt;
        $('zRtVal').textContent = `${Math.round(rt * 100)}%`; $('zRtBar').value = rt;
        mapIdx.forEach((bIdx, uiIdx) => {
          keyEls[uiIdx]?.classList.toggle('hit', !!gp.buttons[bIdx]?.pressed);
        });
        if (recording) {
          const mask = gp.buttons.reduce((m, b, i) => b.pressed ? m | (1 << i) : m, 0);
          recorded.push([
            Math.round(performance.now() - recordStart),
            (gp.axes[0] ?? 0).toFixed(4), (-(gp.axes[1] ?? 0)).toFixed(4),
            (gp.axes[2] ?? 0).toFixed(4), (-(gp.axes[3] ?? 0)).toFixed(4),
            lt.toFixed(3), rt.toFixed(3), mask
          ]);
          $('zRecCount').textContent = `${recorded.length} samples`;
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function renderBody() {
    const body = $('body');
    if (!client || !snap) { body.innerHTML = ''; return; }
    if (tab === 0) renderOverview(body);
    else if (tab === 1) renderButtons(body);
    else if (tab === 2) renderSticks(body);
    else if (tab === 3) renderTriggers(body);
    else if (tab === 4) renderLights(body);
    else if (tab === 5) renderRate(body);
    else if (tab === 6) renderLiveInput(body);
  }

  function renderAll() {
    renderHeader();
    renderTabs();
    renderBody();
  }

  async function disconnect() {
    stopLoop();
    const old = client;
    client = null;
    snap = null;
    if (old) await old.close().catch(() => {});
    host.hidden = true;
    setMsg('');
    onClose?.();
  }

  window.addEventListener('ce40u:lockchange', () => {
    if (client && snap) renderAll();
  });

  return {
    async connect(device) {
      await disconnect();
      const next = new StockZdds4Client(device);
      host.hidden = false;
      client = next;
      setMsg('Opening stock ZDDS4 interface…');
      try {
        await next.open();
        snap = await next.snapshot(next.info[5]);
        tab = 0;
        setMsg(`Connected to stock ZDDS4 v${next.version} (Profile ${snap.slot + 1}).`);
        renderAll();
      } catch (err) {
        client = null;
        snap = null;
        await next.close().catch(() => {});
        host.hidden = true;
        throw err;
      }
    },
    disconnect
  };
}
