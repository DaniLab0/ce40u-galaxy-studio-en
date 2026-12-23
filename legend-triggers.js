import {validTriggers,readExtension,applyTriggers} from './legend-extension.js';
import {readProfiles} from './legend-profiles.js';
import {DEFAULT_TRIGGER_DEADZONE,DEFAULT_TRIGGER_ZONES,sameTriggers,saveLegendTriggerProfile} from './legend-trigger-settings.js';
import {guardWrite, isReadOnlyLocked} from './safety.js';

const SAVE_IDLE_MS=450;

export function mountTriggers(root,withDevice){
  root.innerHTML=`
    <div class="tune-row"><h2>Trigger Deadzone</h2><button data-read class="button button-outline">Reload</button></div>
    <div class="segmented" aria-label="Select Trigger"><button data-lt>Left Trigger LT</button><button data-rt>Right Trigger RT</button></div>
    <div class="arc-fields">${['Start','End'].map(name=>`
      <label><strong>${name}</strong>
        <input type="range" min="0" max="99" step="1" aria-label="${name} deadzone">
        <span><input type="number" min="0" max="99" step="1" aria-label="${name} percent"> %</span>
      </label>`).join('')}
    </div>
    <div class="arc-bar" aria-hidden="true"><div></div></div>
    <p data-response-note></p>
    <label class="toggle-row"><strong>Sync Left &amp; Right Triggers</strong><input type="checkbox" data-sync><span class="toggle" aria-hidden="true"></span></label>
    <div class="tune-row"><span data-values></span><button data-reset class="button button-ghost">Reset This Side to Default (${DEFAULT_TRIGGER_DEADZONE}%)</button></div>
    <div class="tune-row tune-footer"><span role="status"></span><button class="button button-outline" data-retry hidden>Retry</button></div>
    <p>Changes take effect immediately when writes are unlocked. After pausing ~0.5 s, settings auto-save to the current boot profile (persisted after power off). The boot profile also records your currently applied stick settings and calibration.</p>`;
  const q=s=>root.querySelector(s),fields=[...root.querySelectorAll('.arc-fields label')];
  const sync=q('[data-sync]'),read=q('[data-read]'),retry=q('[data-retry]'),status=q('[role=status]');
  let link=null,writable=false,visible=false,locked=false,side=0,generation=0;
  let current=null,draft=DEFAULT_TRIGGER_ZONES.slice(),next=null,savePending=false,saveDue=0;
  let running=null,failed=null,resume=false,refresh=false,firstRead=true,wake=null;

  function announce(text,error=false){
    status.textContent=text;
    status.classList.toggle('tune-invalid',error);
  }

  function draw(fill=false){
    const [lo,hi]=draft.slice(side,side+2),valid=validTriggers(draft);
    const block=locked && running!=='write';
    for(const node of root.querySelectorAll('input,button'))node.disabled=block||running==='read'||!current||!!failed;
    read.disabled=locked||!!running||!writable||(!failed&&(!!next||savePending));
    retry.hidden=!failed;
    retry.disabled=locked||!!running||!writable;
    for(const [i,btn] of [q('[data-lt]'),q('[data-rt]')].entries()){
      btn.classList.toggle('selected',i*2===side);
      btn.setAttribute('aria-pressed',String(i*2===side));
    }
    for(const [i,row] of fields.entries()){
      const [r,n]=row.querySelectorAll('input'),v=draft[side+i];
      if(fill)n.value=Number.isFinite(v)?v:'';
      r.value=Number.isFinite(v)?v:0;
      r.style.setProperty('--progress',100*(+r.value)/99+'%');
      n.setAttribute('aria-invalid',String(!valid));
    }
    q('.arc-bar div').style.cssText=valid?'margin-left:'+lo+'%;width:'+(100-lo-hi)+'%':'width:0';
    q('[data-response-note]').textContent=valid?'Starts responding past '+lo+'%; hits 100% at '+(100-hi)+'%.':'Start and End must be non-negative integers summing below 100% on each side.';
    q('[data-values]').textContent=current?'Controller current (Start / End)  LT '+current[0]+'% / '+current[1]+'%  RT '+current[2]+'% / '+current[3]+'%':'';
  }

  function schedule(){queueMicrotask(pump);}
  function pump(){
    if(!writable||locked||running||failed)return;
    if(next||savePending){
      if(isReadOnlyLocked()){next=null;savePending=false;return;}
      void writeBurst();
    } else if(visible&&refresh)void load();
  }

  function queueEdit(fill=true,saveEvenIfUnchanged=false){
    if(!current||failed||!writable)return;
    if(!guardWrite()){
      draft=current.slice();
      draw(true);
      announce('Read-Only Lock is ON — unlock in top bar to adjust trigger deadzones.',true);
      return;
    }
    if(sync.checked)draft.splice(2-side,2,...draft.slice(side,side+2));
    if(validTriggers(draft)){
      next=draft.slice();
      saveDue=performance.now()+SAVE_IDLE_MS;
      if(saveEvenIfUnchanged)savePending=true;
    }else{
      // An empty number field or an invalid pair is never sent.
      next=null;
    }
    wake?.();
    draw(fill);
    schedule();
  }

  function waitForEdit(ms){
    return new Promise(resolve=>{
      const done=()=>{
        clearTimeout(timer);
        if(wake===done)wake=null;
        resolve();
      };
      const timer=setTimeout(done,ms);
      wake=done;
    });
  }

  function readZones(extension){
    if(!extension.arc128)throw Error('Current firmware does not provide trigger deadzone tuning.');
    return extension.triggers;
  }

  async function load(){
    const session=generation;
    running='read';
    refresh=false;
    failed=null;
    announce('Reading triggers…');
    draw();
    try{
      const result=await withDevice(async device=>{
        const zones=readZones(await readExtension(device));
        // Only an empty boot bank with untouched zero values gets the new default.
        let initialize=false;
        if(firstRead&&zones.every(v=>v===0)){
          const bank=await readProfiles(device);
          initialize=!bank.boot&&!bank.mask;
        }
        return {zones,initialize};
      });
      if(session!==generation)return;
      firstRead=false;
      current=result.zones;
      if(result.initialize && isReadOnlyLocked()){
        draft=current.slice();
        announce('Read-Only Lock is ON — empty profile has 0% triggers. Unlock to apply the recommended 7% default.');
      } else {
        draft=(result.initialize?DEFAULT_TRIGGER_ZONES:current).slice();
        if(result.initialize){
          next=draft.slice();
          saveDue=performance.now();
          announce('Applying 7% default deadzone…');
        }else announce('Loaded both trigger settings.');
      }
    }catch(error){
      if(session===generation){
        failed='read';
        announce(error.message||'Trigger settings read could not be confirmed.',true);
      }
    }finally{
      if(session===generation){
        running=null;
        draw(true);
        schedule();
      }
    }
  }

  async function writeBurst(){
    const session=generation;
    let stage='apply',inFlight=null;
    running='write';
    draw();
    try{
      await withDevice(async device=>{
        if(session!==generation)return;
        if(resume){
          resume=false;
          const actual=readZones(await readExtension(device));
          if(session!==generation)return;
          if(!sameTriggers(actual,current)){
            if(!sameTriggers(actual,next))throw Error('Trigger settings changed. Please reload.');
            savePending=true;
          }
          current=actual;
        }
        while(session===generation&&(next||savePending)){
          if(isReadOnlyLocked()){next=null;savePending=false;break;}
          if(next){
            inFlight=next;
            next=null;
            if(!sameTriggers(inFlight,current)){
              stage='apply';
              announce('Applying trigger deadzone…');
              const applied=await applyTriggers(device,current,inFlight);
              if(session!==generation)return;
              current=readZones(applied);
              savePending=true;
              draw();
            }
            inFlight=null;
            continue;
          }
          const delay=saveDue-performance.now();
          if(delay>0){
            announce('Applied live — waiting to save to boot profile…');
            await waitForEdit(delay);
            continue;
          }
          stage='save';
          announce('Applied live — saving to boot profile…');
          const saved=await saveLegendTriggerProfile(device,current);
          if(session!==generation)return;
          savePending=false;
          announce('Saved to boot profile '+saved.slot+' (persisted after power off).');
        }
      });
    }catch(error){
      if(session===generation){
        if(!next&&inFlight&&sameTriggers(draft,inFlight))next=inFlight;
        failed=stage;
        announce((stage==='save'?'Applied, but boot-profile save was not confirmed. ':'Trigger apply was not confirmed. ')+(error.message||'Please reload.'),true);
      }
    }finally{
      if(session===generation){
        running=null;
        draw();
        schedule();
      }
    }
  }

  fields.forEach((row,i)=>{
    const [range,number]=row.querySelectorAll('input');
    for(const node of [range,number])node.oninput=()=>{
      draft[side+i]=node.valueAsNumber;
      queueEdit(node===range);
    };
  });
  sync.onchange=()=>{if(sync.checked)queueEdit();};
  q('[data-reset]').onclick=()=>{
    draft.splice(side,2,DEFAULT_TRIGGER_DEADZONE,DEFAULT_TRIGGER_DEADZONE);
    queueEdit(true,true);
  };
  q('[data-lt]').onclick=()=>{side=0;draw(true);};
  q('[data-rt]').onclick=()=>{side=2;draw(true);};
  retry.onclick=()=>{
    if(!guardWrite())return;
    if(failed==='read')refresh=true;
    else resume=true;
    failed=null;
    saveDue=performance.now();
    schedule();
  };
  read.onclick=()=>{
    failed=null;next=null;savePending=false;resume=false;
    refresh=true;
    schedule();
  };

  function update(device,busy,shown){
    locked=busy;
    const enabled=!!(device?.snapshot.extension.arc128&&device.writable);
    if(link!==device||enabled!==writable){
      generation++;
      wake?.();
      link=device;writable=enabled;side=0;current=null;running=null;
      next=null;savePending=false;failed=null;resume=false;firstRead=true;
      draft=DEFAULT_TRIGGER_ZONES.slice();sync.checked=false;
      refresh=enabled;
      announce(enabled?'Reading…':'Enable tuning session first.');
      draw(true);
    }else if(shown&&!visible&&!failed)refresh=true;
    visible=shown;
    if(visible)draw();
    schedule();
  }
  // Live mode waits for the pending save before the user leaves this panel.
  update.drain=async()=>{
    const session=generation;
    while(session===generation&&writable&&!failed&&(running||next||savePending)){
      if(isReadOnlyLocked()){next=null;savePending=false;break;}
      pump();
      await new Promise(resolve=>setTimeout(resolve,25));
    }
  };
  return update;
}
