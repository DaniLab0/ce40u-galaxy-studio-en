import {batchesPerMs} from './legend-codec.js?v=44';
import {decodeSettings, sameSettings, tuningVersion} from './legend-codec.js?v=44';
import {wideCenter,CENTER_LIMIT,nativeShape, capture07, readShape, sameShape, transfer, validShape} from './legend-shape.js?v=44';
import {FULL, SIDES, checkCapture, stationary, shifted, rimSamples, rimEstimate, median} from './u2-analysis.js?v=44';
import {sweepEndpoint} from './u2-analysis08.js?v=44';
import {calibrationReady} from './legend-extension.js?v=44';

const SWEEP_MS=16;
const SETTLE_MS=640;
const MAX_GROUPS=6;
const RIM_SECTORS=72, MIN_RIM=13108;
const pair=(frame,side)=>frame.before.slice(side*2,side*2+2);

// A continuous arc must nearly close on itself. Unwrap the signed angle so
// rocking back and forth on one side cannot accumulate turns. Never bridge
// a gap between two records or count a tap as part of the rim estimate.
function trace(groups,side,compact=false,base) {
  const points=[],laps=[];
  let turns=0, partial=0;
  for (const frames of groups) {
    let previous, travel=0, low=0, high=0;
    const arc=[];
    for (const frame of frames) {
      const point=pair(frame,side);
      const x=point[0]-base[side*2], y=point[1]-base[side*2+1];
      const radius=Math.hypot(x,y)/FULL;
      const angle=Math.atan2(y,x)*180/Math.PI;
      const step=previous===undefined ? 0 : (angle-previous+540)%360-180;
      const rim=radius>=(compact?0.36:0.80) && radius<=1.25;
      if (!rim || Math.abs(step)>(compact?45:30)) {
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
      points.push(...arc);
      laps.push(arc.slice());
      turns++;
      partial=0;
      travel=low=high=0;
      arc.length=0;
    }
  }
  return {points,laps,turns,partial};
}

function quietCenter(frames,ms,base) {
  const count=Math.ceil(SETTLE_MS/ms);
  if (frames.length<count) return null;
  const tail=frames.slice(-count);
  try {
    const center=SIDES.flatMap((name,i)=>stationary(name,tail.map(f=>
      pair(f,i).map((v,j)=>v-base[i*2+j])))).map((v,i)=>v+base[i]);
    if(center.some(v=>Math.abs(v)>CENTER_LIMIT))return null;
    return center;
  } catch {
    return null;
  }
}

function travelBands(points,center) {
  const bands=Array.from({length:16},()=>[]);
  for(const point of points){
    const x=point[0]-center[0],y=point[1]-center[1];
    const angle=Math.atan2(y,x)*8/Math.PI;
    bands[(Math.round(angle)+16)%16].push(Math.hypot(x,y)/FULL);
  }
  return bands;
}
export function circleProgress(groups,ms=SWEEP_MS,reference=[0,0,0,0],compact=false,base=[0,0,0,0]) {
  const traces=SIDES.map((_,i)=>trace(groups,i,compact,base));
  const center=traces.every(t=>t.turns>=2) ? quietCenter(groups.at(-1),ms,base) : null;
  // Recentring can move a sample across a sector boundary. Use that same
  // origin for feedback while collecting an extra lap on just the sparse side.
  const origin=center??reference;
  const sides=traces.map(({points,laps,turns,partial},i)=>{
    const offset=origin.slice(2*i,2*i+2);
    const enough=turns>=2 && (!compact || travelBands(points,offset).every(a=>a.length>=3)) &&
      rimSamples(points,offset,compact).sectors.every(a=>a.length>=4);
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
  // In normalized coordinates invert the same adaptive knee as U2.
  const output=projection*FULL/scale, input=major/scale;
  const width=11/32*FULL;
  // Normalize both weights so all gaps are comparable in radial Q15.
  const axisWeight=(1-mix)/scale, diagonalWeight=mix*projection/scale;
  // At or above 27/32 the CE40U half-target inverse is exact.
  let limit=FULL/2+(input-FULL/2)*(FULL/2)/(output-FULL/2);
  if(limit<FULL/2+width){
    // For shorter travel start=edge-width. Solve for the edge at which
    // this ray reaches the unit circle. Extend below the F7 minimum so
    // an uncorrectable shortfall is still measured and rejected.
    let lo=0, hi=FULL/2+width;
    for(let j=0;j<20;j++){
      const edge=(lo+hi)/2, start=edge-width;
      if(start+(output-start)*width/(FULL-start)<input)lo=edge;
      else hi=edge;
    }
    limit=(lo+hi)/2;
  }
  const gap=axisWeight*radii[axis]+diagonalWeight*radii[diagonal]-limit;
  return {axis,diagonal,axisWeight,diagonalWeight,limit,gap};
}

function repeatedGaps(laps,center,radii) {
  const sectors=Array.from({length:RIM_SECTORS},()=>[]);
  const byGap=(a,b)=>a.gap-b.gap;
  for (const lap of laps) {
    const samples=Array.from({length:RIM_SECTORS},()=>[]);
    for (const point of lap) {
      const x=shifted(point[0],center[0],true), y=shifted(point[1],center[1],true);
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
  // otherwise be reported as a successful calibration and applied.
  for (const {axis,diagonal,axisWeight,diagonalWeight,limit} of rays) {
    const edge=axisWeight*adjusted[axis]+diagonalWeight*adjusted[diagonal];
    if (edge-limit>0.03*FULL)
      throw new Error(side+' has a section with short travel. Press firmly against the outer rim, rotate slowly, and retry.');
  }
  return adjusted;
}

// ARC128 interpolates measured radius on the entire ring. The same cubic
// and angle approximation run on U2. Each 5-degree sector gets one vote.
export function arcWeights(x,y){
  const u=Math.abs(x),v=Math.abs(y);
  const a=u>=v?(x<0?4:0):(y<0?6:2);
  const b=y<0?(x<0?5:7):(x<0?3:1);
  const q=Math.min(u,v)/Math.max(u,v);
  const t=q*(1+0.28125*(1-q)),j=1-t;
  const weights=Array(8).fill(0);
  weights[(2*a-b+8)%8]=-0.5*t*j*j;
  weights[a]=1-t*t*(2.5-1.5*t);
  weights[b]=t*(0.5+t*(2-1.5*t));
  weights[(2*b-a+8)%8]=-0.5*t*t*j;
  return weights;
}
function fitArc(laps,center,initial,bounded,side){
  const sectors=Array.from({length:RIM_SECTORS},()=>[]);
  const byRadius=(a,b)=>a.r-b.r;
  for(const lap of laps){
    const bins=sectors.map(()=>[]);
    for(const point of lap){
      const x=point[0]-center[0],y=point[1]-center[1];
      const r=Math.hypot(x,y);
      if(r<0.36*FULL)continue;
      const k=Math.round(Math.atan2(y,x)*36/Math.PI);
      bins[(k+72)%72].push({r,w:arcWeights(x,y)});
    }
    bins.forEach((bin,i)=>{
      if(bin.length)sectors[i].push(bin.sort(byRadius)[bin.length>>1]);
    });
  }
  // A single slip cannot shrink a node. For two passes take the longer
  // radius. With three or more use the upper median.
  const rays=sectors.filter(b=>b.length>=2).map(b=>b.sort(byRadius)[b.length>>1]);
  if(rays.length<48)throw Error(side+' does not have enough repeated samples. Rotate one more slow lap along the outer rim.');
  const rim=initial.slice(),dot=ray=>ray.w.reduce((s,v,i)=>s+v*rim[i],0);
  for(let pass=0;pass<10;pass++){
    for(let i=0;i<8;i++){
      let total=0,weight=0;
      for(const ray of rays){
        const diff=ray.r-dot(ray);
        const h=Math.min(1,0.012*FULL/Math.max(1,Math.abs(diff)));
        total+=h*diff*ray.w[i];weight+=h*ray.w[i]**2;
      }
      if(weight<1)throw Error(side+' directional coverage is insufficient. Please rotate more slowly.');
      rim[i]=Math.max(MIN_RIM,Math.min(i%2?39320:FULL,rim[i]+total/weight));
    }
  }
  if(rays.some(ray=>dot(ray)-ray.r>0.045*FULL))throw Error(side+' has a section with short travel. Press firmly against the outer rim, rotate slowly, and retry.');
  // Only compensate repeated undershoot on explicitly bounded outputs.
  // Native keeps the least-squares fit and never forces a circular cap.
  if(bounded){
    const floor=rim.map(r=>Math.max(MIN_RIM,r-0.0275*FULL));
    for(let pass=0;pass<3;pass++)for(const ray of rays){
      const diff=dot(ray)-ray.r+0.001*FULL;
      if(diff<=0)continue;
      const norm=ray.w.reduce((a,w)=>a+Math.max(0,w)**2,0);
      ray.w.forEach((w,i)=>{if(w>0)rim[i]=Math.max(floor[i],rim[i]-diff*w/norm);});
    }
  }
  return rim.map(Math.round);
}

export function legendCircle(state,shape,boundaries=null,arc128=false){
  if(!state.ready||!state.center)throw Error('Please complete two full laps and release to center.');
  state.sides.forEach(({points},i)=>{
    const bands=travelBands(points,state.center.slice(i*2,i*2+2));
    const radii=bands.map(values=>{
      if(values.length<3)throw Error(SIDES[i]+' has too few samples. Please rotate more slowly.');
      const r=median(values);
      if(median(values.map(v=>Math.abs(v-r)))>0.045)
        throw Error(SIDES[i]+' rim travel is unstable. Keep steady pressure against the outer rim.');
      return r;
    });
    const min=Math.min(...radii),max=Math.max(...radii);
    if(min<0.4||max>1.2||max>min*1.45)throw Error(SIDES[i]+' travel is out of normal range. Make sure every direction reaches the rim.');
  });
  const next=circleShape(state,shape,true);
  if(boundaries){
    next.rim=next.rim.map((radii,i)=>(arc128?fitArc:refineRim)(state.sides[i].laps,
      state.center.slice(2*i,2*i+2),radii,boundaries[i]>0,SIDES[i]));
    if(!validShape(next,true))throw Error('8-Direction Rim Calibration correction is out of range. Please retest.');
  }
  return next;
}

export function circleShape({sides,ready,center},shape,compact=false) {
  if (!ready || !center) throw new Error('Please finish rotating both sticks, then release to center.');
  const rim=sides.map(({points},i)=>{
    const sweep=rimSamples(points,center.slice(2*i,2*i+2),compact);
    const radii=rimEstimate(SIDES[i],sweep,compact);
    // The four cardinal nodes in the firmware are axis components.
    sweep.primary.forEach((values,k)=>{radii[2*k]=sweepEndpoint(values);});
    return radii;
  });
  // A single release gives no estimate of four-way return dispersion.
  const next={flags:compact?5:shape.flags|5,center,soft:compact?[0,0]:[...shape.soft],rim};
  if (!validShape(next,compact)) throw new Error('Outer rim travel is out of range. Trace slowly along the edge and retry.');
  return next;
}

export async function captureCircles(device,profile,tune,signal,update,boundaries=[]) {
  const {labVersion,revision}=profile;
  const rate=tune.config.rate;
  const compact=nativeShape(device);
  const legacy=device.legend && !compact && device.snapshot.extension;
  const groups=[];
  const base=wideCenter(device) && (profile.shape.flags&1) && profile.shape.center.some(v=>Math.abs(v)>1638)
    ? profile.shape.center : [0,0,0,0];
  let state;
  for (let i=0;i<MAX_GROUPS;i++) {
    // Once both rims are complete, a shorter record suffices for release.
    const ms=state?.ready ? 4 : SWEEP_MS;
    const capture=await capture07(device,{
      rate,stride:ms*batchesPerMs(rate),revision,tuneRevision:tune.revision,labVersion,signal,
      onFrames:frames=>update(circleProgress([...groups,frames],ms,state?.origin??base,compact,base))
    });
    if (capture.drops) throw new Error('Data dropped during capture. Please recalibrate.');
    if (checkCapture(capture)!==ms || capture.trigger) throw new Error('Unexpected calibration recording. Please retry.');
    groups.push(capture.frames);
    state=circleProgress(groups,ms,state?.origin??base,compact,base);
    if (legacy && !state.ready && circleProgress(groups,ms,state.origin,true).ready)
      throw Error('Short rim travel detected, which current firmware cannot save. Please use Galaxy Firmware 0.28. Inner/Outer Deadzones were not changed.');
    if (!state.ready || !state.center) continue;
    const next=compact?legendCircle(state,profile.shape,device.snapshot.extension.cal72?boundaries:null,device.snapshot.extension.arc128):circleShape(state,profile.shape);
    const current=await readShape(device,signal);
    const settings=decodeSettings(await transfer(()=>device.receiveFeatureReport(6),signal));
    if (current.labVersion!==labVersion || current.revision!==revision || !sameShape(current.shape,profile.shape) ||
        tuningVersion(settings)!==tuningVersion(tune) || settings.mode!==tune.mode ||
        settings.status!==tune.status || !calibrationReady(device,settings) ||
        settings.revision!==tune.revision || !sameSettings(settings.config,tune.config))
      throw new Error('Controller settings have changed. Please recalibrate.');
    return next;
  }
  if (state.ready) throw new Error('Sticks have not settled yet. Please retry and release completely after rotating.');
  const missing=SIDES.filter((_,i)=>state.sides[i].progress<100);
  throw new Error('Outer rim incomplete for '+missing.join(', ')+'. Trace slowly along the outer rim and retry.');
}
