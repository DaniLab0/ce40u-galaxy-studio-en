// Integer stops keep the exact output of Studio 0.25. Intermediate
// levels interpolate between those stops in tenths of a percent.
const positions = [10, 20, 30, 40, 50, 65, 80, 100];
export const curveTypes = [
  {id: 'linear', name: 'Linear', hint: '1:1 stick input to output. Drag the dots to customize the curve.'},
  {
    id: 'quick', name: 'Quick', hint: 'Turns faster at half deflection — suited for quick snap turns.',
    mild:   [10, 21, 33, 45, 56, 69, 82, 100],
    strong: [10, 28, 50, 72, 78, 85, 92, 100]
  },
  {
    id: 'precise', name: 'Precise', hint: 'Slower crosshair movement on light deflection for fine aiming.',
    inputs: [10, 20, 35, 50, 65, 80, 90, 100],
    mild:   [ 8, 16, 28, 42, 57, 73, 85, 100],
    strong: [ 2,  4,  8, 13, 21, 35, 56, 100]
  },
  {
    id: 'steady', name: 'Steady', hint: 'Reduces sensitivity to small hand tremor around mid-deflection while tracking.',
    mild:   [10, 20, 31, 42, 51, 62, 74, 100],
    strong: [10, 20, 41, 47, 49, 51, 55, 100]
  },
  {
    id: 'digital', name: 'Digital', hint: 'Accelerates after minimal travel; +5 behaves close to a D-pad.',
    // Leave a short ramp instead of giving two points the same input.
    inputs: [ 8, 14, 18, 30, 45, 60, 80, 100],
    mild:   [ 8, 14, 32, 42, 54, 66, 83, 100],
    strong: [ 8, 14, 100, 100, 100, 100, 100, 100]
  },
  {
    id: 'dynamic', name: 'Dynamic', hint: 'Slow near center for aiming, faster mid-range, gentler ramp near the rim.',
    mild:   [ 8, 16, 25, 37, 50, 69, 84, 100],
    strong: [ 3,  6, 10, 27, 63, 90, 95, 100]
  }
];

export const curveTicks = Array.from({length: 11}, (_, i) => i - 5);
const curveLevels = Array.from({length: 101}, (_, i) => (i - 50) / 10);
export const linear = positions.flatMap(x => [x, x]);

function integerStop(type, level) {
  const weight = (level + 5) / 10;
  return (type.inputs || positions).flatMap((x, i) => {
    const y = type.mild[i] + (type.strong[i] - type.mild[i]) * weight;
    return [x, Math.round(y)];
  });
}

// Profiles store coordinates only. Match both axes exactly on readback so
// one manual edit is enough to distinguish a custom curve from a preset.
const byPoints = new Map();
for (const type of curveTypes) {
  type.levels = new Map();
  for (const level of type.mild ? curveLevels : [0]) {
    let points = linear;
    if (type.mild) {
      const lower = Math.floor(level);
      points = integerStop(type, lower);
      if (level !== lower) {
        const upper = integerStop(type, lower + 1);
        const steps = Math.round(level * 10) - lower * 10;
        points = points.map((value, i) => (value * 10 + (upper[i] - value) * steps) / 10);
      }
    }
    type.levels.set(level, points);
    byPoints.set(points.join(','), {type, level});
  }
}

export function identifyCurve(points) {
  return byPoints.get(points.join(','));
}

// Keep each profile at 16 curve entries. The editor works in percentages,
// while the BZ record stores four little-endian coordinates in tenths.
const bz = [0x42, 0x5a];
export function isBezier(points) {
  return points[14] === bz[0] && points[15] === bz[1] && points.slice(4,14).every(n => n === 0);
}

export function bezierPoints(x1, y1, x2, y2) {
  return [x1, y1, x2, y2, ...Array(10).fill(0), ...bz];
}

export function validateBezier(points) {
  if (points.length !== 16 || !isBezier(points) || points.slice(4,14).some(n => n !== 0))
    throw new Error('Invalid curve data. Please reload.');
  if (!points.slice(0,4).every(n => n >= 0 && n <= 100 && Number.isInteger(n * 10)))
    throw new Error('Control points must be between 0 and 100 with at most one decimal place.');
  if (points[0] > points[2]) throw new Error('Start X cannot be greater than end X.');
}

// F10 stores the low bytes interleaved. Each axis has three sorted
// transition counts, one for each 256-unit boundary. Their rank fits
// in seven bits. Bit 7 distinguishes the tag from the old 100% endpoint.
const transitions = [];
for (let c = 0; c <= 7; ++c)
  for (let b = 0; b <= c; ++b)
    for (let a = 0; a <= b; ++a)
      transitions.push([c, b, a]);

