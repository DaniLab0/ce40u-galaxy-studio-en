import {sourceName,withLayers} from './center041.js?v=45';
import {batchesPerMs} from './u2-codec.js?v=45';
import {capture07, defaultShape, sameShape, validFormat, writeShape} from './u2-lab07.js?v=45';
import {writeShape as writeLegend} from './legend-shape.js?v=45';
import {DIRECTIONS, SIDES, signed, percent} from './u2-analysis.js?v=45';
import {analyzeCalibration08, calibrationProgress08} from './u2-analysis08.js?v=45';

const steps=[
  {kind:'center',name:'Resting Center',ms:4,title:'Release both sticks',tip:'Set the controller flat on a table and leave it still for 2 seconds after starting.'},
  {kind:'release',name:'4-Way Recenter',ms:32,title:'Push to edge, then release',tip:'Push both sticks together right, up, left, and down. Wait for the release prompt each time and let the sticks return on their own.'},
  {kind:'endpoint',name:'4-Way Endpoint',ms:32,title:'Push to edge and hold',tip:'Push both sticks together right, up, left, and down. Wait for the next direction prompt before moving on.'},
  {kind:'rim',name:'8-Way Rim',ms:16,title:'Trace two slow circles',tip:'After starting, spin both sticks together along the rim (~4 seconds per circle). Release when prompted.'}
];
const axes=DIRECTIONS.filter((_,i)=>i%2===0);
const switchBits=[0,2,3];
const switches=[
  ['Center Offset','Reduces resting stick drift'],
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
      <dialog id="labAdvancedNotice" class="cal-notice" aria-labelledby="labAdvancedNoticeTitle" aria-describedby="labAdvancedNoticeText labAdvancedNoticeTip">
        <h2 id="labAdvancedNoticeTitle">Advanced Calibration: first two steps are enough</h2>
        <p id="labAdvancedNoticeText">Let both sticks return naturally while resting. If 4-Way Recenter doesn't pass, you can recapture it or apply the passing Resting Center first.</p>
        <p id="labAdvancedNoticeTip">Once <strong>Resting Center</strong> and <strong>4-Way Recenter</strong> pass, you can click <strong>Apply Calibration</strong>. The last two steps (<strong>4-Way Endpoint</strong> and <strong>8-Way Rim</strong>) are optional.</p>
        <form method="dialog"><button class="button button-accent" autofocus>Got it</button></form>
      </dialog>
      <div class="tune-row"><h3>Advanced Calibration</h3><span id="labChanges"></span></div>
      <p id="labCenterInfo" hidden></p>
      <div class="cal-steps" role="group" aria-label="Calibration steps">
        ${steps.map(step=>`<button type="button" aria-pressed="false">
          <span class="cal-number" aria-hidden="true"></span><span>${step.name}<small></small></span>
        </button>`).join('')}
      </div>
      <div class="cal-guide">
        <div class="cal-demo" aria-hidden="true">
          ${SIDES.map(side=>`<div><span class="cal-stick"></span>${side}</div>`).join('')}
        </div>
        <div role="status" aria-atomic="true">
          <strong id="labAction"></strong>
          <p id="labTip"></p>
        </div>
        <button class="button button-accent" id="labStart" aria-describedby="labAction labTip">Start Capture</button>
        <button class="button button-outline" id="labStop" hidden>Cancel Capture</button>
        <div id="labCapture" hidden>
          <progress max="512" value="0" aria-label="Capture progress"></progress>
          <span id="labCapturePhase"></span>
        </div>
        <div id="labDirections" hidden></div>
        <p id="labFeedback" role="status"></p>
      </div>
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
  const sticks=root.querySelectorAll('.cal-stick');
  const bits=[...root.querySelectorAll('.cal-options input')];
  const values=root.querySelectorAll('.cal-values p');
  const progress=root.querySelector('progress');
  const completed=new Map();
  let profile,tune,slot,locked,reason,draft,operation,failed;
  let stage=0, factoryGain=false, saved=false;

  function note(message='',error=false) {
    failed=null;
    saved=false;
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
  function cue(title,tip,angle=null,move=[true,true]) {
    if (el('Action').textContent!==title) el('Action').textContent=title;
    if (el('Tip').textContent!==tip) el('Tip').textContent=tip;
    sticks.forEach((stick,i)=>{
      stick.classList.toggle('pushed',angle!==null && move[i]);
      stick.style.setProperty('--direction',(angle??0)+'deg');
    });
  }
  function directions(coverage) {
    const panel=el('Directions');
    panel.hidden=stage===0 || !coverage?.left.length;
    if (panel.hidden) return;
    const labels=stage===3 ? DIRECTIONS : axes;
    panel.classList.toggle('cal-rim',stage===3);
    panel.innerHTML=SIDES.map((side,i)=>{
      const marks=i ? coverage.right : coverage.left;
      return `<div><strong>${side}</strong>${labels.map((name,j)=>{
        const level=marks[j];
        return `<span data-level="${level}">${name}${level===2?' ✓':''}</span>`;
      }).join('')}</div>`;
    }).join('');
  }
  function guideAxes(job,step,n) {
    // Older boards can only return the direction samples after recording.
    if (profile.labVersion===7) {
      const index=Math.floor(n/128);
      if (n%128>=64) cue('Release both sticks','Let both sticks return to center and wait for the next prompt.');
      else cue('Push both sticks '+axes[index],'Hold steady on the rim until prompted to release.',-90*index);
      return;
    }
    const {left=[],right=[]}=job.coverage??{};
    const index=axes.findIndex((_,i)=>left[i]!==2 || right[i]!==2);
    if (index<0) {
      cue('All 4 directions recorded','Release both sticks and wait for the countdown to finish.');
      return;
    }
    const move=[left[index]!==2,right[index]!==2];
    const who=move.every(Boolean)?'Both sticks':SIDES[move.indexOf(true)];
    const direction=axes[index];
    const release=step.kind==='release';
    if (release && left[index] && right[index]) {
      if (job.releasing!==index) {
        job.releasing=index;
        job.releaseAt=n;
      }
      if ((n-job.releaseAt)*step.ms<1500) {
        cue('Release both sticks','Let them return on their own and wait for the checkmark.');
        return;
      }
      cue(who+' — push '+direction+' again','Push all the way, then let go completely and wait 1 second.',-90*index,move);
      return;
    }
    cue(who+' — push '+direction+' to rim',release?'Wait for the "Release" prompt before letting go.':'Hold steady on the edge until the checkmark appears.',-90*index,move);
  }
  function showInstructions(step,needsEndpoint,changed) {
    if (reason) return cue('Waiting to start',reason);
    if (saved) return cue('Calibration applied','You can check stick travel in Outer Rim Test.');
    if (needsEndpoint) return cue('Finish 4-Way Endpoint first','Click 4-Way Endpoint above to capture it, then come back to spin the rim.');
    if (failed) return cue(step.name+' failed',failed.message);
    if (completed.has(step.kind) && step.kind==='rim') {
      return cue('8-Way Rim captured',changed?'Click Apply Calibration below to save.':'Values already match current calibration.');
    }
    cue(step.title,step.tip);
  }
  function resetValues() {
    const clean=defaults(factoryGain);
    return draft?.layers ? withLayers(clean,{manual:draft.layers.manual,advanced:[null,null],enabled:true}) : clean;
  }
  function hasChanges() {
    return !sameShape(profile.shape,draft,legend);
  }
  function needsRim() {
    return completed.has('endpoint') && !completed.has('rim');
  }
  function canApply() {
    return !locked && !operation && !reason && !(legend && profile.factoryOnly) && !needsRim() &&
      (!factoryGain || (draft.flags&5)) && (hasChanges() || (profile.shape.flags&2)) &&
      validFormat(draft,profile.labVersion,legend);
  }
  function render() {
    const unsupported=legend && profile.factoryOnly;
    el('AdvancedUpgrade').hidden=!unsupported;
    el('AdvancedGuide').hidden=!!unsupported;
    if (unsupported) return;
    const step=steps[stage];
    const pending=needsRim();
    const needsEndpoint=stage===3 && !completed.has('endpoint');
    const changed=hasChanges();
    const busy=locked || !!operation;
    const blocked=busy || !!reason;
    const hasRim=completed.has('rim') || draft.rim.some(row=>row.some(v=>v!==32767));
    const noReference=factoryGain && !(draft.flags&5);
    tabs.forEach((button,index)=>{
      button.disabled=busy;
      button.setAttribute('aria-pressed',String(stage===index));
      const item=steps[index];
      const done=completed.has(item.kind);
      button.querySelector('.cal-number').textContent=done?'✓':index+1;
      button.querySelector('small').textContent=done?'Captured':(512*item.ms/1000).toFixed(1)+' s';
    });
    el('Start').hidden=!!operation;
    const repeat=saved || completed.has(step.kind);
    el('Start').textContent=failed?'Retry Step':repeat?'Recapture':'Start Capture';
    el('Start').classList.toggle('button-outline',repeat && !failed);
    el('Start').classList.toggle('button-accent',!repeat || !!failed);
    el('Action').classList.toggle('tune-invalid',!!failed);
    el('Start').disabled=blocked || needsEndpoint;
    el('Capture').hidden=el('Stop').hidden=!operation || operation.writes;
    el('Stop').disabled=!!operation?.control.signal.aborted;
    if (!operation) {
      showInstructions(step,needsEndpoint,changed);
      directions(failed ? failed.coverage : completed.get(step.kind)?.coverage);
    }
    el('Changes').textContent=pending?'Finish 8-Way Rim capture':changed?'Unapplied changes':'Synced';
    el('SaveTip').textContent=noReference?'Enable at least one of Center Offset or Rim Calibration.':
      profile.labVersion>=15?'Saves to Profile '+slot+' and loads automatically on boot.':'Resets after power off.';
    const legacySoft=!!(profile.shape.flags&2);
    if (legacySoft) el('SaveTip').textContent+=' Applying will remove legacy Return Damping on both sticks.';
    const layered=!!draft.layers;
    el('CenterInfo').hidden=!layered;
    if (layered) {
      const manualSides=SIDES.filter((_,i)=>draft.layers.manual[i]);
      el('CenterInfo').textContent=manualSides.length
        ? 'Active center uses Custom Center on '+manualSides.join(', ')+'. Advanced Calibration results stay saved underneath and return if Custom Center is cleared.'
        : 'Two-layer center active (±15% per axis). Custom Center takes priority if set; clearing it restores Advanced Calibration center.';
    }
    el('Reset').textContent=layered?'Clear Advanced Center':'Restore Default';
    el('Apply').disabled=!canApply();
    el('Undo').disabled=busy || (!changed && !completed.size);
    el('Reset').disabled=busy || (!completed.size && sameShape(draft,resetValues(),legend));
    bits.forEach((bit,index)=>{
      const i=switchBits[index];
      const hasAdv=layered && draft.layers.advanced.some(Boolean);
      const label=bit.parentElement?.querySelector('span');
      if (i===0 && layered) {
        bit.checked=draft.layers.enabled && hasAdv;
        bit.disabled=busy || !hasAdv;
        if (label) {
          label.firstChild.textContent='Advanced Center Offset';
          const small=label.querySelector('small');
          if (small) small.textContent=hasAdv?'Restored automatically if Custom Center is cleared':'Run Resting Center or 4-Way Recenter first';
        }
      } else {
        bit.checked=!!(draft.flags&(1<<i));
        bit.disabled=busy || (i===2 && (pending || (!hasRim && !bit.checked)));
        if (i===0 && label) {
          label.firstChild.textContent=switches[0][0];
          const small=label.querySelector('small');
          if (small) small.textContent=switches[0][1];
        }
      }
    });
    values.forEach((p,i)=>{
      const center=draft.center.slice(2*i,2*i+2);
      const source=draft.layers ? ' ('+sourceName(draft,i)+(draft.layers.manual[i] && draft.layers.advanced[i] ? '; Advanced backup X '+signed(draft.layers.advanced[i].xy[0])+', Y '+signed(draft.layers.advanced[i].xy[1]) : '')+')' : '';
      p.textContent='Center X '+signed(center[0])+', Y '+signed(center[1])+source+
        '\n'+draft.rim[i].map((value,j)=>DIRECTIONS[j]+' '+percent(value)).join('  ');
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
      if (factoryGain) {
        next.rim=defaults(true).rim;
        next.flags|=4;
      }
    }
    if (!legend && !next.layers && next.center.some(n=>Math.abs(n)>1638))
      throw Error('Classic CE40U center offset exceeds 5%. Run Factory Calibration first.');
    if (!validFormat(next,profile.labVersion,legend))
      throw Error('Measured travel is outside the supported range. Run Factory Calibration first.');
    clearFrom(stage+1);
    completed.set(step.kind,{...record,coverage:result.progress});
    draft=next;
    if (stage<steps.length-1) {
      stage++;
      if (next.layers && stage<=2 && next.layers.manual.some(Boolean))
        note(step.name+' captured under Custom Center. Clear Custom Center to use the Advanced Center immediately, or click Apply Calibration to store it.');
      else if (step.kind==='release' && completed.has('center'))
        note('4-Way Recenter captured. First two steps are done — you can click Apply Calibration now, or continue to adjust the outer rim.');
      else note(step.name+' captured. Proceed to '+steps[stage].name+'.');
    } else note();
  }

  async function operate(writes) {
    if (operation || locked || reason || (writes ? !canApply() : el('Start').disabled)) return;
    const job=operation={control:new AbortController(),writes};
    const {signal}=job.control;
    const current=profile, settings=tune, requested=writes?{...draft,flags:draft.flags&~2,soft:[0,0]}:draft, step=steps[stage];
    const rate=settings.config.rate, stride=step.ms*batchesPerMs(rate);
    const onFrames=frames=>{
      if (operation!==job || signal.aborted) return;
      job.coverage=calibrationProgress08(step.kind,frames,rate,stride,requested,legend,legend);
      directions(job.coverage);
      if (!job.reading && (step.kind==='release' || step.kind==='endpoint'))
        guideAxes(job,step,frames.length);
    };
    const onProgress=(phase,n)=>{
      if (operation!==job || signal.aborted) return;
      job.reading=phase==='reading' || n===512;
      progress.value=job.reading?512:n;
      if (job.reading) {
        cue('Release sticks now','Checking captured data.');
        el('CapturePhase').textContent='Reading…';
        return;
      }
      el('CapturePhase').textContent=((512-n)*step.ms/1000).toFixed(1)+' s left';
      if (step.kind==='center') cue('Hold still','Take your hands off both sticks until the countdown ends.');
      else if (step.kind==='rim') cue('Trace outer rim slowly','Follow the guide for two circles until prompted to release.',720*n/512);
      else if (current.labVersion===7 || !job.coverage) guideAxes(job,step,n);
    };
    note(writes?'Saving calibration…':'');
    if (writes) {
      cue('Applying calibration','Keep the controller connected.');
    } else {
      directions();
      cue('Get ready','Release both sticks and wait for the prompt before moving.');
      progress.value=0;
      el('CapturePhase').textContent='Preparing…';
    }
    render();
    try {
      const write=legend ? writeLegend : writeShape;
      const data=await run(device=>writes ?
        write(device,requested,current.revision,signal,current.labVersion) :
        capture07(device,{rate,stride,revision:current.revision,tuneRevision:settings.revision,
          labVersion:current.labVersion,isolated:!!current.shape.layers,signal,onProgress,onFrames}),job.control,writes);
      if (operation!==job) return;
      signal.throwIfAborted();
      if (writes) {
        reset(data.shape);
        note(current.labVersion>=15?'Calibration saved to Profile '+slot+' and verified from readback.':'Calibration applied.');
        saved=true;
      } else {
        const record={kind:step.kind,capture:data,profile:current,tune:settings};
        showRecord(record,step.name);
        analyze(step,record);
      }
    } catch (error) {
      if (operation!==job) return;
      if (signal.aborted) note('Capture canceled.');
      else if (writes) {
        note(error.message,true);
        return error.message;
      } else {
        note(current.shape.layers && step.kind==='release' && completed.has('center')
          ? '4-Way Recenter did not pass — you can retry, or apply the passing Resting Center.'
          : completed.has(step.kind)?'Kept the previous successful capture.':'');
        failed={message:error.message,coverage:job.coverage};
      }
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
  bits.forEach((bit,index)=>bit.onchange=()=>{
    const i=switchBits[index];
    if (i===0 && draft.layers) {
      draft=withLayers(draft,{enabled:bit.checked});
    } else {
      draft.flags=bit.checked ? draft.flags|(1<<i) : draft.flags&~(1<<i);
    }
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
  function undo() {
    if (!profile || locked || operation) return;
    reset(profile.shape);
    render();
  }
  el('Undo').onclick=undo;
  el('Reset').onclick=()=>{reset(resetValues());render();};
  el('Start').onclick=()=>operate(false);
  el('Apply').onclick=()=>operate(true);
  el('Stop').onclick=()=>{operation?.control.abort();render();};

  return {
    get hasDraft() {
      return !!profile && (hasChanges() || needsRim());
    },
    get canApply() { return !!profile && canApply(); },
    apply:()=>operate(true),
    undo,
    sync(next,settings,busy,guard,targetSlot,calibrating) {
      const changed=!profile || profile.revision!==next.revision || tune.revision!==settings.revision ||
        tune.config.rate!==settings.config.rate || slot!==targetSlot || !sameShape(profile.shape,next.shape,legend);
      profile=next;
      tune=settings;
      slot=targetSlot;
      locked=busy;
      reason=guard;
      factoryGain=!!profile.shape.layers || tune.firmware==='0.3' || (legend && profile.factoryState!==undefined) ||
        profile.shape.rim.flat().every(v=>v===factoryEdge);
      if (changed || calibrating) {
        if (operation && !operation.writes) operation.control.abort();
        reset(profile.shape);
      }
      if (!root.hidden) render();
    },
    disconnect() {
      el('AdvancedNotice')?.close();
      operation?.control.abort();
      operation=profile=tune=draft=null;
      completed.clear();
    }
  };
}
