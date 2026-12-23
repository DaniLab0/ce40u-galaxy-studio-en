// Analyze only pre-correction coordinates. A second capture must not feed an
// already corrected position back into the user's center or rim parameters.
import { batchesPerMs, ratesFor, LEGACY_HZ, LAB10_HZ } from './u2-codec.js';
import { CENTER_LIMIT, validShape } from './u2-lab07.js';

const FULL = 32767;
const SIDES = ['Left Stick','Right Stick'];
const DIRECTIONS = ['Right','Up-Right','Up','Up-Left','Left','Down-Left','Down','Down-Right'];
const integer = (n,min,max) => Number.isInteger(n) && n>=min && n<=max;
const axes = (row,min,max) => row?.length===4 && [0,1,2,3].every(i=>integer(row[i],min,max));
const percent = n => (n*100/FULL).toFixed(2)+'%';
const signed = n => (n>0?'+':'')+percent(n);
const round = n => (n<0 ? -Math.round(-n) : Math.round(n)) || 0;
const median = values => {
  const sorted=[...values].sort((a,b)=>a-b);
  const i=sorted.length>>1;
  return sorted.length%2 ? sorted[i] : (sorted[i-1]+sorted[i])/2;
};
const location = points => [0,1].map(axis=>round(median(points.map(p=>p[axis]))));

// Measure changes between retained Q15 samples. Ignore stationary repeats
// and report ties explicitly instead of picking an arbitrary most common step.
export function axisSteps(frames,axis) {
  const counts=new Map();
  let changes=0, minimum=Infinity, frequency=0;
  for(let i=1;i<frames.length;i++) {
    const delta=Math.abs(frames[i].after[axis]-frames[i-1].after[axis]);
    if (!delta) continue;
    const count=(counts.get(delta)??0)+1;
    counts.set(delta,count);
    changes++;
    minimum=Math.min(minimum,delta);
    frequency=Math.max(frequency,count);
  }
  const modes=[...counts.keys()].filter(n=>counts.get(n)===frequency);
  return {changes,minimum:changes?minimum:null,mode:modes.length===1?modes[0]:null,frequency};
}

function checkCapture(capture) {
  const {frames,rate,stride,drops}=capture ?? {};
  if (!Array.isArray(frames) || frames.length!==512 || !ratesFor(16,true).includes(rate) ||
      (rate>=64 && capture.clockHz!==LAB10_HZ) ||
      (!integer(stride,1,128) && !(rate>=64 && stride===256)))
    throw new Error('Capture is incomplete or parameters are invalid. Please capture 512 frames again.');
  if (drops!==0) throw new Error('Batches were dropped or counts were missing during capture. Cannot calibrate — please recapture.');
  // A row is recorded once per stride complete DMA batches. Timestamps are
  // Accumulate adjacent intervals because the DWT can wrap multiple times.
  const clockHz=capture.clockHz??LEGACY_HZ;
  if (![LEGACY_HZ,LAB10_HZ].includes(clockHz)) throw new Error('Invalid capture clock.');
  const ms=stride/batchesPerMs(rate);
  const period=ms*clockHz/1000;
  let elapsed=0;
  for (const [i,f] of frames.entries()) {
    if (!integer(f?.cycles,0,0xffffffff) || !axes(f.raw,0,4095) ||
        !axes(f.before,-FULL,FULL) || !axes(f.after,-FULL,FULL))
      throw new Error('Capture contains invalid timestamps or coordinates. Please recapture.');
    if (!i) continue;
    const step=(f.cycles-frames[i-1].cycles)>>>0;
    elapsed+=step;
    if (Math.abs(step-period)>period/2 || Math.abs(elapsed-period*i)>period)
      throw new Error('Capture timestamps are discontinuous. Keep the controller connected at the same sampling rate and recapture.');
  }
  return ms;
}

// Mirror the firmware's piecewise center mapping in oriented Q15 coordinates.
function shifted(value,center,linear=false) {
  if(linear)return value-center;
  const delta=value-center;
  const span=delta<0 ? FULL+center : FULL-center;
  return Math.sign(delta)*Math.floor((Math.abs(delta)*FULL+Math.floor(span/2))/span);
}

