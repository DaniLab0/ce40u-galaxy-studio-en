import { bindStickSliders, expertControls, rateControls, stickModesPanel } from './stick-controls.js';
import { batchesPerMs, FIRMWARE_NAME, firmwareVersion, readKeyboardVersion, tuningVersion, ratesFor, BANDS, BANDS11, DEFAULTS, DEFAULTS09, DEFAULTS11, DEFAULTS18, USB_RATES, sameSettings, validSettings, encodeSettings, decodeSettings, ratesBetween } from './legend-codec.js';
import { decodeTrace06 } from './lab-trace.js';
import { sourceFrame } from './legend-extension.js';
import { legendBridgeFamily } from './u2-codec.js';
import { mountMeasure } from './u2-measure.js';
import { readShape, sameShape, supportsLatency, requestFactory } from './legend-shape.js';
import { mountLab07 } from './u2-lab-ui.js?v=14';
import { factoryBusy } from './calibration-ui.js';
import { mountProfiles, readProfiles, changeProfile, applyBoundary } from './legend-profiles.js?v=14';
import { guardWrite, isReadOnlyLocked, confirmDestructive } from './safety.js';

// The board stores these five values per stick. Style letters are UI shortcuts.
// Keep D on the high-rate micro tracker. E/F use a shorter window for reversals.
const stickModes = [
  {name:'A Steady', left:'Straight-line push', right:'Tame micro-jitter', grade:'D', Window:32, Threshold:64, Radial:3, Turn:3},
  {name:'B Precision', left:'Fine positioning', right:'Micro-aim tuning', grade:'E', Window:32, Threshold:48, Radial:3, Turn:2},
  {name:'C Balanced', left:'Everyday movement', right:'Everyday aiming', grade:'E', Window:32, Threshold:40, Radial:1, Turn:1},
  {name:'D Tracking', left:'Smooth strafing', right:'Zero polar tracking', grade:'F', Window:32, Threshold:32, Radial:0, Turn:0},
  {name:'E Agile', left:'Quick direction swaps', right:'Fast target swaps', grade:'D', Window:16, Threshold:32, Radial:2, Turn:1},
  {name:'F Rapid Snap', left:'Crisp start & stop', right:'Med R/A snap aim', grade:'F', Window:16, Threshold:24, Radial:2, Turn:2}
];
const filterFields = ['Window','Threshold','Radial','Turn'];
const stickFields = ['', ...filterFields, 'Step', 'Snap', 'FlipX', 'FlipY'];
const stepChoices = new Map([
  [1,'Ultra-Fine'], [2,'Fine'], [4,'Smooth'], [8,'Balanced'], [16,'Stable'], [32,'Coarse'], [64,'Heavy Coarse']
]);

function stickSettings(config, side, mode) {
  const settings = {[side]:mode.grade};
  for (const field of filterFields) {
    const key = side + field;
    if (Object.hasOwn(config, key)) settings[key] = mode[field];
  }
  return settings;
}

function matchingMode(config, side) {
  return stickModes.find(mode => {
    const settings = stickSettings(config, side, mode);
    return Object.keys(settings).every(key => config[key] === settings[key]);
  });
}

const sides=['left','right'];
const names={left:'Left Stick',right:'Right Stick'};
const labels={rate:'Stick Sampling Rate',usbHz:'USB Polling Rate',left:'Left Stick Grade',right:'Right Stick Grade'};
for (const [suffix,label] of Object.entries({Window:'Smoothing Window',Threshold:'Flick Bypass Threshold',Step:'Step',Snap:'Anti-Snapback',Radial:'Radial Stability',Turn:'Angular Stability',FlipX:'X-Axis Flip',FlipY:'Y-Axis Flip'}))
  for (const side of sides) labels[side+suffix]=names[side]+' '+label;
export function feelChanges(before,after) {
  return Object.keys(DEFAULTS18).filter(k=>before[k]!==after[k]).map(k=>{
    const unit=k==='rate'?' kHz':k==='usbHz'?' Hz':'';
    if (typeof after[k]==='boolean') return labels[k]+(after[k]?' ON':' OFF');
    return labels[k]+' '+before[k]+' → '+after[k]+unit;
  }).join(', ');
}

export function verifyFeel(write,read) {
  if (read.token!==write.token || read.result!==1 ||
      read.revision!==((write.revision+1)>>>0) || !sameSettings(write.config,read.config))
    throw new Error('Stick feel readback mismatch. Please reconnect and verify.');
}
const filters=[0x2104,0xce05].map(productId=>({vendorId:0x413d,productId,usagePage:0xff40,usage:4}));
export const isBoard=d=>filters.some(f=>d.vendorId===f.vendorId && d.productId===f.productId &&
  d.collections?.some(c=>c.usagePage===f.usagePage && c.usage===f.usage &&
    [5,6].every(id=>c.featureReports?.some(r=>r.reportId===id))));
const supports07=d=>d.collections.some(c=>c.usagePage===0xff40&&c.usage===4&&
  [5,6,7,8,9].every(id=>c.featureReports?.some(r=>r.reportId===id)));
