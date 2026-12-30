import {applyTriggers,readExtension} from './legend-extension.js?v=43';
import {DEFAULT_TRIGGER_DEADZONE,saveLegendTriggerProfile} from './legend-trigger-settings.js';
import {mountTriggerCalibration as mountClassic,readLegendTriggers} from './trigger-calibration.js?v=43';
import {captureRest,capturePresses} from './u2-triggers.js?v=43';
import {guardWrite} from './safety.js';

const TRAVEL_MAX=255;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const recommendation='Recommended minimum micro-switch trigger deadzone: LT 7% · RT 7% (upstream note references end deadzone; calibration enforces a 7% minimum start deadzone to prevent false activation).';

function displayTravel(value,rest) {
  const span=Math.max(1,TRAVEL_MAX-rest);
  return clamp(Math.round((value-rest)*TRAVEL_MAX/span),0,TRAVEL_MAX);
}

export function legendLimitsFromMeasured(measured) {
  const starts=[measured[0],measured[2]].map(value=>clamp(
    Math.round(value*100/TRAVEL_MAX),DEFAULT_TRIGGER_DEADZONE,99));
  const ends=[measured[1],measured[3]].map(value=>
    Math.max(0,Math.round((TRAVEL_MAX-value)*100/TRAVEL_MAX)));
  return [starts[0],Math.min(ends[0],99-starts[0]),
    starts[1],Math.min(ends[1],99-starts[1])];
}

async function measure(device,signal,phase,update) {
  const previous=await readExtension(device);
  if(!previous.arc128)throw Error('Current firmware does not support trigger calibration.');
  const options={restMax:TRAVEL_MAX};
  const rest=await captureRest(device,10,signal,readLegendTriggers,options);
  phase('Press both triggers all the way down 3 times. Pause briefly at the bottom, then release completely.');
  const measured=await capturePresses(device,10,rest,signal,
    (values,counts)=>update(values,counts,rest),readLegendTriggers,options);
  return {previous,limits:legendLimitsFromMeasured(measured),applied:false};
}

function mountLegend(root,run) {
  root.innerHTML=`
    <p>Measures release position and full press travel for both triggers, keeping at least a ${DEFAULT_TRIGGER_DEADZONE}% start deadzone. Stick calibration is not changed.</p>
    <p data-trigger-note>Micro-switch triggers set below 7% deadzone may auto-trigger with no input.</p>
    <div class="trigger-travel-meters">
      ${['Left Trigger LT','Right Trigger RT'].map(name=>`<label>${name}
        <progress aria-label="${name} travel" max="255" value="0"></progress><strong>0 / 3</strong>
      </label>`).join('')}
    </div>
    <p data-trigger-progress role="status"></p>
    <p data-trigger-preview hidden>${recommendation}</p>
    <div class="tune-actions">
      <button type="button" data-trigger-start class="button button-accent">Start Capture</button>
      <button type="button" data-trigger-cancel class="button button-outline" hidden>Cancel Capture</button>
      <button type="button" data-trigger-save class="button button-accent" hidden>Save Calibration</button>
    </div>`;
  const q=key=>root.querySelector('[data-trigger-'+key+']');
  const meters=[...root.querySelectorAll('progress')];
  let visible=false,epoch,locked=false,job=null,draft=null,saved=false;

  function progress(values=[0,0],counts=[0,0],rest=null) {
    meters.forEach((meter,i)=>{
      meter.value=counts[i]===3?TRAVEL_MAX:rest?displayTravel(values[i],rest[i]):0;
      meter.nextElementSibling.textContent=counts[i]+' / 3';
    });
  }
  function status(message,error=false) {
    const node=q('progress');
    node.textContent=message;
    node.classList.toggle('tune-invalid',error);
  }
  function render() {
    q('start').disabled=!visible||locked||!!job;
    q('cancel').hidden=!job||job.saving;
    q('save').hidden=!draft;
    q('save').disabled=!visible||locked||!!job;
    q('preview').hidden=!draft&&!saved;
  }
  q('start').onclick=async()=>{
    if(!visible||locked||job)return;
    draft=null;
    saved=false;
    const current=job={control:new AbortController()};
    const signal=current.control.signal;
    progress();
    status('Release both triggers completely and hold still.');
    render();
    try {
      const result=await run(device=>measure(device,signal,text=>{
        if(job===current&&!signal.aborted)status(text);
      },(values,counts,rest)=>{
        if(job!==current||signal.aborted)return;
        progress(values,counts,rest);
        if(counts.every(n=>n===3))status('Release both triggers — verifying release position.');
      }),current.control,false);
      if(job!==current||signal.aborted)return;
      draft=result;
      status('Capture complete. Click "Save Calibration" to apply.');
    }catch(error){
      if(job===current){progress();status(signal.aborted?'Canceled — original settings unchanged.':error.message,!signal.aborted);}
    }finally{
      if(job===current){job=null;render();}
    }
  };
  q('cancel').onclick=()=>{if(job&&!job.saving)job.control.abort();};
  q('save').onclick=async()=>{
    if(!draft||!visible||locked||job)return;
    if(!guardWrite())return status('Read-Only Lock is ON — unlock in top bar to save trigger calibration.',true);
    const current=job={control:new AbortController(),saving:true};
    const {previous,limits}=draft;
    const signal=current.control.signal;
    status('Applying and saving to boot profile…');
    render();
    try{
      const result=await run(async device=>{
        signal.throwIfAborted();
        if(!draft.applied){
          await applyTriggers(device,previous.triggers,limits);
          if(job===current)draft.applied=true;
        }
        return saveLegendTriggerProfile(device,limits,signal);
      },current.control,false);
      if(job===current){
        saved=true;
        draft=null;
        status('Trigger calibration saved to boot profile '+result.slot+'.');
      }
    }catch(error){
      if(job===current)status((draft.applied?'Calibration applied, but boot-profile save was not confirmed. ':'')+
        (error.message||'Save could not be confirmed. Reconnect and verify.'),true);
    }finally{
      if(job===current){job=null;render();}
    }
  };
  return {sync(shown,model,session,busy){
    if(visible!==shown||epoch!==session){
      job?.control.abort();
      job=draft=null;
      saved=false;
      progress();
      status('');
    }
    visible=shown;epoch=session;locked=busy;
    render();
  }};
}

export function mountTriggerCalibrationForDevice(root,run) {
  let active=mountClassic(root,run),model=null;
  return {sync(shown,next,session,busy){
    if((next==='legend')!==(model==='legend')){
      active.sync(false,model,session,true);
      active=(next==='legend'?mountLegend:mountClassic)(root,run);
    }
    model=next;
    active.sync(shown,model,session,busy);
  }};
}