function stable(points,center) {
  return center.every((c,axis)=>{
    const values=points.map(p=>p[axis]);
    const quarter=Math.ceil(values.length/4);
    if (Math.abs(median(values.slice(0,quarter))-median(values.slice(-quarter)))>0.0025*FULL)
      return false;
    const deviation=values.map(v=>Math.abs(v-c)).sort((a,b)=>a-b);
    return deviation.at(-1)<=0.0075*FULL && deviation[Math.floor(0.95*deviation.length)]<=0.004*FULL;
  });
}

function checkCenter(side,center) {
  if (center.some(v=>Math.abs(v)>CENTER_LIMIT))
    throw new Error(side+' center offset exceeds the ±10% per-axis calibration range. Make sure the stick is fully released and recapture.');
}

function stationary(side,points) {
  const center=location(points);
  checkCenter(side,center);
  if (!stable(points,center))
    throw new Error(side+' moved or drifted too much while resting. Place the controller flat, release both sticks, and recapture.');
  return center;
}

// A pull earns one return sample only after a sustained cardinal excursion,
// a settling interval, then a quiet window near zero. Holding still for much
// longer or repeating one direction must not give it more weight.
export function scanReturns(points,ms,early=null,threshold=0.7) {
  const groups=[[],[],[],[]];
  const progress=[0,0,0,0];
  const hold=Math.ceil(100/ms), settle=Math.ceil(100/ms), window=Math.ceil(250/ms);
  let candidate=-1, count=0, armed=-1, quiet=0, pulledAt=0;
  for (const [i,[x,y]] of points.entries()) {
    const radial=Math.hypot(x,y)/FULL;
    if (radial>=threshold) {
      const horizontal=Math.abs(x)>=Math.abs(y);
      const dir=horizontal ? (x>=0 ? 0 : 2) : (y>=0 ? 1 : 3);
      const cross=horizontal ? Math.abs(y) : Math.abs(x);
      const straight=cross<=radial*FULL*Math.sin(Math.PI/8);
      if (!straight || dir!==candidate) count=0;
      candidate=straight ? dir : -1;
      count++;
      armed=candidate>=0 && count>=hold ? candidate : -1;
      if (armed>=0 && !progress[armed]) progress[armed]=1;
      pulledAt=i;
      quiet=0;
      continue;
    }
    candidate=-1;
    count=0;
    if (armed<0 || (i-pulledAt)*ms>1000) continue;
    if (Math.max(Math.abs(x),Math.abs(y))>CENTER_LIMIT) { quiet=0; continue; }
    ++quiet;
    if (quiet<settle+window && !(early && quiet===settle+window-1 && early(points,i,ms,threshold))) continue;
    const recent=points.slice(i+1-window,i+1);
    const center=location(recent);
    if (!stable(recent,center)) continue;
    groups[armed].push(center);
    if (center.every(c=>Math.abs(c)<=CENTER_LIMIT)) progress[armed]=2;
    armed=-1;
  }
  return {groups,progress};
}

export function returnEstimate(side,groups,linear=false) {
  for (const centers of groups) for (const center of centers) checkCenter(side,center);
  const missing=groups.flatMap((list,i)=>list.length ? [] : [DIRECTIONS[2*i]]);
  if (missing.length && !linear)
    throw new Error(side+' is missing a stable recenter after pushing '+missing.join(', ')+'. Retest all 4 directions: push past 70%, hold ~0.2 s, release and settle for at least 0.5 s.');
  if (missing.length)
    throw new Error(side+' is missing a stable recenter after pushing '+missing.join(', ')+'. Push straight to the rim, hold ~0.5 s, then release fully and wait 1 s.');
  const returns=groups.map(location);
  const center=[0,1].map(axis=>round(returns.reduce((n,p)=>n+p[axis],0)/4));
  checkCenter(side,center);
  const soft=round(Math.max(...returns.map(p=>Math.hypot(shifted(p[0],center[0],linear),shifted(p[1],center[1],linear)))));
  if (soft>983)
    throw new Error(side+' recenter spread across directions exceeds the 3% Center Return Damping limit. Fully release and retest.');
  return {center,soft};
}

