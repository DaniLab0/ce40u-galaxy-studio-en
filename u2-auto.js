// Automated comparisons for Lab 0.9 through 0.16. Only F6 RAM tuning and F8 recordings.
import {batchesPerMs,USB_RATES,tuningVersion,decodeSettings,encodeSettings,sameSettings} from './u2-codec.js?v=47';
import {readShape,sameShape,capture07,transfer,freshRate} from './u2-lab07.js?v=47';
import {checkCapture,FULL,median,stationary} from './u2-analysis.js?v=47';
import {assertWritable} from './safety.js';

const modes=['Off','Light','Adaptive','Strong'];
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const check=signal=>{if(signal?.aborted) throw new DOMException('Test stopped','AbortError');};
const need=(ok,detail)=>{if(!ok) throw new Error(detail);};
const percentage=v=>+(v*100).toFixed(2);
const span=(a,predicate,length)=> {
  let n=0;
  return a.findIndex((x,i)=>(n=predicate(x,i)?n+1:0)>=length);
};
export function plan(kind,side,tune,reps=1) {
  need(['snap','reverse','step','usb','micro','dual','still'].includes(kind) && ['left','right'].includes(side) &&
    [1,3].includes(reps) && tune.config.usbHz,'Unsupported test parameters');
  if(kind==='still') {
    need(tuningVersion(tune)>=13,'This test requires version 0.13 or newer');
    const config={...tune.config,rate:Math.max(64,tune.config.rate),left:'F',right:'F',leftWindow:32,rightWindow:32,
      leftThreshold:32,rightThreshold:32,leftStep:1,rightStep:1,leftSnap:0,rightSnap:0};
    return Array.from({length:reps},(_,i)=>({kind,side:'both',round:i+1,value:'F32',
      config,stride:1,trigger:0,label:'Dual Stick F32'}));
  }
  if(kind==='micro' || kind==='dual') {
    need(tuningVersion(tune)>=12,'This test requires version 0.12 or newer');
    const dual=kind==='dual';
    if(dual) need(tune.highSpeed,'Dual-stick 8000 Hz test requires a High-Speed USB connection');
    const values=dual?['8000']:['D8','E8','F8','F32'];
    const tasks=[];
    for(let round=1;round<=reps;round++) for(const value of values) {
      const config={...tune.config,rate:Math.max(64,tune.config.rate)};
      if(dual) {
        Object.assign(config,{usbHz:8000,left:'D',right:'D',leftWindow:8,rightWindow:8,
          leftThreshold:32,rightThreshold:32,leftStep:1,rightStep:1,leftSnap:0,rightSnap:0});
      } else {
        config[side]=value[0];
        config[side+'Window']=Number(value.slice(1));
        config[side+'Threshold']=32;
        config[side+'Step']=1;
        config[side+'Snap']=0;
      }
      tasks.push({kind,side:dual?'both':side,round,value,config,stride:dual?128:1,
        trigger:dual?0:3277,label:dual?'Dual Stick 8000 Hz':value});
    }
    return tasks;
  }
  const usb=kind==='usb',step=kind==='step';
  const values=usb?(tune.highSpeed?USB_RATES:[1000]):step?[1,8,32,128]:[0,1,2,3];
  const out=[];
  for(let round=1;round<=reps;round++) for(const value of values){
    const patch=usb?{usbHz:value}:{[side+'Snap']:step?0:value,[side+'Step']:step?value:1};
    const config={...tune.config,...patch};
    const stride=batchesPerMs(config.rate)*(usb?4:2);
    out.push({kind,side:usb?'both':side,round,value,config,stride,trigger:usb?0:step?2621:13107,
      label:usb?value+' Hz':step?'Step '+value:modes[value]});
  }
  return out;
}

// Keep the input-selected axis and sign for the entire trace, including after
// release. An opposite overshoot must never become the new test direction.
function throwAxis(frames,side,threshold,ms) {
  const base=side==='left'?0:2;
  const extent=f=>Math.max(Math.abs(f.before[base]),Math.abs(f.before[base+1]))/FULL;
  const anchor=span(frames,f=>extent(f)>=threshold,Math.ceil(6/ms));
  need(anchor>=0,'Selected stick did not travel far enough');
  const p=frames[anchor].before;
  const axis=base+Number(Math.abs(p[base+1])>Math.abs(p[base]));
  const sign=Math.sign(p[axis]);
  const direction=axis%2 ? (sign>0?'Up':'Down') : (sign>0?'Right':'Left');
  const trace=key=>frames.map(f=>-sign*f[key][axis]/FULL);
  return {direction,axis,anchor,input:trace('before'),output:trace('after')};
}

