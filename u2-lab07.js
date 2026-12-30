// Feature offsets include the report ID. Calibration values use signed Q15
// coordinates; rim radii are unsigned because they can exceed one full axis.
import {validLayers, sameLayers, unpack041, pack041} from './center041.js?v=38';
import {batchesPerMs, ratesFor, LEGACY_HZ, LAB10_HZ, crc16, numberedReport} from './u2-codec.js?v=38';
import {assertWritable} from './safety.js';

export function defaultShape() {
  return {flags:0, center:[0,0,0,0], soft:[0,0], rim:[Array(8).fill(32767),Array(8).fill(32767)]};
}
const range=(n,lo,hi)=>Number.isInteger(n) && n>=lo && n<=hi;
const u32=n=>range(n,0,0xffffffff);
const array=(a,n,lo,hi)=>Array.isArray(a) && a.length===n && Array.from(a).every(x=>range(x,lo,hi));
export const LEGEND_LAYOUT='LM7';
export const shortTable=version=>version===LEGEND_LAYOUT;
export const nativeShape=device=>!!device?.legend && shortTable(device.snapshot?.extension?.version);
// Galaxy native calibration stores the released center range as signed Q15
// values within ten percent of the origin. Keep the old helper for callers
// that still use it to choose the calibration origin.
export const wideCenter=device=>nativeShape(device) &&
  ['0.29.2-L1','0.29.3','0.29.4','0.29.5','0.3'].includes(device.snapshot?.extension?.galaxyVersion);
export const CENTER_LIMIT=Math.floor(32767/10);
export function validShape(s,compact=false,wide=false) {
  const limit=s?.center50===true ? 16384 : compact ? CENTER_LIMIT : 1638;
  return !!s && range(s.flags,0,15) && array(s.center,4,-limit,limit) && array(s.soft,2,0,983) &&
    Array.isArray(s.rim) && s.rim.length===2 && [0,1].every(i=>array(s.rim[i],8,compact?13108:27852,39320)) && validLayers(s);
}
const params=s=>[...s.center,...s.soft,...s.rim[0],...s.rim[1]];
export function sameShape(a,b,compact=false,wide=false) {
  return validShape(a,compact,wide) && validShape(b,compact,wide) && a.flags===b.flags && params(a).join(',')===params(b).join(',') && sameLayers(a,b);
}
function token() {
  return globalThis.crypto.getRandomValues(new Uint32Array(1))[0] || 1;
}
function make(id,op,t) {
  const d=new DataView(new ArrayBuffer(64));
  new Uint8Array(d.buffer).set([id,83,69,48+id,1,op]);
  d.setUint32(8,t,true);
  return d;
}
function seal(d) {
  const bytes=new Uint8Array(d.buffer);
  d.setUint16(62,crc16(bytes.subarray(0,62)),true);
  return bytes.slice(1);
}
function checked(report,id) {
  const d=numberedReport(report,id);
  if(d.getUint16(62,true)!==crc16(new Uint8Array(d.buffer,d.byteOffset,62)) ||
     (id!==9 && (d.getUint8(1)!==67 || d.getUint8(2)!==69 ||
                 d.getUint8(3)!==48+id || d.getUint8(4)!==1)))
    throw new Error('Failed to read calibration data. Please reconnect.');
  return d;
}
function ensure(signal) {
  if(signal?.aborted) throw new DOMException('Cancelled','AbortError');
}
export async function transfer(fn,signal) {
  ensure(signal);
  let timer;
  try {
    const value=await Promise.race([fn(),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(new Error('Controller did not respond. Please reconnect.')),1800);
    })]);
    ensure(signal);
    return value;
  } finally { clearTimeout(timer); }
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const get=(dev,id,signal)=>transfer(()=>dev.receiveFeatureReport(id),signal).then(r=>checked(r,id));
const send=(dev,d,signal)=>transfer(()=>dev.sendFeatureReport(d.getUint8(0),seal(d)),signal);

