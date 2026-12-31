import {batchesPerMs, decodeSettings, sameSettings, tuningVersion} from './u2-codec.js?v=46';
import {capture07, readShape, sameShape, transfer, validShape} from './u2-lab07.js?v=46';
import {FULL, SIDES, checkCapture, stationary, shifted, rimSamples, rimEstimate} from './u2-analysis.js?v=46';
import {sweepEndpoint} from './u2-analysis08.js?v=46';

const SWEEP_MS=16;
const SETTLE_MS=640;
const MAX_GROUPS=6;
const RIM_SECTORS=72; // 5 degrees per sector
const MIN_RIM=27852; // 85% lower bound in stick_shape_valid
const pair=(frame,side)=>frame.before.slice(side*2,side*2+2);

// A continuous arc must nearly close on itself. Unwrap the signed angle so
// rocking back and forth on one side cannot accumulate turns. Never bridge
// a gap between two records or count a tap as part of the rim estimate.
function trace(groups,side) {
  const laps=[];
  let partial=0;
  for (const frames of groups) {
    let previous, travel=0, low=0, high=0;
    const arc=[];
    for (const frame of frames) {
      const point=pair(frame,side);
      const radius=Math.hypot(...point)/FULL;
      const angle=Math.atan2(point[1],point[0])*180/Math.PI;
      const step=previous===undefined ? 0 : (angle-previous+540)%360-180;
      const rim=radius>=0.80 && radius<=1.25;
      if (!rim || Math.abs(step)>30) {
        previous=undefined;
        arc.length=0;
        travel=low=high=0;
        if (!rim) continue;
      }
      if (previous!==undefined) travel+=step;
      previous=angle;
      arc.push(point);
      low=Math.min(low,travel);
      high=Math.max(high,travel);
      partial=Math.max(partial,(high-low)/350);
      if (high-low<350) continue;
      laps.push(arc.slice());
      partial=0;
      travel=low=high=0;
      arc.length=0;
    }
  }
  return {laps,turns:laps.length,partial};
}

function quietCenter(frames,ms) {
  const count=Math.ceil(SETTLE_MS/ms);
  if (frames.length<count) return null;
  const tail=frames.slice(-count);
  try {
    return SIDES.flatMap((name,i)=>stationary(name,tail.map(f=>pair(f,i))));
  } catch {
    return null;
  }
}

export function circleProgress(groups,ms=SWEEP_MS,reference=[0,0,0,0]) {
  const traces=SIDES.map((_,i)=>trace(groups,i));
  const center=traces.every(t=>t.turns>=2) ? quietCenter(groups.at(-1),ms) : null;
  // Recentring can move a sample across a sector boundary. Use that same
  // origin for feedback while collecting an extra lap on just the sparse side.
  const origin=center??reference;
  const sides=traces.map(({laps,turns,partial},i)=>{
    const points=laps.flat();
    const enough=turns>=2 && rimSamples(points,origin.slice(2*i,2*i+2)).sectors.every(a=>a.length>=4);
    const progress=enough ? 100 : Math.min(99,Math.floor(50*(turns+partial)));
    return {points,laps,turns,progress};
  });
  return {sides,ready:sides.every(side=>side.progress===100),center,origin};
}

// Invert corrected_major in stick_shape.c at the unit circle. Each ray
// constrains only the neighbouring axis and diagonal. The diagonal is a
// radius, so project it onto the major axis before blending the two.
function rimConstraint(x,y,radii) {
  const horizontal=Math.abs(x)>=Math.abs(y);
  const axis=horizontal ? (x<0?4:0) : (y<0?6:2);
  const diagonal=y<0 ? (x<0?5:7) : (x<0?3:1);
  const major=Math.max(Math.abs(x),Math.abs(y));
  const projection=major/Math.hypot(x,y);
  const ratio=Math.min(Math.abs(x),Math.abs(y))/major;
  const t=Math.max(0,Math.min(1,(ratio-1/6)*2));
  const mix=t*t*(3-2*t);
  const scale=1-mix+mix*projection;
  const start=FULL*scale/2;
  // Normalize both weights so all gaps are comparable in radial Q15.
  const axisWeight=(1-mix)/scale, diagonalWeight=mix*projection/scale;
  const limit=(start+(major-start)*start/(projection*FULL-start))/scale;
  const gap=axisWeight*radii[axis]+diagonalWeight*radii[diagonal]-limit;
  return {axis,diagonal,axisWeight,diagonalWeight,limit,gap};
}

function repeatedGaps(laps,center,radii) {
  const sectors=Array.from({length:RIM_SECTORS},()=>[]);
  const byGap=(a,b)=>a.gap-b.gap;
  for (const lap of laps) {
    const samples=Array.from({length:RIM_SECTORS},()=>[]);
    for (const point of lap) {
      const x=shifted(point[0],center[0]), y=shifted(point[1],center[1]);
      const index=Math.round(Math.atan2(y,x)*RIM_SECTORS/(2*Math.PI));
      samples[(index+RIM_SECTORS)%RIM_SECTORS].push(rimConstraint(x,y,radii));
    }
    // Give each pass one vote, regardless of how long the user paused.
    samples.forEach((group,i)=>{
      if (group.length) sectors[i].push(group.sort(byGap)[Math.floor(group.length/2)]);
    });
  }
  // With two passes the smaller gap wins. One slip cannot move a node.
  return sectors.filter(group=>group.length>=2)
    .map(group=>group.sort(byGap)[Math.floor((group.length-1)/2)])
    .sort((a,b)=>b.gap-a.gap);
}

