import { defaultFeel, chooseGrade, normalizeSampleSelection, selectSample, syncSampleChoice, changeRate, stickSettings, matchingMode, bindStickSliders, expertControls, rateControls, stickModesPanel, stickModes, syncGrades, syncFilterMode, filterTitle, filterName } from './stick-controls.js?v=48';
import { firmwareVersion, readFirmwareInfo, batchesPerMs, tuningVersion, ratesFor, DEFAULTS, DEFAULTS09, DEFAULTS11, DEFAULTS18, FLIP_DEFAULTS, SHIFT_DEFAULTS, SHIFT_TRIGGER_OPTIONS, USB_RATES, sameSettings, validSettings, validThreshold, encodeSettings, decodeSettings } from './u2-codec.js?v=48';
import { factoryBusy } from './calibration-ui.js?v=48';
import { decodeTrace06 } from './lab-trace.js';
import { mountMeasure, mountLiveMetrics } from './u2-measure.js?v=48';
import { readShape, sameShape, supportsLatency } from './u2-lab07.js?v=48';
import { mountLab07 } from './u2-lab-ui.js?v=48';
import { writeTune } from './u2-auto.js?v=48';
import { readTriggers } from './u2-triggers.js?v=48';
import { mountProfiles, readProfiles, changeProfile, REFERENCE_CHANGED } from './u2-profiles.js?v=48';
import { assertWritable, guardWrite, isReadOnlyLocked, confirmDestructive } from './safety.js';

const filterFields = ['Window','Threshold','Radial','Turn'];
const stickFields = ['', ...filterFields, 'Step', 'Snap', 'FlipX', 'FlipY'];
const stepChoices = new Map([
  [1,'Fine/Off'], [2,'Very Fine'], [4,'Smooth'], [8,'Balanced'], [16,'Stable'], [32,'Stepped'], [64,'Coarse']
]);

const saveDelay=900;
const sides=['left','right'];
const editSides=[...sides,'shiftRight'];
const names={left:'Left Stick',right:'Right Stick',shiftRight:'Shift Right Stick'};
const filters=[0x2104,0xce05].map(productId=>({vendorId:0x413d,productId,usagePage:0xff40,usage:4}));
export const isBoard=d=>filters.some(f=>d.vendorId===f.vendorId && d.productId===f.productId &&
  d.collections?.some(c=>c.usagePage===f.usagePage && c.usage===f.usage &&
    [5,6].every(id=>c.featureReports?.some(r=>r.reportId===id))));
const supports07=d=>d.collections.some(c=>c.usagePage===0xff40&&c.usage===4&&
  [5,6,7,8,9].every(id=>c.featureReports?.some(r=>r.reportId===id)));
const metrics=['Stick Sampling Rate','Updates per Second','Actual USB Polling Rate','Processing Time','Peak Time','Controller Internal Time'];

function editor(side, name=names[side], shift=false) {
  const snapHint = side === 'left'
    ? 'Reduces character bounce-back after release.'
    : 'Reduces reticle bounce-back after release.';
  return `<section class="tune-side">
    ${stickModesPanel(side, name, stickModes)}
    ${shift ? '' : '<small class="stick-mode-note">D Tracking (and G / H) leave Radial &amp; Angular Stability off. F Snappy uses Medium (250 µs).</small>'}
    ${expertControls(side, name, {sampleAlgorithm:shift})}
    ${shift ? '' : `<div class="tune-inputs motion09" hidden>
      <div class="exp-row exp-slider-row">
        <div class="exp-label"><label for="${side}StepRange">Step</label></div>
        <div class="exp-control exp-slider-inline stick-step">
          <input id="${side}StepRange" type="range" min="1" max="255" step="1" aria-label="${name} Step (Output Hysteresis)">
          <select id="${side}StepChoice" class="exp-native" aria-label="${name} Step Preset" aria-describedby="${side}StepHint">
            ${Array.from(stepChoices, ([value,label]) => `<option value="${value}">${label} · ${value}</option>`).join('')}
            <option value="custom">Custom</option>
          </select>
          <input id="${side}Step" aria-label="${name} Step Value" aria-describedby="${side}StepHint"
            type="number" min="1" max="255" step="1" inputmode="numeric" placeholder="1–255">
        </div>
        <small id="${side}StepHint" class="exp-sr"></small>
      </div>
      <div class="exp-row">
        <div class="exp-label"><label for="${side}Snap">Anti-Snapback</label></div>
        <div class="exp-control">
          <div class="exp-segs" role="group" aria-label="${name} Anti-Snapback" data-seg-group="${side}Snap">
            <button type="button" data-seg-for="${side}Snap" data-seg-val="0" aria-pressed="false">Off</button>
            <button type="button" data-seg-for="${side}Snap" data-seg-val="1" aria-pressed="false">Light</button>
            <button type="button" data-seg-for="${side}Snap" data-seg-val="2" aria-pressed="false">Adaptive</button>
            <button type="button" data-seg-for="${side}Snap" data-seg-val="3" aria-pressed="false">Strong</button>
          </div>
          <select id="${side}Snap" class="exp-native" aria-label="${name} Anti-Snapback" aria-describedby="${side}SnapHint">
            <option value="0">Off</option><option value="1">Light</option><option value="2">Adaptive</option><option value="3">Strong</option>
          </select>
        </div>
        <small id="${side}SnapHint" class="exp-sr">${snapHint} Too strong slows direction reversals.</small>
      </div>
    </div>
    ${shift ? '' : `<div class="axis-flips" role="group" aria-label="${name} orientation" hidden>
      <label class="axis-flip"><input id="${side}FlipX" type="checkbox" disabled><span class="flip-pill" aria-hidden="true"></span><span>X Flip</span></label>
      <label class="axis-flip"><input id="${side}FlipY" type="checkbox" disabled><span class="flip-pill" aria-hidden="true"></span><span>Y Flip</span></label>
      <small class="exp-sr">Saved with the active profile.</small>
    </div>`}`}
  </section>`;
}
function shiftLayerEditor() {
  return `<section class="shift-layer" id="shiftLayerPanel" hidden>
    <p class="shift-layer-unavailable" id="shiftUnavailable" role="status" hidden></p>
    <div class="shift-layer-options">
      <label class="shift-layer-enable"><input id="shiftEnabled" type="checkbox"><span>Enable Shift Layer</span></label>
      <label class="shift-trigger-label" for="shiftTrigger">Hold Trigger
        <select id="shiftTrigger">${SHIFT_TRIGGER_OPTIONS}</select>
      </label>
    </div>
    <p class="shift-layer-hint">Hold the selected button to switch the Right Stick to the Shift settings below; release to return to Base Feel.</p>
    ${editor('shiftRight', 'Shift Right Stick', true)}
  </section>`;
}
const layout='<div class="tune-status" id="tuneStatus" role="status"></div>'+
  '<div id="u2Lab07" hidden></div><div id="u2Base">'+
  rateControls({latency:true})+
  '<div class="tune-pair" id="stickFeel">'+sides.map(side=>editor(side)).join('')+'</div>'+shiftLayerEditor()+
  '<div class="tune-row tune-footer"><strong id="tuneDraft"></strong><div class="tune-actions">'+
  '<button class="button button-ghost" id="tuneUndo">Undo Changes</button>'+
  '<button class="button button-outline" id="tuneReset">Restore Default Feel</button>'+
  '<button class="button button-accent" id="tuneApply">Apply Settings</button></div></div>'+
  '</div><section class="tune-rate" id="u2Profiles" hidden></section><div id="u2Measure"></div>'+
  '<details id="tuneDetails"><summary>Live Telemetry</summary>'+
  '<div class="tune-metrics">'+metrics.map((m,i)=>'<div><span>'+m+'</span><strong id="tuneM'+i+'">—</strong></div>').join('')+'</div>'+
  '</details>';

