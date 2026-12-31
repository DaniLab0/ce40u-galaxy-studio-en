import {crc16, numberedReport} from './u2-codec.js?v=46';
import {transfer, validShape} from './u2-lab07.js?v=46';

const ZERO_MAX=32;
const FULL_MIN=192;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function validLimits(limits) {
  return limits.length===4 && limits.every((n,i)=>Number.isInteger(n) &&
    (i%2 ? n>=FULL_MIN && n<=255 : n>=0 && n<=ZERO_MAX));
}

// F12 reads U1 travel before either calibration or rapid fire is applied.
export async function readTriggers(device,signal) {
  const d=numberedReport(await transfer(()=>device.receiveFeatureReport(12),signal),12);
  const bytes=new Uint8Array(d.buffer,d.byteOffset,64);
  const limits=Array.from(bytes.slice(12,16));
  if (d.getUint32(0)!==0x0c434519 || !validLimits(limits) ||
      crc16(bytes.subarray(0,62))!==d.getUint16(62,true))
    throw new Error('Failed to read triggers. Please reconnect the controller.');
  return {mode:bytes[4],ready:bytes[5]===7,values:[bytes[6],bytes[7]],
    sequence:d.getUint32(8,true),limits,factoryState:bytes[16],coverage:bytes[17]};
}

async function collect(device,mode,signal,timeout,accept,read=readTriggers) {
  const deadline=performance.now()+timeout;
  let sequence, lastUpdate=performance.now();
  while (performance.now()<deadline) {
    const sample=await read(device,signal);
    if (!sample.ready || sample.mode!==mode) throw new Error('Connection or mode changed. Please recalibrate.');
    if (sequence!==sample.sequence) {
      if (sequence!==undefined && ((sample.sequence-sequence)>>>0)>0x7fffffff)
        throw new Error('Controller restarted. Please recalibrate.');
      sequence=sample.sequence;
      lastUpdate=performance.now();
      const result=accept(sample.values);
      if (result) return result;
    } else if (performance.now()-lastUpdate>500) {
      throw new Error('Trigger data stopped updating. Please reconnect.');
    }
    await wait(12);
  }
  throw new Error('Calibration timed out. Release the triggers and try again.');
}

export function captureRest(device,mode,signal,read=readTriggers,options={}) {
  const restMax=options.restMax??ZERO_MAX;
  const samples=[];
  return collect(device,mode,signal,10000,values=>{
    if (values.some(value=>value>restMax)) {
      samples.length=0;
      return;
    }
    samples.push(values);
    if (samples.length<20) return;
    const sides=[0,1].map(i=>samples.map(row=>row[i]).sort((a,b)=>a-b));
    samples.shift();
    if (sides.every(side=>side[19]-side[0]<=4)) return sides.map(side=>side[19]);
  },read);
}

export function triggerStroke(rest) {
  let peak=0, second=0, released=0;
  const peaks=[];
  return value=>{
    if (peaks.length<3) {
      // Two high samples reject a single spike. Require a complete release
      // before counting another stroke, even if both sides move together.
      if (value>rest+5) {
        released=0;
        second=Math.max(second,Math.min(value,peak));
        peak=Math.max(value,peak);
      } else if (++released>=3) {
        if (second>=FULL_MIN) {
          peaks.push(second);
          if (peaks.length===3 && Math.max(...peaks)-Math.min(...peaks)>12) {
            // A short press and a spurious high reading can both be outliers.
            const sorted=[...peaks].sort((a,b)=>a-b);
            const outlier=sorted[1]-sorted[0]>sorted[2]-sorted[1] ? sorted[0] : sorted[2];
            peaks.splice(peaks.indexOf(outlier),1);
          }
        }
        peak=second=0;
      }
    }
    return {count:peaks.length,full:peaks.length===3 ? [...peaks].sort((a,b)=>a-b)[1] : null};
  };
}

export function capturePresses(device,mode,rest,signal,update,read=readTriggers,options={}) {
  const restMax=options.restMax??ZERO_MAX;
  const measure=rest.map(triggerStroke);
  const settled=[];
  return collect(device,mode,signal,45000,values=>{
    const sides=measure.map((read,i)=>read(values[i]));
    update(values,sides.map(side=>side.count));
    if (sides.some((side,i)=>side.full===null || values[i]>rest[i]+5 || values[i]>restMax)) {
      settled.length=0;
      return;
    }
    settled.push(values);
    if (settled.length<12) return;
    // Recheck rest after both releases. A finger resting on a trigger at
    // start can bias all 20 initial readings in the same direction.
    const released=rest.map((_,i)=>Math.max(...settled.map(pair=>pair[i])));
    if (released.some((value,i)=>value<rest[i]-5))
      throw new Error('Resting position changed. Fully release both triggers and recalibrate.');
    return sides.flatMap((side,i)=>[Math.max(rest[i],released[i]),side.full]);
  },read);
}

// Keep the same small starting deadzone used by the classic equation flow.
// The U2 report stores trigger travel in 0..255 units.
export function limitsWithDeadzone(measured) {
  if (!Array.isArray(measured) || measured.length!==4 || !validLimits(measured))
    throw new Error('Invalid trigger capture data. Please recalibrate.');
  const start=Math.round(255*0.04);
  return measured.map((value,index)=>index%2===0 ? Math.max(value,start) : value);
}

export function jointReport({mode,shape,limits},shapeRevision,tuneRevision,token) {
  if (![10,11].includes(mode) || !validLimits(limits) || !validShape(shape) || (!shape.layers && (shape.flags&5)!==5))
    throw new Error('Calibration data is incomplete. Please recalibrate.');
  const b=new Uint8Array(64), d=new DataView(b.buffer);
  b.set([12,(mode<<4)|(shape.layers?0:shape.flags),...limits]);
  d.setUint32(6,shapeRevision,true);
  d.setUint32(10,tuneRevision,true);
  d.setUint32(14,token,true);
  // 0.41 uses an empty shape payload to preserve both layers on the device.
  const words=shape.layers?[]:[...shape.center,...shape.soft,...shape.rim.flat()];
  words.forEach((value,i)=>d.setUint16(18+i*2,value,true));
  d.setUint16(62,crc16(b.subarray(0,62)),true);
  return b;
}
