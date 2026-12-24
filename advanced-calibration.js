import {batchesPerMs} from './u2-codec.js';
import {capture07, defaultShape, sameShape, validFormat, writeShape} from './u2-lab07.js';
import {writeShape as writeLegend} from './legend-shape.js';
import {DIRECTIONS, SIDES, signed, percent} from './u2-analysis.js';
import {analyzeCalibration08, calibrationProgress08} from './u2-analysis08.js';

const steps=[
  {kind:'center',name:'Resting Center',ms:4,tip:'Set the controller flat on a table, let go of both sticks, and leave them still.'},
  {kind:'release',name:'4-Way Recenter',ms:32,tip:'Push both sticks together right, up, left, and down to the rim. Hold half a second, release, and wait 1 second before the next direction.'},
  {kind:'endpoint',name:'4-Way Endpoint',ms:32,tip:'Push both sticks together right, up, left, and down to the rim. Hold steady on each edge for at least half a second.'},
  {kind:'rim',name:'8-Way Rim',ms:16,tip:'Press both sticks firmly against the outer rim and spin two slow, even circles. Release when prompted.'}
];
const switches=[
  ['Center Offset','Reduces resting stick drift'],
  ['Return Damping','Helps sticks settle cleanly at center'],
  ['Rim Calibration','Scales outer edge reach by direction'],
  ['Circular Cap','Clamps diagonal push to a circle']
];
const factoryEdge=29439; // Both 0.3 builds use the 115/128 factory knot.

function defaults(factoryGain) {
  const shape=defaultShape();
  if (factoryGain) {
    shape.flags=4;
    for (const row of shape.rim) row.fill(factoryEdge);
  }
  return shape;
}