const metrics=['Stick Sampling Rate','Updates / sec','Actual Polling Rate','Processing Time','Peak Time','Internal Latency'];

function editor(side) {
  const snapHint = side === 'left'
    ? 'Reduces character snapback on release.'
    : 'Reduces reticle kickback on release.';
  return `<section class="tune-side">
    ${stickModesPanel(side, names[side], stickModes)}
    ${expertControls(side, names[side])}
    <div class="tune-inputs motion09" hidden>
      <div>
        <label for="${side}StepChoice">Step (Output Hysteresis)</label>
        <div class="stick-step">
          <select id="${side}StepChoice" aria-label="${names[side]} Step" aria-describedby="${side}StepHint">
            ${Array.from(stepChoices, ([value,name]) => `<option value="${value}">${name} · ${value}</option>`).join('')}
            <option value="custom">Custom</option>
          </select>
          <input id="${side}Step" aria-label="${names[side]} custom Step" aria-describedby="${side}StepHint"
            type="number" min="1" max="255" step="1" inputmode="numeric" placeholder="1–255" hidden>
        </div>
        <small id="${side}StepHint"></small>
      </div>
      <div>
        <label for="${side}Snap">Anti-Snapback</label>
        <select id="${side}Snap" aria-label="${names[side]} Anti-Snapback" aria-describedby="${side}SnapHint">
          <option value="0">Off</option><option value="1">Light</option><option value="2">Adaptive</option><option value="3">Strong</option>
        </select>
        <small id="${side}SnapHint">${snapHint} Too strong may slow direction reversals.</small>
      </div>
    </div>
    <div class="axis-flips" role="group" aria-label="${names[side]} orientation" hidden>
      <label class="axis-flip"><input id="${side}FlipX" type="checkbox" disabled><span>X-Axis Flip (Left/Right)</span></label>
      <label class="axis-flip"><input id="${side}FlipY" type="checkbox" disabled><span>Y-Axis Flip (Up/Down)</span></label>
      <small></small>
    </div>
  </section>`;
}
const layout='<div class="tune-status" id="tuneStatus" role="status"></div>'+
  '<div id="u2Lab07" hidden></div><div id="u2Base">'+
  '<div class="tune-pair" id="stickFeel">'+sides.map(editor).join('')+'</div>'+
  rateControls()+
  '<div class="tune-row tune-footer"><div><strong id="tuneDraft" role="status"></strong>'+
  '<p id="legendDiff" hidden></p></div><div class="tune-actions">'+
  '<button class="button button-outline" id="legendRestore" hidden>Load Connect-Time Feel</button>'+
  '<button class="button button-ghost" id="tuneUndo">Undo Changes</button>'+
  '<button class="button button-outline" id="tuneReset">Restore Default Feel</button>'+
  '<button class="button button-accent" id="tuneApply">Apply Settings</button></div></div>'+
  '</div><section class="tune-rate" id="u2Profiles" hidden></section><div id="u2Measure"></div>'+
  '<details id="tuneDetails"><summary>Live Telemetry</summary>'+
  '<div class="tune-metrics">'+metrics.map((m,i)=>'<div><span>'+m+'</span><strong id="tuneM'+i+'">—</strong></div>').join('')+'</div>'+
  '<p><span id="tuneVersion"></span> · <span id="tuneFacts"></span></p>'+
  sides.map(side=>'<p>'+names[side]+' · <span id="'+side+'Band"></span> · <span id="'+side+'Time"></span></p>').join('')+
  '<p id="tracking13" hidden>At 64 or 128 kHz, ADC Hysteresis Grade F with Smoothing Window 32 delivers responsive micro-aim and a steady release. <span id="spike14" hidden>Flick Bypass Threshold 4–1024 (2-consecutive-sample spike-safe flush) also suppresses isolated spikes.</span></p></details>';

