// The larger factory image has its own exact size and digest. Keep the
// Performance limit separate even for a correctly signed release.
import {assertWritable} from './safety.js';

export const CLASSIC = 'CE40U';
export const LEGEND = 'ZDU01';
export const MODEL_NAMES = Object.freeze({[CLASSIC]:'Classic Equation Ultra (CE40U)', [LEGEND]:'Ultimate Legend'});
export const CATALOG_ID = 'Galaxy-Studio-U2';
export const APP = 0x08006000;
export const LIMIT = 40 * 1024;
export const GROUP = 2048;
export const FACTORY_VERSION = '1.09';
const FACTORY_COMPANION = '1.18';
const factoryImages = {
  [CLASSIC]: {version:FACTORY_VERSION, size:42508, stack:0x20001df8,
    sha256:'4299d3af3674e8745d763888dd142a838c6498d096934d03d7995f9bd73276dd'},
  [LEGEND]: {version:'1.24', size:39896, stack:0x20001a78,
    sha256:'b17f6f14619055d54a79718fd71d6cde51753c4795970f83ae6bffb2b7746120'}
};
const PROFILE_START = 0x08011000;
const BLOCK = 1024;
export const IAP_DEVICE = {vendorId:0x2e3c, productId:0xaf01};
const ENCODER = new TextEncoder();

function requireValue(ok, message) {
  if (!ok) throw new Error(message);
}

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte << 24;
    for (let bit=0; bit<8; bit++)
      crc = (crc << 1) ^ ((crc & 0x80000000) ? 0x04c11db7 : 0);
  }
  return crc >>> 0;
}

// Galaxy 0.3 is release 30 after 0.29.x.
function versionParts(version) {
  const parts = version.split('.').map(Number);
  if (parts[0] === 0 && (parts[1] === 3 || parts[1] === 4)) parts[1] *= 10;
  return parts;
}

