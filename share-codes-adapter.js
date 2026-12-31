// Device adapter connecting Share Codes to CE40U (U2 & classic) and Ultimate Legend (Galaxy & stock ZDU01).
// Never exports or writes calibration data (center offsets, 8-dir rim, rest noise, trigger travel).

import { decodeSettings, encodeSettings, sameSettings, tuningVersion, legendBridgeFamily } from './u2-codec.js?v=46';
import { readShape as readU2Shape, transfer } from './u2-lab07.js?v=46';
import { readShape as readLegendShape } from './legend-shape.js?v=46';
import { readProfiles as readU2Profiles, changeProfile as changeU2Profile } from './u2-profiles.js?v=46';
import { readProfiles as readLegendProfiles, changeProfile as changeLegendProfile } from './legend-profiles.js?v=46';
import { readExtension, applyTriggers } from './legend-extension.js?v=46';
import { isTen, decodeTen, resample } from './u2-curves.js?v=46';
import { createLegendMappingPort, nativeCapabilities, SOURCES, SLOTS } from './legend-native-protocol.js';
import { rowToStickBase, compareVersions } from './share-codes.js?v=46';
import { linkedProfiles, linkProfile } from './legend-light.js?v=46';
import { assertWritable } from './safety.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
const sameArr = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => v === b[i]);
const toShareCurve = pts => isTen(pts) ? resample(decodeTen(pts), false) : pts;
const cleanFw = v => { const m = /\d+\.\d+(?:\.\d+)?/.exec(String(v || '')); return m ? m[0] : '0.16'; };

function inferProfileFormat(fw) {
  if (!fw) return 15;
  if (compareVersions(fw, '0.27') >= 0) return 27;
  if (compareVersions(fw, '0.26') >= 0) return 26;
  if (compareVersions(fw, '0.23') >= 0) return 23;
  if (compareVersions(fw, '0.22') >= 0) return 22;
  if (compareVersions(fw, '0.21') >= 0) return 21;
  return 15;
}

function pickStickFeel(config) {
  const out = {
    rate: config.rate,
    left: config.left,
    right: config.right,
    leftWindow: config.leftWindow,
    rightWindow: config.rightWindow,
    leftThreshold: config.leftThreshold,
    rightThreshold: config.rightThreshold
  };
  for (const k of [
    'usbHz', 'leftStep', 'rightStep', 'leftSnap', 'rightSnap',
    'leftRadial', 'leftTurn', 'rightRadial', 'rightTurn',
    'leftFlipX', 'leftFlipY', 'rightFlipX', 'rightFlipY'
  ]) {
    if (config[k] !== undefined) out[k] = config[k];
  }
  return out;
}

async function writeTuneCompat(device, base, config, signal) {
  assertWritable();
  const isLegend = !!device.legend;
  const random = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  const token = random === base.token ? ((random + 1) >>> 0) || 1 : random;
  const fastSampling = isLegend || config.rate === 128 || base.config.rate === 128;
  const supportsAxisFlip = !!base.supportsAxisFlip;
  const payload = encodeSettings(config, token, base.revision, tuningVersion(base), fastSampling, supportsAxisFlip,
    !!base.supportsLowLatency, !!base.supportsShift);
  await transfer(() => device.sendFeatureReport(6, payload), signal);
  const expectedRev = (base.revision + 1) >>> 0;
  for (let i = 0; i < 35; i++) {
    const view = await transfer(() => device.receiveFeatureReport(6), signal);
    const v = decodeSettings(view, isLegend);
    if (v.token === token) {
      if (v.result !== 1 || v.revision !== expectedRev || !sameSettings(v.config, config)) {
        throw Error('Controller did not confirm the Stick Feel update. Please reload.');
      }
      return v;
    }
    if (v.revision !== base.revision || v.token !== base.token) {
      throw Error('Controller settings changed during import. Please reload.');
    }
    await wait(25);
  }
  throw Error('Stick Feel readback timed out. Please reload.');
}

function makeLegendPort(link, signal) {
  const numbered = !link.stock;
  const bridgeTag = link.snapshot?.extension?.tag;
  const family = legendBridgeFamily(bridgeTag);
  const fullBridge = numbered && ['LC5', 'LC6', 'LC7'].includes(family);
  const keyboardBridge = fullBridge || (numbered && bridgeTag === 'LC4');
  const caps = nativeCapabilities(numbered, keyboardBridge, fullBridge, bridgeTag);
  const port = createLegendMappingPort(link.raw, { numbered, keyboardBridge, fullBridge, bridgeTag, signal });
  return { port, caps };
}

