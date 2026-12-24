// Byte offsets below include the report ID. Chromium versions differ on GET.
export const LEGACY_HZ=48000000;
export const LAB10_HZ=216000000;
export const FIRMWARE_NAME='Galaxy Firmware';
export const RATES = [1, 2, 4, 8, 16, 32];
const RATES11 = [...RATES,64];
const RATES29 = [...RATES11,128];
export function ratesFor(version, fastSampling=false) {
  if (version===16 && fastSampling) return RATES29;
  return [11,12,13,14,15,16].includes(version) ? RATES11 : RATES;
}

// F6 counts each six-channel scan. Timing, calibration and USB use complete DMA halves.
export const scansPerBatch = rate => rate===128 ? 16 : Math.min(rate,8);
export const batchesPerMs = rate => rate/scansPerBatch(rate);
export const BANDS = {A:4, B:3, C:2, D:1, E:0.5, F:0};
export const BANDS11 = {...BANDS,D:0.5,E:0.25};
export const DEFAULTS = Object.freeze({
  rate:32, left:'D', right:'D', leftWindow:8, rightWindow:8, leftThreshold:32, rightThreshold:32
});
export const USB_RATES=[1000,2000,4000,8000];
export const DEFAULTS09=Object.freeze({...DEFAULTS,usbHz:1000,leftStep:1,rightStep:1,leftSnap:0,rightSnap:0});
export const DEFAULTS11=Object.freeze({...DEFAULTS09,rate:64});
export const POLAR_FIELDS=['leftRadial','leftTurn','rightRadial','rightTurn'];
export const DEFAULTS18=Object.freeze({...DEFAULTS11,leftRadial:0,leftTurn:0,rightRadial:0,rightTurn:0});
export const tuningVersion = v => v.labVersion ?? (v.clockHz===LAB10_HZ ? 10 : v.config.usbHz ? 9 : 6);
const flipFields=['leftFlipX','leftFlipY','rightFlipX','rightFlipY'];
const settingFields=[...Object.keys(DEFAULTS18),...flipFields];
export const sameSettings = (a,b) => settingFields.every(k => a[k]===b[k]);

export function validSettings(v,labVersion=6,fastSampling=false,supportsAxisFlip=false) {
  const threshold = n => n === 0 || (Number.isInteger(n) && n >= 4 && n <= 1024);
  const grade = g => typeof g==='string' && /^[A-F]$/.test(g);
  const step=n=>Number.isInteger(n)&&n>=1&&n<=255;
  const snap=n=>Number.isInteger(n)&&n>=0&&n<=3;
  // All four axis flags travel together.
  if (v && flipFields.some(k=>Object.hasOwn(v,k)) &&
      (labVersion!==16 || !flipFields.every(k=>typeof v[k]==='boolean') ||
       (!supportsAxisFlip && flipFields.some(k=>v[k])))) return false;
  if (v && POLAR_FIELDS.some(k=>Object.hasOwn(v,k))) {
    if (labVersion!==16 || !v.usbHz ||
        !POLAR_FIELDS.every(k=>Number.isInteger(v[k]) && v[k]>=0 && v[k]<=3)) return false;
  }
  const extended=v && ['usbHz','leftStep','rightStep','leftSnap','rightSnap'].some(k=>Object.hasOwn(v,k));
  if (extended && (!USB_RATES.includes(v.usbHz) || !step(v.leftStep) || !step(v.rightStep) ||
                   !snap(v.leftSnap) || !snap(v.rightSnap))) return false;
  return v && ratesFor(labVersion,fastSampling).includes(v.rate) && grade(v.left) && grade(v.right) &&
    RATES.includes(v.leftWindow) && RATES.includes(v.rightWindow) &&
    threshold(v.leftThreshold) && threshold(v.rightThreshold);
}

export function hasButtonReport(device) {
  return device.collections?.some(c => c.usagePage === 0xff40 && c.usage === 4 &&
    c.featureReports?.some(report => report.reportId === 11)) ?? false;
}

// The product name may still be cached from a previous installation.
export function keyboardVersion(code) {
  if (code === 30) return '0.3';
  return [20,21,22,23,24,25,26,27,28,29].includes(code) ? '0.' + code : null;
}

// F11 bit 6 is independent of profile rebasing (bit 7).
export function classicWebVersion(flags, version) {
  if ((flags & 48) !== 48) return null;
  if (version === '0.3') return version;
  return flags & 128 ? '0.29.4' : '0.29.3';
}

