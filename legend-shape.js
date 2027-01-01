import {unpack041} from './center041.js?v=48';
import {crc16,numberedReport,legendBridgeFamily,isZdds4Tag} from './u2-codec.js?v=48';
import {nativeShape,readShape as readDefault,writeShape as writeDefault,sameShape as compare,transfer,validShape} from './u2-lab07.js?v=48';
import {assertWritable} from './safety.js';

export * from './u2-lab07.js?v=48';

// LC3 and later revisions keep the same calibration layout but can report a center up to
// the released ten percent limit. Remember those readbacks so the following
// consistency check accepts the same validated device data.
const lc3Readbacks = new WeakSet();
const withoutCenter = shape => ({...shape,center:[0,0,0,0]});
const centerInRange = (center,extended) => center?.length===4 &&
  center.every(value=>Number.isInteger(value) && Math.abs(value)<=(extended?16384:Math.floor(32767/10)));
const validLc3Readback = shape => centerInRange(shape?.center,shape?.center50) && validShape(shape.layers?shape:withoutCenter(shape),true) &&
  (!(shape.flags&4) || shape.rim.every(side=>side.every((value,i)=>i%2 || value<=32767)));

export const validShapeReadback = shape => validShape(shape,true) ||
  (lc3Readbacks.has(shape) && validLc3Readback(shape));

export function sameShape(a,b) {
  if (compare(a,b,true)) return true;
  if (a?.layers || b?.layers) return false;
  return !!(a && b && (lc3Readbacks.has(a) || lc3Readbacks.has(b)) &&
    validLc3Readback(a) && validLc3Readback(b) &&
    a.center.every((value,i)=>value===b.center[i]) &&
    compare(withoutCenter(a),withoutCenter(b),true));
}

export async function readShape(device,signal,compact=nativeShape(device),tag=device.snapshot?.extension?.tag) {
  if (!compact || !['LC3','LC4','LC5','LC6','LC7'].includes(legendBridgeFamily(tag))) return readDefault(device,signal,compact);
  const d=numberedReport(await transfer(()=>device.receiveFeatureReport(7),signal),7);
  if (d.getUint32(0,true)!==0x37454307 || d.getUint8(4)!==1 ||
      d.getUint16(62,true)!==crc16(new Uint8Array(d.buffer,d.byteOffset,62)))
    throw Error('Failed to read calibration data. Please reconnect.');
  const list=(n,offset,signed=false)=>Array.from({length:n},(_,i)=>
    signed?d.getInt16(offset+2*i,true):d.getUint16(offset+2*i,true));
  let shape={flags:d.getUint8(6),center:list(4,16,true),soft:list(2,24),rim:[list(8,28),list(8,44)]};
  const labVersion=d.getUint16(60,true);
  const marker=d.getUint8(7);
  const moduleCalibration=tag==='L95' && marker===0xd1;
  const l30Like=tag==='L30' || isZdds4Tag(tag);
  const build=l30Like ? marker&0xf0 : 0;
  const buildVersion=build===0x60 ? '0.41 Revision' : (build===0x70||build===0x80) ? '0.41' : build===0x90 ? '0.4' : build===0xa0 ? '0.37' : '';
  if(build===0xb0 || buildVersion)shape.center50=true;
  if(build===0x60||build===0x70||build===0x80)shape=unpack041(shape);
  const dualCalibration=l30Like && (marker>=0xf0 || !!shape.center50);
  const factoryOnly=(tag==='L95' || l30Like) && marker>=0xe0 && marker<=0xef;
  const factoryState=dualCalibration || factoryOnly ? marker&15 : undefined;
  if (labVersion!==16 || d.getUint8(5)>3 || (marker && !moduleCalibration && factoryState===undefined) || !validLc3Readback(shape))
    throw Error('Controller returned invalid calibration settings.');
  lc3Readbacks.add(shape);
  return {shape,labVersion,moduleCalibration,buildVersion,linkedProfiles:build===0x60||build===0x70,namedSlots:build===0x60,factoryState,factoryOnly,revision:d.getUint32(12,true),token:d.getUint32(8,true),result:d.getUint8(5)};
}

export function writeShape(device,shape,revision,signal,labVersion) {
  return writeDefault(device,shape,revision,signal,labVersion,readShape);
}

// Factory commands carry only the action and slot, even on dual-mode F7.
export function validFactoryRequest(packet) {
  return packet.length===64 && [7,83,69,55,1].every((v,i)=>packet[i]===v) &&
    packet[5]<=2 && packet[6]<=3 && packet[7]===0xe0 &&
    packet.subarray(8,12).some(Boolean) && !packet.subarray(12,62).some(Boolean) &&
    crc16(packet.subarray(0,62))===(packet[62]|packet[63]<<8);
}

export async function requestFactory(device,action,slot,signal) {
  assertWritable();
  const code={start:1,finish:0,cancel:2}[action];
  if (!Number.isInteger(code) || !Number.isInteger(slot) || slot<0 || slot>3)
    throw Error('Invalid calibration action or profile slot.');
  const packet=new Uint8Array(64), view=new DataView(packet.buffer);
  const token=crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  packet.set([7,83,69,55,1,code,slot,0xe0]);
  view.setUint32(8,token,true);
  view.setUint16(62,crc16(packet.subarray(0,62)),true);
  await transfer(()=>device.sendFeatureReport(7,packet.slice(1)),signal);
  // AC02 or AC04 can publish a newer status before the first host read.
  const expected=action==='start'?[10,11]:action==='cancel'?[13]:[12,2,4,5,6,7,8,9,14,15];
  for (let i=0;i<24;i++) {
    const next=await readShape(device,signal);
    if (next.token===token && next.result!==1) throw Error('Controller rejected calibration action. Please retry.');
    if (expected.includes(next.factoryState)) return next;
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  throw Error('Controller did not confirm calibration action. Check connection and retry.');
}