function microStats(c,side) {
  need(c.rate>=64 && c.stride===1,'Requires 64 or 128 kHz per-batch capture');
  const axis=side==='left'?1:3;
  const sign=Math.sign(c.frames[0].before[axis]);
  const positions=c.frames.map(f=>sign*f.before[axis]);
  need(positions[0]>=3277 && positions[0]<0.3*FULL,'Release both sticks, then slowly push along the selected stick Y axis');
  need(c.frames.every(f=>Math.abs(f.before[axis^1])<0.1*FULL),'Push straight along the Y axis');
  const start=median(positions.slice(0,16)), end=median(positions.slice(-16));
  need(end-start>=0.005*FULL,'Travel too small — keep pushing slowly outward');
  need(Math.max(...positions)-positions[0]<=0.2*FULL,'Pushed too fast — please move slower');
  let high=0;
  for(const x of positions) {
    high=Math.max(high,x);
    need(high-x<=0.015*FULL,'Stick pulled back midway — keep pushing smoothly outward');
  }
  function changes(key) {
    return c.frames.slice(1).map((f,i)=>sign*(f[key][axis]-c.frames[i][key][axis]));
  }
  const input=changes('before'),output=changes('after');
  const nonzero=values=>values.map(Math.abs).filter(Boolean);
  const raw=nonzero(input),steps=nonzero(output);
  need(raw.length>=8 && steps.length>=8,'Not enough data points — keep pushing slowly');
  const net=c.frames.slice(8).map((f,i)=>sign*(f.after[axis]-c.frames[i].after[axis]));
  return {micro_backward:output.filter(x=>x<0).length,micro_forward_ms_pct:percentage(net.filter(x=>x>0).length/net.length),
    micro_median_ms:median(net),direction:sign>0?'Up':'Down',from_pct:percentage(start/FULL),to_pct:percentage(end/FULL),
    micro_travel_pct:percentage((end-start)/FULL),micro_input_min:Math.min(...raw),
    micro_input_ones:raw.filter(x=>x===1).length,micro_output_min:Math.min(...steps),
    micro_forward_ones:output.filter(x=>x===1).length,micro_backward_ones:output.filter(x=>x===-1).length,
    micro_median:median(steps),micro_changes:steps.length};
}

function stillStats(c) {
  need(c.rate>=64 && c.stride===1,'Requires 64 or 128 kHz per-batch capture');
  const stats={};
  for(const [side,axis] of [['left',0],['right',2]]) {
    for(const key of ['before','after']) {
      const points=c.frames.map(f=>f[key].slice(axis,axis+2));
      if(key==='before') stationary(side==='left'?'Left Stick':'Right Stick',points);
      const x=median(points.map(p=>p[0])),y=median(points.map(p=>p[1]));
      const distances=points.map(p=>Math.hypot(p[0]-x,p[1]-y)).sort((a,b)=>a-b);
      const p95=distances[Math.ceil(.95*distances.length)-1];
      stats[side+'_'+key+'_p95_pct']=+(100*p95/FULL).toFixed(5);
    }
  }
  return stats;
}

