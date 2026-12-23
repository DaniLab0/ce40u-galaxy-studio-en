import {decodeTrace06} from './lab-trace.js';
import {decodeSettings} from './u2-codec.js';
import {readShape,sameShape,transfer} from './u2-lab07.js';
import {changeProfile,readProfiles} from './u2-profiles.js';
import {applyTriggers,readExtension} from './legend-extension.js';
import {captureRest,capturePresses,limitsWithDeadzone,readTriggers} from './u2-triggers.js';
import {assertWritable} from './safety.js';

const same=(a,b)=>a.length===b.length && a.every((n,i)=>n===b[i]);
const TRAVEL_MAX=255;

function legendLimitsFromMeasured(measured) {
  // Legend stores the two unused ends of each stroke as percentages.
  return [0,2].flatMap(index=>{
    const start=Math.max(4,Math.round(measured[index]*100/TRAVEL_MAX));
    const end=Math.round((TRAVEL_MAX-measured[index+1])*100/TRAVEL_MAX);
    if (start+end>=100) throw new Error('Trigger travel is too short. Fully release both triggers and recalibrate.');
    return [start,end];
  });
}

export async function readLegendTriggers(device,signal) {
  const trace=decodeTrace06(await transfer(()=>device.receiveFeatureReport(5),signal));
  return {mode:trace.mode,ready:!trace.fault && (trace.status&3)===3,
    sequence:trace.generation,values:[trace.lt,trace.rt]};
}

async function classicSnapshot(device,signal) {
  const tune=decodeSettings(await transfer(()=>device.receiveFeatureReport(6),signal));
  const shape=await readShape(device,signal);
  const bank=await readProfiles(device,signal);
  const input=await readTriggers(device,signal);
  if (bank.revision!==tune.revision || input.mode!==tune.mode || !input.ready || tune.status!==7 ||
      [1,2,3,10,11,12,14].includes(input.factoryState))
    throw new Error('Controller is not ready or stick calibration is in progress. Please try again shortly.');
  return {tune,shape,bank,limits:input.limits};
}

export async function measureTriggerTravel(device,kind,signal,phase,update) {
  const legend=kind==='legend';
  const previous=legend ? await readExtension(device) : await classicSnapshot(device,signal);
  if (legend && !previous.arc128) throw new Error('Current firmware does not support trigger calibration.');
  if (!legend && (previous.shape.shape.flags&5)!==5)
    throw Error('Complete center and rim calibration in "Stick Calibration → Galaxy Calibration" first, or enable "Calibrate triggers together".');
  const mode=legend?10:previous.tune.mode;
  const read=legend?readLegendTriggers:readTriggers;
  const options=legend?{restMax:TRAVEL_MAX}:undefined;
  const rest=await captureRest(device,mode,signal,read,options);
  phase('Press both triggers fully 3 times. Pause briefly at the bottom, then release completely.');
  const measured=await capturePresses(device,mode,rest,signal,update,read,options);
  return {kind,previous,limits:legend?legendLimitsFromMeasured(measured):limitsWithDeadzone(measured)};
}

export async function saveTriggerTravel(device,{kind,previous,limits},signal) {
  assertWritable();
  if (kind==='legend') {
    signal.throwIfAborted();
    return applyTriggers(device,previous.triggers,limits);
  }
  const {tune,shape,bank,limits:active}=await classicSnapshot(device,signal);
  if (tune.mode!==previous.tune.mode || bank.revision!==previous.bank.revision ||
      shape.revision!==previous.shape.revision || !sameShape(shape.shape,previous.shape.shape) ||
      !same(active,previous.limits)) {
    const error=new Error('Controller settings changed. Please recapture.');
    error.rejected=true;
    throw error;
  }
  // The existing F12 transaction accepts complete calibration records only.
  // Pass the freshly verified stick values unchanged and check both readbacks.
  return changeProfile(device,bank,shape.revision,5,0,{mode:tune.mode,shape:shape.shape,limits},signal);
}

