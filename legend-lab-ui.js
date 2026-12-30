import {batchesPerMs} from './legend-codec.js?v=30';
import {LEGACY_HZ} from './legend-codec.js?v=30';
import {captureRest,capturePresses} from './u2-triggers.js?v=30';
import {changeProfile,readProfiles} from './legend-profiles.js?v=30';
import {captureCircles} from './legend-circle.js';
import {captureFactory, cardinal, checkFactorySettings, covered, factoryShape, pendingTravel} from './legend-factory.js';
import {calibrationReady} from './legend-extension.js?v=30';
import {mountLatency} from './u2-latency.js';
import {mountAuto} from './u2-auto.js?v=30';
import { wideCenter, nativeShape, defaultShape, sameShape, validShape, readShape, writeShape, capture07, captureTimeline, freshRate } from './legend-shape.js?v=30';
import { analyzeCalibration, axisSteps } from './u2-analysis.js?v=30';
import { analyzeCalibration08, calibrationProgress08 } from './u2-analysis08.js?v=30';
import {guardWrite, confirmDestructive} from './safety.js';

const steps07=[
  ['center','Resting Center',4,'Set the controller flat. After clicking Capture, take your hands off the sticks until readback starts.'],
  ['release','4-Way Recenter',32,'Push both sticks fully up, down, left, and right, holding 0.2 s then releasing. Wait 0.5 s between directions; both sticks can move together.'],
  ['rim','Outer Rim Travel',16,'Keep both sticks pressed firmly against the outer rim and rotate slowly for two full laps through cardinal and diagonal angles. You may release during readback.']
];
const steps08=[
  steps07[0],
  ['release','4-Way Recenter',32,'Move both sticks together to right, up, left, and down. Hold each for ~0.5 s, release fully for 1 s, and wait until both sticks pass before switching directions.'],
  ['endpoint','4-Way Endpoints',32,'Move both sticks together to pure right, up, left, and down. Hold steady against the rim for at least 0.5 s in each direction before switching.'],
  ['rim','Outer Rim Travel',16,'Keep both sticks firmly against the outer rim and rotate steadily for two slow laps through cardinal and diagonal angles. Release once capture completes.']
];
const switches=[
  ['Center Offset Calibration','Reduces resting drift'],
  ['Center Return Damping','Helps sticks settle back to center after release'],
  ['8-Direction Rim Calibration','Compensates travel across 8 directions'],
  ['Circular Magnitude Cap','Caps diagonal deflection within full scale']
];
const axes=['Left X','Left Y','Right X','Right Y'];
const directions=['R','UR','U','UL','L','DL','D','DR'];
const pct=n=>(n*100/32767).toFixed(2)+'%';
const fmt=n=>n<1000?Math.round(n)+' ms':(n/1000).toFixed(2)+' s';
const clone=s=>({flags:s.flags,center:[...s.center],soft:[...s.soft],rim:s.rim.map(a=>[...a])});
const layout=`
  <p id="labGuard" class="tune-invalid" hidden></p>
  <section id="labWizard">
    <div class="tune-row">
      <h3 id="labTitle"></h3>
      <button id="labMode" class="button button-ghost"></button>
    </div>
    <div id="labQuick">
      <p id="labQuickTip"></p>
      <div class="lab-rings">${['Left Stick','Right Stick'].map(name=>`
        <div class="lab-stick">
          <div class="lab-ring" role="progressbar" aria-label="${name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><strong>0%</strong></div>
          <span>${name}</span>
        </div>`).join('')}
      </div>
      <div id="labTriggerPanel" hidden>
        <label><input type="checkbox" id="labJoint" checked> Calibrate triggers together</label>
        <div id="labTriggerMeters" hidden>
          ${['LT','RT'].map(name=>`<label>${name}<progress max="255" value="0"></progress>
            <strong>0 / 3</strong></label>`).join('')}
        </div>
      </div>
      <div class="lab-instructions">
        <p id="labQuickHint"></p>
        <button id="labQuickStart" class="button button-accent">Start Calibration</button>
        <button id="labCenterOnly" class="button button-outline" hidden>Capture Resting Center Only</button>
      </div>
    </div>
    <div id="labManual">
      <p id="labRevision"></p>
      <p id="labGuide"></p>
      <div id="labSteps" class="lab-steps" role="group" aria-label="Calibration steps"></div>
      <div class="lab-instructions"><p id="labTip"></p>
        <button class="button button-accent" id="labStart"></button>
      </div>
      <div id="labCoverage" hidden>
        <div class="tune-row"><h3>Direction Progress</h3><span id="labAction"></span></div>
        <div id="labDirections" role="status"></div>
      </div>
    </div>
  </section>
  <section id="labFactory" hidden>
    <div class="tune-row"><h3>Factory Calibration</h3><span id="labFactoryState"></span></div>
    <p id="labFactoryCap" class="factory-cap"></p>
    <div class="factory-steps">
      <article>
        <h4><span>01</span> Capture Outer Rim</h4>
        <p>Click and trace slowly along the outer rim for two laps through up, down, left, and right (~8 s each pass; sticks can be rotated separately).</p>
        <button id="labFactoryTravel" class="button button-accent">Capture Outer Rim</button>
      </article>
      <article>
        <h4><span>02</span> Release to Zero</h4>
        <p>Set the controller flat and fully release both sticks. Click to hold still for ~1 s; each settled position becomes (0, 0).</p>
        <button id="labFactoryCenter" class="button button-accent">Capture Resting Center</button>
      </article>
    </div>
    <div id="labFactoryMessage"></div>
    <div id="labFactoryDirections" aria-label="Captured directions"></div>
    <table id="labFactoryTable" hidden>
      <caption>Uncorrected coordinates · Middle column is the released resting position (mapped to 0 after apply)</caption>
      <thead><tr><th>Axis</th><th>Min</th><th>Center</th><th>Max</th></tr></thead>
      <tbody></tbody>
    </table>
    <p id="labFactoryLimit" class="tune-invalid" hidden>Some single-side travel exceeds the maximum savable limit and will be clamped to 100% when applied.</p>
    <div class="tune-row tune-footer">
      <p>Applying takes effect for this power cycle only — updates center and rim, turns off Center Return Damping, and keeps deadzones and curves. Save to controller under "Feel → Stick Feel" once satisfied.</p>
      <div class="tune-actions">
        <button id="labFactoryDiscard" class="button button-ghost">Discard Draft</button>
        <button id="labFactoryRestore" class="button button-outline" hidden>Restore Pre-Apply Calibration</button>
      </div>
    </div>
  </section>
  <section id="labBurst" hidden>
    <div class="tune-row"><h3>High-Speed Recording</h3><span>512 frames</span></div>
    <p>When using a deflection trigger, release the sticks first and wait for the prompt before pushing.</p>
    <div class="lab-opts">
      <label>Trigger Mode<select id="labTrigger">
        <option value="0">Start immediately</option><option value="3277">Any axis exceeds 10%</option>
        <option value="16384">Any axis exceeds 50%</option><option value="26214">Any axis exceeds 80%</option>
      </select></label>
      <label>Capture Stride<select id="labStride">
        ${[1,2,4,8,16,32,64,128].map(n=>`<option value="${n}">${n===1?'Every batch':'Every '+n+' batches'}</option>`).join('')}
      </select></label>
      <button class="button button-accent" id="labRecord">Start Recording</button>
    </div>
    <p id="labETA"></p>
  </section>
  <section id="labAuto" hidden></section>
  <section id="labLatency" hidden></section>
  <div id="labRunning" hidden>
    <div class="tune-row"><strong id="labPhase" role="status"></strong><button class="button button-outline" id="labCancel">Cancel Capture</button></div>
    <progress id="labProgress" max="512" value="0"></progress>
  </div>
  <div id="labNote" role="status" hidden></div>
  <section id="labPreview">
    <div class="tune-row"><h3>Correction Preview</h3><span id="labChanges"></span></div>
    <div class="lab-flags">${switches.map(([title,note],i)=>`<label>
      <input type="checkbox" data-lab-bit="${i}"><span>${title}<small>${note}</small></span></label>`).join('')}</div>
    <p id="labRange" role="status" hidden></p>
    <div class="lab-values" id="labValues"></div>
    <details id="labRim"><summary>View 8-direction radii vs current device values</summary><div id="labCompare"></div></details>
    <div class="tune-row tune-footer"><span><span id="labSaveTip"></span></span>
      <div class="tune-actions">
        <button class="button button-ghost" id="labUndo">Undo Changes</button>
        <button class="button button-outline" id="labRestore" hidden>Load Connect-Time Calibration</button>
        <button class="button button-outline" id="labReset">Reset Calibration</button>
      </div>
    </div>
  </section>
  <section id="labResult" hidden>
    <div class="tune-row"><h3 id="labResultTitle"></h3>
      <select id="labHistory" aria-label="View recordings from this session" hidden></select>
      <button class="button button-outline" id="labSave">Export 512-Frame CSV</button>
    </div>
    <p id="labResultInfo"></p>
    <div class="tune-row lab-key"><span><i></i>Before  <i></i>After</span>
      <div role="group" aria-label="Select recorded axis">${axes.map((name,i)=>`<button data-lab-axis="${i}">${name}</button>`).join('')}</div>
    </div>
    <p id="labStepsInfo"></p>
    <div id="labPlot"></div>
    <p id="labSaveHint"></p>
  </section>`;