export function packCurve(points) {
  if (isBezier(points)) {
    validateBezier(points);
    const bytes = new Uint8Array(16);
    const view = new DataView(bytes.buffer);
    for (let i = 0; i < 4; i++) view.setUint16(i * 2, points[i] * 10, true);
    bytes.set(bz, 14);
    return Array.from(bytes);
  }
  if (points.every(Number.isInteger)) return points.slice();
  const tenths = points.slice(0, 14).map(n => n * 10);
  const bytes = tenths.map(n => n & 255);
  for (let axis = 0; axis < 2; ++axis) {
    const values = tenths.filter((_, i) => i % 2 === axis);
    const [c, b, a] = [256, 512, 768].map(limit => values.filter(n => n >= limit).length);
    const rank = c * (c + 1) * (c + 2) / 6 + b * (b + 1) / 2 + a;
    bytes.push(128 + rank);
  }
  return bytes;
}

export function unpackCurve(bytes) {
  if (bytes[14] === bz[0] && bytes[15] === bz[1]) {
    if (bytes.length !== 16 || bytes.slice(8,14).some(n => n !== 0))
      throw new Error('Invalid curve data. Please reload.');
    const view = new DataView(Uint8Array.from(bytes).buffer);
    const points = bezierPoints(...[0,2,4,6].map(i => view.getUint16(i,true) / 10));
    validateBezier(points);
    return points;
  }
  if (bytes[14] === 100 && bytes[15] === 100) return Array.from(bytes);
  const points = [];
  for (let axis = 0; axis < 2; ++axis) {
    const counts = transitions[bytes[14 + axis] - 128];
    if (!counts) throw new Error('Invalid curve data. Please reload.');
    for (let i = 0; i < 7; ++i) {
      const high = counts.filter(count => count >= 7 - i).length;
      const index = 2 * i + axis;
      points[index] = (bytes[index] + 256 * high) / 10;
    }
  }
  return [...points, 100, 100];
}

// Eight tenths per axis. Store the low five bits verbatim and rank the
// sorted high parts as an 8-subset of 0..38. C(39,8) fits in 26 bits.
// The four overflow bits share unused flag bits in outer, anti and snap.
function choose(n,k) {
  let value=1;
  for (let j=1;j<=k;j++) value=value*(n-j+1)/j;
  return value;
}

export function packResponse(row) {
  const points=row.slice(7);
  if (isBezier(points) || (points[14]===100 && points[15]===100))
    return [...row.slice(0,7),...packCurve(points)];
  const bytes=new Uint8Array(23);
  bytes.set(row.slice(0,7));
  bytes[0]|=128;
  for (let axis=0;axis<2;axis++) {
    const start=7+8*axis;
    let rank=0;
    for (let i=0;i<8;i++) {
      const value=points[2*i+axis]*10;
      const offset=start+Math.floor(i*5/8);
      const bits=(value&31)<<(i*5%8);
      bytes[offset]|=bits;
      bytes[offset+1]|=bits>>8;
      rank+=choose((value>>5)+i,i+1);
    }
    bytes[start+5]=rank;
    bytes[start+6]=rank>>8;
    bytes[start+7]=rank>>16;
    if (axis) bytes[6]|=(rank>>>24)<<6;
    else {
      bytes[1]|=((rank>>>24)&1)<<7;
      bytes[2]|=(rank>>>25)<<7;
    }
  }
  return bytes;
}

export function unpackResponse(bytes,version) {
  const params=Array.from(bytes.slice(0,7));
  if (version<26 || !(params[0]&128))
    return [...params,...(version>=21?unpackCurve(bytes.slice(7)):bytes.slice(7))];
  const high=[(params[1]>>7)|((params[2]>>7)<<1),params[6]>>6];
  for (const i of [0,1,2]) params[i]&=127;
  params[6]&=63;
  const points=[];
  for (let axis=0;axis<2;axis++) {
    const start=7+axis*8;
    let rank=bytes[start+5]|(bytes[start+6]<<8)|(bytes[start+7]<<16)|(high[axis]<<24);
    if (rank>=choose(39,8)) throw new Error('Invalid curve data. Please reload.');
    let n=38;
    for (let i=7;i>=0;i--) {
      while (choose(n,i+1)>rank) n--;
      rank-=choose(n,i+1);
      const offset=start+Math.floor(i*5/8);
      const lo=(bytes[offset]|(bytes[offset+1]<<8))>>(i*5%8);
      points[2*i+axis]=((n-i)*32+(lo&31))/10;
      n--;
    }
  }
  return [...params,...points];
}
