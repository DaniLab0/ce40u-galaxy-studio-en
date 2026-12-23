import {batchesPerMs, LEGACY_HZ} from './u2-codec.js';
import {captureRest,capturePresses} from './u2-triggers.js';
import {changeProfile} from './u2-profiles.js';
import {usbGamepad} from './button-test-ui.js';
import {captureCircles} from './u2-circle.js';
import {mountLatency} from './u2-latency.js';
import {mountAuto} from './u2-auto.js';
import { defaultShape, sameShape, validShape, writeShape, capture07, captureTimeline, freshRate } from './u2-lab07.js';
import { analyzeCalibration, axisSteps } from './u2-analysis.js';
import { analyzeCalibration08, calibrationProgress08 } from './u2-analysis08.js';
import { confirmDestructive, guardWrite } from './safety.js';

const steps07=[
  ['center','Resting Center',4,'Place the controller flat. After clicking Capture, take your hands off both sticks until reading begins.'],
  ['release','4-Way Recenter',32,'Push both sticks past 70% up, down, left, and right, hold 0.2 s, then release. Wait 0.5 s before the next direction (both sticks together is fine).'],
  ['rim','Outer Rim Sweep',16,'Keep both sticks pressed against the outer rim and slowly rotate 2 full circles covering cardinal and diagonal directions. You may release during reading.']
];
const steps08=[
  steps07[0],
  ['release','4-Way Recenter',32,'Move both sticks together right, up, left, and down past 70%. Hold ~0.5 s, fully release for 1 s, and wait until both sticks pass before switching direction.'],
  ['endpoint','4-Way Endpoints',32,'Push both sticks together fully right, up, left, and down. Hold steady against each cardinal edge for at least 0.5 s before switching direction.'],
  ['rim','Outer Rim Sweep',16,'Keep both sticks pressed tightly against the outer rim and rotate 2 steady circles covering cardinal and diagonal directions. Release when capture finishes.']
];
const switches=[
  ['Center Offset Calibration','Reduces resting drift'],
  ['Center Return Damping','Helps sticks settle back to center on release'],
  ['8-Direction Rim Calibration','Corrects travel across 8 directions'],
  ['Circular Magnitude Cap','Caps diagonal pushes to full circular output']
];
const axes=['Left X','Left Y','Right X','Right Y'];
const directions=['Right','Up-Right','Up','Up-Left','Left','Down-Left','Down','Down-Right'];
const pct=n=>(n*100/32767).toFixed(2)+'%';
const fmt=n=>n<1000?Math.round(n)+' ms':(n/1000).toFixed(2)+' s';
const clone=s=>({flags:s.flags,center:[...s.center],soft:[...s.soft],rim:s.rim.map(a=>[...a])});
const layout=`
  <p id="labGuard" class="tune-invalid" hidden></p>
  <section id="labWizard">
    <div class="lab-methods" role="group" aria-label="Calibration method">
      <button type="button" id="labGalaxy" aria-pressed="true">Galaxy Calibration</button>
      <button type="button" id="labFactory" aria-pressed="false">Factory Calibration</button>
    </div>
    <div id="labFactoryPanel" hidden>
      <p id="labUpgrade" hidden>Upgrade to Galaxy Firmware 0.29.3 to start calibration here, or use "Galaxy Calibration" directly.</p>
      <div id="labFactoryGuide" hidden>
        <p id="labFactoryTip">Release both sticks, click "Start Calibration", push both sticks to the edge and rotate 3 full circles, then click "Finish Calibration".</p>
        <div class="factory-stage">
          <div class="factory-pad">
            <img src="./ce40u-front.png" alt="Classic Equation Ultra (CE40U) controller front view" width="810" height="546">
            <span class="factory-stick" aria-hidden="true"><i></i></span>
            <span class="factory-stick" aria-hidden="true"><i></i></span>
          </div>
          <div class="factory-travel" hidden>
            <span>Left Stick <strong></strong></span>
            <span>Right Stick <strong></strong></span>
          </div>
        </div>
        <p id="labFactoryStatus" role="status"></p>
        <div class="factory-actions">
          <button type="button" class="button button-outline" id="labFactoryCancel" hidden>Cancel</button>
          <button type="button" class="button button-accent" id="labFactoryStart">Start Calibration</button>
        </div>
      </div>
    </div>
    <div class="tune-row" id="labGalaxyHeading">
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
  <section id="labBurst" hidden>
    <div class="tune-row"><h3>High-Speed Recording</h3><span>512 samples</span></div>
    <p>When using a stick trigger, release both sticks first and wait for the prompt before pushing.</p>
    <div class="lab-opts">
      <label>Start Mode<select id="labTrigger">
        <option value="0">Start immediately</option><option value="3277">Any axis &gt; 10%</option>
        <option value="16384">Any axis &gt; 50%</option><option value="26214">Any axis &gt; 80%</option>
      </select></label>
      <label>Record Stride<select id="labStride">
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
    <div class="lab-values" id="labValues"></div>
    <details id="labRim"><summary>View 8-direction radii &amp; current device values</summary><div id="labCompare"></div></details>
    <div class="tune-row tune-footer"><span><span id="labSaveTip"></span></span>
      <div class="tune-actions">
        <button class="button button-ghost" id="labUndo">Undo Changes</button>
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
    <div class="tune-row lab-key"><span><i></i>Before&emsp;<i></i>After</span>
      <div role="group" aria-label="Axis to view">${axes.map((name,i)=>`<button data-lab-axis="${i}">${name}</button>`).join('')}</div>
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
  el.innerHTML=`<svg viewBox="0 0 900 226" role="img" aria-label="${axes[axis]} before and after correction, Y axis range plus/minus ${max}">
    <path class="lab-grid" d="M60 20H879 M60 104H879 M60 188H879 M265 20V188 M470 20V188 M674 20V188"/>
    <g text-anchor="end"><text x="50" y="25">+${max}</text><text x="50" y="109">0</text><text x="50" y="193">−${max}</text></g>
    <text x="60" y="217">0 ms</text><text x="879" y="217" text-anchor="end">${fmt(elapsed)}</text>
    <polyline class="lab-pre" points="${points('before')}"/>
    <polyline class="lab-post" points="${points('after')}"/>
  </svg>`;
}
export function mountLab07(root,base,measure,profiles,run,runFactory) {
  root.innerHTML=layout;
  const el=id=>root.querySelector('#lab'+id);
  const group=q=>[...root.querySelectorAll(q)];
  const bits=group('[data-lab-bit]'), plots=group('[data-lab-axis]');
  let tab=0, stage=0, axis=0, profile, tune, draft, busy, tuneDirty, last, operation, noteTab=0;
  let canWriteShape=false;
  let steps, stages, endpointCapture, quick, slots;
  let factory=false, hardware, factoryRequest, factoryError='';
  const stickRings=group('.factory-stick');
  const travel=root.querySelector('.factory-travel');
  const collecting=()=>[1,2,3,10,11,12].includes(hardware?.state);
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
      ring.firstElementChild.textContent=value===100?'Complete':value+'%';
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
      'View cardinal endpoints, diagonal radii & current device values':'View 8-direction radii & current device values';
    el('Steps').classList.toggle('lab-four',version>=8);
    el('Steps').innerHTML=steps.map(([kind,name],i)=>
      `<button data-lab-step="${kind}"><b>0${i+1}</b><span>${name}</span><small></small></button>`).join('');
    stages=group('[data-lab-step]');
    stages.forEach((b,i)=>b.onclick=()=>{stage=i;render();});
    el('Guide').textContent=version>=8?'After re-measuring Center or Recenter, re-measure Endpoints and Outer Rim.':'Each of the 3 steps can be re-measured independently.';
    el('SaveHint').textContent='Export before re-measuring or disconnecting if you want to keep a recording.';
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
    el('Action').textContent=ready?'All directions covered; final values depend on full-set validation':{
      release:'Release when a candidate appears; wait for both sticks to pass before switching',
      endpoint:'Keep holding steady at the edge when a candidate appears',
      rim:'Stay along the rim and fill in missing directions'
    }[kind];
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
    const mode=steps.mode===null?'Tie':steps.mode+' units ('+steps.frequency+' times)';
    const delta=steps.changes?'Changes: '+steps.changes+' · Min non-zero step: '+steps.minimum+' units · Most common step: '+mode:'No changes';
    info.textContent=axes[axis]+' · Adjacent outputs · '+delta+
      (c.stride>1?' (Select "Every batch" to inspect individual batches.)':'')+(c.drops?' Batches dropped during capture; please re-test.':'');

  }
  function results() {
    const {capture:c,kind}=last;
    const history=el('History');
    history.hidden=records.size<2;
    history.innerHTML=[...records.keys()].map(k=>`<option value="${k}">${titleFor(k)} recording</option>`).join('');
    history.value=kind;
    el('ResultTitle').textContent=titleFor(kind)+' Recording · 512 Frames';
    el('ResultInfo').textContent=fmt(c.elapsed)+
      (c.usbHz===undefined?'':' · USB Polling Rate '+c.usbHz+' Hz · Effective updates '+Math.round(freshRate(c))+' Hz')+
      (c.drops?' · Samples dropped; please re-test.':'');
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
        <dl>${['Center X','Center Y','Return Damping'].map((label,j)=>{
          const value=s=>j<2?s.center[i*2+j]:s.soft[i];
          return `<div><dt>${label}</dt><dd>${compare(value(draft),value(original))}</dd></div>`;
        }).join('')}</dl></div>`).join('');
    el('Compare').innerHTML='<table><thead><tr><th>Direction</th><th>Left Stick</th><th>Right Stick</th></tr></thead><tbody>'+
      directions.map((name,j)=>`<tr><th scope="row">${name}</th>`+
        [0,1].map(i=>`<td>${compare(draft.rim[i][j],original.rim[i][j])}</td>`).join('')+'</tr>').join('')+
      '</tbody></table>';
  }
  function renderFactory(locked) {
    el('Galaxy').setAttribute('aria-pressed',String(!factory));
    el('Factory').setAttribute('aria-pressed',String(factory));
    el('Galaxy').disabled=el('Factory').disabled=locked;
    el('GalaxyHeading').hidden=factory;
    el('FactoryPanel').hidden=!factory;
    const state=hardware?.state??0, coverage=hardware?.coverage??0;
    const physical=[1,2,3].includes(state);
    const showGuide=hardware?.web || physical || state>=4 && state<=9;
    el('Upgrade').hidden=!!showGuide;
    el('FactoryGuide').hidden=!showGuide;
    if (!factory || !showGuide) return;
    const scanning=state===11;
    const pending=!!factoryRequest;
    const start=el('FactoryStart'), cancel=el('FactoryCancel');
    start.hidden=!hardware.web || physical;
    start.disabled=pending || busy || tuneDirty || tune.status!==7 ||
      (scanning ? coverage!==255 : collecting());
    start.textContent=state===10?'Starting…':state===12?'Saving…':scanning?'Finish Calibration':'Start Calibration';
    cancel.hidden=!scanning;
    cancel.disabled=pending || busy;
    el('FactoryTip').hidden=physical || !hardware.web;
    const watching=scanning || state===1;
    travel.hidden=!watching;
    const missing=[];
    stickRings.forEach((ring,i)=>{
      const complete=((coverage>>(4*i))&15)===15;
      if (!complete) missing.push(i?'Right Stick':'Left Stick');
      ring.classList.toggle('covered',watching && complete);
      travel.children[i].querySelector('strong').textContent=complete?'Covered':'Rotating';
    });
    const side=missing.join(' and ');
    const messages=[
      'All four profiles share this stick calibration.',
      side ? side+' has not covered full travel yet — keep rotating along the rim.' : 'Both sticks covered full travel. Finish calibration on the controller.',
      'Saving calibration…','Saving calibration…',
      'Calibration applied and awaiting controller confirmation. Replug to verify travel.',
      (side||'Stick')+' travel was insufficient. Release the sticks and retry.',
      'Calibration interrupted. Replug and try again.',
      'Save failed. Reconnect and verify controller settings.',
      'Calibration complete. Values read back from the controller match.',
      'Controller readback values differ from this calibration. Please recalibrate.',
      'Starting calibration — release both sticks.',
      side ? side+' has not covered full travel yet — keep rotating along the rim.' : 'Both sticks covered full travel. After 3 full circles, click "Finish Calibration".',
      'Saving calibration…',
      'Calibration canceled.'
    ];
    const status=el('FactoryStatus');
    status.textContent=factoryError || (tuneDirty?pendingHint():
      messages[state] || 'Unable to confirm calibration status. Please reconnect.');
    status.classList.toggle('tune-invalid',!!factoryError || [5,6,7,9].includes(state));
  }
  function showInput(trace) {
    const axes=usbGamepad(trace)?.axes;
    stickRings.forEach((ring,i)=>{
      const dot=ring.firstElementChild;
      dot.hidden=!axes;
      if (!axes) return;
      const x=axes[2*i], y=axes[2*i+1];
      const scale=35/Math.max(1,Math.hypot(x,y));
      dot.style.left=(50+x*scale)+'%';
      dot.style.top=(50+y*scale)+'%';
    });
  }
  async function sendFactory(action) {
    if (!hardware?.web || factoryRequest || busy || operation) return;
    if (!guardWrite()) return;
    const request=factoryRequest={};
    factoryError='';
    render();
    try {
      await runFactory(action);
    } catch (error) {
      if (request===factoryRequest && !error.readOnlyBlocked)
        factoryError=error.message || 'Operation failed. Reconnect the controller.';
    } finally {
      if (request===factoryRequest) {
        factoryRequest=null;
        render();
      }
    }
  }
  function pendingHint() {
    return slots?'Wait for settings to finish saving, or check the message under Controller Profiles.':'Apply or undo Stick Feel changes first.';
  }
  function render() {
    if (!profile) return;
    const lock=busy||!!operation||!!factoryRequest||collecting(), changed=!sameShape(draft,profile.shape);
    const ok=tune.status===7, rate=tune.config.rate, m=batchesPerMs(rate);
    el('Wizard').hidden=tab!==0;
    renderFactory(lock||(!factory&&(changed||pendingRim())));
    el('Quick').hidden=factory||!quick;
    el('Manual').hidden=factory||quick;
    el('Preview').hidden=tab!==0||factory||quick;
    const joint=jointEnabled();
    el('Title').textContent=quick?(joint?'Stick & Trigger Calibration':'Circle Calibration'):is08()?'Advanced Calibration':'Auto Calibration';
    el('TriggerPanel').hidden=!(slots?.profileVersion>=25);
    el('Joint').disabled=lock;
    el('TriggerMeters').hidden=!joint;
    el('QuickTip').textContent=joint?'Release triggers first. Rotate both sticks 2–3 slow circles around the edge, then pull each trigger fully 3 times as prompted.':
      'Rotate both sticks 2–3 slow circles tightly along the outer rim (together or one at a time).';
    el('QuickHint').textContent=joint?'Stick calibration saves to boot Profile '+(slots.boot||1)+'; trigger limits are shared by all 4 profiles.':
      'Release once both rings reach 100%; calibration applies automatically when settled.';
    el('Mode').hidden=!is08();
    el('Mode').disabled=lock||changed||pendingRim();
    el('Mode').textContent=quick?'Advanced Calibration':'Circle Calibration';
    el('QuickStart').disabled=lock||!ok||tuneDirty||changed||pendingRim();
    el('QuickStart').hidden=!!operation?.quick;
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
    if(tab===4 && profile.labVersion>=9) auto.sync({profile,tune,lock,reason:
      !ok?'Waiting for controller to be ready.':tuneDirty?pendingHint():
      changed?'Apply or undo your stick calibration draft first.':''});
    el('Result').hidden=!last||tab>1||(tab===0&&(factory||quick));
    const kind=steps[stage][0], needsEndpoint=is08()&&kind==='rim'&&!endpointCapture;
    stages.forEach((b,i)=>{
      b.disabled=lock;
      b.setAttribute('aria-pressed',String(i===stage));
      b.querySelector('small').textContent=done.has(steps[i][0])?'Captured':fmt(512*steps[i][2]);
    });
    el('Tip').textContent=needsEndpoint?'Capture 4-Way Endpoints in step 3 first, then fill diagonals with Outer Rim Sweep.':steps[stage][3];
    el('Start').textContent=(done.has(kind)?'Re-capture':'Capture')+' · '+fmt(512*steps[stage][2]);
    directionsView();
    el('SaveTip').textContent=profile.labVersion>=15?'Saved automatically to the current profile after applying.':'Resets to default after power cycle.';
    el('Revision').textContent=
      (switches.filter((_,i)=>profile.shape.flags&(1<<i)).map(s=>s[0]).join(', ')||'All off');
    el('Changes').textContent=pendingRim()?'Endpoints pending merge — complete Outer Rim Sweep before applying':
      changed?'Unsaved changes':'Synced';
    el('Changes').classList.toggle('lab-dirty',changed||pendingRim());
    el('Record').disabled=lock||!ok||tuneDirty;
    el('Start').disabled=el('Record').disabled||needsEndpoint;
    canWriteShape=!(lock||!changed||!validShape(draft)||tuneDirty||(!ok&&draft.flags!==0)||pendingRim());
    el('Undo').disabled=lock||(!changed&&!done.size);
    el('Reset').disabled=lock||tuneDirty||!ok||(sameShape(draft,defaultShape())&&!done.size);
    el('Trigger').disabled=el('Stride').disabled=lock;
    bits.forEach(b=>b.disabled=lock||tuneDirty||!ok);
    if (is08()) {
      const hasRim=done.has('rim')||draft.rim.some(a=>a.some(value=>value!==32767));
      bits[2].disabled=lock||tuneDirty||!ok||pendingRim()||(!hasRim&&!(draft.flags&4));
      bits[2].nextElementSibling.querySelector('small').textContent=hasRim&&!pendingRim()?
        'Corrects travel using endpoints & diagonals':'Requires 4-Way Endpoints and Outer Rim Sweep';
    } else bits[2].nextElementSibling.querySelector('small').textContent=switches[2][1];
    el('ETA').textContent='At '+rate+' kHz per axis, estimated capture '+fmt(512*Number(el('Stride').value)/m)+'. '+
      (+el('Trigger').value?'Waits up to 10 s for trigger based on pre-correction coordinates.':'Starts immediately on click.');
    el('Guard').hidden=tab>1||(tab===0&&factory)||(!tuneDirty&&ok);
    el('Guard').textContent=tuneDirty?pendingHint():'Waiting for controller to be ready.';
    el('Note').hidden=tab!==noteTab||tab>1||(tab===0&&factory)||!el('Note').textContent;
    el('Running').hidden=!operation;
    el('Cancel').hidden=operation?.writes||false;
    el('Cancel').disabled=!!operation?.control.signal.aborted;
    values();
  }
  function progress(phase,n,total) {
    el('Phase').textContent=phase==='waiting'?'Waiting for stick push trigger…':phase==='recording'?'Capturing on controller · '+n+' / '+total:
      phase==='reading'?'Capture complete — you can release. Reading · '+n+' / '+total:phase;
    if (n===undefined||phase==='waiting') el('Progress').removeAttribute('value');
    else {el('Progress').max=total;el('Progress').value=n;}
  }
  async function calibrate() {
    if (factory||collecting()||!quick||!profile||busy||operation||tuneDirty||tune.status!==7||
        pendingRim()||!sameShape(draft,profile.shape)) return;
    const job=operation={quick:true,writes:false,control:new AbortController()};
    const {signal}=job.control, current=profile, previous=tune, bank=slots, joint=jointEnabled();
    function update(state) {
      if (operation!==job||signal.aborted) return;
      showRings(state);
      if (state.ready) {
        progress(state.center?'Verifying — keep both sticks released…':'Both rings complete — release both sticks.');
        return;
      }
      const names=['Left Stick','Right Stick'].filter((_,i)=>state.sides[i].progress<100);
      const sparse=state.sides.some(s=>s.turns>=2&&s.progress<100);
      progress(names.join(' and ')+': '+(sparse?'slow down and rotate one more circle along the edge.':'keep rotating slowly along the rim.'));
    }
    note();
    showRings();
    showTriggers();
    progress(joint?'Fully release both triggers.':'Start rotating both sticks now.');
    render();
    try {
      const {shape,limits}=await run(async device=>{
        const rest=joint ? await captureRest(device,previous.mode,signal) : null;
        progress('Rotate both sticks 2–3 slow circles along the edge, then release when full.');
        const boundaries=bank ? [bank.values[5],bank.values[23+5]] : [];
        const shape=await captureCircles(device,current,previous,signal,update,boundaries);
        if (!joint) return {shape};
        progress('Pull LT and RT fully 3 times each, releasing completely between pulls.');
        const limits=await capturePresses(device,previous.mode,rest,signal,(values,counts)=>{
          showTriggers(values,counts);
          if (counts.every(count=>count===3)) progress('Release both triggers — verifying zero point.');
        });
        return {shape,limits};
      },job.control);
      if (operation!==job||signal.aborted) return;
      if (profile.revision!==current.revision||tune.revision!==previous.revision)
        throw new Error('Controller settings changed. Please recalibrate.');
      if (joint) {
        if (!guardWrite()) {
          note('Read-Only Lock is ON — calibration was not saved to the controller.',true);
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
        if (!guardWrite()) {
          note('Read-Only Lock is ON — calibration was not written to the controller.',true);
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
      note(joint?'Stick and trigger calibration complete and saved to controller.':profile.labVersion>=15?
        'Calibration complete and saved to controller.':'Calibration complete and applied. Resets to default after power cycle.');
    } catch (error) {
      if (operation!==job) return;
      showRings();
      showTriggers();
      note(signal.aborted?'Calibration canceled.':error.message||'Calibration failed. Please retry.',!signal.aborted);
    } finally {
      if (operation===job) {operation=null;render();}
    }
  }
  async function operate(kind) {
    if (!profile||busy||operation||tuneDirty) return;
    if (is08()&&((kind==='rim'&&!endpointCapture)||(kind==='apply'&&pendingRim()))) return;
    let complete=false;
    const writes=kind==='apply';
    if (writes && !guardWrite()) return;
    const job=operation={writes,control:new AbortController()};
    const {signal}=job.control, current=profile, prev=tune, requested=clone(draft);
    const rate=prev.config.rate;
    const trigger=kind==='burst'?+el('Trigger').value:0;
    const stride=kind==='burst'?+el('Stride').value:steps[stage][2]*batchesPerMs(rate);
    const follow=is08()&&['release','endpoint','rim'].includes(kind);
    const previous=coverage.get(kind);
    if (follow) coverage.delete(kind);
    const onFrames=follow?frames=>{
      if (job!==operation||signal.aborted) return;
      coverage.set(kind,calibrationProgress08(kind,frames,rate,stride,requested));
      directionsView();
    }:undefined;
    note();
    progress(writes?'Applying calibration…':'Preparing capture…');
    render();
    try {
      const result=await run(device=>{
        if (writes) {
          if (!guardWrite()) throw Object.assign(new Error('Read-Only Lock is ON'), { readOnlyBlocked: true });
          return writeShape(device,requested,current.revision,signal,current.labVersion);
        }
        return capture07(device,{stride,rate,labVersion:current.labVersion,revision:current.revision,tuneRevision:prev.revision,trigger,signal,onFrames,
          onProgress:(...args)=>{if(job===operation&&!signal.aborted)progress(...args);}});
      },job.control,writes);
      if (job!==operation) return;
      if (signal.aborted) throw new DOMException('Canceled','AbortError');
      if (writes) {
        profile=result;
        draft=clone(result.shape);
        note(profile.labVersion>=15?'Calibration applied and saved to controller.':'Calibration applied.');
      } else {
        last={kind,capture:result,tune:prev,profile:current};
        if (is08()) records.set(kind,last);
        results();
        if (kind==='burst') note('Read all 512 frames. Select an axis to inspect or export CSV.');
        else {
          const next=is08()?analyzeCalibration08(kind,result,requested,endpointCapture):
            analyzeCalibration(kind,result,requested);
          if (!validShape(next.shape)) throw new Error('Calibration parameters out of range. Please re-measure.');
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
          complete=!pendingRim();
          note([next.summary,...next.details,pendingRim()?'Continue capturing the outer rim.':'Auto-applying when writes are unlocked.'].join('\n'));
        }
      }
    } catch(e) {
      if(job!==operation) return;
      if (follow&&signal.aborted) {
        if (previous) coverage.set(kind,previous);
        else coverage.delete(kind);
      }
      const kept=follow&&done.has(kind)?' This re-measure did not update the draft; the previous result was kept.':'';
      note(signal.aborted?'Canceled; existing parameters are unchanged.':(e.message||'Operation failed. Please reconnect.')+kept,!signal.aborted);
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
      note('Center Offset Calibration toggle changed; draft endpoints and rim were cleared. Re-measure steps 3 and 4, or undo.');
    }
    syncShape();
  });
  plots.forEach((b,i)=>b.onclick=()=>{axis=i;graph();});
  el('Stride').onchange=el('Trigger').onchange=render;
  el('Galaxy').onclick=()=>{factory=false;render();};
  el('Factory').onclick=()=>{factory=true;factoryError='';showInput(null);render();};
  el('FactoryStart').onclick=()=>sendFactory(hardware?.state===11?'finish':'start');
  el('FactoryCancel').onclick=()=>sendFactory('cancel');
  el('Mode').onclick=()=>{
    quick=!quick;
    note();
    showRings();
    render();
  };
  el('QuickStart').onclick=calibrate;
  el('Start').onclick=()=>operate(steps[stage][0]);
  el('Record').onclick=()=>operate('burst');
  el('Cancel').onclick=()=>{
    if (!operation||operation.writes) return;
    operation.control.abort();
    progress('Canceling capture…');
    render();
  };
  el('Undo').onclick=()=>{
    draft=clone(profile.shape);clearSteps();stage=0;note('Calibration draft reverted.');render();
  };
  el('Reset').onclick=()=>{
    if (!confirmDestructive('Reset stick calibration to factory defaults? This will overwrite your saved calibration on the controller.')) return;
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
    link.download='CE40U-U2-'+last.kind+'-512-'+Date.now()+'.csv';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  return {
    showInput,
    get factoryOpen() {return tab===0 && factory && !!hardware?.web && !document.hidden;},
    get calibrationOpen() {return tab===0 && !!profile;},
    // The app uses this as the per-connection unlock for the other
    // calibration methods. State 8 is the firmware's verified completion.
    get factoryComplete() {return hardware?.state===8;},
    select(index) {
      // Classic firmware keeps the original calibration inside tab 0.
      // Selecting tab 8 from the shared navigation opens that panel directly.
      if (index===8) {
        if (profile) { tab=0; factory=true; render(); }
        return;
      }
      if (profile && tab!==index) {
        tab=index;
        render();
      }
    },
    sync(snapshot,v,locked,changed,bank,physical) {
      slots=bank;
      if (physical?.state!==hardware?.state) factoryError='';
      hardware=physical;
      root.hidden=!snapshot;
      if (!snapshot) {
        auto.disconnect();
        latency.disconnect();
        operation=last=profile=draft=tune=null;
        factory=false;
        factoryRequest=null;
        showInput(null);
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
      if (collecting() && !operation) factory=true;
      const newShape=!profile||profile.revision!==snapshot.revision||!sameShape(profile.shape,snapshot.shape);
      if (newShape||tune.revision!==v.revision) {
        draft=clone(snapshot.shape);
        if (!operation?.writes) {
          if (factory) note();
          else if (profile && (tab<2 || done.size || pendingRim())) note('Controller settings changed. Previous calibration draft was discarded; please re-measure.',true);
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
