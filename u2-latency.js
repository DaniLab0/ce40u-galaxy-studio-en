import {capture07, captureTimeline} from './u2-lab07.js?v=34';
import {LAB10_HZ} from './u2-codec.js?v=34';

const levels = ['Off', 'Light', 'Medium', 'Strong'];
const stages = [
  ['dispatch', 'Queued for Processing'],
  ['algorithm', 'Stick Processing'],
  ['prepare', 'Queued for USB'],
  ['usb', 'USB Transfer'],
  ['total', 'Total']
];

function stats(values) {
  if (!values.length) return null;
  const sorted = values.slice().sort((a,b) => a-b);
  return {
    mean: values.reduce((a,b) => a+b, 0) / values.length,
    p95: sorted[Math.ceil(values.length * .95)-1],
    max: sorted.at(-1),
    count: values.length
  };
}

// Match the same position and direction before and after the polar filter.
// Reject ambiguous recrossings. The timestamp is interpolated between batches.
function crossings(rows, field, axis) {
  const result = new Map();
  const step = 256;
  for (let i=1; i<rows.length; ++i) {
    const start = rows[i-1][field][axis], end = rows[i][field][axis];
    if (start === end) continue;
    const dir = Math.sign(end-start);
    let mark = (Math.floor(start*dir/step)+1)*step;
    for (; mark<=end*dir; mark+=step) {
      const key = dir+'_'+mark;
      const time = rows[i-1].time + rows[i].interval * (mark*dir-start)/(end-start);
      result.set(key, result.has(key) ? null : time);
    }
  }
  return result;
}

function filterLag(rows, side) {
  const differences = [];
  const first = 2*side;
  const moving = rows.filter(row => Math.hypot(row.before[first],row.before[first+1])>=1966);
  if (moving.length<8) return null;
  for (const axis of [first,first+1]) {
    const before = crossings(rows,'before',axis);
    const after = crossings(rows,'after',axis);
    for (const [key,t] of before) {
      const u = after.get(key);
      if (t==null || u==null || Math.abs(u-t)>2000) continue;
      const row = rows.find(r => r.time>=t);
      if (row && Math.hypot(row.before[first],row.before[first+1])>=1966)
        differences.push(u-t);
    }
  }
  if (differences.length<4) return null;
  differences.sort((a,b) => a-b);
  const mid = Math.floor(differences.length/2);
  const median = (differences[mid] + differences[Math.floor((differences.length-1)/2)])/2;
  return {median, count:differences.length};
}

export function analyzeLatency(capture, config) {
  const {frames, clockHz, usbCompleted, usbRepeated, drops} = capture;
  if (frames.length!==512 || clockHz!==LAB10_HZ || capture.stride!==1 || drops ||
      config.rate!==capture.rate || capture.processed!==512)
    throw new Error('Sampling was not continuous. Please retest.');
  const timeline = captureTimeline(frames);
  const mhz = clockHz/1e6;
  // Timer 9 runs at SYSCLK/5. The ADC divider follows the selected scan rate.
  // If the timer has already rolled over, the last trigger is ambiguous.
  const adcDiv = config.rate===128 ? 8 : 16;
  const minPhase = Math.floor(156*adcDiv/5);
  const maxPhase = Math.ceil(mhz*1000/(5*config.rate)) + (config.rate===64 ? 1 : 0);
  let previousCompletion = -1;
  const rows = frames.map((frame,i) => {
    const {cycles,started,finished,phase,queued,completed,before,after} = frame;
    const time = timeline[i]/mhz;
    const interval = i ? (timeline[i]-timeline[i-1])/mhz : null;
    const scan = phase>=minPhase && phase<maxPhase ? phase*5/mhz : null;
    const dispatch = ((started-cycles)>>>0)/mhz;
    const algorithm = ((finished-started)>>>0)/mhz;
    if (dispatch+algorithm>2000 || (queued==null)!==(completed==null))
      throw new Error('Abnormal processing time. Please retest.');
    const row = {time,interval,scan,dispatch,algorithm,before,after};
    if (queued==null) return row;
    const prepare = ((queued-finished)>>>0)/mhz;
    const usb = ((completed-queued)>>>0)/mhz;
    const total = ((completed-cycles)>>>0)/mhz;
    if (Math.abs(dispatch+algorithm+prepare+usb-total)>1e-6 ||
        time+total<previousCompletion || time+total>timeline.at(-1)/mhz+2000)
      throw new Error('Abnormal transfer time. Please retest.');
    previousCompletion=time+total;
    return {...row,prepare,usb,total};
  });
  const matched = rows.filter(row => row.total!=null);
  if (matched.length>usbCompleted-usbRepeated || !matched.length)
    throw new Error('No valid USB reports matched. Check controller connection and retest.');
  const summary = {};
  for (const [key] of stages) summary[key]=stats(matched.map(row=>row[key]));
  for (const key of ['scan','interval'])
    summary[key]=stats(rows.map(row=>row[key]).filter(v=>v!=null));
  const lag = ['left','right'].map((side,index) =>
    config[side+'Radial'] || config[side+'Turn'] ? filterLag(rows,index) : undefined);
  return {rows,summary,lag,config,capture};
}