async function readLegendMappingsData(link, signal) {
  const { port, caps } = makeLegendPort(link, signal);
  const overview = await port.overview();
  const profile = overview.profile;
  const ordinary = {};
  const slots = {};
  for (const { id } of SOURCES) {
    const entry = await port.readMapping(profile, id);
    ordinary[String(id)] = {
      mapping: entry.mapping,
      ...(entry.turbo && entry.turbo.mode >= 0 ? { turbo: entry.turbo } : {})
    };
  }
  for (const { id, side } of SLOTS) {
    if (side && !caps.triangles) continue;
    const macro = await port.readMacro(profile, id);
    slots[String(id)] = macro;
  }
  return { protocol: 'legend-u1', ordinary, slots };
}

async function applyLegendMappingsData(link, data, signal) {
  assertWritable();
  const { port, caps } = makeLegendPort(link, signal);
  const overview = await port.overview();
  if (overview.u2Overrides === true) {
    throw Error('Legacy U2 mapping detected; writes paused. Power-cycle, reconnect, and reload.');
  }
  const profile = overview.profile;
  let stdCount = 0;
  let slotCount = 0;
  let skippedSlots = 0;
  for (const [idStr, desired] of Object.entries(data.ordinary || {})) {
    const id = Number(idStr);
    const before = await port.readMapping(profile, id);
    const wantTurbo = caps.turboWrite && desired.turbo && before.turbo ? desired.turbo : null;
    const mapDiff = before.mapping.type !== desired.mapping.type ||
      before.mapping.firstKey !== desired.mapping.firstKey ||
      before.mapping.secondKey !== desired.mapping.secondKey;
    const turboDiff = !!wantTurbo && (before.turbo.mode !== wantTurbo.mode || before.turbo.rate !== wantTurbo.rate);
    if (!mapDiff && !turboDiff) continue;
    await port.writeMapping(profile, id, {
      mapping: desired.mapping,
      turbo: wantTurbo
    }, before);
    stdCount++;
  }
  for (const [idStr, desired] of Object.entries(data.slots || {})) {
    const id = Number(idStr);
    if (SLOTS.some(s => s.id === id && s.side) && !caps.triangles) {
      skippedSlots++;
      continue;
    }
    const before = await port.readMacro(profile, id);
    const stepsSame = before.steps.length === desired.steps.length &&
      before.steps.every((s, i) => {
        const d = desired.steps[i];
        return s.keyType === d.keyType && s.keyCode === d.keyCode &&
          s.durationMs === d.durationMs && s.delayMs === d.delayMs;
      });
    const modeSame = before.mode.triggerMode === desired.mode.triggerMode &&
      before.mode.loopMode === desired.mode.loopMode;
    if (stepsSame && modeSame) continue;
    await port.writeMacro(profile, id, desired, before);
    slotCount++;
  }
  return { stdCount, slotCount, skippedSlots };
}

