import {ADV_LIMIT,advancedPair,withLayers} from './center041.js?v=42';
import {batchesPerMs} from './u2-codec.js?v=42';
// 0.8 keeps 0.7's coordinate system and full-record checks. Both the live
// indicators and the final estimates use the same direction classifiers.
import {
  FULL, SIDES, DIRECTIONS, percent, signed, median, round, shifted,
  checkCapture, stationary, scanReturns, returnEstimate, rimSamples, rimEstimate
} from './u2-analysis.js?v=42';
import {defaultShape, validShape, CENTER_LIMIT} from './u2-lab07.js?v=42';

const intervals={center:4, release:32, endpoint:32, rim:16};
const MIN_AXIS=27852;  // same 85% Q15 lower bound as stick_shape_valid
// Match the firmware's axial sector (minor/major <= 1/6).
const nearAxis=1/6;
const pair=(frames,side)=>frames.map(f=>f.before.slice(side*2,side*2+2));
const origin=(shape,side)=>shape.layers?(shape.freshCenter?advancedPair(shape,side):[0,0]):shape.flags&1 ? shape.center.slice(side*2,side*2+2) : [0,0];

function check(kind,capture) {
  const ms=checkCapture(capture);
  if (!Object.hasOwn(intervals,kind) || intervals[kind]!==ms || capture.trigger)
    throw new Error('Capture interval or trigger mode does not match this calibration step. Please recapture.');
  return ms;
}

// If the normal window would include the start of a new pull, try a window
// ending one sample earlier. Keep all 8 quiet samples. Require a continuous
// outward motion to a sustained pull, not just a spike at the end of a pause.
function nextPull(points,i,ms,threshold) {
  let previous=Math.hypot(...points[i]);
  for (let j=i+1;j<points.length && (j-i)*ms<=200;j++) {
    const r=Math.hypot(...points[j]);
    if (r<=previous) return false;
    previous=r;
    if (r<threshold*FULL) continue;
    const [x,y]=points[j];
    const axis=Math.abs(x)>=Math.abs(y)?0:1;
    const sign=Math.sign(points[j][axis]);
    for (let k=j;k<j+Math.ceil(100/ms);k++) {
      const p=points[k];
      if (!p || p[axis]*sign<threshold*FULL*Math.cos(Math.PI/8) ||
          Math.hypot(...p)<threshold*FULL || Math.abs(p[1-axis])>Math.abs(p[axis])*Math.tan(Math.PI/8))
        return false;
    }
    return true;
  }
  return false;
}

// Use the primary component in each half-axis, not the hypotenuse: a small
// cross-axis component must never turn a 100% X or Y endpoint into >100%.
function scanEndpoints(points,center,ms,compact=false) {
  const progress=[0,0,0,0], maxima=[0,0,0,0];
  const required=Math.ceil(250/ms);
  let direction=-1;
  const recent=[];
  for (const point of points) {
    const x=shifted(point[0],center[0],compact), y=shifted(point[1],center[1],compact);
    const horizontal=Math.abs(x)>=Math.abs(y);
    const dir=horizontal ? (x>=0?0:2) : (y>=0?1:3);
    const major=horizontal?Math.abs(x):Math.abs(y), minor=horizontal?y:x;
    const aligned=major>=(compact?0.40*FULL:MIN_AXIS) && Math.abs(minor)<=major*nearAxis;
    if (dir!==direction || !aligned) recent.length=0;
    direction=dir;
    if (!aligned) continue;
    if (!progress[dir]) progress[dir]=1;
    recent.push([major,minor]);
    if (recent.length>required) recent.shift();
    if (recent.length<required) continue;
    const main=recent.map(p=>p[0]), cross=recent.map(p=>p[1]);
    // Reject sweeps across a cardinal, unstable force and single peaks.
    if (Math.max(...main)-Math.min(...main)>0.012*FULL ||
        Math.max(...cross)-Math.min(...cross)>0.035*FULL) continue;
    progress[dir]=2;
    maxima[dir]=Math.max(maxima[dir],round(median(main)));
  }
  return {progress,maxima};
}

function endpoints(side,scan) {
  const missing=scan.maxima.flatMap((r,k)=>r ? [] : [DIRECTIONS[2*k]]);
  if (missing.length) throw new Error(side+' is missing a stable endpoint toward '+missing.join(', ')+
    '. Push straight to the rim and hold steady for at least 0.5 s.');
  return scan.maxima;
}

// Use the upper end of the sweep, excluding a single isolated high sample.
export function sweepEndpoint(values) {
  const sorted=values.slice().sort((a,b)=>a-b);
  return sorted[Math.min(sorted.length-2,Math.floor(0.90*sorted.length))];
}

// A sustained straight push and a sweep provide independent lower bounds
// on travel. A lone high sample in the sweep should not set an endpoint.
function mergeRim(side,sweep,axes,compact) {
  const radii=rimEstimate(side,sweep,compact);
  sweep.primary.forEach((values,k)=>{
    const high=sweepEndpoint(values);
    if (Math.abs(high-axes[k])>0.08*FULL)
      throw new Error(side+' straight push and rim sweep toward '+DIRECTIONS[2*k]+' differ by more than 8 percentage points. Re-measure endpoints and rim along the edge.');
    // On an asymmetric stick, the largest component inside a ±9° window
    // can belong to a neighbouring direction. Keep the stable straight push.
    radii[2*k]=compact?axes[k]:Math.max(axes[k],high);
  });
  return radii;
}