export function analyzeTrial(task,c) {
  const {kind,side}=task;
  const ms=checkCapture(c);
  need(Number.isFinite(c.usbHz) && c.usbCycles>0 && c.usbRepeated<=c.usbCompleted,'USB counters missing');
  const result={usb_hz:c.usbHz,repeat_pct:c.usbCompleted?+(100*c.usbRepeated/c.usbCompleted).toFixed(2):null,
    fresh_hz:+freshRate(c).toFixed(2),peak_us:+c.peak.toFixed(2)};
  if(kind==='usb') return result;
  if(kind==='still') return {...result,...stillStats(c)};
  if(kind==='micro') return {...result,...microStats(c,side)};
  if(kind==='dual') {
    need(c.stride===128 && c.rate>=64 && c.timing?.valid && c.usbCompleted,'Missing 8000 Hz timing data');
    const outer=c.frames.filter(f=>[0,2].every(i=>Math.hypot(f.before[i],f.before[i+1])>=0.9*FULL)).length;
    const t=c.timing;
    return {...result,dual_outer_pct:percentage(outer/512),dual_waited:t.waited,dual_recovered:t.recovered,
      dual_jumps:t.jumps,dual_age_us:t.meanAge,note:outer<256?'Keep both sticks held on the outer rim a bit longer':''};
  }
  need(ms===2,'Sampling interval does not match the selected test');
  const {direction,axis,anchor,input,output}=throwAxis(c.frames,side,kind==='step'?0.10:0.45,ms);
  result.direction=direction;
  if(kind==='step'){
    // Prefer the original 10-30% range. Also accept slower, shorter strokes
    // and a push already underway when recording began. Report actual range.
    const start=input.findIndex(y=>y<=-0.1);
    const target=Math.min(0.95,-input[start]+0.2);
    let end=start;
    for(let i=start+1;i<input.length;i++){
      if(input[i]<input[end]) end=i;
      if(-input[end]>=target || input[i]-input[end]>0.06)break;
    }
    const extent=input[start]-input[end];
    need(extent>=0.05,'Push further outward from center');
    need((end-start)*ms>=24,'Too fast — please push slightly slower');
    const inputChanges=input.slice(start+1,end+1).filter((x,i)=>x!==input[i+start]).length;
    const deltas=c.frames.slice(start+1,end+1)
      .map((f,i)=>Math.abs(f.after[axis]-c.frames[start+i].after[axis])).filter(Boolean);
    need(inputChanges>=4,'Push continuously outward instead of jumping straight to the rim');
    return {...result,from_pct:percentage(-input[start]),to_pct:percentage(-input[end]),
      note:extent<0.18 || -input[start]>0.16?'Measurement range shifted':'',
      duration_ms:(end-start)*ms,input_changes:inputChanges,output_changes:deltas.length,
      step_min_q15:deltas.length?Math.min(...deltas):null,
      step_median_q15:deltas.length?median(deltas):null,
      output_change_pct:+(100*deltas.length/(end-start)).toFixed(2)};
  }
  const start=input.findIndex((y,i)=>i>anchor && y>=-0.15);
  need(start>=0,'Release was not captured — push outward, then release or reverse directly');
  const edge=input.slice(0,start);
  const low=Math.min(...edge);
  const peakAt=edge.indexOf(low);
  let lastEdge=start-1;
  while(lastEdge>peakAt && input[lastEdge]>-0.7) --lastEdge;
  // These are comparability notes, not claims that the firmware triggered.
  const notes=[];
  if(low> -0.7)notes.push('Travel below 70%');
  if(Math.abs(c.frames[peakAt].before[axis^1])>0.4*FULL)notes.push('Diagonal push');
  if((start-lastEdge)*ms>24)notes.push('Slow return');
  if(kind==='reverse'){
    const beyond=(a,level)=>a.findIndex((y,i)=>i>=start && y>=level);
    const reached=beyond(input,0.45);
    need(reached>=0 && span(input.slice(reached),y=>y>=0.4,Math.ceil(20/ms))>=0,
      'No clear reversal captured — push to the opposite side and pause briefly');
    const crossing=beyond(input,0);
    const other=i=>Math.abs(c.frames[i].before[axis^1])/FULL;
    const crossAxis=other(crossing);
    const bypass=c.frames.slice(lastEdge,crossing+1).some((_,i)=>other(lastEdge+i)>0.4);
    if(bypass) notes.push('Bypassed center (cross-axis > 40%)');
    // Bound all comparisons to the first throw, before a subsequent release.
    const released=input.findIndex((x,i)=>i>reached && x<0.15);
    const stop=released<0?input.length:released;
    const first=(a,level)=>a.findIndex((x,i)=>i>=start && i<stop && x>=level);
    for(const pct of [20,30,50,70]){
      const a=first(input,pct/100),b=first(output,pct/100);
      result['reverse_'+pct+'_delay_ms']=a<0||b<0?null:(b-a)*ms;
    }
    result.reverse_delay_ms=result.reverse_70_delay_ms;
    if(result.reverse_delay_ms===null)notes.push('Did not reach 70% on the return push (skipped)');
    const loss=level=>{
      const at=first(input,level);
      const end=at<0?stop:at+1;
      return percentage(Math.max(0,...input.slice(crossing,end).map((x,i)=>x-output[crossing+i])));
    };
    return {...result,note:notes.join('; '),reverse_cross_axis_pct:percentage(crossAxis),
      reverse_bypass:Number(bypass),reverse_early_loss_pct:loss(0.3),reverse_loss_pct:loss(0.7)};
  }
  const stop=start+Math.ceil(80/ms);
  need(stop<=input.length,'Released too late — release slightly earlier');
  need(span(input.slice(start),y=>y>0.65,Math.ceil(40/ms))<0,'Sustained reverse push detected — let the stick release naturally');
  const settled=span(input.slice(start),y=>Math.abs(y)<0.12,Math.ceil(12/ms));
  need(settled>=0,'Did not capture return to center — release and let the stick settle');
  const stable=Math.ceil(20/ms);
  const settle=span(output.slice(start),y=>Math.abs(y)<0.05,stable);
  if(settle<0)notes.push('Did not settle within ±5%');
  const peak=a=>percentage(Math.max(0,...a.slice(start,stop)));
  return {...result,note:notes.join('; '),input_peak_pct:peak(input),output_peak_pct:peak(output),
    settle_ms:settle<0?null:(settle-stable+1)*ms};
}

