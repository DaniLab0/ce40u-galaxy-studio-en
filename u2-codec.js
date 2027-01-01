// Byte offsets below include the report ID. Chromium versions differ on GET.
export const LEGACY_HZ=48000000;
export const LAB10_HZ=216000000;
export const FIRMWARE_NAME='Galaxy Firmware';
export const RATES = [1, 2, 4, 8, 16, 32];
export const SHIFT_KEYS=Object.freeze(["LB","LT","RB","RT"]);
export const SHIFT_TRIGGER_OPTIONS='<option value="NONE">Unset</option>'+SHIFT_KEYS.map((key,i)=>'<option value="'+key+'"'+(i>=2?' data-shift-extra':'')+'>'+key+'</option>').join('');
const RATES11 = [...RATES,64];
const RATES29 = [...RATES11,128];
export function ratesFor(version, fastSampling=false) {
  if (([16,17,18].includes(version)) && fastSampling) return RATES29;
  return [11,12,13,14,15,16,17,18].includes(version) ? RATES11 : RATES;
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
export const SHIFT_DEFAULTS=Object.freeze({shiftEnabled:false,shiftTrigger:'NONE',shiftRight:'D',shiftRightWindow:8,
  shiftRightThreshold:32,shiftRightRadial:0,shiftRightTurn:0,shiftRightStep:1,shiftRightSnap:0,
  shiftRightSample:true,shiftRightFlipX:false,shiftRightFlipY:false});
export const tuningVersion = v => v.tuneFormat ?? v.labVersion ?? (v.clockHz===LAB10_HZ ? 10 : v.config.usbHz ? 9 : 6);
export const FLIP_DEFAULTS=Object.freeze({leftFlipX:false,leftFlipY:false,rightFlipX:false,rightFlipY:false});
const flipFields=Object.keys(FLIP_DEFAULTS);
const shiftFields=Object.keys(SHIFT_DEFAULTS);
const motorFields=['motorLeft','motorRight'];
const settingFields=[...motorFields,...Object.keys(DEFAULTS18),...flipFields,'lowLatency','batchFilter',...shiftFields];
const sampleFields=['leftSample','rightSample'];
export const sameSettings = (a,b) => settingFields.every(k => a[k]===b[k]) &&
  sampleFields.every(k => (a[k]??false)===(b[k]??false));
export const validThreshold = n => n === 0 || (Number.isInteger(n) && n >= 4 && n <= 1024);

export function validSettings(v,labVersion=6,fastSampling=false,supportsAxisFlip=false,supportsLowLatency=false,supportsShift=false) {
  if (v && motorFields.some(k=>Object.hasOwn(v,k)) &&
      (!supportsAxisFlip || !supportsShift || labVersion!==18 ||
       !motorFields.every(k=>Number.isInteger(v[k]) && v[k]>=0 && v[k]<=100))) return false;
  if (v && sampleFields.some(k=>Object.hasOwn(v,k) &&
      ((typeof v[k]!=='boolean' && v[k]!=='inc') || !supportsLowLatency || !Object.hasOwn(v,'batchFilter')))) return false;
  if (supportsLowLatency) {
    // v12/13 select USB timing. v15/16/17 select filter order with separate SET flags.
    if (!(supportsShift?[17,18]:[16]).includes(labVersion) || !v || !POLAR_FIELDS.every(k=>Object.hasOwn(v,k)) ||
        !flipFields.every(k=>Object.hasOwn(v,k)===!!supportsAxisFlip)) return false;
    if (Object.hasOwn(v,'batchFilter')) {
      if (typeof v.batchFilter!=='boolean' || Object.hasOwn(v,'lowLatency')) return false;
    } else if (typeof v.lowLatency!=='boolean') return false;
  } else if (v && (Object.hasOwn(v,'lowLatency') || Object.hasOwn(v,'batchFilter'))) return false;
  if (v && shiftFields.some(k=>Object.hasOwn(v,k)!==!!supportsShift)) return false;
  const grade = g => typeof g==='string' && (supportsLowLatency ? /^[A-H]$/ : /^[A-F]$/).test(g);
  const step=n=>Number.isInteger(n)&&n>=1&&n<=255;
  const snap=n=>Number.isInteger(n)&&n>=0&&n<=3;
  // All four axis flags travel together.
  if (v && flipFields.some(k=>Object.hasOwn(v,k)) &&
      (!([16,17,18].includes(labVersion)) || !flipFields.every(k=>typeof v[k]==='boolean') ||
       (!supportsAxisFlip && flipFields.some(k=>v[k])))) return false;
  if (v && POLAR_FIELDS.some(k=>Object.hasOwn(v,k))) {
    if (![16,17,18].includes(labVersion) || !v.usbHz ||
        !POLAR_FIELDS.every(k=>Number.isInteger(v[k]) && v[k]>=0 && v[k]<=3)) return false;
  }
  const extended=v && ['usbHz','leftStep','rightStep','leftSnap','rightSnap'].some(k=>Object.hasOwn(v,k));
  if (extended && (!USB_RATES.includes(v.usbHz) || !step(v.leftStep) || !step(v.rightStep) ||
                   !snap(v.leftSnap) || !snap(v.rightSnap))) return false;
  if (supportsShift && (!(labVersion===18?['NONE',...SHIFT_KEYS]:SHIFT_KEYS.slice(0,2)).includes(v.shiftTrigger) || (v.shiftEnabled && v.shiftTrigger==='NONE') || typeof v.shiftEnabled!=='boolean' ||
      !grade(v.shiftRight) || !RATES.includes(v.shiftRightWindow) || !validThreshold(v.shiftRightThreshold) ||
      ![v.shiftRightRadial,v.shiftRightTurn].every(n=>Number.isInteger(n)&&n>=0&&n<=3) ||
      !step(v.shiftRightStep) || !snap(v.shiftRightSnap) || typeof v.shiftRightSample!=='boolean' ||
      (supportsAxisFlip && (typeof v.shiftRightFlipX!=='boolean' || typeof v.shiftRightFlipY!=='boolean')) ||
      (!supportsAxisFlip && (v.shiftRightFlipX || v.shiftRightFlipY)))) return false;
  return v && ratesFor(labVersion,fastSampling).includes(v.rate) && grade(v.left) && grade(v.right) &&
    RATES.includes(v.leftWindow) && RATES.includes(v.rightWindow) &&
    validThreshold(v.leftThreshold) && validThreshold(v.rightThreshold);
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
export const ZDDS4_TAGS = Object.freeze(['D42', 'D43', 'D44', 'D45']);
export const isZdds4Tag = tag => ZDDS4_TAGS.includes(tag);
export const zdds4DisplayVersion = tag => tag === 'D45' ? '0.42 D4' : isZdds4Tag(tag) ? '0.41 D' + tag[2] : null;
const legendReleases = new Map([
  ['L94', '0.29.4'], [LEGEND_M4_TAG, '0.29.4'], ['L9R', '0.29.4'],
  ['L95', '0.29.5'], ['L30', LEGEND_DRIVER_VERSION],
  ...ZDDS4_TAGS.map(tag => [tag, LEGEND_DRIVER_VERSION])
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
  if (webVersion) return {version:webVersion,fastSampling,...(version==="0.3" && view.getUint8(54)===87 ? {presets032:true}:{}),...(version==="0.3" && view.getUint8(54)===88 ? {sample033:true}:{}),
    ...(version==="0.3" && view.getUint8(54)===89 ? {sample033:true,sample034:true}:{}),
    ...(version==="0.3" && view.getUint8(54)===90 ? {sample033:true,precision:true}:{}),
    ...(version==="0.3" && view.getUint8(54)===80 ? {sample033:true,precision:true,defaultPrecision:true}:{}),factoryCalibration:true,webCalibration:true,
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
  throw new Error('Incomplete controller report. Please reconnect.');
}

export function crc16(bytes) {
  let crc=0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i=0;i<8;i++) crc=((crc<<1) ^ ((crc&0x8000) ? 0x1021 : 0)) & 0xffff;
  }
  return crc;
}

export function encodeSettings(v,token,revision,labVersion=v?.usbHz?9:6,fastSampling=false,supportsAxisFlip=false,supportsLowLatency=false,supportsShift=false) {
  if (![6,7,8,9,10,11,12,13,14,15,16,17,18].includes(labVersion) || (labVersion>=9)!==!!v?.usbHz)
    throw new Error('This firmware version does not support these settings. Please reload.');
  if (!validSettings(v,labVersion,fastSampling,supportsAxisFlip,supportsLowLatency,supportsShift) || !token || (token>>>0)!==token || (revision>>>0)!==revision)
    throw new Error('Settings have changed. Please reload.');
  const b=new Uint8Array(64), d=new DataView(b.buffer);
  b.set([6,0x53,0x45,0x36,1]);
  d.setUint32(8,token,true);
  d.setUint32(12,revision,true);
  // F6 and profile storage share the two grade bytes. A-H are the
  // original positions. Each side can separately select a-h or Q-X.
  const gradeByte=(grade,mode)=>grade.charCodeAt(0)|(mode==='inc'?16:mode?32:0);
  // The left stick always uses the original sampler. Keep any legacy
  // leftSample byte out of new writes even when an old profile is loaded.
  b.set([v.rate,gradeByte(v.left,undefined),gradeByte(v.right,v.rightSample)],16);
  [v.leftWindow,v.rightWindow,v.leftThreshold,v.rightThreshold].forEach((n,i)=>d.setUint16(20+2*i,n,true));
  if (v.usbHz) {
    b[4]=labVersion-7;
    // Legend F6 v11 carries XY flags. Both models also use v10.
    if (Object.hasOwn(v,'leftRadial')) {
      b[4]=supportsShift?labVersion:supportsLowLatency?(Object.hasOwn(v,'batchFilter')?(supportsAxisFlip?15:16):supportsAxisFlip?12:13):supportsAxisFlip?11:10;
      b[19]=POLAR_FIELDS.reduce((packed,k,i)=>packed | (v[k] << (2*i)),0);
      // SET reserves byte 33 in v10. GET uses that byte for the scan counter.
      b[33]=supportsAxisFlip?((v.leftFlipX?1:0)|(v.leftFlipY?2:0)|(v.rightFlipX?4:0)|(v.rightFlipY?8:0)):0;
      if (supportsLowLatency && v.lowLatency) b[33]|=16;
      if (supportsLowLatency && v.batchFilter) b[33]|=64;
      if (supportsShift) {
        b[34]=(v.shiftEnabled?1:0)|(['LT','RT'].includes(v.shiftTrigger)?2:0)|(v.shiftTrigger==='NONE'?32:0)|(['RB','RT'].includes(v.shiftTrigger)?64:0)|(v.shiftRightSample?4:0)|
          (v.shiftRightFlipX?8:0)|(v.shiftRightFlipY?16:0);
        b[35]=v.shiftRight.charCodeAt(0);
        d.setUint16(36,v.shiftRightWindow,true);
        d.setUint16(38,v.shiftRightThreshold,true);
        b.set([v.shiftRightRadial,v.shiftRightTurn,v.shiftRightStep,v.shiftRightSnap],40);
        // Only ZDU01 v2 uses these fixed-zero Shift fields for attenuation.
        if (supportsAxisFlip && labVersion===18 && Object.hasOwn(v,'motorLeft')) {
          b[40]=100-v.motorLeft;
          b[41]=100-v.motorRight;
        }
      }
    }
    b.set([v.leftStep,v.rightStep,v.leftSnap,v.rightSnap,USB_RATES.indexOf(v.usbHz)],28);
  }
  d.setUint16(62,crc16(b.subarray(0,62)),true);
  return b.subarray(1);
}

export function decodeSettings(view, legend=false) {
  const d=numberedReport(view,6);
  const u8=n=>d.getUint8(n), u16=n=>d.getUint16(n,true), u32=n=>d.getUint32(n,true);
  if (legend && d.getUint32(0)===0x06434536 && u8(4)===14 &&
      crc16(new Uint8Array(d.buffer,d.byteOffset,62))===u16(62))
    throw new Error('Older test firmware detected. Update Ultimate Legend U2 firmware and reconnect.');
  if (d.getUint32(0)!==0x06434536 || !(legend ? [10,11,12,15,17,18] : [1,2,3,4,5,6,7,8,9,10,13,16,17,18]).includes(u8(4)) ||
      crc16(new Uint8Array(d.buffer,d.byteOffset,62))!==u16(62))
    throw new Error('Failed to read settings. Please reconnect.');
  const config={rate:u8(16),left:String.fromCharCode(u8(17)),right:String.fromCharCode(u8(18)),
    leftWindow:u16(20),rightWindow:u16(22),leftThreshold:u16(24),rightThreshold:u16(26)};
  const supportsShift=[17,18].includes(u8(4));
  const customShift=u8(4)===18;
  // ZDU01 0.34.5 advertises slot-backed Shift in GET only. F10 remains v16.
  const motorR2=legend && customShift && (u8(46)&7)===3;
  const supportsMotors=legend && customShift && (u16(46)===2 || motorR2);
  const motorStatus=motorR2 ? {
    pulse:!!(u8(46)&8), limits:!!(u8(46)&16),
    leftMuted:!!(u8(46)&64),rightMuted:!!(u8(46)&128),
    flags:u8(47), game:[u8(52),u8(53)], pwm:[u8(54),u8(55)]
  } : null;
  const persistentShift=legend && customShift && (u16(46)===1 || supportsMotors);
  const filterTest=u8(4)===(legend?15:16)||supportsShift;
  if (filterTest) for (const side of ['left','right']) {
    if (/^[a-h]$/.test(config[side])) {
      config[side]=config[side].toUpperCase();
      config[side+'Sample']=true;
    } else if (/^[Q-X]$/.test(config[side])) {
      config[side]=String.fromCharCode(config[side].charCodeAt(0)-16);
      config[side+'Sample']='inc';
    }
  }
  // Left-side sampler selection is retired. Treat old precise/incremental
  // markers as the original algorithm and never expose them to the UI.
  delete config.leftSample;
  const supportsLowLatency=filterTest || u8(4)===(legend?12:13);
  // Classic reused F6 v18. Only the slot-backed build sets bit 3.
  const supportsAxisFlip=legend ? u8(4)===11 || supportsLowLatency : customShift && !!(u8(7)&8);
  const persistentAxisFlip=supportsAxisFlip && !!(u8(7)&8);
  const polar=u8(4)===10 || supportsAxisFlip || supportsLowLatency;
  const version=polar?(supportsShift?u8(4):16):u8(4)+7;
  if (polar) {
    POLAR_FIELDS.forEach((key,i)=>{config[key]=(u8(19) >> (2*i)) & 3;});
    // GET bytes 32..35 remain the complete scan counter in both protocols.
    if (legend || supportsAxisFlip) {
      const flips=supportsAxisFlip ? u8(7)>>4 : 0;
      flipFields.forEach((key,i)=>{config[key]=!!(flips & (1<<i));});
    }
  }
  const extended=u8(4)>=2, flags=u8(59);
  if (supportsLowLatency) config[filterTest?'batchFilter':'lowLatency']=!!(flags&64);
  if (supportsShift) {
    const k=customShift?2:0;
    const shiftFlags=u8(34+k);
    config.shiftEnabled=!!(shiftFlags&1);
    config.shiftTrigger=customShift&&(shiftFlags&32)?'NONE':SHIFT_KEYS[(customShift&&(shiftFlags&64)?2:0)+(shiftFlags&2?1:0)];
    config.shiftRightSample=!!(shiftFlags&4);
    config.shiftRightFlipX=!!(shiftFlags&8);
    config.shiftRightFlipY=!!(shiftFlags&16);
    config.shiftRight=String.fromCharCode(u8(35+k));
    config.shiftRightWindow=u16(36+k);
    config.shiftRightThreshold=u16(38+k);
    config.shiftRightRadial=u8(40+k);
    config.shiftRightTurn=u8(41+k);
    if (supportsMotors) {
      config.motorLeft=100-u8(42);
      config.motorRight=100-u8(43);
      config.shiftRightRadial=config.shiftRightTurn=0;
    }
    config.shiftRightStep=u8(42+k);
    config.shiftRightSnap=u8(43+k);
  }
  if (extended) Object.assign(config,{usbHz:USB_RATES[flags&3],leftStep:u8(57),rightStep:u8(58),
    leftSnap:(flags>>2)&3,rightSnap:(flags>>4)&3});
  // F6 can arrive before F11 on reconnect, including a saved 128 kHz slot.
  const fastBatch=polar && config.rate===128 && u8(56)===16;
  if (!validSettings(config,version,fastBatch,supportsAxisFlip,supportsLowLatency,supportsShift) || u8(5)>3 || ![10,11].includes(u8(6)) ||
      (!supportsAxisFlip && (u8(7)&248)) ||
      (legend && filterTest && !persistentAxisFlip) ||
      ((filterTest || u8(4)===13) && u8(56)!==scansPerBatch(config.rate)) ||
      (!polar && u8(19)!==12) ||
      (!fastBatch && ![1,2,4,8].includes(u8(56))) || (extended ?
        (!supportsLowLatency && (flags&64)) || (!(flags&128) && config.usbHz>1000) :
        flags!==0 || BANDS[config.left]*2!==u8(57) || BANDS[config.right]*2!==u8(58)))
    throw new Error('Controller returned unknown settings. Check firmware version.');
  const clockHz=u8(4)>=3?LAB10_HZ:LEGACY_HZ;
  const ageMHz=u8(4)>=3?24:48;
  // Shift occupies the F6 USB counter. Read completions from F5.
  const scans=customShift||!supportsShift?u32(32):u16(32);
  const telemetry=supportsShift ? {
    batches:Math.floor(scans/scansPerBatch(config.rate)), completed:null,
    drops:null,last:customShift?u32(48):null,peak:customShift&&!motorR2?u32(52):null
  } : {
    batches:u32(36),completed:u32(40),drops:u32(44),last:u32(48),peak:u32(52)
  };
  return {config,clockHz,ageMHz,...(motorR2?{motorStatus}:{}),...(legend || supportsAxisFlip?{supportsAxisFlip,persistentAxisFlip}:{}),
    ...(legend?{persistentShift,supportsMotors}:{}),...(supportsLowLatency?{supportsLowLatency}:{}),...(supportsShift?{supportsShift:true,customShift,tuneFormat:version}:{}),...(filterTest?{filterTest}:{}),...(u8(4)>=4?{labVersion:supportsShift?16:version}:{}),...(extended?{highSpeed:!!(flags&128)}:{}),result:u8(5),mode:u8(6),status:u8(7)&7,token:u32(8),revision:u32(12),
    cycles:u32(28),scans,...telemetry,batch:u8(56),age:u16(60)};
}

export function ratesBetween(a,b) {
  if (!a || a.labVersion!==b.labVersion || a.revision!==b.revision || a.mode!==b.mode || !sameSettings(a.config,b.config)) return null;
  const elapsed=(b.cycles-a.cycles)>>>0;
  const hzClock=b.clockHz??LEGACY_HZ;
  if ((a.clockHz??LEGACY_HZ)!==hzClock || !elapsed || elapsed > hzClock*3) return null;
  const hz=k=>Math.round(((b[k]-a[k])>>>0)*hzClock/elapsed);
  if (b.supportsShift) {
    // Format 17 has a 16-bit scan counter. Skip ambiguous long intervals.
    if (!b.customShift && elapsed*b.config.rate*1000>=65536*hzClock) return null;
    const scans=b.customShift ? (b.scans-a.scans)>>>0 : (b.scans-a.scans)&65535;
    const adc=Math.round(scans*hzClock/elapsed);
    return adc>b.config.rate*1250 ? null : {adc,batches:Math.round(adc/b.batch),usb:null};
  }
  const adc=hz('scans'), batches=hz('batches'), usb=hz('completed');
  if (adc>Math.max(40000,b.config.rate*1250) || batches>40000 || usb>(b.config.usbHz?9000:2000)) return null;
  return {adc,batches,usb};
}
