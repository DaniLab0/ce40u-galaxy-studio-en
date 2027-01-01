import {linkedProfiles,linkProfile} from './legend-light.js?v=48';
import {pulsePacket, decodeSettings, sameSettings, crc16, RATES} from './legend-codec.js?v=48';
import {decodeTrace06} from './lab-trace.js';
import {validShapeReadback, validFactoryRequest, readShape, sameShape, supportsLatency, transfer} from './legend-shape.js?v=48';
import {readProfiles} from './legend-profiles.js?v=48';
import {readExtension, triggerRequest} from './legend-extension.js?v=48';
import {validT1} from './legend-trigger-t1.js?v=48';
import {assertWritable} from './safety.js';

export async function checkedLink(raw) {
  if (raw.vendorId !== 0x413d || raw.productId !== 0xce05 ||
      !raw.collections?.some(c => c.usagePage === 0xff40 && c.usage === 4 &&
        [5, 6, 7, 10].every(id => c.featureReports?.some(r => r.reportId === id)))) {
    throw Error('Complete FF40 configuration interface not found. Use XInput test instead.');
  }
  if (raw.opened) throw Error('Please disconnect any other tuning session first.');
  const read = id => transfer(() => raw.receiveFeatureReport(id));
  async function snapshot() {
    const settings = decodeSettings(await read(6));
    const trace = decodeTrace06(await read(5));
    const shape = await readShape(raw, undefined, true, initial.tag);
    const profiles = await readProfiles(raw, undefined, true);
    if (settings.mode !== 10 || trace.mode !== 10 || trace.fault || (trace.status & 3) !== 3 ||
        settings.labVersion !== 16 || settings.config.leftRadial === undefined ||
        shape.labVersion !== 16 || profiles.profileVersion !== 16 || profiles.revision !== settings.revision) {
      throw Error('Input status, version, or profile revision mismatch. Tuning stopped.');
    }
    return {settings, trace, shape, profiles};
  }
  let a, b, initial;
  try {
    await raw.open();
    if (!raw.collections.some(c => c.usagePage === 0xff40 && c.usage === 4 && c.featureReports?.some(r => r.reportId === 11))) {
      throw Error('Please update Ultimate Legend firmware before tuning.');
    }
    initial = await readExtension(raw);
    if (!initial.nativeKeys) throw Error('Please update Ultimate Legend firmware before tuning.');
    a = await snapshot();
    await new Promise(resolve => setTimeout(resolve, 90));
    b = await snapshot();
    if (a.settings.cycles === b.settings.cycles || a.trace.snapshotCycles === b.trace.snapshotCycles ||
        a.settings.persistentShift !== b.settings.persistentShift || a.settings.supportsAxisFlip !== b.settings.supportsAxisFlip || a.settings.persistentAxisFlip !== b.settings.persistentAxisFlip ||
        a.settings.revision !== b.settings.revision || !sameSettings(a.settings.config, b.settings.config) ||
        a.shape.revision !== b.shape.revision || a.shape.moduleCalibration !== b.shape.moduleCalibration ||
        a.shape.buildVersion !== b.shape.buildVersion || a.shape.linkedProfiles !== b.shape.linkedProfiles ||
        a.shape.shape.center50 !== b.shape.shape.center50 || a.shape.factoryOnly !== b.shape.factoryOnly || (a.shape.factoryState === undefined) !== (b.shape.factoryState === undefined) ||
        !sameShape(a.shape.shape, b.shape.shape) ||
        JSON.stringify(a.profiles) !== JSON.stringify(b.profiles)) {
      throw Error('Two readbacks did not match or input stalled. Please reconnect.');
    }
    b.latency = raw.collections.some(c => c.usagePage === 0xff40 && c.usage === 4 &&
      [5, 6, 7, 8, 9, 10].every(id => c.featureReports?.some(r => r.reportId === id))) &&
      await supportsLatency(raw).catch(() => false);
    if (!b.latency || JSON.stringify(initial) !== JSON.stringify(await readExtension(raw))) {
      throw Error('Tuning interface or button-mapping readback mismatch. Please reconnect the controller.');
    }
    if (b.settings.config.rate === 128 && !initial.arc128) throw Error('Stick Sampling Rate does not match firmware capabilities.');
    if (b.settings.supportsLowLatency && ((!initial.isZdds4 && initial.tag !== 'L30') || !b.settings.persistentAxisFlip)) {
      throw Error('Experimental options do not match firmware version.');
    }
    if ((initial.precision && b.settings.config.leftSample) || ((b.settings.config.leftSample || b.settings.config.rightSample) && !initial.sample033) ||
        ([b.settings.config.leftSample, b.settings.config.rightSample].includes('inc') && !initial.sample034)) {
      throw Error('Sampling algorithm does not match firmware version.');
    }
    b.extension = initial;
    if (b.shape.linkedProfiles && !initial.fullBridge) throw Error('Onboard slot linking does not match button firmware capabilities.');
    if (b.shape.shape.center50 && !initial.triggerT1) throw Error('Center and trigger firmware flags disagree. Check firmware.');
    if (!validShapeReadback(b.shape.shape)) throw Error('8-Direction Rim Calibration data is invalid. Please recalibrate.');
  } catch (e) {
    if (raw.opened) await raw.close().catch(() => {});
    throw e;
  }
  const settingsFormat = b.settings.tuneFormat ?? (b.settings.filterTest ? 15 : b.settings.supportsLowLatency ? 12 : b.settings.supportsAxisFlip ? 11 : 10);
  const validShift = packet => {
    if (!b.settings.supportsShift) return !packet.subarray(34, 62).some(Boolean);
    const flags = packet[34], grade = packet[35], window = packet[36] | (packet[37] << 8),
      threshold = packet[38] | (packet[39] << 8);
    return !(flags & (settingsFormat === 18 ? 0x98 : 0xf8)) &&
      (!(flags & 32) || !(flags & 0x43)) && grade >= 65 && grade <= 72 && RATES.includes(window) &&
      (threshold === 0 || (threshold >= 4 && threshold <= 1024)) &&
      (b.settings.supportsMotors ? packet[40] <= 100 && packet[41] <= 100 : !packet[40] && !packet[41]) &&
      packet[42] === 1 && !packet[43] &&
      !packet.subarray(44, 62).some(Boolean);
  };
  let enabled = false, closed = false;
  const dev = {
    raw, snapshot: b, productName: raw.productName,
    collections: raw.collections, legend: true, galaxy: true, zdds4: !!initial.isZdds4,
    model: initial.isZdds4 ? 'ZDDS4' : 'ZDU01',
    galaxyVersion: initial.zdds4Version || initial.galaxyVersion,
    get opened() { return !closed && raw.opened; },
    get live() { return this.writable; },
    async open() { if (!this.opened) throw Error('Device disconnected.'); },
    async close() { closed = true; enabled = false; if (raw.opened) await raw.close(); },
    get writable() { return this.opened && enabled; },
    enable() { if (this.opened && b.latency) enabled = true; },
    async receiveFeatureReport(id) {
      if (!this.opened || (![5, 6, 7, 8, 9, 10, 11].includes(id))) throw Error('This report is not supported by the current interface.');
      return raw.receiveFeatureReport(id);
    },
    async sendFeatureReport(id, payload) {
      if (!this.opened || !enabled) throw Error('Please enable tuning at the top first.');
      if (id !== 8) assertWritable();
      const packet = Uint8Array.of(id, ...payload);
      if (id === 6 && b.settings.motorStatus && packet[4] === 77) {
        const expected = pulsePacket(packet[7]);
        if (packet.length !== 64 || !expected.every((v, i) => v === packet[i])) {
          throw Error('Invalid motor pulse command.');
        }
        return raw.sendFeatureReport(6, expected.slice(1));
      }
      if (id === 7 && b.shape.factoryState !== undefined && (b.shape.factoryOnly || packet[7] !== 0)) {
        if (!validFactoryRequest(packet)) throw Error('Invalid factory calibration request.');
        return raw.sendFeatureReport(id, payload);
      }
      if (id === 11 && packet.length === 64) {
        if (b.extension.arc128 && packet[2] === 84) {
          const expected = triggerRequest([...packet.slice(4, 8)], [...packet.slice(8, 12)], !!b.extension.triggerT1, packet[12]);
          if (!expected.every((v, i) => packet[i] === v)) throw Error('Invalid trigger report.');
          return raw.sendFeatureReport(id, expected.slice(1));
        }
        throw Error('Legacy U2 mapping writes are disabled on this page.');
      }
      if (id === 10 && packet[5] !== 1 && packet.subarray(20, 62).some(Boolean)) {
        const d = new DataView(packet.buffer);
        if (packet.length !== 64 || !b.extension.triggerT1 || packet[5] !== 2 ||
            d.getUint32(20, true) !== 0x3154 || !validT1([24, 26, 28, 30].map(i => d.getUint16(i, true))) ||
            packet.subarray(32, 62).some(Boolean)) throw Error('Trigger calibration command does not match firmware.');
      }
      if (!b.extension.arc128 && ((id === 6 && packet[16] === 128) || (id === 8 && packet[7] === 128))) {
        throw Error('Current firmware does not support 128 kHz.');
      }
      if (![6, 7, 8, 10].includes(id) || packet.length !== 64 || packet[1] !== 83 || packet[2] !== 69 ||
          packet[3] !== (id === 10 ? 65 : 48 + id) || packet[4] !== ({6: settingsFormat, 7: 1, 8: 1, 10: 16})[id] ||
          (id === 6 && ((b.settings.filterTest ? (packet[33] & 0xb0) : packet[33] > (b.settings.supportsLowLatency ? 31 : b.settings.supportsAxisFlip ? 15 : 0)) ||
            (b.extension.precision && packet[17] > 72) || [packet[17], packet[18]].some(g => !(g >= 65 && g <= (b.settings.supportsLowLatency ? 72 : 70)) &&
              !(b.settings.filterTest && b.extension.sample033 && g >= 97 && g <= 104) &&
              !(b.settings.filterTest && b.extension.sample034 && g >= 81 && g <= 88)) || !validShift(packet))) ||
          (id === 7 && (packet[5] !== 0 || packet[7] !== 0 || packet[60] !== 16 || packet[61] || !packet.subarray(8, 12).some(Boolean))) ||
          (id === 8 && ![1, 2, 3, 4, 5].includes(packet[5]) && !(b.shape.shape.layers && packet[5] === 6)) ||
          (id === 10 && ![1, 2, 3].includes(packet[5])) ||
          crc16(packet.subarray(0, 62)) !== (packet[62] | packet[63] << 8)) {
        throw Error('Configuration report does not match the Ultimate Legend tuning protocol.');
      }
      return raw.sendFeatureReport(id, payload);
    }
  };
  if (linkedProfiles(dev)) {
    // Connecting never changes U1. A blank U2 starts on the physical slot.
    const link = await linkProfile(dev, b.profiles.boot || 1).catch(() => null);
    if (link && !b.profiles.mask && !b.profiles.boot) {
      link.slot = link.actual;
      link.confirmed = true;
    }
  }
  return dev;
}
