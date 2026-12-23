import {assertWritable} from './safety.js';

// Standalone WebHID transport for the stage 2 bench target. No release or
// device secrets enter this module. Each ACK advances exactly one report.
const sessions = new WeakSet();
const codes = ['OK', 'Update file is incomplete', 'Firmware checksum failed', 'Firmware version conflict',
  'Write interrupted; please re-run update', 'Transfer interrupted; please re-run update',
  'This controller has no update key provisioned',
  'Firmware does not match controller stick core'];

function exchange(device, op, value = 0, payload = new Uint8Array()) {
  const report = new Uint8Array(64);
  report.set([83, 50, op, payload.length]);
  new DataView(report.buffer).setUint32(4, value, true);
  report.set(payload, 8);
  return new Promise((resolve, reject) => {
    const hid = globalThis.navigator?.hid;
    function unplug(event) {
      if (event.device === device) finish(new Error('Controller disconnected. Please reconnect and try again.'));
    }
    function finish(error, result) {
      clearTimeout(timeout);
      device.removeEventListener('inputreport', receive);
      hid?.removeEventListener('disconnect', unplug);
      if (error) reject(error);
      else resolve(result);
    }
    function receive({reportId, data}) {
      if (reportId !== 0 || data.byteLength !== 64 || data.getUint8(0) !== 83 ||
          data.getUint8(1) !== 50 || data.getUint8(2) !== op) return;
      const status = data.getUint8(3);
      if (status) return finish(new Error(codes[status] || 'Controller rejected firmware update'));
      const offset = data.getUint32(4, true);
      if ((op === 2 && offset !== 0) || (op === 3 && offset !== value + payload.length) ||
          (op === 4 && offset !== value)) return finish(new Error('Update progress mismatch'));
      finish(null, data);
    }
    const timeout = setTimeout(() => finish(new Error('Controller timed out. Please reconnect.')), 10000);
    device.addEventListener('inputreport', receive);
    hid?.addEventListener('disconnect', unplug);
    Promise.resolve().then(() => device.sendReport(0, report)).catch(finish);
  });
}

export const stage2Filter = Object.freeze({
  vendorId: 0x413d, productId: 0xce52, usagePage: 0xff40, usage: 0x52
});

function checkDevice(device) {
  if (!device?.opened || device.vendorId !== stage2Filter.vendorId ||
      device.productId !== stage2Filter.productId ||
      !device.collections.some(c => c.usagePage === stage2Filter.usagePage && c.usage === stage2Filter.usage))
    throw new Error('Please select the dedicated secure update interface');
}

// Read the device-bound recipient and current secure-loader state. The page
// only sees this public identifier and never receives the device AES key.
export async function readInfo(device) {
  checkDevice(device);
  return exchange(device, 1);
}

function checkedEnvelope(envelope) {
  if (!(envelope instanceof Uint8Array) || envelope.length < 668 ||
      envelope.length > 41116 || envelope.length % 4) throw new Error(codes[1]);
  const bytes = new Uint8Array(envelope);
  const view = new DataView(bytes.buffer);
  if (!['CE40U2S1', 'CE40U2S2', 'ZD01U2S2'].includes(new TextDecoder().decode(bytes.subarray(0, 8))) ||
      view.getUint32(16, true) !== bytes.length - 156) throw new Error(codes[1]);
  return bytes;
}

// Upstream /stage2/ fetch is disabled in this static local mirror.
async function latest() {
  throw new Error('Firmware updates (/stage2/) are disabled in this local mirror. Use https://ce40u.michong.vip/ instead.');
}

export async function transfer(device, envelope) {
  assertWritable();
  checkDevice(device);
  if (sessions.has(device)) throw new Error('Controller update is already in progress');
  const local = envelope === undefined ? null : checkedEnvelope(envelope);
  sessions.add(device);
  try {
    const info = await exchange(device, 1, local ? 0 : 1);
    const bytes = local ?? await latest(info);
    const view = new DataView(bytes.buffer);
    if (!bytes.subarray(20, 32).every((byte, i) => byte === info.getUint8(i + 8)))
      throw new Error('Update file does not match this controller');
    // Older CE40U benches have no model byte. Only ZDU01 uses the ZD01 prefix.
    const model = bytes[0] === 0x5a ? 2 : 1;
    if (model !== (info.getUint8(25) || 1)) throw new Error('Update file does not match controller model');
    const format = bytes[7] === 0x32 ? 2 : 1;
    if (format !== (info.getUint8(24) || 1)) throw new Error(codes[7]);
    await exchange(device, 2, bytes.length);
    for (let offset = 0; offset < bytes.length; offset += 56)
      await exchange(device, 3, offset, bytes.subarray(offset, offset + 56));
    await exchange(device, 4, bytes.length);
    const verified = await exchange(device, 1);
    const serial = verified.getUint32(20, true);
    if (!serial || serial !== view.getUint32(8, true) ||
        model !== (verified.getUint8(25) || 1) || format !== (verified.getUint8(24) || 1) ||
        !bytes.subarray(20, 32).every((byte, i) => byte === verified.getUint8(i + 8)))
      throw new Error('Controller did not confirm the new firmware version');
    return serial;
  } finally {
    sessions.delete(device);
  }
}