export function validFormat(shape,version,compact,wide) {
  return validShape(shape,compact && version===16,wide) && (version===7 || ([8,9,10,11,12,13,14,15,16].includes(version) && (!(shape.flags&4) ||
    shape.rim.every(side=>side.every((v,i)=>i%2 || v<=32767)))));
}
export async function readShape(device,signal,compact=nativeShape(device),wide=wideCenter(device)) {
  const d=await get(device,7,signal);
  const list=(n,offset,signed=false)=>Array.from({length:n},(_,i)=>
    signed?d.getInt16(offset+2*i,true):d.getUint16(offset+2*i,true));
  let shape={flags:d.getUint8(6),center:list(4,16,true),soft:list(2,24),rim:[list(8,28),list(8,44)]};
  // Zero in this previously reserved word denotes the 0.7 radial format.
  const format=d.getUint16(60,true),labVersion=format===0?7:[8,9,10,11,12,13,14,15,16].includes(format)?format:0;
  const moduleCalibration=labVersion===16 && d.getUint8(7)===(compact?0xd1:0xc1);
  const factoryOnly=labVersion===16 && !compact && d.getUint8(7)===0xc2;
  const marker=labVersion===16 && !compact ? d.getUint8(7) : 0;
  const linkedProfiles=marker===0xc8;
  const buildVersion=linkedProfiles ? '0.41 Linked' : marker===0xc7 ? '0.41 Revision' : marker===0xc6 ? '0.41' : marker===0xc5 ? '0.4' : marker===0xc4 ? '0.37' : '';
  if(marker===0xc3 || buildVersion)shape.center50=true;
  if(marker===0xc6||marker===0xc7||linkedProfiles)shape=unpack041(shape);
  if(!validFormat(shape,labVersion,compact,wide) || d.getUint8(5)>3 || (d.getUint8(7) && !moduleCalibration && !factoryOnly && !shape.center50))
    throw new Error('Controller returned an invalid calibration configuration.');
  return {shape,labVersion,moduleCalibration,factoryOnly,buildVersion,linkedProfiles,multiMacro:marker===0xc7||linkedProfiles,revision:d.getUint32(12,true),token:d.getUint32(8,true),result:d.getUint8(5)};
}
export async function writeShape(device,shape,revision,signal,labVersion=7,readBack=readShape) {
  assertWritable();
  if(!validFormat(shape,labVersion,nativeShape(device),wideCenter(device)) || !u32(revision)) throw new Error('Calibration parameters or revision number are out of range.');
  if(shape.layers || shape.center.some(v=>Math.abs(v)>(nativeShape(device)?CENTER_LIMIT:1638))){
    // Never infer extended write support from a draft or a profile imported on another device.
    const current=await readBack(device,signal);
    if(labVersion!==16||current.labVersion!==16||!current.shape.center50||!!shape.layers!==!!current.shape.layers||current.revision!==revision)
      throw Error('Extended T2 center range not confirmed or configuration changed. Please reload.');
  }
  const t=token(), d=make(7,0,t);
  if(labVersion>=8) d.setUint8(60,labVersion);
  const wire=shape.layers?pack041(shape):shape;
  d.setUint8(6,wire.flags);
  d.setUint32(12,revision,true);
  params(wire).forEach((value,i)=>d.setUint16(16+i*2,value,true));
  await send(device,d,signal);
  for(let i=0;i<30;i++) {
    const r=await readBack(device,signal);
    if(r.labVersion!==labVersion) throw new Error('Calibration protocol version changed. Please reconnect.');
    if(r.token===t) {
      if(r.result===3) throw new Error('Device configuration was updated elsewhere. Please reload before applying.');
      if(r.result!==1 || r.revision!==((revision+1)>>>0) || !sameShape(r.shape,shape,nativeShape(device),wideCenter(device)))
        throw new Error('Device did not confirm calibration parameters. Please check calibration status and reload.');
      return r;
    }
    if(r.revision!==revision) break;
    await wait(25);
  }
  throw new Error('No matching calibration acknowledgement received. Please reload.');
}
function sample(d,offset,latency) {
  const four=(p,u=false)=>Array.from({length:4},(_,j)=>u?
    d.getUint16(offset+p+2*j,true):d.getInt16(offset+p+2*j,true));
  const r={cycles:d.getUint32(offset,true),before:four(12),after:four(20)};
  if (latency) {
    r.started=d.getUint32(offset+4,true);
    r.finished=d.getUint32(offset+8,true);
  } else r.raw=four(4,true);
  if(r.raw?.some(n=>n>4095) || r.before.includes(-32768) || r.after.includes(-32768))
    throw new Error('Stick values in the capture are out of range. Please retest.');
  return r;
}

export function freshRate(capture) {
  return (capture.usbCompleted-capture.usbRepeated)*(capture.clockHz??LEGACY_HZ)/capture.usbCycles;
}

export function captureTimeline(frames) {
  let total=0;
  return frames.map((f,i)=>{
    if (i===0) return 0;
    const diff=(f.cycles-frames[i-1].cycles)>>>0;
    if (!diff || diff>=0x80000000) throw new Error('Duplicate or reversed timestamps detected in capture. Please retest.');
    total+=diff;
    return total;
  });
}