export function mountTriggerCalibration(root,run) {
  root.innerHTML=`
    <p>Measures the rest position and full-press travel of both triggers, keeping roughly a 4% initial deadzone. Stick calibration is not affected.</p>
    <p data-trigger-note></p>
    <div class="trigger-travel-meters">
      ${['Left Trigger LT','Right Trigger RT'].map(name=>`<label>${name}
        <progress aria-label="${name} travel" max="255" value="0"></progress><strong>0 / 3</strong>
      </label>`).join('')}
    </div>
    <p data-trigger-progress role="status"></p>
    <p data-trigger-preview hidden></p>
    <div class="tune-actions">
      <button type="button" data-trigger-start class="button button-accent">Start Capture</button>
      <button type="button" data-trigger-cancel class="button button-outline" hidden>Cancel Capture</button>
      <button type="button" data-trigger-save class="button button-accent" hidden>Save Calibration</button>
    </div>`;
  const q=key=>root.querySelector('[data-trigger-'+key+']');
  const meters=[...root.querySelectorAll('progress')];
  let visible=false,kind,epoch,locked=false,job,draft;
  function progress(values=[0,0],counts=[0,0]) {
    meters.forEach((meter,i)=>{
      meter.value=values[i];
      meter.nextElementSibling.textContent=counts[i]+' / 3';
    });
  }
  function status(message,error=false) {
    q('progress').textContent=message;
    q('progress').classList.toggle('tune-invalid',error);
  }
  function render() {
    q('note').textContent=kind==='legend'?'Verify in Button Test after applying. To persist across power cycles, manually save in Stick Feel → Controller Profiles.':
      kind==='classic'?'Calibration is saved to the controller and shared by all onboard profiles.':
      'The current firmware does not expose a standalone trigger calibration interface. Older CE40U firmware can still use "Calibrate triggers together" in Galaxy Calibration.';
    q('start').disabled=!visible||!kind||locked||!!job;
    q('cancel').hidden=!job||job.saving;
    q('save').hidden=!draft;
    q('save').disabled=locked||!!job;
    q('preview').hidden=!draft;
    q('preview').textContent=!draft?'':draft.kind==='legend'?
      'Suggested outer deadzone  LT '+draft.limits[1]+'%  RT '+draft.limits[3]+'%':
      'Rest position and full-press travel measured for both triggers.';
  }
  q('start').onclick=async()=>{
    if (!kind||!visible||locked||job) return;
    try { assertWritable(); } catch (error) { status(error.message, true); return; }
    draft=null;
    const current=job={control:new AbortController()};
    const signal=current.control.signal;
    const model=kind;
    progress();
    status('Release both triggers completely and hold still.');
    render();
    try {
      const result=await run(device=>measureTriggerTravel(device,model,signal,text=>{
        if (job===current&&!signal.aborted) status(text);
      },(values,counts)=>{
        if (job!==current||signal.aborted) return;
        progress(values,counts);
        if (counts.every(n=>n===3)) status('Release both triggers while verifying the rest position.');
      }),current.control,false);
      if (job!==current||signal.aborted) return;
      draft=result;
      status('Capture complete. Click "Save Calibration" to apply.');
    } catch (error) {
      if (job===current) {
        progress();
        status(signal.aborted?'Canceled. Original settings were kept.':error.message,!signal.aborted);
      }
    } finally {
      if (job===current) {job=null;render();}
    }
  };
  q('cancel').onclick=()=>{if (job&&!job.saving) job.control.abort();};
  q('save').onclick=async()=>{
    if (!draft||!visible||locked||job) return;
    try { assertWritable(); } catch (error) { status(error.message, true); return; }
    const current=job={control:new AbortController(),saving:true};
    const requested=draft;
    status('Writing and verifying both triggers.');
    render();
    try {
      await run(device=>saveTriggerTravel(device,requested,current.control.signal),
        current.control,requested.kind==='classic');
      if (job===current) status(requested.kind==='classic'?'Trigger calibration saved to the controller.':
        'Trigger calibration applied. Save in Stick Feel → Controller Profiles before powering off.');
    } catch (error) {
      if (job===current) status(error.message||'Save result could not be confirmed. Please reconnect and verify.',true);
    } finally {
      if (job===current) {job=draft=null;render();}
    }
  };
  return { sync(shown,model,session,busy) {
    if (visible!==shown||epoch!==session||kind!==model) {
      job?.control.abort();
      job=draft=null;
      progress();
      status('');
    }
    visible=shown;kind=model;epoch=session;locked=busy;
    render();
  }};
}