export function burstCsv({capture,tune,profile,kind,includeTiming=profile.labVersion>=10,includeUsbTrace=profile.labVersion>=12}) {
  const {frames,rate,stride,trigger,peak,drops}=capture;
  const {shape,revision}=profile, cfg=tune.config;
  const keys=['lx','ly','rx','ry'];
  const head=['test','frame','cycles','elapsed_us','adc4','adc5','adc7','adc8',
    ...keys.map(k=>k+'_before_q15'),...keys.map(k=>k+'_after_q15'),
    'mode','adc_khz','stride','trigger_q15','dropped_min','peak_us','revision',
    'left','right','left_window','right_window','left_threshold','right_threshold',
    'shape_revision','flags',...keys.map(k=>k+'_center_q15'),'left_soft_q15','right_soft_q15',
    ...['left','right'].flatMap(side=>Array.from({length:8},(_,i)=>side+'_rim_'+i+'_q15'))];
  const params=[tune.mode,rate,stride,trigger,drops,peak,tune.revision,
    cfg.left,cfg.right,cfg.leftWindow,cfg.rightWindow,cfg.leftThreshold,cfg.rightThreshold,
    revision,shape.flags,...shape.center,...shape.soft,...shape.rim.flat()];
  if (cfg.usbHz) {
    head.push('usb_target_hz','left_step_q15','right_step_q15','left_snap','right_snap',
      'usb_window_cycles','usb_completed','usb_repeated_batches','usb_completed_hz');
    params.push(cfg.usbHz,cfg.leftStep,cfg.rightStep,cfg.leftSnap,cfg.rightSnap,
      capture.usbCycles,capture.usbCompleted,capture.usbRepeated,capture.usbHz);
  }
  if (cfg.leftRadial!==undefined) {
    head.push('left_radial','left_turn','right_radial','right_turn');
    params.push(cfg.leftRadial,cfg.leftTurn,cfg.rightRadial,cfg.rightTurn);
  }
  const clockHz=capture.clockHz??LEGACY_HZ;
  const timeline=captureTimeline(frames);
  if (includeTiming) {
    head.push('clock_hz','processed_batches','mean_us','fresh_hz_window','lab_version');
    params.push(clockHz,capture.processed,capture.mean,
      freshRate(capture).toFixed(2),tune.firmware ?? (tune.latency?'0.19':cfg.leftRadial!==undefined?'0.18':'0.'+profile.labVersion));
    keys.forEach((name,axis)=>{
      const steps=axisSteps(frames,axis);
      head.push(name+'_changes',name+'_min_delta_q15',name+'_mode_delta_q15',name+'_mode_count');
      params.push(steps.changes,steps.minimum,steps.mode,steps.mode===null?null:steps.frequency);
    });
  }
  const trace=capture.timing;
  if(includeUsbTrace) {
    head.push('usb_stream_valid','usb_waited','usb_wait_fresh','usb_jump_count','usb_skipped_batches',
      'usb_max_repeat_run','usb_mean_age_us','usb_peak_age_us','usb_mean_ready_us','usb_peak_wait_us',
      'usb_window_start','usb_event_count','event_number','event_batch','event_delta','event_sample_cycles',
      'event_publish_cycles','event_queue_cycles','event_complete_cycles','event_wait_cycles');
    params.push(trace?.valid,trace?.waited,trace?.recovered,trace?.jumps,trace?.skipped,
      trace?.longest,trace?.meanAge,trace?.peakAge,trace?.meanReady,trace?.peakWait,trace?.start,trace?.events.length);
  }
  // Event order is independent of the decimated stick samples in the same CSV.
  function eventColumns(i) {
    if(!includeUsbTrace) return [];
    const e=trace?.events[i];
    return e?[i+1,e.id,e.delta,e.sample,e.published,e.queued,e.completed,e.wait]:Array(8).fill('');
  }
  const rows=frames.map(({cycles,raw,before,after},i)=>[
    kind,i+1,cycles,(timeline[i]/(clockHz/1e6)).toFixed(3),
    ...raw,...before,...after,...params,...eventColumns(i)].join(','));
  return [head.join(','),...rows].join('\r\n')+'\r\n';
}

