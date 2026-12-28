// Integer stops keep the exact output of Studio 0.25. Intermediate
// levels interpolate between those stops in tenths of a percent.
const positions = [10, 20, 30, 40, 50, 65, 80, 100];
export const curveTypes = [
  {id: 'linear', name: 'Linear', hint: '1:1 stick output. Drag any dot to draw a custom curve.'},
  {
    id: 'quick', name: 'Quick', hint: 'Turns faster at half deflection — suited for quick snap turns.',
    mild:   [10, 21, 33, 45, 56, 69, 82, 100],
    strong: [10, 28, 50, 72, 78, 85, 92, 100]
  },
  {
    id: 'precise', name: 'Precise', hint: 'Slows crosshair speed on light pushes for finer micro-aim.',
    inputs: [10, 20, 35, 50, 65, 80, 90, 100],
    mild:   [ 8, 16, 28, 42, 57, 73, 85, 100],
    strong: [ 2,  4,  8, 13, 21, 35, 56, 100]
  },
  {
    id: 'steady', name: 'Steady', hint: 'Flattens mid-range sensitivity so small thumb wobble affects tracking less.',
    mild:   [10, 20, 31, 42, 51, 62, 74, 100],
    strong: [10, 20, 41, 47, 49, 51, 55, 100],
    limit: 10,
    // Stay distinct from linear at -10. Keep some response across the middle at +10.
    minimum: [10, 20, 30, 40, 50, 65, 79, 100],
    maximum: [10, 20, 46, 48, 49, 50, 51, 100]
  },
  {
    id: 'digital', name: 'Digital', hint: 'Ramps rapidly on light pushes; +5 feels close to a D-pad.',
    // Leave a short ramp instead of giving two points the same input.
    inputs: [ 8, 14, 18, 30, 45, 60, 80, 100],
    mild:   [ 8, 14, 32, 42, 54, 66, 83, 100],
    strong: [ 8, 14, 100, 100, 100, 100, 100, 100]
  },
  {
    id: 'dynamic', name: 'Dynamic', hint: 'Slow near center, faster through mid-throw, gentler near the rim.',
    mild:   [ 8, 16, 25, 37, 50, 69, 84, 100],
    strong: [ 3,  6, 10, 27, 63, 90, 95, 100]
  }
];

