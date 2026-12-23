import {validTriggers,readExtension,applyTriggers} from './legend-extension.js';
import {confirmDestructive} from './safety.js';

export function mountTriggers(root,withDevice){
  root.innerHTML=`
    <div class="tune-row"><h2>Trigger Deadzone</h2><button data-read class="button button-outline">Read Again</button></div>
    <div class="segmented" aria-label="Select trigger"><button data-lt>Left Trigger LT</button><button data-rt>Right Trigger RT</button></div>
    <div class="arc-fields">${['Start','End'].map((name,i)=>`
      <label><strong>${name}</strong>
        <input type="range" min="0" max="99" step="1" aria-label="${name} deadzone">
        <span><input type="number" min="0" max="99" step="1" aria-label="${name} percentage"> %</span>
      </label>`).join('')}
    </div>
    <div class="arc-bar" aria-hidden="true"><div></div></div>
    <p data-response-note></p>
    <label class="toggle-row"><strong>Sync left & right triggers</strong><input type="checkbox" data-sync><span class="toggle" aria-hidden="true"></span></label>
    <div class="tune-row"><span data-values></span><button data-reset class="button button-ghost">Reset This Side</button></div>
    <div class="tune-row tune-footer"><span role="status"></span><button class="button button-accent" data-apply>Apply & Verify</button></div>
    <p>Adjusts the physical triggers only. After applying, press slowly in "Button Test" to check. To persist across power cycles, select a profile under "Stick Feel".</p>`;
  const q=s=>root.querySelector(s),fields=[...root.querySelectorAll('.arc-fields label')];
  const apply=q('[data-apply]'),sync=q('[data-sync]'),read=q('[data-read]'),status=q('[role=status]');
  let link=null,shown=false,locked=false,waiting=false,side=0,current=null,draft=[0,0,0,0],generation=0;
  function draw(fill=false){
    const [lo,hi]=draft.slice(side,side+2),valid=validTriggers(draft);
    for(const node of root.querySelectorAll('input,button'))node.disabled=locked||waiting||!current;
    read.disabled=locked||waiting||!link?.writable;
    apply.disabled=apply.disabled||!valid||String(current)===String(draft);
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
    q('[data-response-note]').textContent=valid?'Begins responding past '+lo+'%, reaches full output at '+(100-hi)+'%.':'Start and end must be non-negative integers totaling less than 100% per side.';
    q('[data-values]').textContent=current?'Current on controller (Start / End)  LT '+current[0]+'% / '+current[1]+'%  RT '+current[2]+'% / '+current[3]+'%':'';
  }
  function edit(fill=true){
    if(sync.checked)draft.splice(2-side,2,...draft.slice(side,side+2));
    status.textContent=String(draft)===String(current)?'In sync':'Unapplied changes';
    draw(fill);
  }
  async function run(write){
    if(!shown||!link?.writable||waiting||locked)return;
    const id=generation,prev=current,next=draft.slice();
    waiting=true;
    status.textContent=write?'Applying and verifying both sides…':'Reading triggers…';
    draw();
    try{
      const result=await withDevice(d=>write?applyTriggers(d,prev,next):readExtension(d));
      if(id!==generation)return;
      if(!result.arc128)throw Error('Current firmware does not expose trigger tuning.');
      current=result.triggers;
      draft=current.slice();
      if(!write)sync.checked=false;
      status.textContent=write?'Two readbacks match. Not yet saved to boot profile.':'Read both sides.';
    }catch(e){
      if(id===generation){current=null;status.textContent=e.message;}
    }finally{
      if(id===generation){waiting=false;draw(true);}
    }
  }
  fields.forEach((row,i)=>{
    const [range,number]=row.querySelectorAll('input');
    for(const node of [range,number])node.oninput=()=>{
      draft[side+i]=node.valueAsNumber;
      edit(node===range);
    };
  });
  sync.onchange=()=>edit();
  q('[data-reset]').onclick=()=>{
    if(!confirmDestructive('Reset '+(side?'Right Trigger (RT)':'Left Trigger (LT)')+' deadzone draft to default (4% start / 0% end)?'))return;
    draft.splice(side,2,4,0);
    edit();
  };
  q('[data-lt]').onclick=()=>{side=0;draw(true);};
  q('[data-rt]').onclick=()=>{side=2;draw(true);};
  apply.onclick=()=>run(true);
  read.onclick=()=>run(false);
  return (device,busy,visible)=>{
    locked=busy;
    const active=!!(visible&&device?.snapshot.extension.arc128&&device.writable);
    if(link!==device||active!==shown){
      generation++;link=device;shown=active;waiting=false;side=0;current=null;
      draft=[0,0,0,0];sync.checked=false;
      status.textContent=active?'Reading…':'Please enable tuning at the top first.';
      draw(true);
      if(active)queueMicrotask(()=>run(false));
    } else if(active)draw();
  };
}