// Plot the real pre/post samples at their capture times, even across a DWT wrap.
function drawPlot(el,{frames,elapsed},axis) {
  const times=captureTimeline(frames);
  const limit=times.at(-1)||1;
  const values=frames.flatMap(f=>[f.before[axis],f.after[axis]]);
  const range=Math.max(0.01,Math.ceil(Math.max(...values.map(Math.abs))*100/32767)/100);
  const points=key=>frames.map((f,i)=>
    (60+times[i]/limit*819).toFixed(2)+','+(104-f[key][axis]*84/32767/range).toFixed(2)).join(' ');
  const max=Math.round(range*100)+'%';
  el.innerHTML=`<svg viewBox="0 0 900 226" role="img" aria-label="${axes[axis]} before and after correction, vertical range ±${max}">
    <path class="lab-grid" d="M60 20H879 M60 104H879 M60 188H879 M265 20V188 M470 20V188 M674 20V188"/>
    <g text-anchor="end"><text x="50" y="25">+${max}</text><text x="50" y="109">0</text><text x="50" y="193">−${max}</text></g>
    <text x="60" y="217">0 ms</text><text x="879" y="217" text-anchor="end">${fmt(elapsed)}</text>
    <polyline class="lab-pre" points="${points('before')}"/>
    <polyline class="lab-post" points="${points('after')}"/>
  </svg>`;
}
// Only F7 may be written. F10 is read before and after the operation.
export async function applyCalibration(device,profile,shape,bank,signal) {
  const write=()=>writeShape(device,shape,profile.revision,signal,profile.labVersion);
  if(!device.legend)return write();
  const matches=r=>bank && r.profileVersion===bank.profileVersion && r.revision===bank.revision &&
    r.boot===bank.boot && r.mask===bank.mask && String(r.values)===String(bank.values);
  const before=await readShape(device,signal);
  if(before.revision!==profile.revision || !sameShape(before.shape,profile.shape) ||
     !matches(await readProfiles(device,signal)))throw Error('Controller settings have changed. Please read again.');
  const result=await write();
  try {
    if(!matches(await readProfiles(device,signal)))throw Error('Deadzone or curve profile changed.');
  } catch(e) {throw Error('Calibration applied, but original profile could not be confirmed. Please reconnect and verify. '+e.message);}
  return result;
}
export function mountLab07(root,base,measure,profiles,run,onFactoryApplied) {
  root.innerHTML=layout;
  const el=id=>root.querySelector('#lab'+id);
  const group=q=>[...root.querySelectorAll(q)];
  const bits=group('[data-lab-bit]'), plots=group('[data-lab-axis]');
  let tab=0, stage=0, axis=0, profile, tune, draft, busy, tuneDirty, last, operation, noteTab=0;
  let canWriteShape=false;
  let steps, stages, endpointCapture, quick, slots, link;
  let factory=null, priorShape=null;
  const factoryPending=()=>!!factory && !factory.applied;
  const standardPending=()=>pendingRim()||!sameShape(draft,profile.shape);
  const native=()=>nativeShape(link);
  const byAxis=native;
  const cal72=()=>native() && !!link.snapshot.extension.cal72;
  const jointEnabled=()=>slots?.profileVersion>=25 && el('Joint').checked;
  const meters=group('#labTriggerMeters progress');
  function showTriggers(values=[0,0],counts=[0,0]) {
    meters.forEach((meter,i)=>{
      meter.value=counts[i]===3 ? 255 : values[i];
      meter.setAttribute('aria-valuetext',counts[i]+' / 3');
      meter.nextElementSibling.textContent=counts[i]+' / 3';
    });
  }
  el('Joint').onchange=()=>{showTriggers();showRings();note();render();};
  const rings=group('.lab-ring');
  function showRings(state) {
    rings.forEach((ring,i)=>{
      const value=state?.sides[i].progress??0;
      ring.setAttribute('aria-valuenow',String(value));
      ring.style.setProperty('--filled',value+'%');
      ring.firstElementChild.textContent=value===100?'Done':value+'%';
    });
  }
  const latency=mountLatency(el('Latency'),run);
  const auto=mountAuto(el('Auto'),run,burstCsv);
  const done=new Set(), coverage=new Map(), records=new Map();
  const is08=()=>profile?.labVersion>=8;
  const pendingRim=()=>!!endpointCapture&&!done.has('rim');
  const titleFor=kind=>steps.find(s=>s[0]===kind)?.[1]||'High-Speed';
  function setVersion(version) {
    quick=version>=8;
    showRings();
    steps=version>=8?steps08:steps07;
    el('Rim').querySelector('summary').textContent=version>=8?
      'View cardinal endpoints, diagonal radii, and current device values':'View 8-direction radii vs current device values';
    el('Steps').classList.toggle('lab-four',version>=8);
    el('Steps').innerHTML=steps.map(([kind,name],i)=>
      `<button data-lab-step="${kind}"><b>0${i+1}</b><span>${name}</span><small></small></button>`).join('');
    stages=group('[data-lab-step]');
    stages.forEach((b,i)=>b.onclick=()=>{stage=i;render();});
    el('Guide').textContent=version>=8?'After re-measuring center or recenter, re-run endpoints and outer rim.':'All three steps can be re-run individually.';
    el('SaveHint').textContent='Export recordings before retesting or disconnecting if you want to keep them.';
  }
  function clearSteps(from=0) {
    for(const [kind] of steps?.slice(from)||[]) {done.delete(kind);coverage.delete(kind);}
    if (from<=2) endpointCapture=null;
  }
  function directionsView() {
    const kind=steps[stage][0], area=el('Coverage');
    area.hidden=!is08()||kind==='center';
    if (area.hidden) return;
    const names=kind==='rim'?directions:directions.filter((_,i)=>i%2===0);
    const state=coverage.get(kind);
    const directionsFor=side=>state?.[side]||names.map(()=>0);
    const states=['Pending','Candidate','Passed'];
    const html=['left','right'].map((side,i)=>{
      const values=directionsFor(side);
      const count=values.filter(v=>v===2).length;
      return `<div class="lab-side"><strong>${i?'Right Stick':'Left Stick'}<small>${count} / ${names.length}</small></strong>
        <div class="lab-directions lab-dir-${names.length}">${names.map((dir,j)=>
          `<div data-lab-place="${side}-${j}" data-status="${values[j]}">${dir}<small>${states[values[j]]}</small></div>`).join('')}</div></div>`;
    }).join('');
    const areaList=el('Directions');
    if (areaList.innerHTML!==html) areaList.innerHTML=html;
    const ready=['left','right'].every(side=>directionsFor(side).every(n=>n===2));
    el('Action').textContent=ready?'All directions covered — final parameters depend on full validation':{
      release:'Release when a candidate appears; wait until both sticks pass before switching',
      endpoint:'Hold steady against the rim while a candidate is active',
      rim:'Stay against the rim to fill in missing directions'
    }[kind];
  }
  // Use a modal for failed standard calibrations only. Showing or closing it
  // never clears a draft. Switching with a draft requires the explicit action.
  let repairDialog;
  function offerFactory(reason,connected=true) {
    if(repairDialog?.open)return;
    repairDialog?.remove();
    const dialog=repairDialog=document.createElement('dialog');
    dialog.className='legend-repair';
    dialog.setAttribute('aria-labelledby','repairTitle');
    dialog.setAttribute('aria-describedby','repairReason repairNext');
    dialog.innerHTML=`<small></small><h2 id="repairTitle">Run Factory Calibration First</h2>
      <p id="repairReason"></p><p id="repairNext"></p>
      <div><button class="button button-ghost" autofocus>Close</button>
      <button class="button button-accent">Go to Factory Calibration</button></div>`;
    const pending=connected&&profile&&standardPending();
    const [close,go]=dialog.querySelectorAll('button');
    dialog.querySelector('small').textContent=(quick?'Circle Calibration':'Advanced Calibration')+' incomplete';
    dialog.querySelector('#repairReason').textContent=reason||'Calibration did not complete.';
    dialog.querySelector('#repairNext').textContent=!connected?'Please reconnect the controller, then open "Factory Calibration".':
      (pending?'Switching will discard this unapplied calibration draft. ':'')+'Rotate both sticks along the rim first, then release fully to capture the resting center.';
    if(pending)go.textContent='Discard Draft & Open Factory Calibration';
    go.hidden=!connected;
    close.onclick=()=>dialog.close();
    go.onclick=()=>{
      const target=document.querySelector('[data-page="tuneFactory"]');
      if(!profile||!link?.opened||operation||!target||target.disabled)return;
      if(standardPending()){
        draft=clone(profile.shape);
        clearSteps();stage=0;
      }
      dialog.close();
      target.click();
      el('FactoryTravel').focus();
    };
    dialog.onclose=()=>{dialog.remove();if(repairDialog===dialog)repairDialog=null;};
    document.body.append(dialog);
    dialog.showModal();
  }
  function note(msg='',alert=false) {
    noteTab=tab;
    el('Note').hidden=!msg;
    el('Note').textContent=msg;
    el('Note').classList.toggle('tune-invalid',alert);
  }
  function graph(){
    plots.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===axis)));
    if (!last) return;
    const c=last.capture;
    drawPlot(el('Plot'),c,axis);
    const info=el('StepsInfo');
    info.hidden=last.kind!=='burst';
    if (info.hidden) return;
    const steps=axisSteps(c.frames,axis);
    const mode=steps.mode===null?'Tie':steps.mode+' counts ('+steps.frequency+'×)';
    const delta=steps.changes?steps.changes+' changes · min nonzero step '+steps.minimum+' counts · most common '+mode:'No changes';
    info.textContent=axes[axis]+' · consecutive outputs · '+delta+
      (c.stride>1?' (Select "Every batch" to inspect every sample.)':'')+(c.drops?' Data drops occurred — please retest.':'');

  }
  function results() {
    const {capture:c,kind}=last;
    const history=el('History');
    history.hidden=records.size<2;
    history.innerHTML=[...records.keys()].map(k=>`<option value="${k}">${titleFor(k)} recording</option>`).join('');
    history.value=kind;
    el('ResultTitle').textContent=titleFor(kind)+' Recording · 512 frames';
    el('ResultInfo').textContent=fmt(c.elapsed)+
      (c.usbHz===undefined?'':' · USB Polling Rate '+c.usbHz+' Hz · Effective update '+Math.round(freshRate(c))+' Hz')+
      (c.drops?' · Missing frames detected — please retest.':'');
    graph();
  }
  function values() {
    const original=profile.shape;
    const compare=(v,active)=>v===active?pct(v):`<span>${pct(active)}</span> → <strong>${pct(v)}</strong>`;
    bits.forEach((b,i)=>{
      b.checked=!!(draft.flags&(1<<i));
      b.parentNode.classList.toggle('lab-changed',!!((draft.flags^original.flags)&(1<<i)));
    });
    el('Values').innerHTML=['Left Stick','Right Stick'].map((name,i)=>`
      <div><strong>${name}</strong>
        <dl>${['Center X','Center Y','Damping Range'].map((label,j)=>{
          const value=s=>j<2?s.center[i*2+j]:s.soft[i];
          return `<div><dt>${label}</dt><dd>${compare(value(draft),value(original))}</dd></div>`;
        }).join('')}</dl></div>`).join('');
    el('Compare').innerHTML='<table><thead><tr><th>Direction</th><th>Left Stick</th><th>Right Stick</th></tr></thead><tbody>'+
      directions.map((name,j)=>`<tr><th scope="row">${name}</th>`+
        [0,1].map(i=>`<td>${compare(draft.rim[i][j],original.rim[i][j])}</td>`).join('')+'</tr>').join('')+
      '</tbody></table>';
  }
  function render() {
    if (!profile) return;
    const lock=busy||!!operation, changed=!sameShape(draft,profile.shape);
    const legend=link?.legend, supported=legend && !!link.snapshot.extension;
    const ok=calibrationReady(link,tune)&&(!legend||link.writable), rate=tune.config.rate, m=batchesPerMs(rate);
    const factoryPage=tab===8, blocked=tab===0 && factoryPending();
    const noteParent=factoryPage?el('FactoryMessage'):el('Preview').parentElement;
    if(el('Note').parentElement!==noteParent){
      if(factoryPage)noteParent.append(el('Note'));
      else el('Preview').before(el('Note'));
    }
    const anchor=el('Note');
    if(el('Running').nextElementSibling!==anchor)anchor.before(el('Running'));
    el('Factory').hidden=!factoryPage;
    if(factoryPage) showFactory(lock||!ok||tuneDirty||standardPending());
    el('Wizard').hidden=tab!==0||blocked;
    el('Quick').hidden=!quick;
    el('Manual').hidden=quick;
    el('Preview').hidden=tab!==0||blocked||(quick&&!supported);
    const joint=jointEnabled();
    el('Title').textContent=quick?(joint?'Stick & Trigger Calibration':'Circle Calibration'):is08()?'Advanced Calibration':'Auto Calibration';
    el('TriggerPanel').hidden=!(slots?.profileVersion>=25);
    el('Joint').disabled=lock;
    el('TriggerMeters').hidden=!joint;
    el('QuickTip').textContent=joint?'Release both triggers first. Rotate both sticks slowly along the outer rim for 2–3 laps, then press each trigger fully 3 times when prompted.':
      cal72()?'Rotate each stick slowly along the outer rim for 2–3 laps (separately or together). Repeatable gaps are checked every 5°.':'Press both sticks firmly against the outer rim and rotate slowly for 2–3 laps (together or separately).';
    el('QuickHint').textContent=joint?'Stick calibration saves to boot profile '+(slots.boot||1)+'; trigger limits are shared across all four profiles.':
      link?.live?'Release once both sides fill — calibration applies automatically after settling. Center-only capture clears rim corrections and requires manual confirmation.':
      legend?'Release once both sides fill. Or lay the controller flat and capture Resting Center only (~2 s; clears old rim corrections and damping in the draft). Review the draft and click "Apply Calibration".':'Release once both progress rings reach 100%; it applies automatically after settling.';
    el('Mode').hidden=legend||!is08();
    el('Mode').disabled=lock||changed||pendingRim();
    el('Mode').textContent=quick?'Advanced Calibration':'Circle Calibration';
    el('QuickStart').disabled=lock||!ok||tuneDirty||changed||pendingRim();
    el('QuickStart').hidden=!!operation?.quick;
    el('CenterOnly').hidden=!supported||!!operation;
    el('CenterOnly').disabled=el('QuickStart').disabled;
    el('Restore').hidden=!supported;
    el('Restore').disabled=lock||!supported||sameShape(draft,link.snapshot.shape.shape);
    el('Range').hidden=!supported;
    if(supported){
      const info=byAxis()?'Enabled by default after rim calibration. Go to "Deadzones & Curves → Boundary Shape" to pick Raw, Circle, Circle-to-Square, or Square.':
        'Current firmware only supports outer rims above 85%. Update firmware for shorter travel, or capture Resting Center only.';
      const ranges=slots?['Left Stick','Right Stick'].map((name,i)=>{
        const offset=i*23;
        const gain=!native() || !(draft.flags&4)?'':cal72()?
          ', 8-way travel '+[Math.min(...draft.rim[i]),Math.max(...draft.rim[i])].map(v=>(100*v/32767).toFixed(1)+'%').join('–'):byAxis()?
          ', R / U / L / D gain '+[0,2,4,6].map(k=>'×'+(32767/draft.rim[i][k]).toFixed(3)).join(' / '):
          ', gain ×'+(32767/Math.max(...draft.rim[i])).toFixed(3);
        return name+' Inner Deadzone '+slots.values[offset]+'%, Outer Deadzone '+slots.values[offset+1]+'%'+gain;
      }).join('; ')+'.':'';
      const warn=slots && (slots.values[1]||slots.values[24])?' Existing Outer Deadzone will still reach full output early.':'';
      el('Range').textContent=info+' Calibration does not modify deadzones. '+ranges+warn;
    }
    el('Progress').hidden=!!operation?.quick;
    el('Burst').hidden=tab!==1;
    base.hidden=tab!==2;
    profiles.hidden=profile.labVersion<15 || (tab!==2 && tab!==5 && tab!==7);
    profiles.querySelector('[data-editor]').hidden=tab!==5;
    profiles.querySelector('[data-turbo-editor]').hidden=tab!==7;
    measure.hidden=tab!==3;
    el('Latency').hidden=tab!==6;
    latency.sync(profile,tune,lock,tuneDirty || changed || pendingRim());
    el('Auto').hidden=tab!==4;
    if(tab===4 && profile.labVersion>=9) auto.sync({profile,tune,lock,compact:native(),reason:
      tune.status!==7?'Waiting for controller to be ready.':tuneDirty?'Apply or undo Stick Feel changes first.':
      changed?'Apply or undo the stick calibration draft first.':''});
    el('Result').hidden=!last||tab>1||blocked||(tab===0&&quick);
    const kind=steps[stage][0], needsEndpoint=is08()&&kind==='rim'&&!endpointCapture;
    stages.forEach((b,i)=>{
      b.disabled=lock;
      b.setAttribute('aria-pressed',String(i===stage));
      b.querySelector('small').textContent=done.has(steps[i][0])?'Captured':fmt(512*steps[i][2]);
    });
    el('Tip').textContent=needsEndpoint?'Capture 4-Way Endpoints in step 3 first, then fill diagonals with Outer Rim Travel.':steps[stage][3];
    el('Start').textContent=(done.has(kind)?'Recapture':'Capture')+' · '+fmt(512*steps[stage][2]);
    directionsView();
    el('SaveTip').textContent=profile.labVersion>=15?'After applying, save to controller under "Feel".':'Resets to default after power cycle.';
    el('Revision').textContent=
      (switches.filter((_,i)=>profile.shape.flags&(1<<i)).map(s=>s[0]).join(', ')||'All disabled');
    el('Changes').textContent=pendingRim()?'Endpoints pending merge — finish Outer Rim Travel in Advanced Calibration before applying':
      changed?'Unapplied changes':'In sync';
    el('Changes').classList.toggle('lab-dirty',changed||pendingRim());
    el('Record').disabled=lock||!ok||tuneDirty;
    el('Start').disabled=el('Record').disabled||needsEndpoint;
    canWriteShape=!(lock||!changed||!validShape(draft,native(),wideCenter(link))||tuneDirty||(!ok&&(legend||draft.flags!==0))||pendingRim());
    el('Undo').disabled=lock||(!changed&&!done.size);
    el('Reset').disabled=lock||tuneDirty||!ok||(sameShape(draft,defaultShape())&&!done.size);
    el('Trigger').disabled=el('Stride').disabled=lock;
    bits.forEach(b=>b.disabled=lock||tuneDirty||!ok);
    bits[3].parentNode.hidden=byAxis() && !(profile.shape.flags&8);
    bits[3].parentNode.parentNode.classList.toggle('rim-default',byAxis() && !(profile.shape.flags&8));
    if (is08()) {
      const hasRim=done.has('rim')||draft.rim.some(a=>a.some(value=>value!==32767));
      bits[2].disabled=lock||tuneDirty||!ok||pendingRim()||(!hasRim&&!(draft.flags&4))||(byAxis()&&!!(draft.flags&4));
      bits[2].nextElementSibling.querySelector('small').textContent=hasRim&&!pendingRim()?
        (byAxis()?(draft.flags&4?'Shared across modes · enabled by default':'Check to enable existing calibration'):native()?'Uniformly scales each stick by max measured radius':'Compensates endpoints and diagonals'):'Requires 4-Way Endpoints and Outer Rim Travel';
    } else bits[2].nextElementSibling.querySelector('small').textContent=switches[2][1];
    el('ETA').textContent='Currently '+rate+' kHz per axis; estimated capture '+fmt(512*Number(el('Stride').value)/m)+
      '. '+(+el('Trigger').value?'Waits up to 10 s for trigger using uncorrected coordinates.':'Starts immediately — get ready.');
    el('Guard').hidden=!blocked && !(factoryPage&&standardPending()) && ((tab>1&&!factoryPage)||(!tuneDirty&&ok));
    el('Guard').textContent=blocked?'Apply or discard the draft under "Factory Calibration" first.':
      factoryPage&&standardPending()?'Apply or undo changes in Circle or Advanced Calibration first.':
      tuneDirty?'Apply or undo Stick Feel changes before continuing.':
      legend&&!supported&&tune.status===3?'Update Ultimate Legend firmware before running local calibration.':
      legend&&!link.writable?'Click "Enable Tuning" at the top first.':'Waiting for controller to be ready.';
    el('Note').hidden=tab!==noteTab||(tab>1&&!factoryPage)||blocked||!el('Note').textContent;
    el('Running').hidden=!operation;
    el('Cancel').hidden=operation?.writes||false;
    el('Cancel').disabled=!!operation?.control.signal.aborted;
    values();
  }
  function showFactoryData(data) {
    const edges=data?.edges||[];
    el('FactoryDirections').innerHTML=['Left Stick','Right Stick'].map((side,i)=>{
      const row=edges.slice(i*4,i*4+4);
      return `<div class="lab-side"><strong>${side}<small>${row.filter(covered).length} / 4</small></strong>
        <div class="lab-directions">${cardinal.map((name,j)=>{
          const hit=row[j]&&covered(row[j]);
          return `<div data-status="${hit?2:0}">${name}<small>${hit?'Done':'Pending'}</small></div>`;
        }).join('')}</div></div>`;
    }).join('');
    el('FactoryTable').hidden=!data;
    el('FactoryLimit').hidden=!data?.center||!!data.problem||!edges.some(e=>e.peak>32767);
    if(!data)return;
    el('FactoryTable').tBodies[0].innerHTML=axes.map((name,i)=>{
      const c=data.center?.[i], k=(i>>1)*4+i%2;
      const end=e=>covered(e)?pct(e.end):'—';
      const cell=c===undefined?'—':pct(c);
      const style=Math.abs(c)>data.limit?'over-limit':'';
      return `<tr><th scope="row">${name}</th><td>${end(edges[k+2])}</td><td class="${style}">${cell}</td><td>${end(edges[k])}</td></tr>`;
    }).join('');
  }
  function showFactory(lock) {
    const pending=factoryPending(), full=pending && factory.edges.every(covered);
    const ready=full && !!factory.center && !factory.problem;
    const wide=wideCenter(link);
    el('FactoryCap').textContent='Current firmware supports ±10% single-axis center offset.';
    el('FactoryCap').classList.toggle('legacy',!wide);
    el('FactoryState').textContent=operation?.kind==='travel'?'Capturing outer rim':operation?.kind==='center'?'Checking resting position':
      factory?.applied?'Applied':ready?'Ready to apply':factory?.problem?'Check measurements':full?'Release to zero':pending?'Complete outer rim':'Capture outer rim first';
    el('FactoryTravel').disabled=lock;
    el('FactoryTravel').textContent=pending?'Continue Rim Capture':factory?.applied?'Recapture Outer Rim':'Capture Outer Rim';
    el('FactoryTravel').closest('article').dataset.current=String(!full&&!factory?.applied);
    el('FactoryCenter').disabled=lock||!full;
    el('FactoryCenter').textContent=factory?.center&&pending?'Recapture Center':'Capture Resting Center';
    el('FactoryCenter').closest('article').dataset.current=String(full&&!ready);
    el('FactoryDiscard').disabled=busy||!!operation||!pending;
    el('FactoryRestore').hidden=!priorShape||pending;
    el('FactoryRestore').disabled=lock;
    showFactoryData(factory);
  }
  function progress(phase,n,total) {
    el('Phase').textContent=phase==='waiting'?'Waiting for stick deflection…':phase==='recording'?'Recording · '+n+' / '+total:
      phase==='reading'?'Capture complete — you may release. Reading · '+n+' / '+total:phase;
    if (n===undefined||phase==='waiting') el('Progress').removeAttribute('value');
    else {el('Progress').max=total;el('Progress').value=n;}
  }
  async function factoryAction(kind) {
    if(tab!==8||!profile||busy||operation||tuneDirty||standardPending()||
       !link?.writable||!native()||!link.snapshot.extension.arc128||!calibrationReady(link,tune))return;
    let accepted=false;
    const writes=kind==='apply'||kind==='restore';
    if(writes && !guardWrite())return;
    if(kind==='center' && (!factoryPending()||!factory.edges.every(covered)))return;
    if(kind==='apply' && (!factoryPending()||!factory.center||factory.problem))return;
    if(kind==='restore' && (!priorShape||factoryPending()))return;
    const job=operation={kind,writes,factoryWrite:writes,control:new AbortController()};
    const {signal}=job.control, current=profile, settings=tune, bank=slots;
    // A failed recapture must never leave an old center armed for writing.
    if(!writes && factoryPending() && factory.center)factory=pendingTravel(factory.samples);
    const previous=factoryPending()?factory:null, travel=kind==='travel';
    note();
    progress(writes?'Applying and verifying calibration…':travel?'Trace both sticks slowly along the outer rim.':'Release both sticks and hold still.');
    render();
    try {
      if(writes){
        const next=kind==='restore'?priorShape:factoryShape(factory,current.shape.flags,wideCenter(link));
        if(!sameShape(current.shape,next)){
          const result=await run(async device=>{
            await checkFactorySettings(device,settings,signal);
            return applyCalibration(device,current,next,bank,signal);
          },job.control,true);
          if(operation!==job)return;
          priorShape=clone(current.shape);
          profile=result;
          draft=clone(result.shape);
          clearSteps();stage=0;showRings();
        }
        if(kind==='restore'){
          factory=priorShape=null;
          note('Restored pre-apply calibration.');
        }else{
          factory.applied=true;
          onFactoryApplied?.();
          note('Readback verified. Both released positions are now set to (0, 0) — check recentering and 4-way travel. '+
            (bank?.mask===15?'All four profile slots are occupied; saving will overwrite the selected profile.':'Not yet saved to boot profile.'));
        }
      }else{
        const result=await run(device=>captureFactory(device,current,settings,previous,kind,signal,
          (phase,n,total)=>{
            if(operation!==job||signal.aborted)return;
            progress(phase==='recording'?(travel?'Trace along the rim to cover every direction.':'Keep sticks released — capturing center.'):phase,n,total);
          },data=>{if(operation===job&&!signal.aborted)showFactoryData(data);}),job.control);
        if(operation!==job||signal.aborted)return;
        if(profile.revision!==current.revision||tune.revision!==settings.revision)
          throw Error('Controller settings have changed. Please capture again.');
        factory=result;
        if(travel)note(result.edges.every(covered)?
          'Outer rim captured. Fully release both sticks, let them settle, then click "Capture Resting Center".':
          'Captured directions kept. Click "Continue Rim Capture" to complete up, down, left, and right on both sticks.');
        else if(result.problem)note(result.problem,true);
        else accepted=true;
      }
    } catch(error) {
      if(operation===job)note(signal.aborted?'Capture cancelled; controller calibration unchanged.':error.message,!signal.aborted);
    } finally {
      if(operation===job){
        operation=null;render();
        if(accepted && !signal.aborted) {
          if(guardWrite()) await factoryAction('apply');
          else note('Read-Only Lock is ON — center captured in draft. Unlock in top bar to apply.',true);
        }
      }
    }
  }
  for(const key of ['Center','Travel','Restore'])
    el('Factory'+key).onclick=()=>factoryAction(key.toLowerCase());
  el('FactoryDiscard').onclick=()=>{
    factory=null;note('Factory calibration draft discarded; controller calibration unchanged.');render();
  };
  async function calibrate() {
    if (!quick||!profile||busy||operation||tuneDirty||!calibrationReady(link,tune)||
        pendingRim()||!sameShape(draft,profile.shape)) return;
    const job=operation={quick:true,writes:false,control:new AbortController()};
    const {signal}=job.control, current=profile, previous=tune, bank=slots, joint=jointEnabled();
    function update(state) {
      if (operation!==job||signal.aborted) return;
      showRings(state);
      if (state.ready) {
        progress(state.center?'Verifying — keep sticks released…':'Both sticks complete — release now.');
        return;
      }
      const names=['Left Stick','Right Stick'].filter((_,i)=>state.sides[i].progress<100);
      const sparse=state.sides.some(s=>s.turns>=2&&s.progress<100);
      progress(names.join(' and ')+(sparse?': rotate more slowly for one extra lap along the rim.':': keep tracing slowly along the outer rim.'));
    }
    note();
    showRings();
    showTriggers();
    progress(joint?'Fully release both triggers first.':'Start rotating both sticks now.');
    render();
    try {
      const {shape,limits}=await run(async device=>{
        const rest=joint ? await captureRest(device,previous.mode,signal) : null;
        progress('Rotate both sticks slowly along the rim for 2–3 laps, then release.');
        const shape=await captureCircles(device,current,previous,signal,update,bank?[bank.values[5],bank.values[28]]:[]);
        if (!joint) return {shape};
        progress('Press both triggers fully 3 times, releasing completely each time.');
        const limits=await capturePresses(device,previous.mode,rest,signal,(values,counts)=>{
          showTriggers(values,counts);
          if (counts.every(count=>count===3)) progress('Release both triggers — verifying zero point.');
        });
        return {shape,limits};
      },job.control);
      if (operation!==job||signal.aborted) return;
      if (profile.revision!==current.revision||tune.revision!==previous.revision)
        throw new Error('Controller settings have changed. Please recalibrate.');
      if (link?.legend && !joint) {
        clearSteps();stage=0;
        draft=clone(shape);
        quick=!!link.snapshot.extension;
        if(link.live && !sameShape(draft,current.shape)){
          if(!guardWrite()){
            note('Read-Only Lock is ON — calibration draft ready. Unlock in top bar to apply.',true);
            return;
          }
          job.writes=true;
          progress('Applying calibration…');
          render();
          const result=await run(device=>applyCalibration(device,current,shape,bank,signal),job.control,true);
          if(operation!==job)return;
          profile=result;
          draft=clone(result.shape);
          note('Circle calibration applied; deadzones and curves unchanged. Not saved to boot profile.');
          return;
        }
        note(sameShape(draft,current.shape)?'Captured result matches the controller.':'Calibration draft ready. Review and click "Apply Calibration".');
        return;
      }
      if (joint) {
        if(!guardWrite()){
          draft=clone(shape);
          note('Read-Only Lock is ON — unlock in top bar to save joint stick & trigger calibration.',true);
          return;
        }
        job.writes=true;
        progress('Saving calibration…');
        render();
        const result=await run(device=>changeProfile(device,bank,current.revision,5,0,
          {shape,limits,mode:previous.mode},signal),job.control,true);
        if (operation!==job) return;
        profile=result.shape;
        draft=clone(profile.shape);
      } else if (!sameShape(shape,current.shape)) {
        if(!guardWrite()){
          draft=clone(shape);
          note('Read-Only Lock is ON — calibration draft kept. Unlock in top bar to apply.',true);
          return;
        }
        job.writes=true;
        progress('Applying calibration…');
        render();
        const result=await run(device=>writeShape(device,shape,current.revision,signal,current.labVersion),
          job.control,true);
        if (operation!==job) return;
        profile=result;
        draft=clone(result.shape);
      }
      clearSteps();
      stage=0;
      note(joint?'Stick and trigger calibration complete and saved to controller.':'Calibration complete and applied. '+(profile.labVersion>=15?
        'To persist across power cycles, click "Save to Controller" under "Feel".':'Resets to default after power cycle.'));
    } catch (error) {
      if (operation!==job) {
        if(job.writes&&error.name!=='AbortError'&&!error.readOnlyBlocked)offerFactory(error.message,false);
        return;
      }
      showRings();
      showTriggers();
      if(!signal.aborted && error.name!=='AbortError'&&!error.readOnlyBlocked)offerFactory(error.message);
      note(signal.aborted?'Calibration cancelled.':error.message||'Calibration failed. Please retry.',!signal.aborted);
    } finally {
      if (operation===job) {operation=null;render();}
    }
  }
  async function operate(kind) {
    if (!profile||busy||operation||tuneDirty) return;
    if (is08()&&((kind==='rim'&&!endpointCapture)||(kind==='apply'&&pendingRim()))) return;
    const writes=kind==='apply';
    if (writes && !guardWrite()) return;
    let complete=false;
    const job=operation={writes,control:new AbortController()};
    const {signal}=job.control, current=profile, prev=tune, requested=clone(draft);
    const rate=prev.config.rate;
    const trigger=kind==='burst'?+el('Trigger').value:0;
    const stride=kind==='burst'?+el('Stride').value:steps[kind==='center'?0:stage][2]*batchesPerMs(rate);
    const follow=is08()&&['release','endpoint','rim'].includes(kind);
    const previous=coverage.get(kind);
    if (follow) coverage.delete(kind);
    const onFrames=follow?frames=>{
      if (job!==operation||signal.aborted) return;
      coverage.set(kind,calibrationProgress08(kind,frames,rate,stride,requested,native(),wideCenter(link)));
      directionsView();
    }:undefined;
    note();
    progress(writes?'Applying calibration…':'Preparing capture…');
    render();
    try {
      const bank=slots;
      const result=await run(device=>writes?
        applyCalibration(device,current,requested,bank,signal):
        capture07(device,{stride,rate,labVersion:current.labVersion,revision:current.revision,tuneRevision:prev.revision,trigger,signal,onFrames,
          onProgress:(...args)=>{if(job===operation&&!signal.aborted)progress(...args);}}),job.control,writes);
      if (job!==operation) return;
      if (signal.aborted) throw new DOMException('Cancelled','AbortError');
      if (writes) {
        profile=result;

        draft=clone(profile.shape);
        note(link?.legend?'Calibration applied; Inner/Outer Deadzones and curves verified unchanged. You can save to an empty profile slot under "Feel".':'Calibration applied.');
      } else {
        last={kind,capture:result,tune:prev,profile:current};
        if (is08()) records.set(kind,last);
        results();
        if (kind==='burst') note('All 512 frames read back. Select an axis to inspect or export CSV.');
        else {
          const next=is08()?analyzeCalibration08(kind,result,requested,endpointCapture,native(),wideCenter(link)):
            analyzeCalibration(kind,result,requested);
          if (!validShape(next.shape,native(),wideCenter(link))) throw new Error('Calibration parameters out of range. Please retest.');
          if (is08()) {
            // Endpoint samples are only meaningful in the current center basis.
            // Invalidate later steps only once their replacement was accepted.
            if (stage<3) clearSteps(stage+1);
            if (kind==='endpoint') endpointCapture=result;
            if (next.progress) coverage.set(kind,next.progress);
          }
          draft=clone(next.shape);
          done.add(kind);
          if (stage<steps.length-1) stage++;
          complete=!!link?.writable && !pendingRim();
          note([next.summary,...next.details,pendingRim()?'Continue capturing the outer rim.':'Auto-applying when writes are unlocked.'].join('\n'));
        }
      }
    } catch(e) {
      if(job!==operation) {
        if(writes && e.name!=='AbortError' && !e.readOnlyBlocked)offerFactory(e.message,false);
        return;
      }
      if(kind!=='burst' && !signal.aborted && e.name!=='AbortError' && !e.readOnlyBlocked)offerFactory(e.message);
      if (follow&&signal.aborted) {
        if (previous) coverage.set(kind,previous);
        else coverage.delete(kind);
      }
      const kept=follow&&done.has(kind)?' Retest did not update the draft; previous valid result kept.':'';
      note(signal.aborted?'Cancelled. Existing parameters unchanged.':(e.message||'Operation failed. Please reconnect.')+kept,!signal.aborted);
    } finally {
      if(job===operation) {
        operation=null;render();
        if(complete && !signal.aborted && canWriteShape && guardWrite())await operate('apply');
      }
    }
  }
  function syncShape() {
    render();
    if (canWriteShape) {
      if (!guardWrite()) return note('Read-Only Lock is ON — calibration draft kept. Unlock in top bar to apply.',true);
      return operate('apply');
    }
    if (pendingRim()) note('Finish outer rim capture; endpoints and rim will sync together.');
    else if (!sameShape(draft,profile.shape)) note('Calibration values failed validation — check or recapture.',true);
    else note('Matches current controller calibration.');
  }
  bits.forEach((b,i)=>b.onchange=()=>{
    draft.flags=b.checked?draft.flags|(1<<i):draft.flags&~(1<<i);
    if (i===0&&is08()&&(endpointCapture||(draft.flags&4)||draft.rim.some(a=>a.some(v=>v!==32767)))) {
      clearSteps(2);
      draft.rim=defaultShape().rim;
      draft.flags&=~4;
      if (stage===3) stage=2;
      note('Center Offset Calibration toggle changed — cleared endpoints and outer rim from the draft. Re-run steps 3 & 4 or undo.');
    }
    syncShape();
  });
  plots.forEach((b,i)=>b.onclick=()=>{axis=i;graph();});
  el('Stride').onchange=el('Trigger').onchange=render;
  el('Mode').onclick=()=>{
    quick=!quick;
    note();
    showRings();
    render();
  };
  el('QuickStart').onclick=calibrate;
  el('CenterOnly').onclick=()=>{stage=0;clearSteps();operate('center');};
  el('Restore').onclick=()=>{
    draft=clone(link.snapshot.shape.shape);clearSteps();stage=0;
    syncShape();
  };
  el('Start').onclick=()=>operate(steps[stage][0]);
  el('Record').onclick=()=>operate('burst');
  el('Cancel').onclick=()=>{
    if (!operation||operation.writes) return;
    operation.control.abort();
    progress('Cancelling capture…');
    render();
  };
  el('Undo').onclick=()=>{

    draft=clone(profile.shape);clearSteps();stage=0;note('Calibration draft undone.');render();
  };
  el('Reset').onclick=()=>{
    if(!confirmDestructive('Reset stick calibration draft to factory defaults (clears center, damping, and rim corrections)?'))return;
    draft=defaultShape();clearSteps();stage=0;
    syncShape();
  };
  el('History').onchange=()=>{
    const record=records.get(el('History').value);
    if (record) {last=record;results();}
  };
  el('Save').onclick=()=>{
    if(!last) return;
    const link=document.createElement('a');
    const url=URL.createObjectURL(new Blob([burstCsv(last)],{type:'text/csv;charset=utf-8'}));
    link.href=url;
    link.download='Ultimate-Legend-U2-'+last.kind+'-512-'+Date.now()+'.csv';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return {
    onCalibrationPage:()=>tab===0||tab===8,
    pending:()=>!!profile && (factoryPending()||standardPending()),
    get factoryComplete() {return !!factory?.applied;},
    select(index) {
      if(profile && link?.legend && (index===0||index===9)){
        quick=index===0;
        index=0;
      }
      if (profile && tab!==index) {
        tab=index;
        render();
      }
    },
    sync(snapshot,v,locked,changed,bank,device) {
      link=device;
      slots=bank;
      root.hidden=!snapshot;
      if (!snapshot) {
        if(repairDialog?.open)repairDialog.close();
        factory=priorShape=null;
        auto.disconnect();
        latency.disconnect();
        operation=last=profile=draft=tune=null;
        clearSteps();records.clear();note();
        tab=stage=axis=0;
        base.hidden=measure.hidden=false;
        return;
      }
      if (!profile) {
        setVersion(snapshot.labVersion);
        showTriggers();
        el('Joint').checked=true;
        tab=2;
      }
      const newShape=!profile||profile.revision!==snapshot.revision||!sameShape(profile.shape,snapshot.shape);
      if (newShape||tune.revision!==v.revision) {
        if(!operation?.factoryWrite)factory=priorShape=null;
        draft=clone(snapshot.shape);
        if (!operation?.writes) {
          if (profile) note('Controller settings changed. Previous calibration draft was cleared — please recapture.',true);
          showRings();
          clearSteps();stage=0;
        }
      }
      profile=snapshot;
      tune=v;
      busy=locked;
      tuneDirty=changed;
      render();
    }
  };
}
