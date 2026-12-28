import {LAB10_HZ, ratesBetween, sameSettings} from './u2-codec.js?v=17';

// Shift occupies the old F6 USB counter. F5 has its own timestamp, so pair
// completions with that clock even when the two reads are far apart.
function traceRate(before, after, clockHz) {
  if (!before || !after || before.mode!==after.mode || before.fault || after.fault) return null;
  if (![before.completed,after.completed,before.snapshotCycles,after.snapshotCycles].every(Number.isInteger)) return null;
  const elapsed=(after.snapshotCycles-before.snapshotCycles)>>>0;
  if (!elapsed || elapsed>clockHz*3) return null;
  const completed=(after.completed-before.completed)>>>0;
  const hz=Math.round(completed*clockHz/elapsed);
  return hz<=9000 ? hz : null;
}

export function mountLiveMetrics(el) {
  const fields=Array.from({length:6},(_,i)=>el('tuneM'+i));
  const peakLabel=fields[4].previousElementSibling;
  let previous, previousTrace, sampledPeak=0;

  return function showStats(v,trace) {
    if (!v) {
      previous=previousTrace=null;
      sampledPeak=0;
      peakLabel.textContent='Peak Time';
      for (const field of fields) field.textContent='—';
      return null;
    }
    const changed=!previous || previous.revision!==v.revision || previous.mode!==v.mode ||
      previous.clockHz!==v.clockHz || previous.tuneFormat!==v.tuneFormat || !sameSettings(previous.config,v.config);
    if (changed) sampledPeak=0;
    let rate=ratesBetween(previous,v);
    if (v.supportsShift && !changed) {
      const usb=traceRate(previousTrace,trace,v.clockHz);
      rate={...rate,usb};
    }
    // ZDU01 0.35 publishes the last processing time only. Never present a
    // maximum over browser samples as the firmware's all-batch maximum.
    sampledPeak=Math.max(sampledPeak,v.last || 0);
    const hasPeak=v.peak>0;
    peakLabel.textContent=hasPeak || !sampledPeak ? 'Peak Time' : 'Peak Time (Sampled)';
    const us=(cycles,mhz=v.clockHz/1e6)=>cycles>0 ? (cycles/mhz).toFixed(1)+' µs' : '—';
    const hz=value=>value==null ? '—' : value+' Hz';
    fields[0].textContent=hz(rate?.adc);
    fields[1].textContent=rate?.batches ?? '—';
    fields[2].textContent=hz(rate?.usb);
    fields[3].textContent=us(v.last);
    fields[4].textContent=us(hasPeak ? v.peak : sampledPeak);
    fields[5].textContent=!(v.status&2) ? '—' : v.age===65535 ?
      '≥ '+Math.floor(65535/v.ageMHz)+' µs' : us(v.age,v.ageMHz);
    previous=v;
    previousTrace=trace;
    return rate;
  };
}

// Keep local axis statistics independent of the game's candidate report.
// Each WebHID poll returns one snapshot, including the selected axis sources.
const axes = ['Left X', 'Left Y', 'Right X', 'Right Y'];
const slots = [0, 1, 3, 4];
const tasks = [
  {key:'rest', name:'Resting Noise', max:25, tip:'Place the controller flat and take your hands off the sticks to measure resting jitter.'},
  {key:'center', name:'Recenter Drift', max:10, tip:'Deflect the sticks, release, and wait for them to settle before capturing.'},
  {key:'travel', name:'Endpoint Reach', max:450, tip:'Slowly trace two circles along the left rim, release for 2 seconds, then repeat with the right stick.'}
];
const percent = value => {
  const n = Math.round(value * 10000 / 32767) / 100;
  return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
};

