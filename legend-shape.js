import {crc16,numberedReport,legendBridgeFamily} from './u2-codec.js';
import {nativeShape,readShape as readDefault,sameShape as compare,transfer,validShape} from './u2-lab07.js';

export * from './u2-lab07.js';

// LC3 and later revisions keep the same calibration layout but can report a center up to
// the released ten percent limit. Remember those readbacks so the following
// consistency check accepts the same validated device data.
const lc3Readbacks = new WeakSet();
const withoutCenter = shape => ({...shape,center:[0,0,0,0]});
const centerInRange = center => center?.length===4 &&
  center.every(value=>Number.isInteger(value) && Math.abs(value)<=Math.floor(32767/10));
const validLc3Readback = shape => centerInRange(shape?.center) && validShape(withoutCenter(shape),true) &&
  (!(shape.flags&4) || shape.rim.every(side=>side.every((value,i)=>i%2 || value<=32767)));

export const validShapeReadback = shape => validShape(shape,true) ||
  (lc3Readbacks.has(shape) && validLc3Readback(shape));

export function sameShape(a,b) {
  if (compare(a,b,true)) return true;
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
  const shape={flags:d.getUint8(6),center:list(4,16,true),soft:list(2,24),rim:[list(8,28),list(8,44)]};
  const labVersion=d.getUint16(60,true);
  if (labVersion!==16 || d.getUint8(5)>3 || d.getUint8(7) || !validLc3Readback(shape))
    throw Error('Controller returned invalid calibration settings.');
  lc3Readbacks.add(shape);
  return {shape,labVersion,revision:d.getUint32(12,true),token:d.getUint32(8,true),result:d.getUint8(5)};
}