// F8 operation 4 selects a frozen timing page. The token has its high
// bit inverted so an old sample page cannot be mistaken for timing data.
async function timingPage(device,token,signal,index) {
  const select=make(8,4,token);
  select.setUint8(22,index);
  await send(device,select,signal);
  for(let i=0;i<=10;i++) {
    const view=await get(device,9,signal);
    if(view.getUint32(2,true)===((token^0x80000000)>>>0) && view.getUint8(1)===index) return view;
    await wait(4);
  }
  throw new Error('Timing data is incomplete. Please retest.');
}

export async function supportsLatency(device,signal) {
  const status=await get(device,8,signal);
  return [0x13,0x93].includes(status.getUint8(32));
}

async function readLatency(device,token,signal,frames,progress) {
  // Each entry has the same index as its DMA batch. Missing reports stay blank.
  for (let i=0;i<frames.length;i+=7) {
    const page=await timingPage(device,token,signal,32+i/7);
    for (let j=0;j<7 && i+j<frames.length;j++) {
      const queued=page.getUint32(6+8*j,true);
      const completed=page.getUint32(10+8*j,true);
      if (queued || completed) Object.assign(frames[i+j],{queued,completed});
    }
    progress('timing',i/7+1,93);
  }
  for (let i=0;i<frames.length;i+=28) {
    const page=await timingPage(device,token,signal,112+i/28);
    for (let j=0;j<28 && i+j<frames.length;j++)
      frames[i+j].phase=page.getUint16(6+2*j,true);
    progress('timing',75+i/28,93);
  }
}

async function readUsbTiming(device,token,signal,completed,clockHz) {
  const page=index=>timingPage(device,token,signal,index);
  const head=await page(0);
  const u32=offset=>head.getUint32(6+offset,true);
  const u64=offset=>u32(offset)+u32(offset+4)*0x100000000;
  const valid=u32(0), waited=u32(4), recovered=u32(8), count=u32(48);
  if(valid>completed || waited>valid || recovered>waited || count>Math.min(valid,32) ||
     u32(12)>valid || u32(20)>valid || u64(32)>valid*u32(24) || u64(40)>u64(32))
    throw new Error('USB timing statistics exceed the capture window. Please retest.');
  const events=[];
  for(let i=1;events.length<count;i++) {
    const d=await page(i);
    for(const offset of [6,34]) {
      if(events.length===count) break;
      const value=k=>d.getUint32(offset+4*k,true);
      events.push({id:value(0),delta:value(1),sample:value(2),published:value(3),
        queued:value(4),completed:value(5),wait:value(6)});
    }
  }
  const us=cycles=>+(cycles/(clockHz/1e6)).toFixed(3);
  return {valid,waited,recovered,jumps:u32(12),skipped:u32(16),longest:u32(20),
    peakAge:valid?us(u32(24)):null,peakWait:waited?us(u32(28)):null,
    meanAge:valid?us(u64(32)/valid):null,meanReady:valid?us(u64(40)/valid):null,
    start:u32(52),events};
}