// Keep one run per test. An interrupted retest never overwrites a prior run.
export function createMeasurement() {
  const runs = tasks.map(()=>[]);
  const tracingTravel = () => active === 2;
  let last, latest, pending = [], active = -1, state = 'Waiting for controller input';
  function reset() {
    runs.forEach(rows=>rows.length=0);
    active = -1;
    pending = [];
    latest = last = null;
    state = 'Waiting for controller input';
  }
  function start(index) {
    if (!latest || active !== -1 || !tasks[index]) return false;
    active = index;
    pending = [];
    state = 'Capturing';
    return true;
  }
  function stop() {
    if (active === -1) return;
    if (pending.length >= 2) {
      runs[active] = pending;
      state = tasks[active].name + ' complete';
    } else state = 'Fewer than 2 samples — cancelled';
    pending = [];
    active = -1;
  }
  function feed(t, ms = Date.now()) {
    if (!t || (t.status & 3) !== 3 || t.fault || !Number.isInteger(t.generation)) {
      state = 'Invalid input — waiting to recover';
      latest = null;
      return;
    }
    if (last && (last.mode !== t.mode || ((last.status ^ t.status) & 4))) reset();
    if (last && ((t.generation - last.generation) >>> 0) === 0) {
      state = 'Waiting for new sample frame';
      latest = null;
      return;
    }
    if (last && ((t.generation - last.generation) >>> 0) >= 0x80000000) reset();
    if (!latest) state = active === -1 ? 'Ready' : 'Capturing';
    latest = last = t;
    if (active === -1) return;
    pending.push({ms, generation:t.generation, cycles:t.snapshotCycles, mode:t.mode, status:t.status,
      clockHz:t.clockHz, settings:t.settings, revision:t.revision, rate:t.rate,
      raw:slots.map(j=>t.raw[j]), local:[...t.local],
      trace:t.candidate && [t.firmware,t.flags,t.fault,t.raw[2],t.raw[5],...t.candidate,
        t.inputs,t.uartErrors,t.unhandled,t.drops,t.report,t.completed]});
    if (pending.length === tasks[active].max) stop();
  }
  function summary() {
    const data = runs.map((rows,i)=>i===active ? pending : rows);
    const [rest,center,travel] = data;
    return {
      active, state, ready:!!latest, counts:data.map(rows=>rows.length),
      calibrated:latest ? !!(latest.status & 4) : null,
      axes:axes.map((name,i)=>{
        const noise = rest.map(s=>s.raw[i]);
        const points = travel.map(s=>s.local[i]);
        return {
          name, live:latest?.local[i],
          spread:noise.length < 2 ? null : Math.max(...noise) - Math.min(...noise),
          mean:center.length < 2 ? null : center.reduce((sum,s)=>sum+s.local[i],0)/center.length,
          min:points.length < 2 ? null : Math.min(...points),
          max:points.length < 2 ? null : Math.max(...points)
        };
      })
    };
  }
  function csv() {
    const header = 'test,host_ms,generation,snapshot_cycles,mode,status,adc4,adc5,adc7,adc8,lx_q15,ly_q15,rx_q15,ry_q15,'+
      'revision,adc_khz,left,right,left_window,right_window,left_threshold,right_threshold,adc_hz,batches_per_s,usb_completed_hz';
    const extended=runs.some(samples=>samples.some(r=>r.settings?.usbHz));
    const polar=runs.some(samples=>samples.some(r=>r.settings?.leftRadial!==undefined));
    const timed=runs.some(samples=>samples.some(r=>r.clockHz===LAB10_HZ));
    const extra=extended?',usb_target_hz,left_step_q15,right_step_q15,left_snap,right_snap':'';
    const traceFields = runs.some(samples=>samples.some(r=>r.trace)) ? [
      'firmware','source_flags','fault','adc6','adc9',
      'candidate_lx','candidate_ly','candidate_rx','candidate_ry',
      'u1_inputs','uart_errors','unhandled','adc_drops','usb_submitted','usb_completed'
    ] : [];
    const rows = runs.flatMap((samples,i)=>samples.map(r=>
      [tasks[i].key,r.ms,r.generation,r.cycles,r.mode,r.status,...r.raw,...r.local,
       r.revision,r.settings?.rate,r.settings?.left,r.settings?.right,r.settings?.leftWindow,r.settings?.rightWindow,
       r.settings?.leftThreshold,r.settings?.rightThreshold,r.rate?.adc,r.rate?.batches,r.rate?.usb,...(extended?[r.settings?.usbHz,r.settings?.leftStep,r.settings?.rightStep,
         r.settings?.leftSnap,r.settings?.rightSnap]:[]),...(timed?[r.clockHz]:[]),
       ...(polar?[r.settings?.leftRadial,r.settings?.leftTurn,r.settings?.rightRadial,r.settings?.rightTurn]:[]),
       ...(r.trace ?? Array(traceFields.length))].join(',')));
    const columns = [header+extra+(timed?',clock_hz':'')+(polar?',left_radial,left_turn,right_radial,right_turn':''),...traceFields].join(',');
    return [columns,...rows].join('\r\n')+'\r\n';
  }
  return {feed, reset, start, stop, summary, csv, tracingTravel};
}