const getTune=async (d,signal)=>decodeSettings(await transfer(()=>d.receiveFeatureReport(6),signal),!!d.legend);
const matches=(a,b)=>tuningVersion(a)===tuningVersion(b) && a.mode===b.mode && a.revision===b.revision && sameSettings(a.config,b.config);
export async function writeTune(d,base,config,pending,fastSampling=base.config.rate===128,signal){
  assertWritable();
  const random=crypto.getRandomValues(new Uint32Array(1))[0]||1;
  const token=random===base.token?((random+1)>>>0)||1:random;
  Object.assign(pending,{token,config,revision:(base.revision+1)>>>0});
  await transfer(()=>d.sendFeatureReport(6,encodeSettings(config,token,base.revision,tuningVersion(base),fastSampling,!!base.supportsAxisFlip,base.supportsLowLatency,base.supportsShift)),signal);
  for(let i=0;i<35;i++){
    const v=await getTune(d,signal);
    if(v.token===token){
      need(tuningVersion(v)===tuningVersion(base) && v.mode===base.mode && v.result===1 && v.revision===pending.revision &&
        sameSettings(v.config,config),'Device did not confirm this tuning update');
      return v;
    }
    need(matches(v,base),'Device configuration was changed by another operation');
    await wait(25);
  }
  throw new Error('Tuning readback timed out');
}

// Never cancel an F6 transaction between SET and its acknowledgement.
// Only undo a revision we still own. Preserve a newer external edit.
export async function runTrials(d,{tune,profile,tasks,signal,onEvent=()=>{},pause=wait}){
  let current=await getTune(d), pending={},modified=false,restored=false;
  need(matches(tune,current) && current.status===7 && profile.labVersion===(current.labVersion??tuningVersion(current)),'Device or settings changed — refresh and retry');
  const original=current;
  async function verify(){
    const v=await getTune(d),p=await readShape(d);
    need(matches(v,current) && v.status===7 && p.labVersion===profile.labVersion &&
      p.revision===profile.revision && sameShape(profile.shape,p.shape,!!d.legend),'Input, calibration, or settings changed — test aborted');
  }
  try {
    for(const [index,task] of tasks.entries()){
      check(signal);
      onEvent({phase:'prepare',index,task});
      await verify();
      check(signal);
      if(!sameSettings(current.config,task.config)){
        modified=true;
        current=await writeTune(d,current,task.config,pending);
        pending={};
      }
      check(signal);
      await pause(task.kind==='usb'?350:750);
      check(signal);
      let capture,stats,problem;
      const attempt=task.attempt||1;
      try{
        capture=await capture07(d,{labVersion:profile.labVersion,rate:current.config.rate,revision:profile.revision,tuneRevision:current.revision,
          stride:task.stride,trigger:task.trigger,signal,
          onProgress:(phase,n)=>onEvent({phase,n,task,index,attempt})});
      }catch(e){
        if(e.code!=='TRIGGER_TIMEOUT')throw e;
        problem='Not triggered';
      }
      if(capture){
        try {
          stats=analyzeTrial(task,capture);
          if(task.kind==='still' && profile.shape.flags) stats.note='Output includes calibration correction';
        } catch(e){problem=e.message;}
      }
      onEvent({phase:'result',index,task,attempt,record:{task,attempt,capture,stats,problem,tune:current,profile}});
      if(problem)onEvent({phase:'miss',index,task,problem});
    }
    check(signal);
  } finally {
    onEvent({phase:'restore'});
    try {
      if(modified){
        need(d.opened!==false,'Connection lost');
        let v=await getTune(d);
        if(pending.token && matches(v,current) && v.token!==pending.token){
          await pause(150);
          v=await getTune(d);
        }
        if(pending.token && v.token===pending.token && v.revision===pending.revision &&
           tuningVersion(v)===tuningVersion(current) && v.mode===current.mode && sameSettings(v.config,pending.config)) current=v;
        need(matches(v,current),'External modification detected — keeping newer configuration');
        need(!pending.token || v.token===pending.token,'Pending write was not confirmed');
        if(!sameSettings(original.config,v.config)) await writeTune(d,v,original.config,{});
      }
      const last=await getTune(d);
      need(tuningVersion(last)===tuningVersion(original) && last.mode===original.mode && sameSettings(last.config,original.config),'Restore readback mismatch');
      restored=true;
    }finally{
      onEvent({phase:'restored',restored});
    }
  }
}