export function mountU2Tune(root, {onDisconnect, onLock, openFactoryCalibration, testingButtons, watchKeys, onKeys}) {
  root.innerHTML=layout;
  const el=id=>root.querySelector('#'+id);
  const syncSliders = Object.fromEntries(sides.map(side => [side, bindStickSliders(el, side)]));
  const apply=el('tuneApply'),reset=el('tuneReset'),undo=el('tuneUndo');
  let measuring=false;
  const measure=mountMeasure(el('u2Measure'), value=>{measuring=value;refresh();});
  const lab=mountLab07(el('u2Lab07'),el('u2Base'),el('u2Measure'),el('u2Profiles'),exclusive,runFactory,true);
  const all=q=>root.querySelectorAll(q);
  let draft={...DEFAULTS}, session=null, active=null, locked=false;
  const syncProfiles=mountProfiles(el('u2Profiles'),async (op,slot,values)=>{
    if (!guardWrite()) throw Object.assign(new Error('Read-Only Lock is ON — unlock in top bar to write to controller.'), {readOnlyBlocked:true});
    const s=session;
    if (!s?.profiles || active.revision!==s.profiles.revision) throw new Error('Updating device parameters.');
    const control=new AbortController();
    const timer=setTimeout(()=>control.abort(),3500);
    try {
      const result=await exclusive(device=>op===1 && device.legend?
        applyBoundary(device,s.profiles,s.shape,values,control.signal):
        changeProfile(device,s.profiles,s.shape.revision,
        op,slot,values,control.signal),control);
      if (session!==s) throw new Error('Disconnected — please verify.');
      if (op===2 && !sameSettings(active.config,result.tune.config))
        throw new Error('Stick feel read back after saving differed from what was applied.');
      s.profiles=result.state;
      if (op===2 || op===3) s.activeSlot=slot;
      s.shape=result.shape;
      active=result.tune;
      if (s.latency) active.latency=true;
      if (s.device.galaxy) active.firmware=s.device.galaxyVersion;
      else if (s.keyboardVersion) active.firmware=s.keyboardVersion;
      if (!s.feelPending) draft={...active.config};
      measure.reset();
      refresh(!s.feelPending);
      message('');
    } catch(error) {
      // A lost reply can leave RAM on a different slot than the startup slot.
      if (session===s && (op===2 || op===3) && !error.rejected)
        stop('Profile switch result could not be confirmed. Unplug and reconnect the controller. '+error.message);
      if (session===s) message(error.calibrationMismatch?'':error.message,!error.calibrationMismatch);
      throw error;
    } finally {
      clearTimeout(timer);
    }
  },openFactoryCalibration);
  // Explicit Apply mode (CN 0.3): editing updates draft only until Apply Settings is clicked.
  function feelEdited(fill=false){
    refresh(fill);
  }
  function fillFilters(side) {
    for (const field of filterFields) {
      const key = side + field;
      if (Object.hasOwn(draft,key)) el(key).value = draft[key];
    }
  }
  function chooseMode(side,mode) {
    Object.assign(draft, stickSettings(draft, side, mode));
    fillFilters(side);
    feelEdited();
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
  function refresh(fill=false) {
    const busy=!!session && (!active || !!session.write || !!session.job);
    const reply=session?.shape?.factoryState;
    const state=reply===14 || reply===15 ? 8 : reply;
    const coverage=reply===14 ? 15 : reply===15 ? 240 : undefined;
    const calibrating=factoryBusy(state);
    const blockEditor=(busy && !session?.write?.live) || calibrating;
    measure.block(busy || calibrating);
    const nextLock=busy||measuring||calibrating;
    if (nextLock!==locked) {
      locked=nextLock;
      onLock(locked);
    }
    el('tuneVersion').textContent=session?.device.galaxy?'Ultimate Legend '+firmwareLabel():active ? FIRMWARE_NAME+' '+firmwareLabel() : '';
    const extended=!!active?.config.usbHz;
    const polar=active?.config.leftRadial!==undefined;
    for (const node of all('.polar18')) node.hidden=!polar;
    for (const node of all('.axis-flips')) {
      node.hidden=!active?.supportsAxisFlip;
      node.querySelector('small').textContent=active?.persistentAxisFlip?
        'To keep orientation across power cycles, select a profile below and click "Save to Controller".':
        'On this firmware, axis flip applies for this power cycle only and cannot be saved.';
    }
    for (const node of all('.motion09')) node.hidden=!extended;
    for (const b of all('[data-usb-hz]')) {
      b.disabled=blockEditor || !extended || (!active.highSpeed && +b.dataset.usbHz>1000);
      b.setAttribute('aria-pressed',String(+b.dataset.usbHz===draft.usbHz));
    }
    if (extended) {
      el('usbActual').textContent='Current '+active.config.usbHz+' Hz';
      const updates=1000*batchesPerMs(draft.rate);
      el('usbNote').textContent=!active.highSpeed?'Current connection supports 1000 Hz only.':
        draft.usbHz>updates?'USB Polling Rate exceeds stick update rate; some reports will repeat.':'Higher values send updates to the PC more frequently.';
    }
    el('tuneRateActive').textContent=active ? 'Current '+active.config.rate+' kHz' : '';
    el('tuneRateTitle').textContent=active && !extended ? 'Stick Sampling Rate' : 'Sampling & Polling Rate';
    el('tuneRateSummary').textContent=active ? draft.rate+' kHz'+(extended?' · '+draft.usbHz+' Hz':'') : '';
    const version=active ? session.shape?.labVersion??6 : 16;
    el('tracking13').hidden=version<13;
    if(el('tracking13').firstChild)el('tracking13').firstChild.nodeValue='At '+(session?.fastSampling?'64 or 128':'64')+' kHz, ADC Hysteresis Grade F with Smoothing Window 32 delivers responsive micro-aim and a steady release. ';
    el('spike14').hidden=!!session?.device.galaxy || version<14 || ['0.16.2','0.16.3','0.17','0.18','0.19','0.20','0.21','0.22','0.23','0.24','0.25','0.26','0.27'].includes(firmwareLabel());
    const bands=version>=11?BANDS11:BANDS;
    const fastSampling=!!session?.fastSampling;
    el('sampleNote').textContent=draft.rate===128
      ? 'At the same window size, response is faster (half the duration of 64 kHz) and may reveal slightly more raw jitter.'
      : 'Higher rates sample stick position more frequently.';
    for (const b of all('[data-khz]')) {
      b.hidden=!ratesFor(version,fastSampling).includes(+b.dataset.khz);
      b.setAttribute('aria-pressed',String(!!active && +b.dataset.khz===draft.rate));
    }
    for (const b of all('[data-u2side]')) b.setAttribute('aria-pressed',String(!!active && b.dataset.grade===draft[b.dataset.u2side]));
    for (const side of sides) {
      const w=side+'Window',t=side+'Threshold';
      const selected = active && matchingMode(draft,side);
      const dirty = active && stickFields.some(field=>draft[side+field]!==active.config[side+field]);
      const label = selected?.name ?? 'Custom';
      el(side+'Mode').textContent = active ? (dirty ? 'Pending · ' : 'Current · ') + label : '';
      for (const button of all('[data-stick-mode][data-side="'+side+'"]')) {
        const index = Number(button.dataset.stickMode);
        button.disabled = !active || blockEditor || measuring;
        button.setAttribute('aria-pressed',String(stickModes[index]===selected));
      }
      if (extended) {
        const step = el(side+'Step'), choice = el(side+'StepChoice');
        const value = draft[step.id];
        if (fill) {
          step.value = value;
          choice.value = stepChoices.has(value) ? String(value) : 'custom';
          el(side+'Snap').value = draft[side+'Snap'];
        }
        step.hidden = choice.value !== 'custom';
        step.setAttribute('aria-invalid',String(!Number.isInteger(value)||value<1||value>255));
        el(side+'StepHint').textContent = !step.hidden ? 'Integer 1–255; smaller is finer.' :
          value===1 ? 'Minimum 1 count; effective step depends on grade and push speed.' : 'Larger values cut micro-jitter but feel coarser during micro-aim.';
      }
      if (fill) fillFilters(side);
      if (fill) {
        el(side+'FlipX').checked=!!draft[side+'FlipX'];
        el(side+'FlipY').checked=!!draft[side+'FlipY'];
      }
      const v=active?.config;
      const tracking=version>=13 && draft.rate>=64 && draft[side]==='F' && draft[w]===32;
      const gradeChanged=v && (draft[side]!==v[side] || draft.rate!==v.rate || draft[w]!==v[w]);
      el(side+'Actual').textContent=v ? (gradeChanged?'Selected ':'Current ')+'Grade '+draft[side]+(tracking?' · Micro-tracking':'') : '';
      el(side+'Band').textContent='Grade '+draft[side]+' · hysteresis '+bands[draft[side]]+' counts';
      el(side+'Time').textContent='Window '+(draft[w]/draft.rate).toFixed(3)+' ms · avg group delay '+((draft[w]-1)/(2*draft.rate)).toFixed(3)+' ms';
      el(t).setAttribute('aria-invalid',String(!validSettings({...DEFAULTS,[t]:draft[t]})));
    }
    for(const node of all('#u2Base select,#u2Base input,[data-khz],[data-u2side]')) node.disabled=!active||blockEditor||measuring;
    for(const node of all('.axis-flips input')) node.disabled=!active?.supportsAxisFlip||blockEditor||measuring;
    const changed=!sameSettings(draft,active?.config||DEFAULTS);
    const valid=validSettings(draft,version,fastSampling,active?.supportsAxisFlip);
    const device=session?.device;
    const legend=!!device?.legend && !!active;
    const readOnly=legend && !device.writable;
    const restore=el('legendRestore');
    restore.hidden=!legend;
    restore.disabled=!legend || busy || measuring || sameSettings(draft,device.snapshot.settings.config);
    const diff=el('legendDiff');
    diff.hidden=!legend;
    if (legend) {
      const detail=changed && valid ? 'Pending: '+feelChanges(active.config,draft) :
        'Device readback · Left Grade '+active.config.left+' · Right Grade '+active.config.right+' · '+active.config.rate+' kHz · '+active.config.usbHz+' Hz';
      diff.textContent=detail+' (rev '+active.revision+')';
    }
    undo.disabled=busy || !changed;
    apply.disabled=busy || measuring || !active || !valid || !changed || readOnly;
    reset.disabled=busy || measuring || !active || readOnly;
    el('tuneDraft').textContent=!valid?(extended?'Step must be 1–255; Flick Bypass Threshold must be 0 or 4–1024.':'Flick Bypass Threshold must be 0 or 4–1024.'):session?.write?'Applying…':
      !active?'':changed?'Unapplied changes':'In sync';
    el('tuneDraft').classList.toggle('tune-invalid',!valid);
    el('tuneDetails').hidden=!active;
    for (const side of sides) syncSliders[side]();
    syncProfiles(session?.profiles,nextLock||readOnly,changed,legend?session.shape:null,!!device?.live,
      false,fastSampling,active?.persistentAxisFlip,state===8);
    lab.sync(session?.shape,active,busy||measuring||readOnly,changed,state===undefined?null:{web:true,state,coverage},
      session?.activeSlot || session?.profiles?.boot || 1);
    if (!active) el('u2Measure').hidden=true;
  }
  for(const b of all('[data-usb-hz]')) b.onclick=()=>{draft.usbHz=+b.dataset.usbHz;feelEdited();};
  for(const b of all('[data-khz]')) b.onclick=()=>{draft.rate=+b.dataset.khz;feelEdited();};
  for(const b of all('[data-u2side]')) b.onclick=()=>{draft[b.dataset.u2side]=b.dataset.grade;feelEdited();};
  for(const side of sides) {
    const w=el(side+'Window'),t=el(side+'Threshold');
    const step=el(side+'Step'),snap=el(side+'Snap');
    const flipX=el(side+'FlipX'),flipY=el(side+'FlipY');
    const choice=el(side+'StepChoice');
    choice.onchange=()=>{
      if (choice.value==='custom') {
        step.hidden=false;
        step.focus();
        step.select();
      } else {
        step.value=choice.value;
        draft[step.id]=step.valueAsNumber;
      }
      feelEdited();
    };
    step.oninput=()=>{draft[step.id]=step.valueAsNumber;feelEdited(false,220);};
    for (const select of [snap,el(side+'Radial'),el(side+'Turn')])
      select.onchange=()=>{draft[select.id]=+select.value;feelEdited();};
    for (const flip of [flipX,flipY])
      flip.onchange=()=>{draft[flip.id]=flip.checked;feelEdited();};
    w.onchange=()=>{draft[w.id]=+w.value;feelEdited();};
    t.oninput=()=>{draft[t.id]=t.valueAsNumber;feelEdited(false,220);};
  }
  undo.onclick=()=>{draft={...(active?.config || DEFAULTS)};refresh(true);};
  el('legendRestore').onclick=()=>{
    if (!session?.device.legend || !active || locked) return;
    draft={...session.device.snapshot.settings.config};
    feelEdited(true);
    if(session.device.live)return;
    message('Loaded connect-time Stick Feel, sampling rate, and polling rate. Click Apply to take effect (deadzones, curves, and calibration unchanged).');
  };
  function showStats(v,rate) {
    const us=(cycles,mhz=v.clockHz/1e6)=>(cycles/mhz).toFixed(1)+' µs';
    const data=v?[rate && rate.adc+' Hz',rate && rate.batches,rate && rate.usb+' Hz',us(v.last),us(v.peak),
      !v.age || (v.status&2)===0?'—':v.age===65535?'≥ '+Math.floor(65535/v.ageMHz)+' µs':us(v.age,v.ageMHz)]:[];
    metrics.forEach((_,i)=>{el('tuneM'+i).textContent=data[i]??'—';});
    const period=v?1000*v.batch/v.config.rate:0;
    const load=v?100*v.peak/(v.clockHz/1e6)/period:0;
    el('tuneFacts').textContent=v ? (v.mode===10?'XInput':'Generic Mode')+
      ' · '+((v.status&3)===3?'Input OK':'Check controller connection')+' · '+(session?.device.snapshot?.extension?
        (session.shape?.shape.flags?'U2 correction ON':'U2 correction OFF'):(v.status&4?'Calibrated':'Uncalibrated'))+
      ' · Peak load '+load.toFixed(1)+'%'+(session?.fastSampling?' · '+v.batch+' scans/batch · drops '+v.drops:'') : '';
    el('tuneFacts').classList.toggle('tune-invalid',!!v && ((v.status&3)!==3 || load>=100));
    if (session?.device.legend && v)
      el('tuneVersion').textContent=session.device.galaxy?'Ultimate Legend '+firmwareLabel():'Ultimate Legend · FF40 · '+firmwareLabel();
  }

  const offline='Connect the controller via USB, then click "Connect Controller" at the top right.';
  async function stop(reason) {
    const old=session;
    if (!old) return;
    session=null;
    clearTimeout(old.timer);
    clearTimeout(old.feelTimer);
    clearTimeout(old.timeout);
    old.job?.control.abort();
    old.job?.reject(new DOMException('Disconnected','AbortError'));
    active=null;
    draft={...DEFAULTS};
    measure.reset();
    showStats(null);
    el('tuneDetails').open=false;
    el('tuneRates').open=true;
    for (const side of sides) el(side+'Fine').open=false;
    refresh(true);
    if (old.job?.auto) reason='Test interrupted. Please reconnect and check settings.';
    if (old.write || old.job?.writes) reason='Settings not confirmed. Please reconnect and verify.';
    message(reason || offline,!!reason);
    if (old.reject) old.reject(new Error(reason || 'Connection cancelled.'));
    else if (reason) onDisconnect(reason);
    if (old.device.opened) {
      try { await old.device.close(); } catch { /* already detached */ }
    }
  }
  // Calibration and burst downloads share EP0 with diagnostics. Wait for the
  // current F5/F6 poll, then let a single operation hold the device.
  function exclusive(task,control,writes=false,auto=false) {
    const s=session;
    if (writes && !guardWrite())
      return Promise.reject(Object.assign(new Error('Read-Only Lock is ON — unlock in top bar to write to controller.'), {readOnlyBlocked:true}));
    if (s?.device.legend && !s.device.writable)
      return Promise.reject(new Error('Read-only connection cannot send tuning commands.'));
    if (!s?.shape || !active || measuring || s.job || s.write)
      return Promise.reject(new Error('Finish the current test first.'));
    return new Promise((resolve,reject)=>{
      s.job={task,control,writes,auto,resolve,reject,tuneRevision:active.revision,revision:s.shape.revision};
      clearTimeout(s.timer);
      refresh();
      if (!s.pending) processJob(s);
    });
  }
  async function processJob(s) {
    const job=s.job;
    try {
      if (job.control.signal.aborted) throw new DOMException('Cancelled','AbortError');
      if (job.tuneRevision!==active.revision || job.revision!==s.shape.revision)
        throw new Error('Controller settings changed. Please retry.');
      const data=await job.task(s.device);
      if (session!==s) return;
      if (job.writes) {
        const slot=s.activeSlot || s.profiles.boot || 1;
        const result=data.state ? data :
          await changeProfile(s.device,s.profiles,data.revision,2,slot,undefined,job.control.signal);
        if (session!==s) return;
        if (!data.state && !sameShape(result.shape.shape,data.shape))
          throw Error('Stick calibration values changed after saving.');
        s.profiles=result.state;
        s.shape=result.shape;
        active={...result.tune,latency:s.latency,firmware:s.device.galaxyVersion};
        measure.reset();
      }
      job.resolve(data);
    } catch (err) {
      job.reject(err);
      if (job.writes && session===s && !err?.readOnlyBlocked) stop('Calibration apply result could not be confirmed. '+err.message+' Please reconnect and verify.');
    } finally {
      if (session===s) {
        s.afterAuto=job.auto;
        if(job.auto){
          measure.reset();
          message('Automated test finished. Re-reading controller settings.');
        }
        s.job=null;
        s.checked=0;
        s.changed=performance.now();
        refresh();
        s.timer=setTimeout(()=>poll(s),20);
      }
    }
  }
  function runFactory(action) {
    if (!guardWrite()) return Promise.reject(Error('Read-Only Lock is ON — unlock in top bar to calibrate.'));
    const s=session;
    if (s?.shape?.factoryState===undefined) return Promise.reject(Error('Please update controller firmware first.'));
    const control=new AbortController();
    return exclusive(async device=>{
      if (action==='start' || s.factorySlot===undefined) s.factorySlot=(s.profiles.boot || 1)-1;
      const next=await requestFactory(device,action,s.factorySlot,control.signal);
      if (session===s) s.shape=next;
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
    // LC7 keeps F5 travel physical for calibration. For the output monitors,
    // use the final U1 report instead. A keyboard or config packet may be
    // the newest F11 frame, so briefly retain the last valid game report.
    const lc7 = s.device.legend && legendBridgeFamily(s.device.snapshot.extension.tag) === 'LC7';
    // Keep the last complete pair available to the next animation frame
    // while the asynchronous F11 request is still in flight.
    if (!lc7) s.outputTrace = trace;
    if(s.device.legend && (watchKeys?.() || (lc7 && testingButtons())) && !s.job && !s.write){
      const source=sourceFrame(await s.device.receiveFeatureReport(11));
      if(session!==s)return null;
      if(source && (source.version!==s.device.snapshot.extension.version || source.tag!==s.device.snapshot.extension.tag))
        throw Error('Button firmware changed. Please reconnect.');
      if (lc7) {
        const now = performance.now();
        if (source && s.outputStamp !== source.stamp) {
          s.outputStamp = source.stamp;
          s.outputAt = now;
          s.outputTriggers = source.back;
        }
        const [lt,rt] = s.outputTriggers && now - s.outputAt < 100 && (trace.status & 3) === 3 && !trace.fault
          ? s.outputTriggers : [0,0];
        s.outputTrace = {...trace, lt, rt};
      }
      if(watchKeys?.())onKeys(s.device,source,s.outputTrace);
    } else if (lc7) s.outputTrace = null;
    return trace;
  }
  // Only one feature transaction in flight. A write is queued until the current
  // GET finishes, and sent exactly once even if its acknowledgement is delayed.
  async function poll(s) {
    if (session!==s || s.pending || s.job) return;
    s.pending=true;
    clearTimeout(s.timer);
    s.timeout=setTimeout(()=>{if (session===s) stop('Controller stopped responding. Please reconnect.');},1500);
    try {
      const w=s.write;
      // Sample input between normal settings polls, in the same USB queue.
      if (!w && active && (testingButtons()||watchKeys?.()) && performance.now()-s.settingsAt<200) {
        await readTrace(s,active.mode);
        return;
      }
      if (w && !w.sent) {
        if (!guardWrite()) {
          s.write=null;
          message('Read-Only Lock is ON — settings change was not sent.',true);
          refresh();
          return;
        }
        w.sent=true;
        await s.device.sendFeatureReport(6,encodeSettings(w.config,w.token,w.revision,s.shape?.labVersion??6,s.fastSampling,active?.supportsAxisFlip));
        if (session!==s) return;
      }
      const v=decodeSettings(await s.device.receiveFeatureReport(6));
      if (session!==s) return;
      if ((active && tuningVersion(active)!==tuningVersion(v)) || (!s.lab07 && v.config.usbHz))
        throw new Error('Controller settings changed. Please reconnect.');
      if (active && active.mode!==v.mode) throw new Error('Controller mode switched. Please reconnect.');
      if (v.config.leftRadial!==undefined && s.latency===undefined) {
        // Windows can cache an older product string across firmware updates.
        s.latency=s.device.legend ? s.device.snapshot.latency : await supportsLatency(s.device).catch(()=>false);
        if (session!==s) return;
        s.keyboardVersion=s.device.legend ? false : await readKeyboardVersion(s.device).catch(()=>false);
        if (session!==s) return;
        if (s.keyboardVersion) s.latency=true;
        if (!s.device.legend && !s.latency && s.device.productName==='CE40U Performance 0.19') s.latency=true;
      }
      if (s.latency) v.latency=true;
      const now=performance.now();
      if (v.cycles!==active?.cycles) s.changed=now;
      if (now-s.changed>=1200) throw new Error('Controller stopped responding. Please reconnect.');
      let shapeChanged=false;
      if (s.lab07 && (!s.checked || now-s.checked>=1000)) {
        const next=await readShape(s.device);
        if (session!==s) return;
        if (s.shape && s.shape.labVersion!==next.labVersion) throw new Error('Firmware version changed. Please reconnect.');
        if (s.shape && (s.shape.revision!==next.revision || !sameShape(s.shape.shape,next.shape))) {
          shapeChanged=true;
          measure.reset();
        }
        if ((next.labVersion>=9?next.labVersion:6)!==tuningVersion(v)) throw new Error('Failed to read calibration. Please reconnect.');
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
        s.keyboardVersion='0.'+s.profiles.profileVersion;
        s.latency=v.latency=true;
      }
      if (s.device.galaxy) v.firmware=s.device.galaxyVersion;
      else if (s.keyboardVersion) v.firmware=s.keyboardVersion;
      s.outOfSyncSince=null;
      if (w) {
        if (v.token===w.token) {
          if (v.result===2) throw new Error('Controller rejected these settings. Please read again.');
          if (v.result===3) throw new Error('Profile was modified externally. Please read again.');
          verifyFeel(w,v);
          if (s.device.legend) {
            const check=decodeSettings(await s.device.receiveFeatureReport(6));
            if (session!==s) return;
            verifyFeel(w,check);
            if (check.mode!==v.mode || check.labVersion!==v.labVersion)
              throw new Error('Controller mode or version changed. Please reconnect.');
          }
          s.write=null;
          if (!s.feelPending) draft={...v.config};
          if (s.device.legend) {
            const changes=feelChanges(active.config,v.config);
            message('Two readbacks match (rev '+w.revision+' → '+v.revision+'). '+(changes?changes+'. ':'')+'Not saved to boot profile.');
          } else message((w.reset?'Default feel restored. ':'Settings applied. ')+(v.labVersion>=15?'To keep across power cycles, save to controller.':'Resets to default after power cycle.'));
        } else {
          if (now-w.start>=1200 || v.revision!==w.revision)
            throw new Error('Settings not confirmed. Please reconnect and verify.');
          return;
        }
      }
      const updated=!active || active.revision!==v.revision || !sameSettings(active.config,v.config);
      if (updated) {
        if (!w) {
          if (s.afterAuto) message('Automated test finished; current settings refreshed.');
          else if (active) message('Controller settings were updated.',true);
          else message('');
        }
        measure.reset();
        if(!w || !s.feelPending) draft={...v.config};
      }
      s.afterAuto=false;
      const rate=ratesBetween(active,v);
      const stateChanged=active?.status!==v.status;
      active=v;
      showStats(v,rate);
      if (updated || w || shapeChanged || stateChanged) refresh((updated || !!w) && !s.feelPending);
      if (s.write || s.job) return;
      const t=await readTrace(s,v.mode);
      if (!t || session!==s) return;
      s.settingsAt=performance.now();
      if (s.resolve) {
        s.resolve(s.shape?.labVersion ?? 6);
        s.resolve=s.reject=null;
      }
      if (!s.write && !s.job) measure.feed({...t,firmware:firmwareLabel(),clockHz:v.clockHz,settings:v.config,revision:v.revision,rate});
    } catch(e) {
      if (session===s) {
        if (e?.readOnlyBlocked) {
          s.write=null;
          message(e.message || 'Read-Only Lock is ON — write blocked.',true);
          refresh();
        } else {
          stop(e instanceof DOMException ? 'Read failed. Please reconnect.' : e.message || 'Read failed. Please reconnect.');
        }
      }
    } finally {
      clearTimeout(s.timeout);
      s.pending=false;
      if (session===s) {
        if (s.job) processJob(s);
        else {
          const delay=s.write || measure.tracingTravel() ? 40 : testingButtons() ? 12 : watchKeys?.() ? 24 : 200;
          s.timer=setTimeout(()=>poll(s),delay);
        }
      }
    }
  }
  function firmwareLabel() {
    if (session?.device.galaxy) return session.device.galaxyVersion;
    if (session?.device.legend && !session.latency) return 'Version unconfirmed';
    const version = session?.shape?.labVersion ?? 6;
    if (session?.keyboardVersion) return session.keyboardVersion;
    if (session?.latency) return '0.19';
    if (active?.config.leftRadial!==undefined) return '0.18';
    return firmwareVersion(session?.device, version);
  }
  function open(device) {
    if (session || (device.opened && !device.legend)) throw new Error('Controller is already in use. Close other tuning tabs first.');
    return new Promise((resolve,reject)=>{
      const s=session={device,fastSampling:!!device.snapshot?.extension?.arc128,lab07:device.legend || supports07(device),resolve,reject};
      message('Reading settings…');
      refresh();
      s.timeout=setTimeout(()=>{if(session===s) stop('Controller stopped responding. Please reconnect.');},3000);
      device.open().then(()=>{
        clearTimeout(s.timeout);
        if (session===s) return poll(s);
        if (session?.device!==device && device.opened) return device.close();
      }).catch(()=>{if(session===s) stop('Connection failed. Please unplug and reconnect the controller.');});
    });
  }
  function commit(restore,live=false) {
    const s=session, version=s?.shape?.labVersion??6;
    if (!guardWrite()) return message('Read-Only Lock is ON — unlock in top bar to write to controller.',true);
    if (s?.device.legend && !s.device.writable) return message('Read-only connection — controller not modified.',true);
    const defaults=active?.config.leftRadial!==undefined?DEFAULTS18:version>=11?DEFAULTS11:version>=9?DEFAULTS09:DEFAULTS;
    const config={...(restore?defaults:draft)};
    if (!s || !active || s.write || s.job || measuring || !validSettings(config,version,s.fastSampling,active.supportsAxisFlip)) return;
    const token=(crypto.getRandomValues(new Uint32Array(1))[0] || 1);
    s.write={config,live,reset:restore,token:token===active.token ? (token+1)>>>0 || 1 : token,
      revision:active.revision,start:performance.now()};
    refresh();
    message('Applying…');
    poll(s);
  }
  apply.onclick=()=>commit(false);
  reset.onclick=()=>{
    if(!confirmDestructive('Restore default Stick Feel settings for both sticks?'))return;
    commit(true);
  };
  navigator.hid?.addEventListener('disconnect',e=>{if (session && (session.device===e.device || session.device.raw===e.device)) stop('Controller disconnected.');});
  window.addEventListener('beforeunload',e=>{
    if(session?.job?.auto){ e.preventDefault();e.returnValue=''; }
  });
  document.addEventListener('click',e=>{
    if(session?.job?.auto && e.target.closest('[data-page],[data-workbench-page]')){
      e.preventDefault();e.stopImmediatePropagation();
      message('Automated test running — click "Stop & Restore" before switching pages.',true);
    }
  },true);
  window.addEventListener('pagehide',()=>stop('Please reconnect the controller.'));
  showStats(null);
  message(offline);
  refresh(true);
  return {
    open, stop, firmwareLabel,
    refreshAccess() { refresh(); },
    currentSnapshot() {
      const s=session;
      if (!s?.device.legend || !active || locked || !s.trace || s.profiles?.revision!==active.revision ||
          performance.now()-s.settingsAt>1500) throw new Error('Syncing with controller. Please try again shortly.');
      return {settings:active,trace:s.trace,shape:s.shape,profiles:s.profiles,latency:s.latency,
        extension:s.device.lastMapping??s.device.snapshot.extension};
    },
    get buttonTrace() {
      if (!session?.trace || performance.now()-session.traceAt>500) return null;
      return legendBridgeFamily(session.device.snapshot?.extension?.tag) === 'LC7' ? session.outputTrace : session.trace;
    },
    get supportsTurbo() { return session?.profiles?.profileVersion>=22; },
    get factoryBuild() { return session?.shape?.factoryState!==undefined; },
    get locked() { return locked; },
    select(index) {
      lab.select(index);
      if(index===0 && !el('tuneStatus').classList.contains('tune-alert'))message('');
      if(session?.profiles)refresh();
    },
    withDevice(task,control=new AbortController()) { return exclusive(task,control); }
  };
}