// ZDU01 identifies itself in the GET report. Its SET commands still use LM7.
// Keep the raw ID for readback. L94, L9M, L9R and L95 share the LC7 layout.
export const LEGEND_DRIVER_VERSION = '0.3';
export const LEGEND_M4_TAG = 'L9M';
export const LEGEND_RESET_TAGS = Object.freeze(['L30', 'L95', 'L9R']);
const legendReleases = new Map([
  ['L94', '0.29.4'], [LEGEND_M4_TAG, '0.29.4'], ['L9R', '0.29.4'],
  ['L95', '0.29.5'], ['L30', LEGEND_DRIVER_VERSION]
]);
export const legendBridgeFamily = tag => legendReleases.has(tag) ? 'LC7' : tag;
export function legendFirmwareVersion(report) {
  const tag = String.fromCharCode(report.getUint8(29), report.getUint8(30), report.getUint8(31));
  if (legendReleases.has(tag)) return legendReleases.get(tag);
  if (tag === 'LZ1') return '0.29.2-L1';
  if (tag === 'L92') return '0.29.2';
  if (['LC1', 'LC3', 'LC4', 'LC5', 'LC6', 'LC7', 'LMA'].includes(tag)) return '0.29.3';
  if (tag === 'LM9') return '0.29';
  if (tag === 'LM7') return '0.28';
  return null;
}

export async function readFirmwareReport(device) {
  if (!hasButtonReport(device)) return null;
  const view = numberedReport(await device.receiveFeatureReport(11), 11);
  if (crc16(new Uint8Array(view.buffer, view.byteOffset, 62)) !== view.getUint16(62, true)) return null;
  return view;
}

export async function readFirmwareInfo(device) {
  const view = await readFirmwareReport(device);
  if (!view) return null;
  const version=keyboardVersion(view.getUint8(61));
  const flags=version==='0.29' || version==='0.3' ? view.getUint8(55) : 0;
  const fastSampling=!!(flags&4);
  const webVersion=classicWebVersion(flags,version);
  if (webVersion) return {version:webVersion,fastSampling,factoryCalibration:true,webCalibration:true,
    separateCenter:!!(flags&64),triggerCalibration:!!(flags&64)};
  if (flags&16) return {version:version==='0.29'?'0.29.2':version,fastSampling,factoryCalibration:true};
  return {version,fastSampling};
}

export async function readKeyboardVersion(device) {
  return (await readFirmwareInfo(device))?.version ?? null;
}

export function firmwareVersion(device, version) {
  if (version !== 16 || !hasButtonReport(device)) return '0.' + version;
  const product = /^CE40U Performance (0\.16\.[123]|0\.1[789])$/.exec(device.productName);
  return product?.[1] ?? '0.16.1';
}

export function numberedReport(view,id) {
  if (view.byteLength===64 && view.getUint8(0)===id) return view;
  if (view.byteLength===63) {
    const b = new Uint8Array(64);
    b[0] = id;
    b.set(new Uint8Array(view.buffer,view.byteOffset,63),1);
    return new DataView(b.buffer);
  }
  throw new Error('Controller data is incomplete. Please reconnect.');
}

export function crc16(bytes) {
  let crc=0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i=0;i<8;i++) crc=((crc<<1) ^ ((crc&0x8000) ? 0x1021 : 0)) & 0xffff;
  }
  return crc;
}

export function encodeSettings(v,token,revision,labVersion=v?.usbHz?9:6,fastSampling=false,supportsAxisFlip=false) {
  if (![6,7,8,9,10,11,12,13,14,15,16].includes(labVersion) || (labVersion>=9)!==!!v?.usbHz)
    throw new Error('This firmware version does not support these settings. Please reload.');
  if (!validSettings(v,labVersion,fastSampling,supportsAxisFlip) || !token || (token>>>0)!==token || (revision>>>0)!==revision)
    throw new Error('Settings have changed. Please reload.');
  const b=new Uint8Array(64), d=new DataView(b.buffer);
  b.set([6,0x53,0x45,0x36,1]);
  d.setUint32(8,token,true);
  d.setUint32(12,revision,true);
  b.set([v.rate,v.left.charCodeAt(0),v.right.charCodeAt(0)],16);
  [v.leftWindow,v.rightWindow,v.leftThreshold,v.rightThreshold].forEach((n,i)=>d.setUint16(20+2*i,n,true));
  if (v.usbHz) {
    b[4]=labVersion-7;
    // Legend F6 v11 carries XY flags. Both models also use v10.
    if (Object.hasOwn(v,'leftRadial')) {
      b[4]=supportsAxisFlip?11:10;
      b[19]=POLAR_FIELDS.reduce((packed,k,i)=>packed | (v[k] << (2*i)),0);
      // SET reserves byte 33 in v10. GET uses that byte for the scan counter.
      b[33]=supportsAxisFlip?((v.leftFlipX?1:0)|(v.leftFlipY?2:0)|(v.rightFlipX?4:0)|(v.rightFlipY?8:0)):0;
    }
    b.set([v.leftStep,v.rightStep,v.leftSnap,v.rightSnap,USB_RATES.indexOf(v.usbHz)],28);
  }
  d.setUint16(62,crc16(b.subarray(0,62)),true);
  return b.subarray(1);
}