const fields={
  still:[['left_before_p95_pct','Left Pre-Filter','%'],['left_after_p95_pct','Left Post-Filter','%'],
    ['right_before_p95_pct','Right Pre-Filter','%'],['right_after_p95_pct','Right Post-Filter','%']],
  micro:[['micro_travel_pct','Travel Delta',' pts'],['micro_input_min','Pre-Filter Min',' cts'],['micro_input_ones','Pre-Filter 1-ct',' hits'],
    ['micro_output_min','Output Min',' cts'],['micro_forward_ones','Forward 1-ct',' hits'],['micro_backward_ones','Reverse 1-ct',' hits'],
    ['micro_median','Median Step',' cts'],['micro_changes','Changes',' hits'],['micro_backward','All Reverse',' hits'],
    ['micro_forward_ms_pct','1 ms Forward','%'],['micro_median_ms','1 ms Net Median',' cts']],
  dual:[['usb_hz','USB Rate',' Hz'],['fresh_hz','Fresh Rate',' Hz'],['repeat_pct','Duplicates','%'],
    ['dual_waited','Waited',' hits'],['dual_recovered','New Batch',' hits'],['dual_jumps','Skipped',' hits'],
    ['dual_age_us','Sample-to-Queue',' µs'],['dual_outer_pct','Both on Rim','%']],
  snap:[['input_peak_pct','Pre-Filter Peak','%'],['output_peak_pct','Post-Filter Peak','%'],['settle_ms','Settle Time',' ms']],
  reverse:[...[20,30,50,70].map(p=>['reverse_'+p+'_delay_ms',p+'% Delay',' ms']),
    ['reverse_early_loss_pct','Early 30% Loss',' pts'],['reverse_loss_pct','Max Loss',' pts'],
    ['reverse_cross_axis_pct','Cross-Axis at Zero','%']],
  step:[['duration_ms','Slow-Push Time',' ms'],['input_changes','Input Changes',' hits'],['output_changes','Output Changes',' hits'],['output_change_pct','Changed Frames','%'],
    ['step_min_q15','Min Step',' cts'],['step_median_q15','Median Step',' cts']],
  usb:[['usb_hz','USB Rate',' Hz'],['fresh_hz','Fresh Rate',' Hz'],['repeat_pct','Duplicates','%'],['peak_us','Batch Peak',' µs']]
};
const guide={
  still:'Place the controller flat and release both sticks. Click start and keep it still while both sticks are recorded.',
  micro:'Push slowly straight up or down along the Y axis while leaving the other stick centered. Keep pushing past 10% until reading starts. Match direction and speed across levels.',
  dual:'Immediately after clicking start, continuously trace the outer rim with both sticks until reading starts (~8 seconds).',
  snap:'Push to the rim in any direction and release immediately without pausing. Try to use the same direction for each level.',
  reverse:'Push to one rim, sweep straight through center to the opposite rim, pause briefly, then release.',
  step:'Slowly push from center halfway outward in any direction, keeping speed similar across levels.',
  usb:'Automatically captures ~2 seconds per level. Keep connected; continuous circles are optional.'
};
const explain={
  still:'Lower resting jitter indicates a steadier stick.',
  micro:'Compares slow-push feel across four levels. Tiny jitter can still cause 1-count steps.',
  dual:'Shows how many fresh updates per second occur while both sticks rotate together.',
  snap:'Lower rebound means less opposite-direction snapback after release; shorter settle time is better.',
  reverse:'Smaller delay means faster reversal response. Push straight through center.',
  step:'Compares step size per movement during a slow push. Smaller values allow finer micro-adjustments.',
  usb:'Subtracts duplicate reports to show the actual fresh update rate per second.'
};
export function combinedCsv(records,burstCsv){
  const cols=[...new Set(records.flatMap(r=>fields[r.task.kind].map(([k])=>k)))].filter(k=>!['peak_us','usb_hz'].includes(k));
  if(records.some(r=>r.task.kind==='reverse')) cols.push('reverse_delay_ms','reverse_bypass');
  const lines=[];
  const includeUsbTrace=records.some(r=>r.profile.labVersion>=12);
  const includeTiming=records.some(r=>r.profile.labVersion>=10);
  records.forEach(({task,attempt,stats,problem,runAt,...entry},i)=>{
    const [head,...rows]=burstCsv({...entry,kind:task.kind,includeTiming,includeUsbTrace}).trimEnd().split('\r\n');
    if(!i) lines.push(['trial','round','side','setting','attempt','valid','reason','run_ms','direction','note','from_pct','to_pct',...cols,head].join(','));
    const prefix=[i+1,task.round,task.side,task.value,attempt,stats?1:0,
      '"'+(problem||'').replaceAll('"','""')+'"',runAt,stats?.direction,stats?.note,stats?.from_pct,stats?.to_pct,...cols.map(k=>stats?.[k])].join(',');
    for (const row of rows) lines.push(prefix+','+row);
  });
  return '\ufeff'+lines.join('\r\n')+'\r\n';
}
export function mountAuto(root,exclusive,burstCsv){
  root.innerHTML=`
    <div class="tune-row"><h3>Automated Comparison Tests</h3><span id="autoCount"></span></div>
    <div class="lab-opts">
      <label>Test Item<select id="autoKind"><option value="snap">Anti-Snapback · Natural Release</option><option value="reverse">Anti-Snapback · Active Reversal</option><option value="step">Step (Output Hysteresis) · Slow Push</option><option value="usb">USB Polling Rate · Auto Speed Test</option>
      <option value="dual" hidden>Dual Stick · 8000 Hz Sweep</option><option value="micro" hidden>Micro-Motion · Slow Y-Axis Push</option>
      <option value="still" hidden>Dual Stick · Resting Noise</option></select></label>
      <label>Stick<select id="autoSide"><option value="left">Left Stick</option><option value="right">Right Stick</option></select></label>
      <label>Runs per Level<select id="autoReps"><option value="1">1 run</option><option value="3">3 runs · Median</option></select></label>
    </div>
    <div class="autoPanel">
      <div class="tune-row"><strong id="autoStage" role="status"></strong>
      <div class="tune-actions">
      <button class="button button-outline" id="autoRetry" hidden>Retry Missing Only</button>
      <button class="button button-accent" id="autoStart">Start Auto Test</button></div>
      <button class="button button-outline" id="autoStop" hidden>Stop &amp; Restore</button></div>
      <p id="autoGuide"></p>
      <progress id="autoProgress" value="0" max="1"></progress>
    </div>
    <p id="autoHint"></p>
    <div class="tune-row autoHead"><h3>Results by Level</h3>
      <button class="button button-outline" id="autoSave" disabled>Export All CSV</button>
    </div>
    <div class="autoScroll"><table id="autoTable"></table></div>
    <p id="autoExplain"></p><p id="autoStatus" role="status"></p>`;
  const el=k=>root.querySelector('#auto'+k);
  let opts,job,records=[],tasks=[],lastKind,runAt;
  const archive=[];
  let baseline;
  const preview=()=>plan(el('Kind').value,el('Side').value,opts.tune,+el('Reps').value);
  const matched=(record,task)=>task.round===record.task.round && task.value===record.task.value;
  const complete=task=>records.some(r=>matched(r,task)&&r.stats);
  const missing=()=>tasks.filter(t=>!complete(t));
  function canResume(){
    return tasks.length && baseline && opts && opts.tune.mode===baseline.tune.mode &&
      sameSettings(opts.tune.config,baseline.tune.config) &&
      opts.profile.labVersion===baseline.profile.labVersion && opts.profile.revision===baseline.profile.revision && sameShape(opts.profile.shape,baseline.profile.shape,!!opts.compact);
  }
  function table(){
    const kind=lastKind||el('Kind').value;
    const cols=fields[kind];
    el('Table').innerHTML='<thead><tr><th>Setting</th><th>Valid</th>'+
      cols.map(([,name])=>'<th>'+name+'</th>').join('')+'<th>Notes</th></tr></thead>';
    const body=el('Table').createTBody();
    const list=tasks.length?tasks:preview();
    for(const value of new Set(list.map(t=>t.value))){
      const group=list.filter(t=>t.value===value);
      const good=records.filter(r=>r.task.value===value && r.stats);
      const tr=body.insertRow();
      const values=cols.map(([k,,unit])=>{
        const arr=good.map(r=>r.stats[k]).filter(Number.isFinite);
        return arr.length?+median(arr).toFixed(kind==='still'?4:2)+unit:'—';
      });
      const notes=new Set();
      for(const t of group){
        const r=records.filter(r=>matched(r,t)).at(-1);
        if(!r)continue;
        if(r.problem) notes.add('Retry · '+r.problem);
        else if(r.stats.note) notes.add(r.stats.note);
      }
      const dirs=[...new Set(good.map(r=>r.stats.direction).filter(Boolean))];
      if(dirs.length>1)notes.add('Mixed directions');
      const status=[dirs.join(' / '),...notes].filter(Boolean).join(' · ');
      for(const text of [group[0].label,good.length+' / '+group.length,...values,status||(good.length?'Recorded':'—')])
        tr.insertCell().textContent=text;
      if(notes.size)tr.lastElementChild.style.color='var(--amber)';
    }
    const dirs=new Set(records.map(r=>r.stats?.direction).filter(Boolean));
    el('Explain').textContent=(dirs.size>1?'Multiple directions were used in this run; cross-level comparisons are approximate. ':'')+explain[kind]+(['usb','dual','micro','still'].includes(kind)?'':' Light or diagonal pushes may not trigger Anti-Snapback. Keep direction and calibration consistent when comparing.');
    el('Save').disabled=!archive.length || !!job;
    el('Save').textContent=archive.length?'Export All CSV · '+archive.length+' groups':'Export All CSV';
  }
  function sync(v){
    opts=v;
    const selector=el('Kind');
    for(const option of selector.options) {
      if(!['micro','dual','still'].includes(option.value)) continue;
      option.hidden=v.profile.labVersion<(option.value==='still'?13:12) || (option.value==='dual' && !v.tune.highSpeed);
      option.disabled=option.hidden;
    }
    if(selector.selectedOptions[0]?.disabled && !job) selector.value='snap';
    const both=['usb','dual','still'].includes(selector.value);
    for(const sel of root.querySelectorAll('select')) sel.disabled=v.lock||!!job;
    if(both)el('Side').disabled=true;
    el('Start').hidden=!!job;
    el('Start').disabled=v.lock||!!v.reason||!!job;
    el('Stop').hidden=!job;
    const gaps=missing().length;
    el('Retry').hidden=!!job||!gaps||!canResume();
    el('Retry').disabled=el('Start').disabled;
    el('Retry').className='button button-accent';
    el('Start').className=el('Retry').hidden?'button button-accent':'button button-outline';
    el('Retry').textContent='Retry Missing Only · '+gaps;
    if(job)return;
    const list=preview();
    el('Count').textContent=list.length+' captures · 512 frames each';
    el('Guide').textContent=(both?'':(el('Side').value==='left'?'Left Stick':'Right Stick')+' · ')+guide[el('Kind').value];
    el('Hint').textContent=v.reason||(gaps&&!canResume()?'Settings changed — please restart comparison.':'')||
      'Keep connected during the test. Original settings are restored automatically when done.'+
      (selector.value==='usb' && !v.tune.highSpeed?' Full-Speed connection tests 1000 Hz only.':'');
    el('Start').textContent=lastKind?'Retest All':'Start Auto Test';
    if(!lastKind){
      el('Stage').textContent=selector.value==='still'?'Ready for resting capture':selector.value==='dual'?'Ready for dual-stick sweep':both?'Auto-switching USB Polling Rate':'Move when prompted — missed runs can be retried at the end';
      table();
    }
  }
  function reset(){
    records=[];tasks=[];lastKind=null;baseline=null;
    el('Status').textContent='';
    el('Progress').value=0;
    sync(opts);
  }
  for(const sel of root.querySelectorAll('select')) sel.onchange=reset;
  el('Stop').onclick=()=>{
    if(job){job.abort();el('Stop').disabled=true;el('Stage').textContent='Stopping and verifying settings…';}
  };
  el('Save').onclick=()=>{
    if(!archive.length || job)return;
    const url=URL.createObjectURL(new Blob([combinedCsv(archive,burstCsv)],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');
    a.download='CE40U-U2-auto-'+archive.length+'groups-'+archive.at(-1).runAt+'.csv';
    a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  async function start(resume){
    if(job||opts.lock||opts.reason||(resume&&!canResume()))return;
    const {tune,profile}=opts;
    if(!resume){
      records=[];tasks=preview();lastKind=tasks[0].kind;runAt=Date.now();
      baseline={tune,profile};
    }
    const queue=missing().map(t=>({...t,attempt:1+records.filter(r=>matched(r,t)).length}));
    if(!queue.length)return;
    const control=job=new AbortController();
    let restored=null,failed='';
    el('Stop').disabled=false;
    el('Progress').max=queue.length;el('Progress').value=0;
    el('Status').textContent='Incomplete runs automatically advance to the next level while keeping valid results.';
    el('Status').classList.remove('tune-invalid');
    sync(opts);table();
    function onEvent(e){
      if(job!==control)return;
      if(e.phase==='restored'){restored=e.restored;return;}
      if(e.phase==='restore'){el('Stage').textContent='Restoring original settings…';el('Stop').disabled=true;return;}
      const prefix=(e.index+1)+' / '+queue.length+' · '+e.task.label+' · ';
      if(e.phase==='result'){
        records.push(e.record);
        if(e.record.capture)archive.push({...e.record,runAt});
        el('Progress').value=e.index+1;
        table();return;
      }
      if(e.phase==='miss'){
        el('Status').textContent=e.task.label+' · '+e.problem+'. Marked for retry.';return;
      }
      const labels={prepare:lastKind==='dual'?'Start rotating both sticks':'Release both sticks and get ready',waiting:'Go now · 10 s to trigger',
        recording:lastKind==='still'?'Hold still':lastKind==='dual'?'Keep circling · '+e.n+' / 512':lastKind==='usb'?'Measuring polling rate':lastKind==='snap'?'Release now and let the stick recenter naturally':
          lastKind==='reverse'?'Push to opposite side and pause briefly':'Keep pushing slowly',
        reading:'You can release · Reading '+e.n+' / 512'};
      el('Stage').textContent=prefix+labels[e.phase];
    }
    try{
      await exclusive(d=>runTrials(d,{tune,profile,tasks:queue,signal:control.signal,onEvent}),control,false,true);
    }catch(e){failed=e.name==='AbortError'?'Stopped':e.message;}
    finally{
      job=null;
      const gaps=missing().length;
      const title=failed||(gaps?'Round complete — '+gaps+' to retry':'Test complete');
      el('Stage').textContent=title+' · Valid '+(tasks.length-gaps)+' / '+tasks.length;
      el('Status').textContent=restored?'Original settings restored. '+(gaps?'Valid captures kept — retry missing runs only.':'Ready to export all results.'):
        'Restore status could not be verified. Please reconnect and check your settings.';
      el('Status').classList.toggle('tune-invalid',!restored);
      if(opts)sync(opts);
      table();
    }
  }
  el('Start').onclick=()=>start(false);
  el('Retry').onclick=()=>start(true);
  return {sync,disconnect(){baseline=null;}};
}
