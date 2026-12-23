import {DEFAULTS18 as base, decodeSettings as decode} from './u2-codec.js';

export * from './u2-codec.js';
export const DEFAULTS18=Object.freeze({...base,
  leftFlipX:false, leftFlipY:false, rightFlipX:false, rightFlipY:false
});
export const decodeSettings = view => decode(view, true);