export function decodeSettings(view, legend=false) {
  const d=numberedReport(view,6);
  const u8=n=>d.getUint8(n), u16=n=>d.getUint16(n,true), u32=n=>d.getUint32(n,true);
  if (d.getUint32(0)!==0x06434536 || !(legend ? [10,11] : [1,2,3,4,5,6,7,8,9,10]).includes(u8(4)) ||
      crc16(new Uint8Array(d.buffer,d.byteOffset,62))!==u16(62))
    throw new Error('Failed to read settings. Please reconnect.');
  const config={rate:u8(16),left:String.fromCharCode(u8(17)),right:String.fromCharCode(u8(18)),
    leftWindow:u16(20),rightWindow:u16(22),leftThreshold:u16(24),rightThreshold:u16(26)};
  const supportsAxisFlip=u8(4)===11;
  const persistentAxisFlip=supportsAxisFlip && !!(u8(7)&8);
  const polar=u8(4)===10 || supportsAxisFlip;
  const version=polar?16:u8(4)+7;
  if (polar) {
    POLAR_FIELDS.forEach((key,i)=>{config[key]=(u8(19) >> (2*i)) & 3;});
    // GET bytes 32..35 remain the complete scan counter in both protocols.
    if (legend) {
      const flips=supportsAxisFlip ? u8(7)>>4 : 0;
      flipFields.forEach((key,i)=>{config[key]=!!(flips & (1<<i));});
    }
  }
  const extended=u8(4)>=2, flags=u8(59);
  if (extended) Object.assign(config,{usbHz:USB_RATES[flags&3],leftStep:u8(57),rightStep:u8(58),
    leftSnap:(flags>>2)&3,rightSnap:(flags>>4)&3});
  // F6 can arrive before F11 on reconnect, including a saved 128 kHz slot.
  const fastBatch=polar && config.rate===128 && u8(56)===16;
  if (!validSettings(config,version,fastBatch,supportsAxisFlip) || u8(5)>3 || ![10,11].includes(u8(6)) ||
      (!supportsAxisFlip && (u8(7)&248)) ||
      (!polar && u8(19)!==12) ||
      (!fastBatch && ![1,2,4,8].includes(u8(56))) || (extended ?
        (flags&64) || (!(flags&128) && config.usbHz>1000) :
        flags!==0 || BANDS[config.left]*2!==u8(57) || BANDS[config.right]*2!==u8(58)))
    throw new Error('Device returned an unknown configuration. Please check the firmware version.');
  const clockHz=u8(4)>=3?LAB10_HZ:LEGACY_HZ;
  const ageMHz=u8(4)>=3?24:48;
  return {config,clockHz,ageMHz,...(legend?{supportsAxisFlip,persistentAxisFlip}:{}),...(u8(4)>=4?{labVersion:version}:{}),...(extended?{highSpeed:!!(flags&128)}:{}),result:u8(5),mode:u8(6),status:u8(7)&7,token:u32(8),revision:u32(12),
    cycles:u32(28),scans:u32(32),batches:u32(36),completed:u32(40),drops:u32(44),
    last:u32(48),peak:u32(52),batch:u8(56),age:u16(60)};
}

export function ratesBetween(a,b) {
  if (!a || a.labVersion!==b.labVersion || a.revision!==b.revision || a.mode!==b.mode || !sameSettings(a.config,b.config)) return null;
  const elapsed=(b.cycles-a.cycles)>>>0;
  const hzClock=b.clockHz??LEGACY_HZ;
  if ((a.clockHz??LEGACY_HZ)!==hzClock || !elapsed || elapsed > hzClock*3) return null;
  const hz=k=>Math.round(((b[k]-a[k])>>>0)*hzClock/elapsed);
  const adc=hz('scans'), batches=hz('batches'), usb=hz('completed');
  if (adc>Math.max(40000,b.config.rate*1250) || batches>40000 || usb>(b.config.usbHz?9000:2000)) return null;
  return {adc,batches,usb};
}