export const curveTicks = Array.from({length: 11}, (_, i) => i - 5);
function curveLevels(type) {
  if (!type.mild) return [0];
  const stops = (type.limit ?? 5) * 10;
  return Array.from({length: 2 * stops + 1}, (_, i) => (i - stops) / 10);
}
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
  for (const level of curveLevels(type)) {
    let points = linear;
    if (Math.abs(level) > 5) {
      // Extrapolating the original stops would reverse part of the curve.
      // Interpolate the new ranges independently, rounding only at the end.
      const from = level < 0 ? type.mild : type.strong;
      const to = level < 0 ? type.minimum : type.maximum;
      const fraction = (Math.abs(level) - 5) / (type.limit - 5);
      points = positions.flatMap((x, i) =>
        [x, Math.round((from[i] + (to[i] - from[i]) * fraction) * 10) / 10]);
    } else if (type.mild) {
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
  return (points.length===20?tenPresets:byPoints).get(points.join(','));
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
    throw new Error('Control points must be between 0 and 100 (up to 1 decimal place).');
  if (points[0] > points[2]) throw new Error('Start X cannot be greater than End X.');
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
  if(isTen(points)){decodeTen(points);return row.slice();}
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
  if(version>=27 && !(params[0]&128) && isTen(bytes.slice(7))){
    decodeTen(bytes.slice(7));
    return Array.from(bytes);
  }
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

// F10: 112 bits followed by two short tags (snap uses their MSBs).
// The six free bits of the last tag and two low bits of the first tag
// store the widths. Each axis chooses its own minimum-cost lossless
// representation. A zero code escapes to a full unsigned ten-bit value.
// Width zero encodes all nine coordinates directly (90 bits).
export const isTen=p=>p.length===16 && Number.isInteger(p[14]) && p[14]>=124 && p[14]<=127 &&
  Number.isInteger(p[15]) && p[15]>=0 && p[15]<64;
function axisCodes(points,a){
  let best;
  for(let width=0;width<=9;width++){
    const bits=[], mask=(1<<width)-1, bias=width?1<<(width-1):0;
    const put=(n,w)=>{for(let i=0;i<w;i++)bits.push((n>>i)&1);};
    for(let i=0;i<9;i++){
      const n=points[2*i+a]*10, code=n-100*(i+1)+bias;
      if(code>0 && code<=mask)put(code,width);
      else {put(0,width);put(n,10);}
    }
    if(!best||bits.length<best.bits.length)best={bits,width};
  }
  return best;
}
export function encodeTen(points){
  if(points.length!==20 || points[18]!==100 || points[19]!==100)throw Error('Point 10 is fixed at 100% → 100%.');
  for(let i=0;i<18;i+=2){
    const x=points[i], y=points[i+1];
    if(![x,y].every(n=>Number.isInteger(n*10)&&n>=0&&n<=100))throw Error('10-point coordinates must be 0–100% in 0.1% steps.');
    if(x>=points[i+2])throw Error('Inputs must strictly increase, and point 9 must be below 100%.');
    if(y>points[i+3])throw Error('Outputs cannot decrease as input increases.');
    if(!x&&y)throw Error('When input is 0%, output must also be 0%.');
  }
  const x=axisCodes(points,0),y=axisCodes(points,1),bits=x.bits.concat(y.bits);
  if(bits.length>112)throw Object.assign(Error('This curve exceeds onboard storage capacity and was not written. Slightly adjust points or reset evenly spaced inputs while keeping outputs.'),{capacity:true});
  const out=Array(16).fill(0);
  bits.forEach((n,k)=>out[k>>3]|=n<<(k&7));
  const widths=x.width|(y.width<<4);
  out[14]=124|(widths&3);
  out[15]=widths>>2;
  return out;
}
export function decodeTen(record){
  if(!isTen(record))throw Error('Invalid 10-point curve marker.');
  const widths=(record[14]&3)|(record[15]<<2),points=[];
  let bit=0;
  const get=w=>{
    if(bit+w>112)throw Error('Incomplete 10-point curve data.');
    let n=0;
    for(let i=0;i<w;i++,bit++)n|=((record[bit>>3]>>(bit&7))&1)<<i;
    return n;
  };
  for(let a=0;a<2;a++){
    const w=(widths>>(4*a))&15;
    if(w>9)throw Error('Invalid 10-point curve encoding.');
    for(let i=0;i<9;i++){
      const n=get(w);
      points[2*i+a]=(n?100*(i+1)+n-(1<<(w-1)):get(10))/10;
    }
  }
  points.push(100,100);
  if(!encodeTen(points).every((n,i)=>n===record[i]))throw Error('Invalid 10-point curve encoding.');
  return points;
}
export const tenLinear=Array.from({length:10},(_,i)=>(i+1)*10).flatMap(x=>[x,x]);
export function resample(points,ten){
  const xs=ten?tenLinear:linear;
  const scale=10;
  let x0=0,y0=0,i=0;
  return xs.map((x,k)=>{
    if(k%2===0)return x;
    while(i<points.length && points[i]<=x){x0=points[i++];y0=points[i++];}
    const y=i===points.length?y0:y0+(x-x0)*(points[i+1]-y0)/(points[i]-x0);
    return ten&&x===100?100:Math.round(y*scale)/scale;
  });
}
const tenPresets=new Map();
for(const type of curveTypes) for(const [level,points] of type.levels){
  const key=resample(points,true).join(',');
  const found=tenPresets.get(key);
  if(!found||Math.abs(level)<Math.abs(found.level))tenPresets.set(key,{type,level});
}
export function readKnots(row){
  return Array.from(row.querySelectorAll('.response-node:not([hidden]) input'),el=>el.valueAsNumber);
}
export function curveRecord(row){
  const points=readKnots(row);
  if(points.length===16)return points.some(n=>n>100)?[NaN,'8-point coordinates cannot exceed 100%.',...Array(14).fill(0)]:points;
  if(row.dataset.legacyLine==='1' && points.every((n,i)=>n===tenLinear[i]))return linear.slice();
  try{return encodeTen(points);}
  catch(e){return [NaN,e.message,e.capacity===true,...Array(13).fill(0)];}
}
export function setPointCount(row,ten,points){
  row.classList.toggle('ten-knots',ten);
  row.querySelectorAll('.response-node').forEach((node,i)=>{
    node.hidden=i>=(ten?10:8);
    if(!node.hidden)node.querySelectorAll('input').forEach((el,k)=>el.value=points[i*2+k]);
  });
}
export function loadKnots(row,record,capable){
  const flat=row.dataset.preferEight!=='1' && record.every((n,i)=>n===linear[i]);
  const ten=isTen(record);
  row.dataset.legacyLine=flat?'1':'0';
  row.dataset.tenCapable=capable?'1':'0';
  setPointCount(row,ten || capable&&flat,ten?decodeTen(record):flat&&capable?tenLinear:record);
}