export function rimSamples(points,center,compact=false) {
  const sectors=Array.from({length:8},()=>[]);
  const primary=[[],[],[],[]];
  const angles=[];
  for (const point of points) {
    const x=shifted(point[0],center[0],compact), y=shifted(point[1],center[1],compact);
    // Outside the center region softening cannot affect these coordinates.
    const radius=Math.hypot(x,y);
    if (radius<(compact?0.36:0.80)*FULL) continue;
    const angle=(Math.atan2(y,x)*180/Math.PI+360)%360;
    angles.push(angle);
    const index=Math.round(angle/45);
    if (Math.abs(angle-index*45)<=9) {
      sectors[index%8].push(radius);
      if (!(index%2)) primary[(index%8)/2].push(Math.max(Math.abs(x),Math.abs(y)));
    }
  }
  return {angles,sectors,primary};
}

export function rimEstimate(side,{angles,sectors},compact=false) {
  const missing=sectors.flatMap((samples,i)=>samples.length>=4 ? [] : [DIRECTIONS[i]]);
  if (missing.length)
    throw new Error(side+' rim coverage is insufficient — missing '+missing.join(', ')+'. Slowly trace two circles along the outer rim with both sticks.');
  // Repeated taps at the eight nodes alone do not establish circle coverage.
  angles.sort((a,b)=>a-b);
  if (angles.some((a,i)=>a-(i ? angles[i-1] : angles.at(-1)-360)>30))
    throw new Error(side+' rim sweep has angular gaps. Trace two steady circles pressed against the outer rim.');
  return sectors.map((samples,i)=>{
    const radius=round(median(samples));
    if (!integer(radius,compact?Math.ceil(0.40*FULL):27852,39320))
      throw new Error(side+' radius toward '+DIRECTIONS[i]+' is outside the '+(compact?40:85)+'%–120% calibration range. Trace along the rim and retest.');
    if (median(samples.map(r=>Math.abs(r-radius)))>FULL*0.04)
      throw new Error(side+' rim reading toward '+DIRECTIONS[i]+' is unstable. Slowly trace two circles along the outer rim.');
    return radius;
  });
}

export function analyzeCalibration(kind,capture,shape) {
  const ms=checkCapture(capture);
  if (!validShape(shape)) throw new Error('Current calibration parameters are invalid. Please reload.');
  const minTime={center:500,release:4000,rim:1500};
  if (!Object.hasOwn(minTime,kind)) throw new Error('Select Center Offset Calibration, Center Return Damping, or 8-Direction Rim Calibration.');
  if (ms*511<minTime[kind]) throw new Error('Capture duration is too short. Use the matching calibration capture mode.');
  const next={flags:shape.flags,center:[...shape.center],soft:[...shape.soft],rim:shape.rim.map(r=>[...r])};
  const details=SIDES.map((side,i)=>{
    const offset=2*i;
    const points=capture.frames.map(f=>[f.before[offset],f.before[offset+1]]);
    if (kind==='rim') {
      const center=next.flags&1 ? next.center.slice(offset,offset+2) : [0,0];
      const radii=rimEstimate(side,rimSamples(points,center));
      next.rim[i]=radii;
      return side+' 8-direction radii: '+percent(Math.min(...radii))+' to '+percent(Math.max(...radii));
    }
    const {center,soft}=kind==='center' ? {center:stationary(side,points)} : returnEstimate(side,scanReturns(points,ms).groups);
    next.center.splice(offset,2,...center);
    let line=side+' center X '+signed(center[0])+', Y '+signed(center[1]);
    if (kind==='release') {
      next.soft[i]=soft;
      line+=', damping radius '+percent(soft);
    }
    return line;
  });
  next.flags|={center:1,release:3,rim:4}[kind];
  let summary={center:'Estimated resting center for all four axes.',release:'Estimated center and Center Return Damping radius equally weighted across four directions.',rim:'Both sticks covered all 8 directions.'}[kind];
  if (kind==='center' && shape.flags&2) summary+=' Recommend re-measuring 4-direction recenter.';
  if (kind!=='rim' && shape.flags&4) summary+=' Recommend re-measuring 8-Direction Rim Calibration after updating center.';
  return {shape:next,summary,details};
}

// Shared numerical conventions and record validation for later wizards.
export { FULL, SIDES, DIRECTIONS, percent, signed, median, round, shifted, checkCapture, stationary, stable };