export function versionOrder(a, b) {
  const parts = versionParts(b);
  const current = versionParts(a);
  for (let i=0; i<3; i++) {
    const diff = (current[i] || 0) - (parts[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

function fromBase64(s) {
  return Uint8Array.from(atob(s), c=>c.charCodeAt(0));
}

export function isFactory(item) {
  return item?.family === 'factory';
}

export function factoryInstallIssue(version, companion) {
  if (version === FACTORY_VERSION && companion === FACTORY_COMPANION) return '';
  return `Initial installation requires factory ${FACTORY_VERSION} and companion ${FACTORY_COMPANION}. Current companion version is ${companion || 'unknown'} — please update using the official factory tool first.`;
}

// The 0.41 calibration extension occupies part of the 21st group.
const applicationLimit = item => item.family === 'performance' && item.version === '0.41' ? 42508 : LIMIT;

function validTarget(item) {
  if (item.start !== APP || !Number.isInteger(item.size) ||
      APP + Math.ceil(item.size / GROUP) * GROUP > PROFILE_START) return false;
  if (item.model !== CLASSIC && item.model !== LEGEND) return false;
  if (isFactory(item)) {
    const expected = factoryImages[item.model];
    return item.version === expected.version && item.size === expected.size &&
      item.sha256 === expected.sha256;
  }
  return (item.family === 'performance' || (item.model === CLASSIC && item.family === undefined)) &&
    /^0\.[1-9]\d{0,2}(?:\.\d{1,3})?$/.test(item.version) &&
    item.size >= 17 * GROUP && item.size <= applicationLimit(item);
}

function validCRC(value) {
  return Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
}

// Older desktop programmers may zero-fill the final partial block. Our own
// writes always use 0xff, including the read-back check.
export function imageChecksums(bytes) {
  const blockCrcs = [];
  const block = new Uint8Array(GROUP);
  for (let offset = 0; offset < bytes.length; offset += GROUP) {
    block.fill(0xff);
    block.set(bytes.subarray(offset, offset + GROUP));
    blockCrcs.push(crc32(block));
  }
  if (bytes.length % GROUP) block.fill(0, bytes.length % GROUP);
  return {blockCrcs, zeroTail: crc32(block)};
}

function validChecksums(item) {
  // The original 0.20.0 Performance-only feed used two identifiers.
  if (item.family === undefined && item.blockCrcs === undefined)
    return Array.isArray(item.identifiers) && item.identifiers.length === 2 &&
      item.identifiers.every(validCRC);
  return Array.isArray(item.blockCrcs) && item.blockCrcs.length === Math.ceil(item.size / GROUP) &&
    item.blockCrcs.every(validCRC) && validCRC(item.zeroTail);
}

// Earlier builds and factory images can be recognized as upgrade sources.
// Only the parent release is installable. Each source has its own full CRC list.
function validPreviousBuilds(item) {
  if (item.previousBuilds === undefined) return true;
  return item.family === 'performance' && Array.isArray(item.previousBuilds) &&
    item.previousBuilds.every(build => build && Number.isInteger(build.size) &&
      build.size >= 17 * GROUP && build.size <= applicationLimit(item) &&
      Array.isArray(build.blockCrcs) && validChecksums(build));
}

export async function verifyCatalog(envelope, publicKey) {
  const key = await crypto.subtle.importKey('spki', fromBase64(publicKey),
    {name:'ECDSA', namedCurve:'P-256'}, false, ['verify']);
  const verified = await crypto.subtle.verify({name:'ECDSA', hash:'SHA-256'}, key,
    fromBase64(envelope.signature), ENCODER.encode(envelope.catalog));
  requireValue(verified, 'Version signature verification failed. Please check for updates again.');
  const {model, releases} = JSON.parse(envelope.catalog);
  const legacy = model === 'CE40U-Performance-U2';
  requireValue((legacy || model === CATALOG_ID) && Array.isArray(releases) && releases.length,
    'No firmware release matches this controller.');
  const seen = new Set();
  const hashes = new Set();
  for (const item of releases) {
    if (legacy) {
      requireValue(item.model === undefined, 'Invalid legacy firmware manifest model.');
      item.model = CLASSIC;
    }
    const id = item.model + '/' + item.version;
    requireValue(validTarget(item) && !seen.has(id) && !hashes.has(item.sha256)
      && typeof item.notes==='string' && /^[a-f0-9]{64}$/.test(item.sha256)
      && validChecksums(item) && validPreviousBuilds(item)
      && Array.isArray(item.blockHashes) && item.blockHashes.length === Math.ceil(item.size / GROUP)
      && item.blockHashes.every(hash => /^[a-f0-9]{64}$/.test(hash))
      && Number.isInteger(item.rollout) && item.rollout>=0 && item.rollout<=100,
      'Invalid firmware release metadata. Please check for updates again.');
    seen.add(id);
    hashes.add(item.sha256);
  }
  return releases.sort((a,b)=>Number(isFactory(a))-Number(isFactory(b)) || versionOrder(b.version,a.version));
}

export async function verifyImage(bytes, release) {
  requireValue(validTarget(release) && bytes.length===release.size, 'Invalid firmware version or flash range.');
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  requireValue(Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')===release.sha256,
    'Firmware integrity check failed. Please download again.');
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const reset = view.getUint32(4,true);
  const stack = view.getUint32(0,true);
  if (isFactory(release)) {
    requireValue(stack === factoryImages[release.model].stack && reset === 0x080062c9, 'Factory firmware does not match.');
  } else {
    requireValue(stack===0x20008000 && (reset&1) && reset>=APP && reset<APP+bytes.length
      && (release.model === LEGEND
        ? new TextDecoder('utf-16le').decode(bytes).includes('终极传奇 Galaxy')
        : new TextDecoder().decode(bytes).includes('CE40U Performance '+release.version+'\0')),
      'Firmware model or version mismatch.');
  }
  if (release.blockCrcs) {
    const {blockCrcs, zeroTail} = imageChecksums(bytes);
    requireValue(validChecksums(release) && zeroTail === release.zeroTail &&
      blockCrcs.every((crc, i) => crc === release.blockCrcs[i]), 'Firmware block checksum verification failed.');
  }
  const padded = new Uint8Array(Math.ceil(bytes.length/GROUP)*GROUP).fill(0xff);
  padded.set(bytes);
  return padded;
}

function checkDevice(device) {
  requireValue(device.vendorId===IAP_DEVICE.vendorId && device.productId===IAP_DEVICE.productId,
    'Please select a controller in bootloader/update mode.');
  const reports = device.collections.filter(c=>c.inputReports?.length && c.outputReports?.length);
  function valid(list) {
    return list.length===1 && list[0].reportId===0 &&
      list[0].items.reduce((n,item)=>n+item.reportSize*item.reportCount,0)===64*8;
  }
  requireValue(reports.length===1 && valid(reports[0].inputReports) && valid(reports[0].outputReports),
    'Update interface does not match a supported controller.');
}

function packet(command, address) {
  const data = new Uint8Array(64);
  data.set([0x5a,command]);
  if (address!==undefined) new DataView(data.buffer).setUint32(2,address);
  if (command===0xa5) data[7]=2;
  return data;
}

// WebHID carries the report ID separately. A3 acknowledges a whole block.
function chunks(block) {
  const frames = [];
  for (let offset=0; offset<block.length; offset+=60) {
    const part = block.subarray(offset,offset+60);
    const frame = packet(0xa3);
    frame[3]=part.length;
    frame.set(part,4);
    frames.push(frame);
  }
  return frames;
}

function exchange(device, frames, signal) {
  const command=frames[0][1];
  return new Promise((resolve,reject)=>{
    let sent=0, done=false, response;
    const timeout=setTimeout(()=>finish(new Error('Controller response timed out.')),6000);
    function finish(error) {
      if (done) return;
      done=true;
      clearTimeout(timeout);
      device.removeEventListener('inputreport',receive);
      signal.removeEventListener('abort',abort);
      if (error) reject(error);
      else resolve(response);
    }
    function abort() { finish(new Error('Update connection lost.')); }
    function receive({reportId,data}) {
      if (reportId!==0 || data.byteLength<4 || data.getUint8(0)!==0x5a ||
          data.getUint8(1)!==command || data.getUint16(2)!==0xff00 ||
          sent!==frames.length || response || ([0xa5,0xa7].includes(command) && data.byteLength<8)) {
        finish(new Error('Controller returned an unexpected update result.'));
        return;
      }
      response=data;
      if (completed) finish();
    }
    let completed=false;
    async function send() {
      for (const frame of frames) {
        if (done) return;
        sent++;
        await device.sendReport(0,frame);
      }
      completed=true;
      if (response) finish();
    }
    if (signal.aborted) return abort();
    signal.addEventListener('abort',abort);
    device.addEventListener('inputreport',receive);
    send().catch(()=>finish(new Error('Failed to send update data.')));
  });
}

function matchesBlock(item, index, crc) {
  return item.blockCrcs[index] === crc ||
    (index === item.blockCrcs.length - 1 && item.zeroTail === crc);
}

// A stopped sequential write leaves a target prefix, at most one partial
// block, then erased space or a contiguous suffix of the original image.
function matchesInterruptedWrite(actual, target, originals) {
  if (!target.blockCrcs) return false;
  const blank = crc32(new Uint8Array(GROUP).fill(0xff));
  let cursor = 0;
  while (cursor < target.blockCrcs.length && actual[cursor] === target.blockCrcs[cursor]) cursor++;
  if (cursor === target.blockCrcs.length) return true;
  const written = cursor;
  cursor++;
  while (cursor < actual.length && actual[cursor] === blank) cursor++;
  if (cursor === actual.length) return written >= 3;
  return originals.some(item => {
    if (!item.blockCrcs || item.blockCrcs.length <= cursor) return false;
    const tail = item.blockCrcs.slice(cursor);
    return written + tail.length >= 3 &&
      tail.every((_, i) => matchesBlock(item, cursor + i, actual[cursor + i]));
  });
}

async function identifyFirmware(readCRC, catalog, target, recovery) {
  const actual = [];
  // Each historical build belongs to its signed parent, including same-version fixes.
  const sources = catalog.flatMap(item => [item, ...(item.previousBuilds ?? []).map(build =>
    ({...build, model:item.model}))]);
  const count = Math.max(...sources.map(item => item.blockCrcs?.length ?? 17));
  for (let i = 0; i < count; i++) {
    actual.push(await readCRC(i * GROUP));
    const matches = sources.filter(item => {
      if (!item.blockCrcs) return i === 16 && item.identifiers[0] === actual[0] &&
        item.identifiers[1] === actual[16];
      return item.blockCrcs.length === actual.length &&
        actual.every((crc, index) => matchesBlock(item, index, crc));
    });
    if (matches.length) {
      const model = matches[0].model;
      requireValue(matches.every(item => item.model === model), 'Firmware matches multiple models. Installation stopped.');
      requireValue(model === target.model,
        'Detected ' + MODEL_NAMES[model] + '. Please upgrade from the matching controller entry.');
      return;
    }
  }
  const own = sources.filter(item => item.model === target.model);
  const other = sources.filter(item => item.model !== target.model);
  const ambiguous = recovery && other.some(item => matchesInterruptedWrite(actual, item, other));
  requireValue(recovery && !ambiguous && matchesInterruptedWrite(actual, target, own),
    'Unable to identify controller firmware. Verify the model and version, or recover with the official update tool if needed.');
}

async function withVerifiedGroup(readGroup, release, index, consume) {
  const bytes = await readGroup(index);
  try {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    const digest = Array.from(hash, x => x.toString(16).padStart(2,'0')).join('');
    requireValue(bytes.length === GROUP && digest === release.blockHashes[index] &&
      crc32(bytes) === release.blockCrcs[index], 'Firmware block verification failed. Please download again.');
    if (consume) await consume(bytes);
  } finally {
    bytes.fill(0);
  }
}

export async function installFirmware({device,readGroup,release,catalog,model,progress,onWriting,signal,recovery=false}) {
  assertWritable();
  checkDevice(device);
  requireValue(catalog.includes(release) && release.model === model && validTarget(release) && release.blockCrcs &&
    release.blockHashes?.length === Math.ceil(release.size/GROUP),'Please check for updates again.');
  requireValue(!device.opened,'Please close other update tools.');
  await device.open();
  const request=(command,address)=>exchange(device,[packet(command,address)],signal);
  async function readCRC(offset) {
    const answer=await request(0xa5,APP+offset);
    return answer.getUint32(4);
  }
  try {
    progress('Identifying controller',0);
    await request(0xa0);
    await new Promise(resolve=>setTimeout(resolve,2000));
    const address=(await request(0xa7)).getUint32(4);
    requireValue(address===APP,'Controller firmware address mismatch. Stopped.');
    // Several products share the same IAP USB identifiers.
    await identifyFirmware(readCRC, catalog, release, recovery);
    // Check the entire transfer before erase, retaining only encrypted bytes
    // between groups. Reauthenticate each group immediately before USB output.
    const groups = release.blockHashes.length;
    for (let i=0; i<groups; i++) {
      signal.throwIfAborted();
      await withVerifiedGroup(readGroup, release, i);
    }
    signal.throwIfAborted();
    onWriting();
    await request(0xa1);
    for (let i=0; i<groups; i++) {
      await withVerifiedGroup(readGroup, release, i, async bytes => {
        for (let offset=0; offset<GROUP; offset+=BLOCK) {
          await request(0xa2,APP+i*GROUP+offset);
          const frames=chunks(bytes.subarray(offset,offset+BLOCK));
          try {
            await exchange(device,frames,signal);
          } finally {
            for (const frame of frames) frame.fill(0);
          }
        }
      });
      progress('Writing firmware',Math.floor(75*(i+1)/groups));
    }
    await request(0xa4);
    for (let i=0; i<groups; i++) {
      const actual=await readCRC(i*GROUP);
      requireValue(actual===release.blockCrcs[i],
        'Write verification failed. Please reflash.');
      progress('Verifying written data',75+Math.floor(24*(i+1)/groups));
    }
    await request(0xa6);
    progress('Waiting for controller to reboot',100);
  } finally {
    if (device.opened) await device.close().catch(()=>{});
  }
}