export function latencyCsv({rows,config,capture,lag,firmware='0.19'}) {
  const names = ['lx','ly','rx','ry'];
  const labels = ['batch','dma_cycles','start_cycles','finish_cycles','queue_cycles','complete_cycles',
    'phase_ticks','elapsed_us','interval_us','scan_est_us',...stages.map(([k])=>k+'_us'),
    ...names.map(k=>k+'_polar_off'),...names.map(k=>k+'_polar_on'),
    'left_lag_est_us','right_lag_est_us','clock_hz','usb_reports','usb_repeated','usb_measured_hz',
    'firmware',...Object.keys(config)];
  const number = value => value==null ? '' : value.toFixed(3);
  const lines = rows.map((row,i) => {
    const f = capture.frames[i];
    return [i,f.cycles,f.started,f.finished,f.queued,f.completed,f.phase,
      number(row.time),number(row.interval),number(row.scan),...stages.map(([k])=>number(row[k])),
      ...f.before,...f.after,...lag.map(v=>number(v?.median)),capture.clockHz,
      capture.usbCompleted,capture.usbRepeated,capture.usbHz,firmware,...Object.values(config)].join(',');
  });
  return [labels.join(','),...lines,''].join('\r\n');
}

export function mountLatency(root,run) {
  root.innerHTML = `
    <div class="tune-row"><h3>Internal Controller Latency</h3><span data-current></span></div>
    <p>Start by slowly moving a stick or drawing small circles, keep moving, and click "Start Test". You may release once reading begins.</p>
    <div class="latency-actions tune-actions">
      <button class="button button-accent" data-start>Start Test</button>
      <button class="button button-outline" data-cancel hidden>Cancel</button>
      <button class="button button-outline" data-export hidden>Export CSV</button>
      <span role="status"></span>
    </div>
    <div data-results hidden>
      <div class="latency-head">
        <div>Sample Complete to USB Sent · Mean<strong data-mean></strong></div>
        <div>95% of reports finish within<strong data-p95></strong></div>
        <div>Slowest Report<strong data-max></strong></div>
      </div>
      <div class="latency-bar" aria-hidden="true"></div>
      <table><thead><tr><th>Stage (µs)</th><th>Mean</th><th>p95</th><th>Max</th></tr></thead>
        <tbody></tbody></table>
      <p data-count></p>
      <h3>Impact of Stability Filtering</h3>
      <div class="latency-sticks"></div>
      <p>Compares the same motion to estimate the time difference to reach the same position with stability enabled. Positive means slower; negative means faster.</p>
    </div>
    <p class="latency-foot">Timing stops when the controller finishes sending USB data. Your PC, game, and display add additional latency.</p>`;
  const el = selector=>root.querySelector(selector);
  const start = el('[data-start]'), cancel = el('[data-cancel]'), save = el('[data-export]');
  const status = el('[role="status"]'), results = el('[data-results]');
  let control, context, result;
  const ms = us=>(us/1000).toFixed(3)+' ms';

  function display({summary,lag,config,capture}) {
    const {total} = summary;
    for (const stat of ['mean','p95','max']) el('[data-'+stat+']').textContent=ms(total[stat]);
    el('.latency-bar').innerHTML=stages.slice(0,4).map(([key])=>
      '<i class="latency-'+key+'" style="flex-grow:'+summary[key].mean+'"></i>').join('');
    const table = [...stages,['scan','Last ADC Scan (est.)'],['interval','Batch Interval']];
    el('tbody').innerHTML = table.map(([key,title]) => {
      const cells = ['mean','p95','max'].map(stat =>
        '<td>'+(summary[key] ? summary[key][stat].toFixed(2) : '—')+'</td>').join('');
      return '<tr><th scope="row"><i class="latency-'+key+'"></i>'+title+'</th>'+cells+'</tr>';
    }).join('');
    el('[data-count]').textContent='512 batches sampled, matched '+total.count+' first reports. Measured '+
      capture.usbHz+' Hz, '+capture.usbRepeated+' duplicate reports. Total is measured from sample completion.';
    el('.latency-sticks').innerHTML=['left','right'].map((side,i) => {
      const info=lag[i];
      let text='Off';
      if (info===null) text='Try pushing further at a steady speed';
      if (info) {
        const rounded=+(info.median/1000).toFixed(3);
        text=(rounded>0?'+':'')+rounded.toFixed(3)+' ms';
      }
      return '<div>'+(i?'Right Stick':'Left Stick')+' · Radial '+levels[config[side+'Radial']]+
        ' / Angular '+levels[config[side+'Turn']]+'<strong>'+text+'</strong></div>';
    }).join('');
    results.hidden=false;
    save.hidden=false;
  }
  function sync(profile,tune,locked,dirty) {
    if (!tune.latency) return;
    if (context && (context.tune.revision!==tune.revision || context.profile.revision!==profile.revision))
      clear();
    context={profile,tune,locked,dirty};
    const cfg=tune.config;
    el('[data-current]').textContent=cfg.rate+' kHz · '+cfg.usbHz+' Hz';
    const reason=dirty?'Please finish applying settings or calibration first.':tune.status!==7?'Waiting for controller to be ready.':'';
    start.disabled=locked || !!control || !!reason;
    if (!control) status.textContent=reason;
  }
  function clear() {
    result=null;
    results.hidden=save.hidden=true;
    status.textContent='';
    status.classList.remove('tune-invalid');
  }
  start.onclick=async()=>{
    if (start.disabled || !context || control) return;
    const {profile,tune}=context;
    const job=control=new AbortController();
    clear();
    cancel.hidden=false;
    start.disabled=true;
    status.textContent='Capturing — keep moving the stick…';
    try {
      const capture=await run(device=>capture07(device,{
        rate:tune.config.rate,stride:1,revision:profile.revision,tuneRevision:tune.revision,
        labVersion:profile.labVersion,signal:job.signal,latency:true,
        onProgress(step,n) {
          if (control!==job || !['reading','timing'].includes(step)) return;
          const progress=step==='reading' ? n/2 : 256+n;
          status.textContent='Reading '+Math.floor(100*progress/(256+93))+'% — you can release now.';
        }
      }),job);
      if (control!==job || job.signal.aborted) return;
      result=analyzeLatency(capture,tune.config);
      result.firmware=tune.firmware;
      display(result);
      status.textContent='';
    } catch(error) {
      if (control!==job) return;
      status.textContent=job.signal.aborted?'Cancelled':error.message;
      status.classList.toggle('tune-invalid',!job.signal.aborted);
    } finally {
      if (control===job) {
        control=null;
        cancel.hidden=true;
        start.disabled=!context || context.locked || context.dirty || context.tune.status!==7;
      }
    }
  };
  cancel.onclick=()=>control?.abort();
  save.onclick=()=>{
    if (!result) return;
    const link=document.createElement('a');
    const url=URL.createObjectURL(new Blob([latencyCsv(result)],{type:'text/csv;charset=utf-8'}));
    link.href=url;
    link.download='CE40U-latency-'+Date.now()+'.csv';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return {sync,disconnect() {
    control?.abort();
    control=context=null;
    cancel.hidden=true;
    clear();
  }};
}