// A selected page is immutable until another request. Check both its token
// and its exact index so a delayed EP0 completion cannot duplicate samples.
export async function capture07(device,{stride,rate,revision,tuneRevision,labVersion,signal,onProgress,onFrames,trigger=0,latency=false,isolated=false}) {
  if (latency && (labVersion!==16 || stride!==1 || trigger)) throw new Error('Timing capture requires continuous sampling.');
  // The 32 ms calibration interval takes 256 batches at both 64 and 128 kHz.
  const longStride=[11,12,13,14,15,16].includes(labVersion) && rate>=64 && stride===256;
  const wireStride=longStride?0:stride;
  if((!longStride && !range(stride,1,128)) || !ratesFor(labVersion,true).includes(rate) || !u32(revision) ||
     !u32(tuneRevision) || !range(trigger,0,32767)) throw new Error('Invalid capture parameters.');
  if(isolated && (latency || trigger || labVersion!==16 || ![4,16,32].includes(stride/batchesPerMs(rate))))
    throw Error('Invalid sampling interval for isolated calibration.');
  // Avoid the empty timing-page token after toggling the high bit.
  const value=token();
  const t=value===0x80000000?1:value;
  const req=make(8,isolated?6:latency?5:1,t), frames=[];
  const period=stride/batchesPerMs(rate); // ms per retained sample
  const progress=(step,n,total=512)=>onProgress?.(step,n,total);
  // 0.8 allows reading the immutable prefix during the recording. The
  // download then resumes at the first unread page after COMPLETE.
  async function readThrough(count,complete) {
    const previous=frames.length;
    while(frames.length+2<=count) {
      const index=frames.length/2, select=make(8,2,t);
      select.setUint8(22,index);
      await send(device,select,signal);
      for(let i=0;;i++) {
        const d=await get(device,9,signal);
        if(d.getUint32(2,true)===t && d.getUint8(1)===index) {
          frames.push(sample(d,6,latency),sample(d,34,latency));
          break;
        }
        if(i>=10) throw new Error('Capture page index mismatch. Please retest.');
        await wait(4);
      }
      if(complete && index%8===7) progress('reading',frames.length);
    }
    if(frames.length>previous && onFrames) onFrames(frames.slice());
  }
  req.setUint8(6,wireStride);
  req.setUint8(7,rate);
  req.setUint32(12,revision,true);
  req.setUint32(16,tuneRevision,true);
  req.setUint16(20,trigger,true);
  let started=false, done=false;
  try {
    ensure(signal);
    started=true;
    await send(device,req,signal);
    const start=performance.now();
    let status,previous=0,format;
    for(;;) {
      status=await get(device,8,signal);
      const elapsed=performance.now()-start;
      if(elapsed>period*512+3000+(trigger?10000:0)) throw new Error('Capture timed out. Please reconnect.');
      if(status.getUint32(8,true)!==t) {
        if(previous || elapsed>1000) throw new Error('Capture token changed. Please reload.');
        await wait(15);
        continue;
      }
      format??=status.getUint8(33);
      if(![0,8,9,10,11,12,13,14,15,16].includes(format) || status.getUint8(33)!==format ||
         (labVersion!==undefined && (format||7)!==labVersion))
        throw new Error('Capture version mismatch. Please reconnect.');
      const phase=status.getUint8(5), count=status.getUint16(22,true);
      if (latency && phase===4 && status.getUint8(32)===3)
        throw new Error('Sampling interrupted. Please retest.');
      if (phase!==4 && (status.getUint8(32)===0x93)!==latency)
        throw new Error('Test type changed. Please restart.');
      if(phase===4 && status.getUint8(32)===2) throw Object.assign(new Error('Timed out waiting for trigger after 10 seconds. Please retry.'),{code:'TRIGGER_TIMEOUT'});
      if(!range(phase,1,3) || count<previous || count>512 || (phase===3 && count!==512) ||
         status.getUint8(6)!==wireStride || status.getUint8(7)!==rate ||
         status.getUint32(12,true)!==revision || status.getUint32(16,true)!==tuneRevision ||
         status.getUint16(20,true)!==trigger)
        throw new Error('Capture interrupted. Please check controller connection and calibration status.');
      progress(phase===1?'waiting':'recording',count);
      previous=count;
      if(phase===3) break;
      if(onFrames && phase===2 && format>=8 && period>=16) {
        // Bound work per poll so slow hosts still check status and cancellation.
        await readThrough(Math.min(count,frames.length+16),false);
      }
      await wait(phase===1?60:Math.min(120,Math.max(25,period*8)));
    }
    progress('reading',frames.length);
    await readThrough(512,true);
    ensure(signal);
    const drops=status.getUint32(24,true);
    const elapsedCycles=captureTimeline(frames).at(-1);
    const clockHz=format>=10?status.getUint32(50,true):LEGACY_HZ;
    if(format>=10 && clockHz!==LAB10_HZ) throw new Error('Invalid capture clock. Please reconnect.');
    const usb={};
    if(format>=10) {
      const batches=status.getUint32(58,true);
      const mean=status.getUint32(54,true);
      if ((batches && batches!==511*stride+1) || mean>status.getUint32(28,true))
        throw new Error('Invalid batch processing count. Please recapture.');
      if (batches) Object.assign(usb,{processed:batches,mean:mean/(clockHz/1e6)});
    }
    if(format>=9){
      const high=format>=10?status.getUint32(46,true):0;
      const cycles=high*0x100000000+status.getUint32(34,true);
      const completed=status.getUint32(38,true), repeated=status.getUint32(42,true);
      if(!cycles || repeated>completed || (format>=10 && Math.abs(cycles-elapsedCycles)>clockHz/500))
        throw new Error('Invalid USB count. Please recapture.');
      Object.assign(usb,{usbCycles:cycles,usbCompleted:completed,usbRepeated:repeated,usbHz:Math.round(completed*clockHz/cycles)});
    }
    if (latency) await readLatency(device,t,signal,frames,progress);
    else if(format>=12) usb.timing=await readUsbTiming(device,t,signal,usb.usbCompleted,clockHz);
    done=true;
    return {frames,stride,rate,trigger,drops,isolated,clockHz,...usb,
      peak:status.getUint32(28,true)/(clockHz/1e6),elapsed:elapsedCycles/(clockHz/1000)};
  } finally {
    if(started && !done && device.opened!==false) {
      try {await send(device,make(8,3,t));} catch { /* device removed */ }
    }
  }
}
