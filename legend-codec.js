import {DEFAULTS18 as base, decodeSettings as decode, crc16} from './u2-codec.js?v=17';

export function pulsePacket(side) {
  if (![1,2].includes(side)) throw Error('Select the left or right motor.');
  const bytes=new Uint8Array(64);
  bytes.set([6,83,69,54,77,82,50,side]);
  new DataView(bytes.buffer).setUint16(62,crc16(bytes.subarray(0,62)),true);
  return bytes;
}
export * from './u2-codec.js?v=17';
export const DEFAULTS18=Object.freeze({...base,
  leftFlipX:false, leftFlipY:false, rightFlipX:false, rightFlipY:false
});
export const decodeSettings = view => decode(view, true);