export function mountMeasure(root, onChange=()=>{}) {
  const model = createMeasurement();
  root.innerHTML = `
    <div class="um-head">
      <h3>Four-Axis Measurement</h3><span class="um-state" role="status"></span>
      <button type="button" class="button button-outline" data-um="export" disabled>Export Measurement CSV</button>
    </div>
    <div class="um-controls">
      <div class="um-choices" role="group" aria-label="Measurement items">
        ${tasks.map((t,i)=>`<button type="button" data-um-task="${i}" aria-label="${t.name}" aria-pressed="${i===0}">${t.name}<small></small></button>`).join('')}
      </div>
      <button type="button" class="button button-dark" data-um="start" disabled>Start Capture</button>
    </div>
    <p class="um-tip"></p>
    <div class="um-scroll">
      <table aria-label="Local output measurement for both sticks">
        <thead><tr><th>Axis</th><th>Current Output</th><th>Jitter Range</th><th>Recenter Mean</th><th>Min</th><th>Max</th></tr></thead>
        <tbody></tbody>
      </table>
    </div>
    <p class="um-note">Export before disconnecting or applying settings if you want to keep the results.</p>`;
  const find = s=>root.querySelector(s);
  const start = find('[data-um="start"]'), save = find('[data-um="export"]');
  const buttons = [...root.querySelectorAll('[data-um-task]')];
  let selected = 0, blocked=false, measuring=false;
  function render() {
    const {active, state, ready, counts, calibrated, axes:values} = model.summary();
    const taking = active !== -1;
    buttons.forEach((b,i)=>{
      b.disabled = taking;
      b.setAttribute('aria-pressed', String(selected === i));
      b.querySelector('small').textContent = counts[i] ? counts[i]+' samples' : '';
    });
    const task = tasks[selected];
    const progress = taking ? ' · '+counts[selected]+' / '+task.max : '';
    find('.um-state').textContent = state + progress + (calibrated === false ? ' · Uncalibrated range' : '');
    start.disabled = blocked || (!ready && !taking);
    start.textContent = taking ? (counts[selected] < 2 ? 'Cancel' : 'Stop Capture') : counts[selected] ? 'Recapture' : 'Start Capture';
    save.disabled = taking || !counts.some(Boolean);
    find('.um-tip').textContent = task.tip + ' Stops automatically at '+task.max+' samples.';
    find('tbody').innerHTML = values.map(({name, live, spread, mean, min, max})=>{
      const position = live === undefined ? '' : '<i style="left:'+((live/32767+1)*50)+'%"></i>';
      return `<tr><th scope="row">${name}</th>
        <td><span class="um-track">${position}</span>${live===undefined ? '—' : percent(live)}</td>
        <td>${spread===null ? '—' : spread+' cts'}</td>
        ${[mean,min,max].map(v=>'<td>'+(v===null?'—':percent(v))+'</td>').join('')}</tr>`;
    }).join('');
    if (taking!==measuring) {measuring=taking;onChange(taking);}
  }
  buttons.forEach((b,i)=>b.onclick=()=>{selected=i;render();});
  start.onclick=()=>{
    if (model.summary().active !== -1) model.stop();
    else model.start(selected);
    render();
  };
  save.onclick=()=>{
    const link=document.createElement('a');
    const url=URL.createObjectURL(new Blob([model.csv()],{type:'text/csv;charset=utf-8'}));
    link.href=url;
    link.download='CE40U-U2-measure-'+Date.now()+'.csv';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  render();
  return {tracingTravel:model.tracingTravel, feed(t){model.feed(t);render();}, reset(){model.reset();render();},
    block(next){if (blocked!==next) {blocked=next;render();}}};
}