export function mountAdvanced(root,run,legend,showRecord) {
  root.innerHTML=`
    <p id="labAdvancedUpgrade" hidden>This Ultimate Legend firmware only supports Factory Calibration. Update to the latest 0.3 build on the official updater to enable Advanced Calibration (if the version number matches, reinstall it).</p>
    <div id="labAdvancedGuide">
      <div class="tune-row"><h3>Advanced Calibration</h3><span id="labChanges"></span></div>
      <div class="cal-steps" role="group" aria-label="Calibration steps">
        ${steps.map(step=>`<button type="button" aria-pressed="false">${step.name}<small></small></button>`).join('')}
      </div>
      <div class="cal-guide">
        <div>
          <p id="labTip"></p>
          <div id="labDirections"></div>
        </div>
        <button class="button button-accent" id="labStart">Start Capture</button>
        <button class="button button-outline" id="labStop" hidden>Cancel Capture</button>
      </div>
      <div id="labCapture" hidden>
        <span id="labCapturePhase" role="status"></span>
        <progress max="512" value="0" aria-label="Capture progress"></progress>
      </div>
      <p id="labFeedback" role="status"></p>
      <div class="cal-options">
        ${switches.map(([label,hint])=>`<label><input type="checkbox"><span>${label}<small>${hint}</small></span></label>`).join('')}
      </div>
      <details class="cal-values"><summary>View calibration values</summary>
        ${SIDES.map(side=>`<div><strong>${side}</strong><p></p></div>`).join('')}
      </details>
      <div class="tune-row cal-footer">
        <span id="labSaveTip"></span>
        <div class="tune-actions">
          <button class="button button-ghost" id="labReset">Restore Default</button>
          <button class="button button-outline" id="labUndo">Undo Changes</button>
          <button class="button button-accent" id="labApply">Apply Calibration</button>
        </div>
      </div>
    </div>`;
  const el=id=>root.querySelector('#lab'+id);
  const tabs=[...root.querySelectorAll('.cal-steps button')];
  const bits=[...root.querySelectorAll('.cal-options input')];
  const values=root.querySelectorAll('.cal-values p');
  const progress=root.querySelector('progress');
  const completed=new Map();
  let profile,tune,slot,locked,reason,draft,operation;
  let stage=0, factoryGain=false;

  function note(message='',error=false) {
    el('Feedback').textContent=message;
    el('Feedback').classList.toggle('tune-invalid',error);
  }
  function reset(shape) {
    draft={...shape};
    stage=0;
    completed.clear();
    showRecord(null);
    note();
  }
  function clearFrom(index) {
    for (const step of steps.slice(index)) completed.delete(step.kind);
  }
  function directions(coverage) {
    const panel=el('Directions');
    panel.hidden=stage===0;
    if (panel.hidden) return;
    const labels=stage===3 ? DIRECTIONS : DIRECTIONS.filter((_,i)=>i%2===0);
    panel.innerHTML=SIDES.map((side,i)=>{
      const marks=i ? coverage?.right : coverage?.left;
      return `<div>${side}${labels.map((name,j)=>{
        const level=marks?.[j] || 0;
        return `<span data-level="${level}">${name}${level===2?' ✓':''}</span>`;
      }).join('')}</div>`;
    }).join('');
  }
  function render() {
    const unsupported=legend && profile.factoryOnly;
    el('AdvancedUpgrade').hidden=!unsupported;
    el('AdvancedGuide').hidden=!!unsupported;
    if (unsupported) return;
    const step=steps[stage];
    const pending=completed.has('endpoint') && !completed.has('rim');
    const needsEndpoint=stage===3 && !completed.has('endpoint');
    const changed=!sameShape(profile.shape,draft,legend);
    const busy=locked || !!operation;
    const blocked=busy || !!reason;
    const hasRim=completed.has('rim') || draft.rim.some(row=>row.some(v=>v!==32767));
    const noReference=factoryGain && !(draft.flags&5);
    tabs.forEach((button,index)=>{
      button.disabled=busy;
      button.setAttribute('aria-pressed',String(stage===index));
      const item=steps[index];
      button.querySelector('small').textContent=completed.has(item.kind)?'Captured':(512*item.ms/1000).toFixed(1)+' s';
    });
    el('Tip').textContent=reason || (needsEndpoint?'Capture 4-Way Endpoint first before measuring 8-Way Rim.':step.tip);
    el('Start').hidden=!!operation;
    el('Start').textContent=completed.has(step.kind)?'Recapture':'Start Capture';
    el('Start').disabled=blocked || needsEndpoint;
    el('Capture').hidden=el('Stop').hidden=!operation || operation.writes;
    el('Stop').disabled=!!operation?.control.signal.aborted;
    if (!operation) directions(completed.get(step.kind)?.coverage);
    el('Changes').textContent=pending?'Finish 8-Way Rim capture':changed?'Unapplied changes':'Synced';
    el('SaveTip').textContent=noReference?'Enable at least one of Center Offset or Rim Calibration.':
      profile.labVersion>=15?'Saves to Profile '+slot+' and loads automatically on boot.':'Resets after power off.';
    el('Apply').disabled=blocked || pending || noReference || !changed || !validFormat(draft,profile.labVersion,legend);
    el('Undo').disabled=busy || (!changed && !completed.size);
    el('Reset').disabled=busy || (!completed.size && sameShape(draft,defaults(factoryGain),legend));
    bits.forEach((bit,i)=>{
      bit.checked=!!(draft.flags&(1<<i));
      bit.disabled=busy || (i===2 && (pending || (!hasRim && !bit.checked))) ||
        (i===1 && !draft.soft.some(Boolean) && !bit.checked && !completed.has('release'));
    });
    values.forEach((p,i)=>{
      const center=draft.center.slice(2*i,2*i+2);
      p.textContent='Center X '+signed(center[0])+', Y '+signed(center[1])+' · Return '+percent(draft.soft[i])+
        '\n'+draft.rim[i].map((value,j)=>DIRECTIONS[j]+' '+percent(value)).join('　');
    });
  }

  function analyze(step,record) {
    const endpoint=completed.get('endpoint')?.capture;
    const result=analyzeCalibration08(step.kind,record.capture,draft,endpoint,legend,legend);
    const next=result.shape;
    if (stage<2) {
      // A new center invalidates measured endpoints, but the factory gain
      // is a constant, independent of the old center.
      next.flags|=draft.flags&8;
      if (step.kind==='release') next.flags|=2;
      if (factoryGain) {
        next.rim=defaults(true).rim;
        next.flags|=4;
      }
    }
    if (!legend && next.center.some(n=>Math.abs(n)>1638))
      throw Error('Classic CE40U center offset exceeds 5%. Run Factory Calibration first.');
    if (!validFormat(next,profile.labVersion,legend))
      throw Error('Measured travel is outside the supported range. Run Factory Calibration first.');
    clearFrom(stage+1);
    completed.set(step.kind,{...record,coverage:result.progress});
    draft=next;
    if (stage<steps.length-1) stage++;
    note(step.name+' captured. '+result.details.join('. '));
  }

  async function operate(writes) {
    if (operation || locked || reason || (writes?el('Apply'):el('Start')).disabled) return;
    const job=operation={control:new AbortController(),writes};
    const {signal}=job.control;
    const current=profile, settings=tune, requested=draft, step=steps[stage];
    const rate=settings.config.rate, stride=step.ms*batchesPerMs(rate);
    const onFrames=frames=>{
      if (operation===job && !signal.aborted)
        directions(calibrationProgress08(step.kind,frames,rate,stride,requested,legend,legend));
    };
    const onProgress=(phase,n)=>{
      if (operation!==job || signal.aborted) return;
      progress.value=n;
      el('CapturePhase').textContent=phase==='reading'?'Release the sticks — reading…':
        'Capturing · '+Math.ceil((512-n)*step.ms/1000)+' s left';
    };
    note(writes?'Saving calibration…':'');
    if (!writes) { directions(); onProgress('recording',0); }
    render();
    try {
      const write=legend ? writeLegend : writeShape;
      const data=await run(device=>writes ?
        write(device,requested,current.revision,signal,current.labVersion) :
        capture07(device,{rate,stride,revision:current.revision,tuneRevision:settings.revision,
          labVersion:current.labVersion,signal,onProgress,onFrames}),job.control,writes);
      if (operation!==job) return;
      signal.throwIfAborted();
      if (writes) {
        reset(data.shape);
        note(current.labVersion>=15?'Calibration saved to Profile '+slot+' and verified from readback.':'Calibration applied.');
      } else {
        const record={kind:step.kind,capture:data,profile:current,tune:settings};
        showRecord(record,step.name);
        analyze(step,record);
      }
    } catch (error) {
      if (operation===job) note(signal.aborted?'Capture canceled.':error.message,!signal.aborted);
    } finally {
      if (operation===job) { operation=null; render(); }
    }
  }

  tabs.forEach((button,index)=>button.onclick=()=>{
    stage=index;
    const step=steps[index];
    showRecord(completed.get(step.kind),step.name);
    note();
    render();
  });
  bits.forEach((bit,i)=>bit.onchange=()=>{
    draft.flags=bit.checked ? draft.flags|(1<<i) : draft.flags&~(1<<i);
    if (i===0) {
      clearFrom(2);
      draft.rim=defaults(factoryGain).rim;
      draft.flags=factoryGain ? draft.flags|4 : draft.flags&~4;
      if (stage===3) stage=2;
      showRecord(null);
      note('Center reference changed, so outer rim was reset to defaults. Recapture Endpoint and Rim if customizing.');
    } else note();
    render();
  });
  el('Undo').onclick=()=>{reset(profile.shape);render();};
  el('Reset').onclick=()=>{reset(defaults(factoryGain));render();};
  el('Start').onclick=()=>operate(false);
  el('Apply').onclick=()=>operate(true);
  el('Stop').onclick=()=>{operation?.control.abort();render();};

  return {
    sync(next,settings,busy,guard,targetSlot,calibrating) {
      const changed=!profile || profile.revision!==next.revision || tune.revision!==settings.revision ||
        tune.config.rate!==settings.config.rate || slot!==targetSlot || !sameShape(profile.shape,next.shape,legend);
      profile=next;
      tune=settings;
      slot=targetSlot;
      locked=busy;
      reason=guard;
      factoryGain=tune.firmware==='0.3' || (legend && profile.factoryState!==undefined) ||
        profile.shape.rim.flat().every(v=>v===factoryEdge);
      if (changed || calibrating) {
        if (operation && !operation.writes) operation.control.abort();
        reset(profile.shape);
      }
      if (!root.hidden) render();
    },
    disconnect() {
      operation?.control.abort();
      operation=profile=tune=draft=null;
      completed.clear();
    }
  };
}