export function createShareAdapter({ state, getLegendLink, getStockMapping, getTune, client, withButtons, refreshClassic }) {
  function getInfo() {
    const stock = getStockMapping();
    if (stock) {
      return {
        connected: true,
        model: 'ZDU01',
        fw: 'stock',
        profileFormat: null,
        labVersion: null,
        fastSampling: false,
        supportsAxisFlip: false,
        highSpeed: false,
        supportsStickFeel: false,
        supportsResponse: false,
        supportsTriggers: false,
        supportsTurbo: false,
        supportsSlots: false,
        supportsMappings: true,
        nativeCaps: nativeCapabilities(false)
      };
    }
    const leg = getLegendLink();
    if (leg) {
      const ext = leg.snapshot?.extension || {};
      const tag = ext.tag;
      const family = legendBridgeFamily(tag);
      const fullBridge = ['LC5', 'LC6', 'LC7'].includes(family);
      const keyboardBridge = fullBridge || tag === 'LC4';
      const tune = getTune();
      return {
        connected: true,
        model: 'ZDU01',
        fw: leg.galaxyVersion || '0.29.3',
        profileFormat: compareVersions(leg.galaxyVersion || '0.29.3', '0.29') < 0 ? 16 : 27,
        labVersion: 16,
        fastSampling: !!ext.arc128,
        supportsAxisFlip: !!leg.snapshot?.settings?.supportsAxisFlip,
        highSpeed: !!leg.snapshot?.settings?.highSpeed,
        supportsStickFeel: true,
        supportsResponse: true,
        supportsTriggers: !!ext.arc128,
        supportsTurbo: !!tune?.supportsTurbo,
        supportsSlots: true,
        supportsMappings: !!leg.writable,
        nativeCaps: nativeCapabilities(true, keyboardBridge, fullBridge, tag)
      };
    }
    if (state.kind !== 'connected') return { connected: false };
    if (state.tuning) {
      const tune = getTune();
      const fw = cleanFw(tune?.displayVersion || tune?.firmwareLabel?.() || '0.16');
      const triggerSupport = compareVersions(fw, '0.27') >= 0;
      return {
        connected: true,
        model: 'CE40U',
        fw,
        profileFormat: inferProfileFormat(fw),
        labVersion: state.tuning,
        fastSampling: compareVersions(fw, '0.29') >= 0,
        supportsAxisFlip: !!tune?.supportsAxisFlip,
        highSpeed: true,
        supportsStickFeel: true,
        supportsResponse: state.tuning >= 15,
        supportsTriggers: triggerSupport,
        supportsTurbo: !!tune?.supportsTurbo,
        supportsSlots: state.tuning >= 15,
        supportsMappings: state.tuning >= 16,
        nativeCaps: null
      };
    }
    return {
      connected: true,
      model: 'CE40U',
      fw: state.info?.rightVersion || '1.0',
      profileFormat: null,
      labVersion: null,
      fastSampling: false,
      supportsAxisFlip: false,
      highSpeed: false,
      supportsStickFeel: false,
      supportsResponse: false,
      supportsTriggers: !!state.settings?.trigger,
      supportsTurbo: false,
      supportsSlots: false,
      supportsMappings: !!state.baseline?.mappings,
      nativeCaps: null
    };
  }

  async function readSnapshot(selected = {}) {
    const info = getInfo();
    if (!info.connected) throw Error('Connect a controller first.');
    const sections = {};
    let slots = null;
    const stock = getStockMapping();
    if (stock) {
      if (selected.mappings) {
        sections.mappings = await readLegendMappingsData(stock, AbortSignal.timeout(12000));
      }
      return { info, sections, slots };
    }
    const leg = getLegendLink();
    if (leg) {
      const tune = getTune();
      await tune.withDevice(async device => {
        const sig = AbortSignal.timeout(10000);
        const f6 = decodeSettings(await transfer(() => device.receiveFeatureReport(6), sig), true);
        sections.stickFeel = pickStickFeel(f6.config);
        const bank = await readLegendProfiles(device, sig);
        slots = { boot: bank.boot, mask: bank.mask, names: bank.names?.slice() || [] };
        sections.leftStick = rowToStickBase(bank.values.slice(0, 23));
        sections.rightStick = rowToStickBase(bank.values.slice(23, 46));
        sections.curves = { left: toShareCurve(bank.values.slice(7, 23)), right: toShareCurve(bank.values.slice(30, 46)) };
        if (bank.profileVersion >= 27) sections.name = bank.names?.[Math.max(0, (bank.boot || 1) - 1)] || '';
        if (bank.profileVersion >= 22) sections.turbo = bank.turbo || 0;
        if (selected.triggers && info.supportsTriggers) {
          const ext = await readExtension(device);
          if (ext.arc128 && !ext.triggerT1) {
            sections.triggers = {
              left: { inner: ext.triggers[0], outer: ext.triggers[1] },
              right: { inner: ext.triggers[2], outer: ext.triggers[3] }
            };
          }
        }
        if (selected.mappings && info.supportsMappings) {
          sections.mappings = await readLegendMappingsData(leg, AbortSignal.timeout(15000));
        }
      });
      return { info, sections, slots };
    }
    if (state.tuning) {
      const tune = getTune();
      await tune.withDevice(async device => {
        const sig = AbortSignal.timeout(10000);
        const f6 = decodeSettings(await transfer(() => device.receiveFeatureReport(6), sig), false);
        sections.stickFeel = pickStickFeel(f6.config);
        if (state.tuning >= 15) {
          const bank = await readU2Profiles(device, sig);
          slots = { boot: bank.boot, mask: bank.mask, names: bank.names?.slice() || [] };
          sections.leftStick = rowToStickBase(bank.values.slice(0, 23));
          sections.rightStick = rowToStickBase(bank.values.slice(23, 46));
          sections.curves = { left: toShareCurve(bank.values.slice(7, 23)), right: toShareCurve(bank.values.slice(30, 46)) };
          if (bank.profileVersion >= 27) sections.name = bank.names?.[Math.max(0, (bank.boot || 1) - 1)] || '';
          if (bank.profileVersion >= 22) sections.turbo = bank.turbo || 0;
        }
      });
      if (selected.triggers && info.supportsTriggers) {
        try {
          const z = await withButtons(() => client.triggerZones());
          sections.triggers = { left: z.left, right: z.right };
        } catch {
          // Leave triggers omitted if the button report is unavailable.
        }
      }
      if (selected.mappings && info.supportsMappings) {
        try {
          const s = await withButtons(() => client.readSettings());
          if (s?.mappings) sections.mappings = { protocol: 'classic-ce40u', buttons: s.mappings };
        } catch {
          // Leave mappings omitted if unavailable.
        }
      }
      return { info, sections, slots };
    }
    // Classic non-U2 CE40U
    if (state.settings?.trigger) {
      sections.triggers = { left: { ...state.settings.trigger.left }, right: { ...state.settings.trigger.right } };
    }
    if (selected.mappings && state.baseline?.mappings) {
      sections.mappings = { protocol: 'classic-ce40u', buttons: JSON.parse(JSON.stringify(state.baseline.mappings)) };
    }
    return { info, sections, slots };
  }

  async function applyImport(normalized, targetSlot = null) {
    assertWritable();
    const notes = [];
    const stock = getStockMapping();
    if (stock) {
      if (normalized.mappings) {
        const res = await applyLegendMappingsData(stock, normalized.mappings, AbortSignal.timeout(20000));
        notes.push(`Imported ${res.stdCount} button(s) and ${res.slotCount} extra-button macro(s).`);
        if (res.skippedSlots) notes.push(`Skipped ${res.skippedSlots} triangle slot(s) (M3/M4 require LC7/0.3 bridge).`);
      }
      return notes;
    }

    const leg = getLegendLink();
    if (leg || state.tuning) {
      const tune = getTune();
      const isLegend = !!leg;
      const readProf = isLegend ? readLegendProfiles : readU2Profiles;
      const changeProf = isLegend ? changeLegendProfile : changeU2Profile;
      const readShp = isLegend ? readLegendShape : readU2Shape;

      const needTuneWork = !!(
        normalized.stickFeel ||
        normalized.leftStick ||
        normalized.rightStick ||
        normalized.curves ||
        normalized.turbo !== undefined ||
        normalized.name !== undefined ||
        (isLegend && normalized.triggers) ||
        (isLegend && normalized.mappings) ||
        targetSlot
      );

      if (needTuneWork) {
        const runTune = tune.withShareImport ? tune.withShareImport.bind(tune) : tune.withDevice.bind(tune);
        await runTune(async device => {
          const sig = AbortSignal.timeout(15000);
          let f6 = decodeSettings(await transfer(() => device.receiveFeatureReport(6), sig), isLegend);
          let bank = (isLegend || state.tuning >= 15) ? await readProf(device, sig) : null;
          let shape = await readShp(device, sig);

          // When replacing a DIFFERENT saved slot with some tabs unchecked, load that slot first
          // so its untouched settings stay intact instead of getting replaced by another slot's values.
          const partialReplace = targetSlot && bank && targetSlot !== bank.boot &&
            !!(bank.mask & (1 << (targetSlot - 1))) && (
              !normalized.stickFeel || !normalized.leftStick || !normalized.rightStick ||
              !normalized.curves?.left || !normalized.curves?.right ||
              (bank.profileVersion >= 22 && normalized.turbo === undefined)
            );
          if (partialReplace) {
            const loaded = await changeProf(device, bank, shape.revision, 3, targetSlot, undefined, sig);
            bank = loaded.state;
            f6 = loaded.tune;
            shape = loaded.shape;
            notes.push(`Loaded Profile ${targetSlot} first to preserve unchecked tabs.`);
          }

          if (normalized.stickFeel) {
            const merged = { ...f6.config, ...normalized.stickFeel };
            if (!sameSettings(f6.config, merged)) {
              f6 = await writeTuneCompat(device, f6, merged, sig);
              if (bank) bank = await readProf(device, sig);
              notes.push('Updated Stick Feel.');
            } else {
              notes.push('Stick Feel unchanged.');
            }
          }

          if (bank && (normalized.leftStick || normalized.rightStick || normalized.curves)) {
            const nextValues = bank.values.slice();
            const writeBase = (offset, b) => {
              nextValues.splice(offset, 7, b.inner, b.outer, b.anti, b.sensX, b.sensY, b.squareness, b.axialSnap);
            };
            if (normalized.leftStick) writeBase(0, normalized.leftStick);
            if (normalized.rightStick) writeBase(23, normalized.rightStick);
            if (normalized.curves?.left) nextValues.splice(7, 16, ...normalized.curves.left);
            if (normalized.curves?.right) nextValues.splice(30, 16, ...normalized.curves.right);
            const changed = !nextValues.every((v, i) => v === bank.values[i]);
            if (changed) {
              const res = await changeProf(device, bank, shape.revision, 1, 0, nextValues, sig);
              bank = res.state;
              f6 = res.tune;
              shape = res.shape;
              notes.push(`Updated ${[normalized.leftStick && 'Left Stick', normalized.rightStick && 'Right Stick', normalized.curves && 'Response Curves'].filter(Boolean).join(', ')}.`);
            }
          }

          if (bank && normalized.turbo !== undefined && bank.profileVersion >= 22) {
            if (bank.turbo !== normalized.turbo) {
              const res = await changeProf(device, bank, shape.revision, 4, 0, normalized.turbo, sig);
              bank = res.state;
              f6 = res.tune;
              shape = res.shape;
              notes.push('Updated Turbo.');
            }
          }

          if (isLegend && normalized.triggers) {
            const ext = await readExtension(device);
            if (ext.triggerT1) {
              notes.push('Skipped legacy Triggers (Trigger T1 uses Long/Short travel endpoints).');
            } else {
              const nextTrig = [
                normalized.triggers.left.inner, normalized.triggers.left.outer,
                normalized.triggers.right.inner, normalized.triggers.right.outer
              ];
              if (!sameArr(ext.triggers, nextTrig)) {
                await applyTriggers(device, ext.triggers, nextTrig);
                notes.push('Updated Legend triggers.');
              }
            }
          }

          if (bank && targetSlot) {
            const wantsName = normalized.name !== undefined && bank.profileVersion >= 27;
            const saveName = wantsName && normalized.name ? normalized.name : undefined;
            const res = await changeProf(device, bank, shape.revision, 2, targetSlot, saveName, sig);
            bank = res.state;
            f6 = res.tune;
            shape = res.shape;
            if (wantsName && normalized.name === '' && (bank.names?.[targetSlot - 1] || '') !== '') {
              await changeProf(device, bank, shape.revision, 6, targetSlot, '', sig);
            }
            if (isLegend && linkedProfiles(device)) {
              await linkProfile(device, targetSlot, true, sig);
            }
            notes.push(`Saved to Profile ${targetSlot}.`);
          } else if (bank && normalized.name !== undefined && bank.profileVersion >= 27 && bank.boot) {
            if ((bank.names?.[bank.boot - 1] || '') !== normalized.name) {
              await changeProf(device, bank, shape.revision, 6, bank.boot, normalized.name, sig);
              notes.push(`Renamed Profile ${bank.boot}.`);
            }
          }

          if (isLegend && normalized.mappings) {
            const res = await applyLegendMappingsData(leg, normalized.mappings, AbortSignal.timeout(20000));
            notes.push(`Updated ${res.stdCount} button(s) and ${res.slotCount} macro(s).`);
            if (res.skippedSlots) notes.push(`Skipped ${res.skippedSlots} triangle slot(s) (M3/M4 require LC7/0.3 bridge).`);
          }
          return { state: bank, tune: f6, shape, ...(targetSlot ? { savedSlot: targetSlot } : {}) };
        });
      }

      if (!isLegend && normalized.triggers) {
        await withButtons(async () => {
          await client.triggerZones();
          await client.triggerZones(normalized.triggers);
        });
        notes.push('Updated CE40U trigger deadzones.');
      }

      if (!isLegend && normalized.mappings) {
        await withButtons(async () => {
          const cur = await client.readSettings();
          const merged = { ...cur, mappings: { ...cur.mappings, ...normalized.mappings.buttons } };
          await client.writeSettings(merged);
        });
        notes.push('Updated CE40U button mappings.');
      }
      return notes;
    }

    // Classic non-U2 CE40U
    if (normalized.triggers || normalized.mappings) {
      const cur = await withButtons(() => client.readSettings());
      const next = JSON.parse(JSON.stringify(cur));
      if (normalized.triggers) next.trigger = normalized.triggers;
      if (normalized.mappings) next.mappings = { ...next.mappings, ...normalized.mappings.buttons };
      await withButtons(() => client.writeSettings(next));
      await refreshClassic?.();
      notes.push('Applied to controller.');
    }
    return notes;
  }

  return { getInfo, readSnapshot, applyImport };
}