export function mountU2Tune(root, {onDisconnect, onLock, testingButtons, calibrateSticks, openFactoryCalibration}) {
  root.innerHTML=layout;
  const el=id=>root.querySelector('#'+id);
  const syncSliders = Object.fromEntries(editSides.map(side => [side, bindStickSliders(el, side)]));
  const apply=el('tuneApply'),reset=el('tuneReset'),undo=el('tuneUndo');
  let measuring=false;
  let feelLayer='base';
  const measure=mountMeasure(el('u2Measure'), value=>{measuring=value;refresh();});
  const lab=mountLab07(el('u2Lab07'),el('u2Base'),el('u2Measure'),el('u2Profiles'),exclusive,runFactory);
  const all=q=>root.querySelectorAll(q);
  let draft={...DEFAULTS}, session=null, active=null, locked=false, saving=false;
  const profiles=mountProfiles(el('u2Profiles'),{
    onEdit:edited,
    openFactoryCalibration,
    onSlot(op,slot) {
      if (!guardWrite()) return;
      const s=session;
      if (!s) return;
      s.action={op,slot};
      // On a blank board the UI uses slot 1, even if the user kept the
      // default grade. Commit it before copying to the first new slot.
      if (op===2 && !s.profiles.boot && slot!==1) {
        s.edits ??= {slot:1,base:s.profiles,config:active.config};
        s.edits.persist=true;
      }
      if (s.edits) s.edits.deadline=0;
      refresh();
      schedule(s,0);
    },
    onRetry() {
      if (!guardWrite() || !session?.edits) return;
      session.failure='';
      session.edits.deadline=0;
      refresh();
      schedule(session,0);
    }
  });

  function edited() {
    const s=session;
    if (isReadOnlyLocked()) {
      guardWrite();
      if (s) {
        clearTimeout(s.saveTimer);
        s.saveTimer=null;
        s.edits=null;
        s.action=null;
      }
      if (active) draft={...active.config};
      refresh(true,true);
      return;
    }
    normalizeSampleSelection(draft);
    if (s?.profiles) {
      s.edits ??= {slot:s.profiles.boot||1,base:s.profiles,config:active.config};
      s.edits.deadline=performance.now()+saveDelay;
      s.failure=s.notice='';
      schedule(s,70);
    }
    refresh();
  }
  function schedule(s,delay) {
    if (isReadOnlyLocked()) return;
    if (session!==s || s.saving || s.job || s.failure || (!s.edits && !s.action)) return;
    const at=performance.now()+delay;
    if (s.saveTimer && s.nextSave<=at) return;
    clearTimeout(s.saveTimer);
    s.nextSave=at;
    s.saveTimer=setTimeout(()=>{
      s.saveTimer=null;
      saveNext(s);
    },delay);
  }
  function acceptProfile(s,result) {
    if (active.mode!==result.tune.mode) throw new Error('Controller mode changed.');
    if (!!active.supportsLowLatency!==!!result.tune.supportsLowLatency || !!active.filterTest!==!!result.tune.filterTest ||
        !!active.supportsShift!==!!result.tune.supportsShift || !!active.supportsAxisFlip!==!!result.tune.supportsAxisFlip)
      throw new Error('Controller firmware version changed. Please reconnect.');
    s.referenceChanged=false;
    s.profiles=result.state;
    s.shape=result.shape;
    active={...result.tune,latency:s.latency,firmware:s.keyboardVersion};
    measure.reset();
  }
  function nextEdit(s) {
    const edits=s.edits;
    const slot=edits.slot;
    const input=profiles.changes();
    const valid=validSettings(draft,tuningVersion(active),s.fastSampling,!!active.supportsAxisFlip,!!active.supportsLowLatency,!!active.supportsShift);
    if (valid && !sameSettings(draft,active.config)) return {op:'tune',payload:{...draft}};
    if (!input.error && input.curveChanged) return {op:1,payload:input.values};
    if (input.turbo!==s.profiles.turbo) return {op:4,payload:input.turbo};
    if (!valid || input.error || input.nameError || input.composing) return;

    const rename=input.name!==(s.profiles.names[slot-1]||'');
    if (!edits.persist && !rename) {
      s.previous=edits;
      s.edits=null;
      refresh();
      return s.action;
    }
    const remaining=edits.deadline-performance.now();
    if (remaining>0 || s.dragging) return schedule(s,Math.max(remaining,100));
    // SAVE_SLOT retains a nonempty label when passed an empty string.
    // Clearing it therefore requires RENAME_SLOT after any pending save.
    const op=edits.persist || !s.profiles.boot ? 2 : 6;
    return {op,slot,payload:input.name};
  }
  async function applyEdit(s,request,signal) {
    assertWritable();
    const {op,slot,payload}=request;
    const current=s.profiles;
    if (current.revision!==active.revision) throw new Error('Controller configuration changed.');
    if (op==='tune') {
      const tune=await writeTune(s.device,active,payload,{},s.fastSampling,signal);
      const state=await readProfiles(s.device,signal);
      if (state.revision!==tune.revision || state.profileVersion!==current.profileVersion ||
          state.boot!==current.boot || state.mask!==current.mask)
        throw new Error('Controller configuration changed.');
      return {state,tune,shape:s.shape};
    }
    return changeProfile(s.device,current,s.shape.revision,op,slot,payload,signal);
  }
  function advanceSlot(s,{op,slot}) {
    // DELETE changes the startup slot only. Read its settings before enabling
    // edits. LOAD needs a separate save to switch startup slots.
    if (op===7 && s.profiles.boot) {
      s.action={op:3,slot:s.profiles.boot,afterDelete:true};
      return;
    }
    if (op===3 && s.profiles.boot!==slot) {
      s.action={op:2,slot,afterLoad:true};
      return;
    }
    s.notice=op===7 || s.action.afterDelete ? 'Profile deleted' : 'Saved to controller';
    s.action=s.previous=null;
    draft={...active.config};
    refresh(true,true);
  }
  async function saveNext(s) {
    if (session!==s || s.job || s.saving || s.failure) return;
    if (!guardWrite()) {
      s.edits=null;
      s.action=null;
      if (active) draft={...active.config};
      refresh(true,true);
      return;
    }
    const request=s.edits ? nextEdit(s) : s.action;
    if (!request) return;
    const control=new AbortController();
    const timer=setTimeout(()=>control.abort(),3500);
    s.saving=true;
    try {
      await exclusive(async ()=>{
        const result=await applyEdit(s,request,control.signal);
        if (session!==s) return;
        if (request.op===2 && !sameSettings(active.config,result.tune.config))
          throw new Error('Stick feel read back after saving differed from what was applied.');
        acceptProfile(s,result);
        if (request===s.action) return advanceSlot(s,request);
        s.edits.persist=request.op!==2 && request.op!==6;
        if (!s.edits.persist) s.notice='Saved to controller';
      },control);
    } catch (error) {
      if (session!==s) return;
      if (error.readOnlyBlocked) {
        s.edits=null;
        s.action=null;
        if (active) draft={...active.config};
        refresh(true,true);
        return;
      }
      if (!error.rejected || s.action?.afterDelete || s.action?.afterLoad) {
        stop('Save could not be confirmed. Reconnect and verify. '+error.message);
        return;
      }
      s.action=null;
      s.referenceChanged=request.op===3 && error.result===REFERENCE_CHANGED;
      if (s.edits) {
        s.failure=error.result===REFERENCE_CHANGED ? 'Stick calibration is not ready yet. Please retry shortly.' : error.message;
      } else {
        s.notice=s.referenceChanged ? '' : error.message;
      }
    } finally {
      clearTimeout(timer);
      if (session===s) {
        s.saving=false;
        refresh();
        schedule(s,0);
      }
    }
  }
  root.addEventListener('pointerdown',event=>{
    if (session?.profiles && event.target.closest('[data-dot],input[type=range]')) session.dragging=true;
  });
  function releaseDrag() {
    if (!session?.dragging) return;
    session.dragging=false;
    if (session.edits) session.edits.deadline=performance.now()+saveDelay;
  }
  window.addEventListener('pointerup',releaseDrag);
  window.addEventListener('pointercancel',releaseDrag);
  window.addEventListener('blur',releaseDrag);
  function fillFilters(side) {
    for (const field of filterFields) {
      const key = side + field;
      if (Object.hasOwn(draft,key)) el(key).value = draft[key];
    }
  }
  const hasSample034=()=>!!(active?.filterTest && session?.sample034);
  const hasSample033=()=>!!(active?.filterTest && session?.sample033);
  const hasPresets032=()=>!!(active?.filterTest && session?.presets032);
  function chooseMode(side,mode) {
    Object.assign(draft, stickSettings(draft, side, mode, hasPresets032() || hasSample033()));
    fillFilters(side);
    edited();
  }
  for (const button of all('[data-stick-mode]')) button.onclick=()=>{
    const {side, stickMode} = button.dataset;
    chooseMode(side,stickModes[stickMode]);
  };
  function message(text,alert=false) {
    el('tuneStatus').hidden=!text;
    el('tuneStatus').textContent=text;
    el('tuneStatus').classList.toggle('tune-alert',alert);
  }
  function refresh(fill=false,replace=false) {
    const edits=session?.edits;
    const busy=!!session && (!active || !!session.write || !!session.action || (!!session.job && !session.saving));
    measure.block(busy || !!edits);
    const factoryState=session?.factory?.state;
    const nextLock=busy||!!session?.saving||measuring||factoryBusy(factoryState);
    const input=edits && profiles.changes();
    const bank=session?.profiles;
    const valid=validSettings(draft,active?tuningVersion(active):6,!!session?.fastSampling,!!active?.supportsAxisFlip,!!active?.supportsLowLatency,!!active?.supportsShift);
    const invalid=!valid || !!input?.error || !!input?.nameError;
    const nextSaving=!!edits && !session.failure && !invalid;
    if (nextLock!==locked || nextSaving!==saving) {
      saving=nextSaving;
      locked=nextLock;
      onLock(locked);
    }
    const extended=!!active?.config.usbHz;
    const polar=active?.config.leftRadial!==undefined;
    const experimental=!!active?.supportsLowLatency;
    const filterTest=!!active?.filterTest;
    syncFilterMode(el,active,draft,busy||measuring);
    el('latencyControls').hidden=!experimental || filterTest;
    el('lowLatency').disabled=!experimental || filterTest || busy || measuring;
    el('lowLatency').setAttribute('aria-checked',String(!!draft.lowLatency));
    el('latencyHint').textContent=!draft.lowLatency
      ? 'Keeps 0.3 stick processing with 64 and 128 kHz optimizations.'
      : draft.usbHz===8000 ? 'Experimental low-latency mode enabled at 8000 Hz.' : 'Set USB Polling Rate to 8000 Hz to activate low-latency mode.';
    for (const node of all('.polar18')) node.hidden=!polar||!!node.closest('#shiftLayerPanel');
    for (const node of all('.motion09')) node.hidden=!extended||!!node.closest('#shiftLayerPanel');
    for (const b of all('[data-usb-hz]')) {
      b.disabled=busy || !extended || (!active.highSpeed && +b.dataset.usbHz>1000);
      b.setAttribute('aria-pressed',String(+b.dataset.usbHz===draft.usbHz));
    }
    if (extended) {
      el('usbActual').textContent='Current '+active.config.usbHz+' Hz';
      const updates=1000*batchesPerMs(draft.rate);
      el('usbNote').textContent=!active.highSpeed?'This connection supports 1000 Hz only.':
        draft.usbHz>updates?'USB Polling Rate exceeds stick update rate; some reports will repeat.':'Higher rates send controller updates to your PC more frequently.';
    }
    el('tuneRateActive').textContent=active ? 'Current '+active.config.rate+' kHz' : '';
    el('tuneRateTitle').textContent=active && !extended ? 'Stick Sampling Rate' : 'Sampling & Polling Rates';
    el('tuneRateSummary').textContent=active ? draft.rate+' kHz'+(extended?' · '+draft.usbHz+' Hz':'') : '';
    const version=active ? session?.shape?.labVersion??6 : 16;
    const fastSampling=!!session?.fastSampling;
    el('sampleNote').textContent=draft.rate===128
      ? 'At 128 kHz, the same Smoothing Window finishes faster — quicker response, but potentially more jitter.'
      : 'Higher rates read stick position more frequently.';
    for (const b of all('[data-khz]')) {
      b.hidden=!ratesFor(version,fastSampling).includes(+b.dataset.khz);
      b.setAttribute('aria-pressed',String(!!active && +b.dataset.khz===draft.rate));
    }
    const shiftUnavailable=el('shiftUnavailable');
    shiftUnavailable.hidden=feelLayer!=='shift'||!!active?.supportsShift;
    shiftUnavailable.textContent=active?'This firmware does not support Shift Layer. Update to 0.4 to configure it.':'Connect a controller with Shift Layer support to configure it.';
    const showShift=feelLayer==='shift';
    el('stickFeel').hidden=showShift;
    el('shiftLayerPanel').hidden=!showShift;
    if (!active?.supportsShift) for (const control of all('#shiftLayerPanel input,#shiftLayerPanel select,#shiftLayerPanel button')) control.disabled=true;
    if (active?.supportsShift) {
      el('shiftEnabled').checked=!!draft.shiftEnabled;
      const trigger=el('shiftTrigger');
      for (const option of trigger.options) {
        option.hidden=!active.customShift&&(option.value==='NONE'||option.hasAttribute('data-shift-extra'));
        option.disabled=option.hidden;
      }
      trigger.value=draft.shiftTrigger;
    }
    for (const side of editSides) {
      if (side !== 'left') syncSampleChoice(el,active,draft,hasSample033()&&(side!=='shiftRight'||!!active?.supportsShift),busy||measuring,side);
      syncGrades(el,side,active && draft[side],experimental,!active || busy || measuring);
      const w=side+'Window',t=side+'Threshold';
      const selected = active && matchingMode(draft,side,hasPresets032() || hasSample033());
      const dirty = active && (stickFields.some(field=>draft[side+field]!==active.config[side+field]) ||
        (side==='shiftRight' && draft.shiftRightSample!==active.config.shiftRightSample));
      const label = selected?.name ?? 'Custom';
      el(side+'Mode').textContent = active ? (dirty ? 'Selected · ' : 'Current · ') + label : '';
      for (const button of all('[data-stick-mode][data-side="'+side+'"]')) {
        const index = Number(button.dataset.stickMode);
        button.hidden = !!stickModes[index].experimental && !experimental;
        button.disabled = button.hidden || !active || busy || measuring;
        button.setAttribute('aria-pressed',String(stickModes[index]===selected));
      }
      if (extended && side!=='shiftRight') {
        const step = el(side+'Step'), choice = el(side+'StepChoice');
        const value = draft[step.id];
        if (fill) {
          step.value = value;
          choice.value = stepChoices.has(value) ? String(value) : 'custom';
          el(side+'Snap').value = draft[side+'Snap'];
        }
        step.hidden = false;
        step.setAttribute('aria-invalid',String(!Number.isInteger(value)||value<1||value>255));
        el(side+'StepHint').textContent = !step.hidden ? 'Enter an integer from 1–255; lower values are finer.' :
          value===1 ? 'Minimum 1-unit output step (hysteresis effectively off); actual feel varies with grade and push speed.' : 'Higher values damp micro-jitter, but fine moves may step.';
      }
      if (fill) fillFilters(side);
      const v=active?.config;
      const tracking=version>=13 && draft.rate>=64 && draft[side]==='F' && draft[w]===32;
      const gradeChanged=v && (draft[side]!==v[side] || draft.rate!==v.rate || draft[w]!==v[w]);
      el(side+'Actual').textContent=v ? (gradeChanged?'Selected ':'Current ')+'Grade '+draft[side]+(tracking?' · Micro-tracking':'') : '';
      el(t).setAttribute('aria-invalid',String(!validThreshold(draft[t])));
    }
    for(const node of all('#u2Base select,#u2Base input,[data-khz]')) node.disabled=!active||busy||measuring;
    for(const side of editSides) syncSliders[side]();
    for (const group of all('.axis-flips')) {
      group.hidden=!active?.supportsAxisFlip;
      for (const flip of group.querySelectorAll('input')) {
        flip.disabled=group.hidden || busy || measuring;
        flip.checked=!!draft[flip.id];
      }
    }
    if(active?.customShift && draft.shiftTrigger==='NONE') el('shiftEnabled').disabled=true;
    const changed=!sameSettings(draft,active?.config||DEFAULTS);
    const previous=edits || session?.previous;
    undo.disabled=busy || measuring || !active || sameSettings(draft,previous?.config || active.config);
    apply.disabled=busy || measuring || !active || !valid || !changed || !!session?.profiles;
    reset.disabled=busy || measuring || !active;
    el('tuneDraft').textContent=!valid?(extended?'Step must be 1–255; Flick Bypass Threshold must be 0 or 4–1024':'Flick Bypass Threshold must be 0 or 4–1024'):session?.write?'Applying…':
      !active || session?.profiles?'':changed?'Unapplied changes':isReadOnlyLocked()?'Synced (Read-Only)':'Synced';
    el('tuneDraft').classList.toggle('tune-invalid',!valid);
    el('tuneDetails').hidden=!active;
    const referenceChanged=!!session?.referenceChanged;
    const text=session?.failure ? 'Save failed · '+session.failure :
      invalid ? (!valid?'Check Stick Feel values':input.error?'Check deadzone and curve':'Check profile name') :
      input?.composing ? 'Typing profile name…' : session?.action ? 'Switching profile…' :
      edits ? 'Saving…' : referenceChanged ? 'Stick calibration changed or is not ready. Recalibrate before switching.' :
      isReadOnlyLocked() ? 'Read-Only Lock is ON · Changes are blocked' :
      session?.notice || 'Changes save automatically';
    profiles.sync(bank,busy||measuring,{tenReady:session?.shape?.shape?.center50,replace,input,previous:previous?.base,slot:bank?.boot||1,
      text,invalid,pending:!!edits,failure:session?.failure,referenceChanged,
      canCalibrate:referenceChanged && !!session?.factory?.web});
    lab.sync(session?.shape,active,busy||measuring,changed||!!edits,session?.factory,bank?.boot || 1,bank?.values);
    if (!active) el('u2Measure').hidden=true;
  }
  el('lowLatency').onclick=()=>{
    if (active?.supportsLowLatency && !el('lowLatency').disabled) { draft.lowLatency=!draft.lowLatency; edited(); }
  };
  for (const button of all('[data-feel-tab]')) button.onclick=()=>{
    if (button.disabled) return;
    feelLayer=button.dataset.feelTab;
    refresh();
  };
  el('shiftEnabled').onchange=()=>{ draft.shiftEnabled=el('shiftEnabled').checked; edited(); };
  el('shiftTrigger').onchange=()=>{
    draft.shiftTrigger=el('shiftTrigger').value;
    if (draft.shiftTrigger==='NONE') draft.shiftEnabled=false;
    edited();
  };
  for (const flip of all('.axis-flips input')) {
    flip.onchange=()=>{ draft[flip.id]=flip.checked; edited(); };
  }
  for (const b of all('[data-batch-filter]')) b.onclick=()=>{
    if (active?.filterTest && !b.disabled) { draft.batchFilter=b.dataset.batchFilter==='1'; edited(); }
  };
  for (const b of all('[data-sample-algorithm]')) b.onclick=()=>{
    if (hasSample033() && !b.disabled && selectSample(draft,b)) edited();
  };
  for(const b of all('[data-usb-hz]')) b.onclick=()=>{draft.usbHz=+b.dataset.usbHz;edited();};
  for(const b of all('[data-khz]')) b.onclick=()=>{
    if (!b.disabled && changeRate(draft,+b.dataset.khz,hasPresets032()||hasSample033(),fillFilters)) edited();
  };
  for(const b of all('[data-u2side]')) b.onclick=()=>{
    if (!b.disabled && chooseGrade(draft,b.dataset.u2side,b.dataset.grade)) edited();
  };
  for(const side of editSides) {
    const w=el(side+'Window'),t=el(side+'Threshold');
    const step=el(side+'Step'),snap=el(side+'Snap');
    const choice=el(side+'StepChoice');
    if (choice) {
      choice.onchange=()=>{
        if (choice.value==='custom') { step.hidden=false; step.focus(); step.select(); }
        else { step.value=choice.value; draft[step.id]=step.valueAsNumber; }
        edited();
      };
      step.oninput=()=>{draft[step.id]=step.valueAsNumber;edited(true);};
    }
    for (const select of [snap,el(side+'Radial'),el(side+'Turn')].filter(Boolean))
      select.onchange=()=>{draft[select.id]=+select.value;edited();};
    w.onchange=()=>{draft[w.id]=+w.value;edited();};
    t.oninput=()=>{draft[t.id]=t.valueAsNumber;edited(true);};
  }
  function replaceTune(config) {
    draft={...config};
    refresh(true);
    edited();
  }
  undo.onclick=()=>replaceTune((session?.edits || session?.previous)?.config || active.config);
  const showStats=mountLiveMetrics(el);

  const offline='Connect the controller via USB, then click "Connect Controller" on Device Overview.';
  async function stop(reason) {
    const old=session;
    if (!old) return;
    session=null;
    clearTimeout(old.timer);
    clearTimeout(old.saveTimer);
    clearTimeout(old.timeout);
    old.job?.control.abort();
    old.job?.reject(new DOMException('Disconnected','AbortError'));
    active=null;
    draft={...DEFAULTS};
    feelLayer='base';
    try {
      measure.reset();
      showStats(null);
      el('tuneDetails').open=false;
      el('tuneRates').open=true;
      for (const side of editSides) el(side+'Fine').open=false;
      refresh(true);
    } finally {
      if (old.job?.auto) reason='Auto-test interrupted. Reconnect and verify settings.';
      if (old.edits || old.action) reason='Changes were not confirmed saved. Reconnect and verify.';
      if (old.write || old.job?.writes) reason='Settings were not confirmed. Reconnect and verify.';
      message(reason || offline,!!reason);
      if (old.reject) old.reject(new Error(reason || 'Connection canceled.'));
      else if (reason) onDisconnect(reason);
      if (old.device.opened) {
        try { await old.device.close(); } catch { /* already detached */ }
      }
    }
  }
  // Calibration and burst downloads share EP0 with diagnostics. Wait for the
  // current F5/F6 poll, then let a single operation hold the device.
  function exclusive(task,control,writes=false,auto=false) {
    const s=session;
    if (!s?.shape || !active || measuring || s.job || s.write)
      return Promise.reject(new Error('Finish the active test first.'));
    return new Promise((resolve,reject)=>{
      s.job={task,control,writes,auto,resolve,reject,tuneRevision:active.revision,revision:s.shape.revision};
      clearTimeout(s.timer);
      refresh();
      if (!s.pending) processJob(s);
    });
  }
  async function processJob(s) {
    const job=s.job;
    let started=false;
    try {
      if (job.control.signal.aborted) throw new DOMException('Canceled','AbortError');
      if (job.tuneRevision!==active.revision || job.revision!==s.shape.revision)
        throw new Error('Controller settings changed. Please retry.');
      started=true;
      const data=await job.task(s.device);
      if (session!==s) return;
      if (job.writes==='ram') {
        s.shape=data;
        measure.reset();
      } else if (job.writes) {
        if (data.state) acceptProfile(s,data);
        else {
          s.shape=data;
          if (!s.profiles) measure.reset();
          else {
            const result=await changeProfile(s.device,s.profiles,data.revision,2,s.profiles.boot||1,undefined,job.control.signal);
            if (session!==s) return;
            if (!sameShape(result.shape.shape,data.shape)) throw Error('Stick calibration values changed after saving.');
            acceptProfile(s,result);
          }
        }
        if (s.profiles) s.notice='Saved to controller';
      }
      job.resolve(data);
    } catch (err) {
      job.reject(err);
      if (started && job.writes && !err.rejected && session===s && !err.readOnlyBlocked)
        stop('Calibration apply could not be confirmed. '+err.message+' Reconnect to verify.');
    } finally {
      if (session===s) {
        s.afterAuto=job.auto;
        if(job.auto){
          measure.reset();
          message('Auto-test finished. Re-reading controller settings.');
        }
        s.job=null;
        s.checked=0;
        s.changed=performance.now();
        refresh();
        s.timer=setTimeout(()=>poll(s),job.writes==='ram'?0:20);
        schedule(s,0);
      }
    }
  }
  function updateFactory(s,status,mode) {
    if (status.mode!==mode) throw new Error('Controller mode switched. Please reconnect.');
    // Earlier firmware can stay in SENT indefinitely if U1 never answers.
    if (status.factoryState===4) s.waitingSince ??= performance.now();
    else s.waitingSince=undefined;
    const timedOut=s.waitingSince!==undefined && performance.now()-s.waitingSince>3000;
    const state=timedOut ? 6 : status.factoryState;
    const changed=s.factory.state!==state || s.factory.coverage!==status.coverage;
    s.factory={...s.factory,state,coverage:status.coverage};
    if (changed && state===8) s.referenceChanged=false;
    if (changed) s.checked=0;
    return changed;
  }
  function runFactory(action) {
    if (!guardWrite()) return Promise.reject(Object.assign(new Error('Read-Only Lock is ON'), { readOnlyBlocked: true }));
    const s=session;
    if (!s?.factory?.web) return Promise.reject(new Error('Update controller firmware first.'));
    const control=new AbortController();
    return exclusive(async device=>{
      await calibrateSticks(device,action);
      // F11 confirms forwarding only. F12 reports the actual capture state.
      const status=await readTriggers(device,control.signal);
      if (session!==s) return;
      updateFactory(s,status,active.mode);
      if (action==='start' && ![10,11].includes(status.factoryState))
        throw new Error('Controller did not start calibration. Release both sticks and retry.');
      if (action!=='start' && [10,11].includes(status.factoryState))
        throw new Error('Controller is still calibrating. Please try again.');
    },control);
  }
  async function readTrace(s, mode) {
    const trace=decodeTrace06(await s.device.receiveFeatureReport(5));
    if (session!==s) return null;
    if (trace.mode!==mode) throw new Error('Controller mode switched. Please reconnect.');
    // Repeated reads of a frozen report must not keep a button pressed.
    if (trace.snapshotCycles!==s.trace?.snapshotCycles || trace.generation!==s.trace?.generation)
      s.traceAt=performance.now();
    s.trace=trace;
    if (lab.factoryOpen || lab.centerOpen) lab.showInput(performance.now()-s.traceAt<500 ? trace : null);
    return trace;
  }
  // Only one feature transaction in flight. A write is queued until the current
  // GET finishes, and sent exactly once even if its acknowledgement is delayed.
  async function poll(s) {
    if (session!==s || s.pending || s.job) return;
    s.pending=true;
    clearTimeout(s.timer);
    s.timeout=setTimeout(()=>{if (session===s) stop('Controller is not responding. Please reconnect.');},1500);
    try {
      const w=s.write;
      // Sample input between normal settings polls, in the same USB queue.
      if (!w && active && (testingButtons() || lab.factoryOpen || lab.centerOpen) && performance.now()-s.settingsAt<150) {
        await readTrace(s,active.mode);
        return;
      }
      if (w && !w.sent) {
        if (!guardWrite()) {
          s.write=null;
          s.pending=false;
          if (active) draft={...active.config};
          message('');
          refresh(true,true);
          return;
        }
        w.sent=true;
        await s.device.sendFeatureReport(6,encodeSettings(w.config,w.token,w.revision,tuningVersion(active),s.fastSampling,!!active?.supportsAxisFlip,!!active?.supportsLowLatency,!!active?.supportsShift));
        if (session!==s) return;
      }
      const v=decodeSettings(await s.device.receiveFeatureReport(6));
      if (session!==s) return;
      if ((active && tuningVersion(active)!==tuningVersion(v)) || (!s.lab07 && v.config.usbHz))
        throw new Error('Controller settings changed. Please reconnect.');
      if (active && active.mode!==v.mode) throw new Error('Controller mode switched. Please reconnect.');
      if (active && (!!active.supportsLowLatency!==!!v.supportsLowLatency || !!active.filterTest!==!!v.filterTest || !!active.supportsShift!==!!v.supportsShift || !!active.supportsAxisFlip!==!!v.supportsAxisFlip)) throw new Error('Controller firmware version changed. Please reconnect.');
      if (v.config.leftRadial!==undefined && s.latency===undefined) {
        // Windows can cache an older product string across firmware updates.
        s.latency=await supportsLatency(s.device).catch(()=>false);
        if (session!==s) return;
        const info=await readFirmwareInfo(s.device).catch(()=>null);
        s.keyboardVersion=info?.version;
        s.fastSampling=!!info?.fastSampling;
        s.presets032=!!info?.presets032;
        s.sample033=!!info?.sample033;
        s.sample034=!!info?.sample034;
        s.defaultPrecision=!!info?.defaultPrecision;
        s.precision=!!info?.precision;
        const jointTrigger=v.customShift && info?.defaultPrecision && info.fastSampling;
        s.triggerCalibration=!!(info?.triggerCalibration || jointTrigger) &&
          s.device.collections.some(c=>c.usagePage===0xff40 && c.usage===4 && c.featureReports?.some(r=>r.reportId===12));
        if (info?.factoryCalibration) s.factory={state:0,coverage:0,web:!!info.webCalibration};
        if (session!==s) return;
        if (s.keyboardVersion) s.latency=true;
        if (!s.latency && s.device.productName==='CE40U Performance 0.19') s.latency=true;
      }
      if (s.latency) v.latency=true;
      const now=performance.now();
      let factoryChanged=false;
      if (s.factory && (lab.calibrationOpen || factoryBusy(s.factory.state)) && !s.job && !w) {
        const status=await readTriggers(s.device);
        if (session!==s) return;
        factoryChanged=updateFactory(s,status,v.mode);
      }
      if (v.cycles!==active?.cycles) s.changed=now;
      if (now-s.changed>=1200) throw new Error('Controller is not responding. Please reconnect.');
      let shapeChanged=false;
      if (s.lab07 && (!s.checked || now-s.checked>=1000)) {
        const next=await readShape(s.device);
        if (session!==s) return;
        if (s.shape && s.shape.labVersion!==next.labVersion) throw new Error('Firmware version changed. Reconnect the controller.');
        if (s.shape && (s.shape.revision!==next.revision || !sameShape(s.shape.shape,next.shape))) {
          shapeChanged=true;
          measure.reset();
        }
        if ((next.labVersion>=9?next.labVersion:6)!==(v.labVersion??6)) throw new Error('Failed to read calibration. Please reconnect.');
        s.shape=next;
        s.checked=now;
      }
      if (v.labVersion>=15 && s.profiles?.revision!==v.revision) {
        const state=await readProfiles(s.device);
        if (session!==s) return;
        if (state.labVersion!==v.labVersion) throw new Error('Failed to read profiles. Please reconnect.');
        if (state.revision!==v.revision) {
          s.outOfSyncSince ??= now;
          if (now-s.outOfSyncSince>=1500) throw new Error('Settings sync failed. Please reconnect.');
          return;
        }
        s.profiles=state;
      }
      if (s.profiles?.profileVersion>=21) {
        // F11 identifies the running firmware. Both 0.28 and 0.29 use profile format 27.
        if (!s.keyboardVersion) s.keyboardVersion='0.'+s.profiles.profileVersion;
        s.latency=v.latency=true;
      }
      if (s.keyboardVersion) v.firmware=s.keyboardVersion;
      s.outOfSyncSince=null;
      if (w) {
        if (v.token===w.token) {
          if (v.result===2) throw new Error('These settings are not supported by the controller. Please reload.');
          if (v.result===3) throw new Error('Configuration was modified externally. Please reload.');
          if (v.result!==1 || v.revision!==((w.revision+1)>>>0) || !sameSettings(w.config,v.config))
            throw new Error('Settings mismatch. Reconnect and verify.');
          s.write=null;
          draft={...v.config};
          message((w.reset?'Default feel restored. ':'Settings applied. ')+'Resets to default after power cycle.');
        } else {
          if (now-w.start>=1200 || v.revision!==w.revision)
            throw new Error('Settings were not confirmed. Reconnect and verify.');
          return;
        }
      }
      const updated=!active || active.revision!==v.revision || !sameSettings(active.config,v.config);
      if ((updated || shapeChanged) && (s.edits || s.action))
        throw new Error('Controller settings changed. Please reconnect.');
      if (updated) {
        s.previous=null;
        s.notice=s.profiles?.result===6?'Stick calibration changed. Please recalibrate.':'';
        if (!w) {
          if (s.afterAuto) message('Auto-test finished. Current settings refreshed.');
          else if (active) message('Controller settings updated.',true);
          else message('');
        }
        measure.reset();
        draft={...v.config};
      }
      s.afterAuto=false;
      const stateChanged=active?.status!==v.status;
      active=v;
      if (updated || w || shapeChanged || stateChanged || factoryChanged) refresh(updated || !!w,updated);
      if (s.write || s.job) return;
      const t=await readTrace(s,v.mode);
      if (!t || session!==s) return;
      const rate=showStats(v,t);
      s.settingsAt=performance.now();
      if (s.resolve) {
        s.resolve(s.shape?.labVersion ?? 6);
        s.resolve=s.reject=null;
      }
      if (!s.write && !s.job) measure.feed({...t,firmware:firmwareLabel(),clockHz:v.clockHz,settings:v.config,revision:v.revision,rate});
    } catch(e) {
      if (session===s) stop(e instanceof DOMException ? 'Read failed. Please reconnect.' : e.message || 'Read failed. Please reconnect.');
    } finally {
      clearTimeout(s.timeout);
      s.pending=false;
      if (session===s) {
        if (s.job) processJob(s);
        else {
          const delay=s.write || measure.tracingTravel() ? 40 : testingButtons() || lab.factoryOpen || lab.centerOpen ? 12 : 200;
          s.timer=setTimeout(()=>poll(s),delay);
        }
      }
    }
  }
  function firmwareLabel() {
    const version = session?.shape?.labVersion ?? 6;
    if (session?.keyboardVersion) return session.keyboardVersion;
    if (session?.latency) return '0.19';
    if (active?.config.leftRadial!==undefined) return '0.18';
    return firmwareVersion(session?.device, version);
  }
  function open(device) {
    if (session || device.opened) throw new Error('Controller is in use. Close other setup pages first.');
    return new Promise((resolve,reject)=>{
      const s=session={device,lab07:supports07(device),resolve,reject};
      message('Reading settings…');
      refresh();
      s.timeout=setTimeout(()=>{if(session===s) stop('Controller is not responding. Please reconnect.');},3000);
      device.open().then(()=>{
        clearTimeout(s.timeout);
        if (session===s) return poll(s);
        if (session?.device!==device && device.opened) return device.close();
      }).catch(()=>{if(session===s) stop('Connection failed. Unplug and reconnect the controller.');});
    });
  }
  function commit(restore) {
    if (!guardWrite()) return;
    const s=session, version=s?.shape?.labVersion??6;
    const baseDef=active?.config.leftRadial!==undefined?DEFAULTS18:version>=11?DEFAULTS11:version>=9?DEFAULTS09:DEFAULTS;
    const defaults=defaultFeel(baseDef,hasSample033());
    if (active?.supportsAxisFlip) Object.assign(defaults,FLIP_DEFAULTS);
    if (active?.supportsShift) Object.assign(defaults,SHIFT_DEFAULTS,active.customShift?{}:{shiftTrigger:'LB'});
    normalizeSampleSelection(defaults);
    if (active?.supportsLowLatency) defaults[active.filterTest?'batchFilter':'lowLatency']=false;
    if (s?.profiles) return replaceTune(restore?defaults:draft);
    const config={...(restore?defaults:draft)};
    normalizeSampleSelection(config);
    if (!s || !active || s.write || s.job || measuring || !validSettings(config,tuningVersion(active),s.fastSampling,!!active.supportsAxisFlip,!!active.supportsLowLatency,!!active.supportsShift)) return;
    const token=(crypto.getRandomValues(new Uint32Array(1))[0] || 1);
    s.write={config,reset:restore,token:token===active.token ? (token+1)>>>0 || 1 : token,
      revision:active.revision,start:performance.now()};
    refresh();
    message('Applying…');
    poll(s);
  }
  apply.onclick=()=>commit(false);
  reset.onclick=()=>{
    if (!confirmDestructive('Restore default Stick Feel settings on the controller?')) return;
    commit(true);
  };
  window.addEventListener('ce40u:lockchange',()=>{
    if (isReadOnlyLocked() && session) {
      clearTimeout(session.saveTimer);
      session.saveTimer=null;
      if (session.edits || session.action || session.write) {
        session.edits=null;
        session.action=null;
        session.write=null;
        if (active) draft={...active.config};
        refresh(true,true);
        return;
      }
    }
    refresh();
  });
  navigator.hid?.addEventListener('disconnect',e=>{if (session && session.device===e.device) stop('Controller disconnected.');});
  window.addEventListener('beforeunload',e=>{
    if(session?.job?.auto || session?.edits || session?.action){ e.preventDefault();e.returnValue=''; }
  });
  document.addEventListener('click',e=>{
    if(session?.job?.auto && e.target.closest('[data-page],[data-workbench-page]')){
      e.preventDefault();e.stopImmediatePropagation();
      message('Auto-test is running. Click "Stop & Restore" before switching pages.',true);
    }
  },true);
  window.addEventListener('pagehide',()=>stop('Please reconnect the controller.'));
  showStats(null);
  message(offline);
  refresh(true);
  return {
    open, stop, firmwareLabel,
    setFeelLayer(layer) { feelLayer=layer==='shift'?'shift':'base'; refresh(); },
    get supportsAxisFlip() { return !!active?.supportsAxisFlip; },
    get supportsShift() { return !!active?.supportsShift; },
    get centerT2() { return session?.shape?.shape?.center50 === true; },
    get displayVersion() {
      if (session?.shape?.buildVersion) return session.shape.buildVersion;
      return this.centerT2 ? '0.36 Center T2' : active?.customShift ? '0.35' : active?.supportsShift ? '0.34.3 Shift Beta' : session?.defaultPrecision ? '0.34.2' : session?.precision ? '0.34.1' : hasSample034() ? '0.34' : hasSample033() ? '0.33' : hasPresets032() ? '0.32' : firmwareLabel();
    },
    get firmwareSuffix() { return active?.filterTest?' · '+filterTitle:active?.supportsLowLatency?' Low-Latency Beta':''; },
    get supportsCustomCenter() { return lab.supportsCustomCenter; },
    leaveCenter: lab.leaveCenter,
    get centerDirty() { return lab.centerDirty; },
    get buttonTrace() {
      if (!session?.trace || performance.now()-session.traceAt>500) return null;
      return session.trace;
    },
    get supportsTurbo() { return session?.profiles?.profileVersion>=22; },
    get triggerCalibration() { return !!session?.triggerCalibration && session.profiles?.profileVersion>=25; },
    get factoryBuild() { return session?.shape?.factoryOnly; },
    get legacyModule() { return session?.shape?.moduleCalibration; },
    get locked() { return locked; },
    get saving() { return saving; },
    select: lab.select,
    withDevice(task,control=new AbortController(),writes=false) {
      if (writes && (session?.edits || session?.action)) return Promise.reject(new Error('Wait for the current profile save to finish first.'));
      return exclusive(task,control,writes);
    },
    withShareImport(task,control=new AbortController()) {
      if (session?.edits || session?.action || session?.job || session?.write) return Promise.reject(new Error('Wait for the current profile save to finish first.'));
      return exclusive(task,control,false);
    }
  };
}