// Partial records only mark coverage. Dropped batches, clock continuity,
// range, angular gaps and inter-step consistency are checked on completion.
function referenceFor(shape,side,wide){
  if(shape.layers)return [0,0];
  const c=origin(shape,side);
  // A previously applied center above the legacy 5% knee must be removed
  // before estimating a new release. This threshold is a basis-selection
  // rule, not the released ±10% calibration limit.
  return wide && c.some(v=>Math.abs(v)>1638) ? c : [0,0];
}
const relativeTo=(points,offset)=>points.map(([x,y])=>[x-offset[0],y-offset[1]]);
export function calibrationProgress08(kind,frames,rate,stride,shape=defaultShape(),compact=false,wide=false) {
  const ms=stride/batchesPerMs(rate);
  const coverage=side=>{
    if (kind==='center') return [];
    const points=pair(frames,side);
    if (kind==='release') return scanReturns(relativeTo(points,referenceFor(shape,side,wide&&compact)),ms,nextPull,compact?0.36:0.70,shape.layers?ADV_LIMIT:CENTER_LIMIT).progress;
    const center=origin(shape,side);
    if (kind==='endpoint') return scanEndpoints(points,center,ms,compact).progress;
    if (kind==='rim') return rimSamples(points,center,compact).sectors.map(a=>a.length>=4?2:a.length?1:0);
    return [];
  };
  return {left:coverage(0),right:coverage(1)};
}

export function analyzeCalibration08(kind,capture,shape,endpointCapture=null,compact=false,wide=false) {
  const ms=check(kind,capture);
  if (!validShape(shape,compact,wide)) throw new Error('Current calibration parameters are invalid. Please reload.');
  const limit=shape.layers?ADV_LIMIT:CENTER_LIMIT;
  if(shape.layers&&(!capture.isolated||(kind==='rim'&&!endpointCapture?.isolated)))
    throw Error('Isolated calibration capture is required. Please recapture.');
  if (kind==='rim') {
    if (!endpointCapture) throw new Error('Capture the 4-direction endpoints before measuring the rim.');
    check('endpoint',endpointCapture);
    if (capture.rate!==endpointCapture.rate)
      throw new Error('Sampling rate changed. Please recapture the 4-direction endpoints.');
  }
  // A new center invalidates both the old endpoint and the old sweep. A
  // single endpoint pass may be previewed but must not leave rim enabled.
  const advanced=shape.layers?.advanced.slice();
  let next={...defaultShape(),flags:shape.flags&~6,center:[...shape.center]};
  const measured=[];
  const details=SIDES.map((side,i)=>{
    const points=pair(capture.frames,i);
    if (kind==='center' || kind==='release') {
      const ref=referenceFor(shape,i,wide&&compact), relative=relativeTo(points,ref);
      const value=kind==='center' ? {center:stationary(side,relative,limit)} :
        returnEstimate(side,scanReturns(relative,ms,nextPull,compact?0.36:0.70,limit).groups,compact,limit);
      value.center=value.center.map((n,j)=>n+ref[j]);
      if(value.center.some(n=>Math.abs(n)>limit))throw Error(side+' center exceeds ±'+Math.round(limit*100/FULL)+'% range.');
      if(advanced)advanced[i]={kind,xy:value.center};
      next.center.splice(i*2,2,...value.center);
      return side+' center X '+signed(value.center[0])+', Y '+signed(value.center[1]);
    }
    const center=origin(shape,i);
    const direct=kind==='endpoint' ? points : pair(endpointCapture.frames,i);
    const axes=endpoints(side,scanEndpoints(direct,center,intervals.endpoint,compact));
    if (kind==='endpoint') {
      axes.forEach((r,k)=>{next.rim[i][2*k]=shape.layers?Math.min(FULL,r):r;});
      return side+' endpoints: '+axes.map((r,k)=>DIRECTIONS[2*k]+' '+percent(r)).join(', ');
    }
    const radii=mergeRim(side,rimSamples(points,center,compact),axes,compact);
    if(shape.layers)radii.forEach((v,k)=>{if(!(k%2))radii[k]=Math.min(FULL,v);});
    measured.push(radii);
    const range=list=>percent(Math.min(...list))+' to '+percent(Math.max(...list));
    return side+' cardinal endpoints '+range(radii.filter((_,k)=>!(k%2)))+
      ', diagonal radii '+range(radii.filter((_,k)=>k%2));
  });
  if (kind==='rim') {
    if(compact) measured.forEach((row,i)=>{
      if(Math.max(...row)>1.45*Math.min(...row))
        throw Error(SIDES[i]+' directional travel differs too much. Please re-measure endpoints and rim.');
    });
    next.rim=measured;
  }
  if(compact && (kind==='center'||kind==='release'))next.flags=0;
  next.flags|={center:1,release:1,endpoint:0,rim:4}[kind];
  if(advanced){
    const measuring=kind==='center'||kind==='release';
    // An endpoint-only session has no new center. Never use a prior slot's
    // correction to determine whether a direction was reached.
    next.freshCenter=measuring||!!shape.freshCenter;
    next=withLayers({...next,layers:shape.layers},{advanced,enabled:measuring||shape.layers.enabled});
  }
  const summary={
    center:'Estimated resting center. Custom outer rim must be recaptured.',
    release:'Estimated center equally weighted across four directions. Continue to endpoint measurement.',
    endpoint:'Recorded 4-direction endpoints for both sticks. Complete rim capture to enable 8-Direction Rim Calibration.',
    rim:'Estimated stick travel by combining straight-push endpoints and 8-direction sweep data.'
  }[kind];
  return {shape:next,summary,details,progress:calibrationProgress08(kind,capture.frames,capture.rate,capture.stride,shape,compact,wide)};
}