// Native output is not clipped to a circle. Count neighbouring overshoot
// against shortfalls before reducing the endpoint shared by those rays.
function nativeAllowance(rays,node) {
  let total=0, weights=0;
  for (const ray of rays) {
    if (node!==ray.axis && node!==ray.diagonal) continue;
    const weight=node===ray.axis ? ray.axisWeight : ray.diagonalWeight;
    total+=ray.gap*weight;
    weights+=weight;
  }
  if (!weights) return 0;
  return Math.max(0,Math.min(0.01*FULL,total/weights+0.002*FULL));
}

function refineRim(laps,center,radii,bounded,side) {
  const rays=repeatedGaps(laps,center,radii);
  const tolerance=FULL*(bounded?0.001:0.003);
  const floor=radii.map((radius,node)=>{
    const allowance=bounded ? 0.0275*FULL : nativeAllowance(rays,node);
    return Math.max(MIN_RIM,radius-Math.floor(allowance));
  });
  const adjusted=radii.slice();
  for (const ray of rays) {
    const {axis,diagonal,axisWeight,diagonalWeight,limit,gap}=ray;
    if (gap<tolerance) break;
    // Solve the largest shortfalls first. Reuse shared-node corrections
    // and distribute only the remainder in proportion to both weights.
    const edge=axisWeight*adjusted[axis]+diagonalWeight*adjusted[diagonal];
    const remaining=edge-limit+0.002*FULL;
    if (remaining<=0) continue;
    const change=remaining/(axisWeight*axisWeight+diagonalWeight*diagonalWeight);
    adjusted[axis]=Math.max(floor[axis],adjusted[axis]-Math.ceil(change*axisWeight));
    adjusted[diagonal]=Math.max(floor[diagonal],adjusted[diagonal]-Math.ceil(change*diagonalWeight));
  }
  // A large repeatable shortfall beyond the adjustment budget would
  // otherwise be reported as a successful calibration and saved to Flash.
  for (const {axis,diagonal,axisWeight,diagonalWeight,limit} of rays) {
    const edge=axisWeight*adjusted[axis]+diagonalWeight*adjusted[diagonal];
    if (edge-limit>0.03*FULL)
      throw new Error(side+' has a short travel segment. Stay pressed against the outer rim, rotate slowly, and retry.');
  }
  return adjusted;
}

export function circleShape({sides,ready,center},shape,boundaries=[]) {
  if (!ready || !center) throw new Error('Finish rotating both sticks, then release to center.');
  const rim=sides.map(({points,laps},i)=>{
    const origin=center.slice(2*i,2*i+2);
    const sweep=rimSamples(points,origin);
    const radii=rimEstimate(SIDES[i],sweep);
    // The four cardinal nodes in the firmware are axis components.
    sweep.primary.forEach((values,k)=>{radii[2*k]=sweepEndpoint(values);});
    if (radii.some(n=>n<MIN_RIM)) throw new Error(SIDES[i]+' rim travel is out of range. Trace slowly along the rim and retry.');
    return refineRim(laps,origin,radii,(shape.flags&8) || boundaries[i]>0,SIDES[i]);
  });
  // A single release gives no estimate of four-way return dispersion.
  const next={flags:shape.flags|5,center,soft:[...shape.soft],rim};
  if (!validShape(next)) throw new Error('Rim travel is out of range. Trace slowly along the rim and retry.');
  return next;
}

export async function captureCircles(device,profile,tune,signal,update,boundaries) {
  const {labVersion,revision}=profile;
  const rate=tune.config.rate;
  const groups=[];
  let state;
  for (let i=0;i<MAX_GROUPS;i++) {
    // Once both rims are complete, a shorter record suffices for release.
    const ms=state?.ready ? 4 : SWEEP_MS;
    const capture=await capture07(device,{
      rate,stride:ms*batchesPerMs(rate),revision,tuneRevision:tune.revision,labVersion,signal,
      onFrames:frames=>update(circleProgress([...groups,frames],ms,state?.origin))
    });
    if (capture.drops) throw new Error('Data was dropped during capture. Please recalibrate.');
    if (checkCapture(capture)!==ms || capture.trigger) throw new Error('Invalid calibration capture. Please retry.');
    groups.push(capture.frames);
    state=circleProgress(groups,ms,state?.origin);
    if (!state.ready || !state.center) continue;
    const next=circleShape(state,profile.shape,boundaries);
    const current=await readShape(device,signal);
    const settings=decodeSettings(await transfer(()=>device.receiveFeatureReport(6),signal));
    if (current.labVersion!==labVersion || current.revision!==revision || !sameShape(current.shape,profile.shape) ||
        tuningVersion(settings)!==tuningVersion(tune) || settings.mode!==tune.mode || settings.status!==7 ||
        settings.revision!==tune.revision || !sameSettings(settings.config,tune.config))
      throw new Error('Controller settings changed. Please recalibrate.');
    return next;
  }
  if (state.ready) throw new Error('Sticks did not settle back to center. Fully release after rotating and retry.');
  const missing=SIDES.filter((_,i)=>state.sides[i].progress<100);
  throw new Error(missing.join(', ')+' rim sweep is incomplete. Trace slowly along the outer rim and retry.');
}
