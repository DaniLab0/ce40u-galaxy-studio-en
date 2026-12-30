// ZDU01 local. All four axes are measured in oriented, uncorrected Q15.
// A travel burst never uses the last applied offset or the post-curve samples.
import {FULL,SIDES,checkCapture,stable,median,round} from './u2-analysis.js?v=40';
import {capture07,validShape,transfer,wideCenter,CENTER_LIMIT} from './legend-shape.js?v=40';
import {batchesPerMs,decodeSettings,sameSettings} from './legend-codec.js?v=40';
import {calibrationReady} from './legend-extension.js?v=40';

const MIN=13108;
const axes=[0,1,2,3];
export const cardinal=['Right','Up','Left','Down'];
export const covered=e=>e.aligned>=2 && e.peak>=MIN;
const axisName=i=>SIDES[i>>1]+(i%2?' Y':' X');
const mid3=(a,b,c)=>a+b+c-Math.min(a,b,c)-Math.max(a,b,c);
const clamp=v=>Math.max(-CENTER_LIMIT,Math.min(CENTER_LIMIT,v));

function edgesFor(samples,center){
  const edges=Array.from({length:8},()=>({peak:0,aligned:0,end:null}));
  for(const point of samples){
    for(const axis of axes){
      const v=point[axis], delta=v-center[axis], distance=Math.abs(delta);
      const edge=edges[(axis>>1)*4+axis%2+(delta<0?2:0)];
      if(distance>edge.peak){edge.peak=distance;edge.end=v;}
      if(distance>=MIN && Math.abs(point[axis^1]-center[axis^1])<=distance*0.47)edge.aligned++;
    }
  }
  return edges;
}

export function factoryTravel(previous,frames) {
  // Filter isolated spikes without joining two bursts across a pause.
  const samples=previous?.samples?.slice()||[];
  for(let i=1;i+1<frames.length;i++){
    samples.push(axes.map(k=>mid3(frames[i-1].before[k],frames[i].before[k],frames[i+1].before[k])));
  }
  return pendingTravel(samples);
}

export function pendingTravel(samples) {
  // The midpoint is only an estimate for the progress indicators. Retain the
  // absolute coordinates so release can re-evaluate coverage and both spans.
  const estimate=axes.map(k=>{
    let lo=FULL,hi=-FULL;
    for(const v of samples){lo=Math.min(lo,v[k]);hi=Math.max(hi,v[k]);}
    return hi-lo>=2*MIN ? clamp(round((hi+lo)/2)) : 0;
  });
  return {samples,edges:edgesFor(samples,estimate),center:null};
}

export function factoryCenter(travel,frames,wide=false) {
  if(!travel?.samples?.length || travel.edges.length!==8 || !travel.edges.every(covered))
    throw Error('Please capture the full outer rim of both sticks first.');
  if(frames.length!==512)throw Error('Center recording is incomplete. Please capture again.');
  // Ignore the first 512 ms for settling. Check jitter, outliers and drift in
  // the last 512 ms, then use the four medians from that same time window.
  const tail=frames.slice(-256).map(f=>f.before);
  const center=axes.map(i=>round(median(tail.map(v=>v[i]))));
  for(const side of [0,1]){
    const i=side*2;
    if(!stable(tail.map(v=>v.slice(i,i+2)),center.slice(i,i+2)))
      throw Error(SIDES[side]+' is still moving or recentering unstably. Rim data was kept — release both sticks and recapture center.');
  }
  const limit=CENTER_LIMIT;
  const edges=edgesFor(travel.samples,center);
  const over=center.findIndex(v=>Math.abs(v)>limit);
  const missing=edges.findIndex(e=>!covered(e));
  let problem='';
  if(over>=0){
    const value=(center[over]*100/FULL).toFixed(2)+'%';
    problem=axisName(over)+' resting position is '+value+', exceeding the ±10% limit. Make sure the sticks are fully released and check stick installation.';
  }else if(missing>=0){
    problem=SIDES[missing>>2]+' travel toward '+cardinal[missing%4]+' is insufficient. Keep tracing the rim to fill it in, then release to zero.';
  }
  return {samples:travel.samples,center,edges,limit,problem};
}

export function factoryShape(data,flags,wide=false) {
  if(!data?.center || data.problem || data.edges.length!==8 || !data.edges.every(covered))
    throw Error(data?.problem||'Please capture the full outer rim first, then release to zero.');
  const rim=[0,4].map(start=>{
    const span=data.edges.slice(start,start+4).map(e=>Math.min(FULL,e.peak));
    return span.flatMap((a,i)=>{
      const b=span[(i+1)%4];
      return [a,Math.round(Math.SQRT2*a*b/Math.hypot(a,b))];
    });
  });
  const shape={center:[...data.center],soft:[0,0],flags:5|(flags&8),rim};
  if(!validShape(shape,true,wide))throw Error('Calibration parameters exceed the current firmware limits. Check the outer rim and resting center.');
  return shape;
}

export async function checkFactorySettings(device,tune,signal) {
  const now=decodeSettings(await transfer(()=>device.receiveFeatureReport(6),signal));
  if(!device.snapshot?.extension?.arc128 || !calibrationReady(device,now) ||
     now.labVersion!==16 || now.revision!==tune.revision || now.mode!==tune.mode ||
     now.status!==tune.status || !sameSettings(now.config,tune.config))
    throw Error('Controller settings have changed. Please capture again.');
}

export async function captureFactory(device,profile,tune,previous,kind,signal,onProgress,preview) {
  const travel=kind==='travel';
  if(!travel && (kind!=='center'||!previous?.edges.every(covered)))throw Error('Please capture the full outer rim first.');
  const rate=tune.config.rate, ms=travel?16:2;
  const record=await capture07(device,{
    rate,stride:ms*batchesPerMs(rate),revision:profile.revision,tuneRevision:tune.revision,
    labVersion:profile.labVersion,signal,onProgress,
    onFrames:travel?frames=>preview?.(factoryTravel(previous,frames)):undefined
  });
  if(checkCapture(record)!==ms || record.trigger)throw Error('Unexpected calibration recording. Please capture again.');
  await checkFactorySettings(device,tune,signal);
  return travel?factoryTravel(previous,record.frames):factoryCenter(previous,record.frames,wideCenter(device));
}
