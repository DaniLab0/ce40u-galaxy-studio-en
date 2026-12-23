import {transfer} from './u2-lab07.js';
import {assertWritable, guardWrite, isReadOnlyLocked} from './safety.js';

const zones=['HOME','Left','Right'];
const modes=['Off','Solid','Breathing','Rainbow','Flow'];
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const byte=(n,max=255)=>Number.isInteger(n)&&n>=0&&n<=max;
const same=(a,b)=>a.every((v,i)=>v===b[i]);
const percent=b=>Math.round(b*100/255);
const hex=values=>'#'+values.slice(3).map(v=>v.toString(16).padStart(2,'0')).join('').toUpperCase();

function ensure(dev){
  if(!dev?.legend||!dev.opened||!dev.writable)throw Error('Controller disconnected. Please reconnect.');
}

// FF40 output 10 / input 30. Install the listener before sending: some USB
// stacks deliver the reply before sendReport resolves. Always remove it.
export async function query(dev,sub,profile=0,zone=0,step=0){
  ensure(dev);
  const raw=dev.raw;
  const data=new Uint8Array(63);
  data.set([85,170,80,sub,profile,zone,step]);
  let receive;
  const reply=new Promise((resolve,reject)=>{
    receive=e=>{
      if(e.reportId!==48)return;
      const view=e.data;
      if(view.byteLength!==63&&view.byteLength!==64)return;
      const bytes=new Uint8Array(view.buffer,view.byteOffset,view.byteLength);
      const b=bytes.length===63?Uint8Array.of(48,...bytes):bytes;
      if(b[0]!==48||b[1]!==85||b[2]!==170||b[4]!==sub)return;
      if(b[3]===212)return reject(Error('Controller rejected the settings read request.'));
      if(b[3]!==208)return;
      if(sub!==1&&(b[5]!==profile||b[6]!==zone))return;
      if(sub===5&&b[7]!==step)return;
      resolve(b);
    };
  });
  raw.addEventListener('inputreport',receive);
  try{
    const [,b]=await transfer(()=>Promise.all([raw.sendReport(16,data),reply]));
    await pause(14);
    ensure(dev);
    return b;
  }finally{raw.removeEventListener('inputreport',receive)}
}

export async function currentProfile(dev){
  const b=await query(dev,1);
  if(String.fromCharCode(...b.slice(11,16))!=='ZDU01'||b[16]!==0||b[5]>3)
    throw Error('Could not identify the active Ultimate Legend profile. Please check the controller.');
  return b[5];
}


// ZDU official macro target IDs are distinct from Galaxy Feature 0B IDs.
// Only ordinary gamepad targets and M3's actual factory light action are editable.
export const nativeDefaults={8:40,10:23,11:24,12:19,13:20};
export const nativeTargets={1:11,2:13,3:14,4:12,5:22,6:21,7:23,8:24,9:19,10:20,13:15,14:16,15:17,16:18,17:9,18:10,19:0};
const nativeSlot={8:2,10:4,11:5,12:6,13:7};
const nativeName={8:'M3',10:'LM',11:'RM',12:'LK',13:'RK'};
const nativeOutputSource={1:23,2:21,3:20,4:22,5:19,6:18,7:4,8:5,9:0,10:1,17:2,18:3,13:15,14:16,15:14,16:17};
const targetCode=(i,value)=>value===0?nativeDefaults[i]:nativeTargets[value];
export function nativeValue(i,row){
  if(!row?.editable)return null;
  const id=row.first[0];
  if(id===nativeDefaults[i])return 0;
  if(row.first[5])return null;
  const key=Object.keys(nativeTargets).find(k=>nativeTargets[k]===id);
  return key===undefined?null:Number(key);
}
export function nativeConflict(keys,value){
  return keys[nativeOutputSource[value]]||0;
}
async function nativeRow(dev,profile,i){
  const slot=nativeSlot[i];
  const first=Array.from((await query(dev,5,profile,slot,0)).slice(8,16));
  const next=Array.from((await query(dev,5,profile,slot,1)).slice(8,16));
  const mode=Array.from((await query(dev,18,profile,slot)).slice(7,9));
  const [id,hi,d,lo,w,type,end,flag]=first;
  const pad=type===0&&(Object.values(nativeTargets).includes(id)||id===nativeDefaults[i]);
  const marker=i>=10&&type===1&&[13,14,15,16,23,24,66+i-10,104+i-10].includes(id);
  const timing=!hi&&!lo&&((d===50&&w===50&&!type)||(d===20&&w===40)||(!id&&!d&&!w));
  const editable=(pad||marker)&&timing&&!end&&[0,1,2].includes(flag)&&
    !next.slice(0,6).some(Boolean)&&[0,1].includes(next[6])&&[0,1,2].includes(next[7])&&
    !mode.some(Boolean);
  return {first,next,mode,editable};
}
export async function readNativeKeys(dev){
  if(!dev.snapshot.extension.nativeKeys)throw Error('Please update to Galaxy Firmware 0.29 first.');
  const profile=await currentProfile(dev),rows={};
  for(const i of Object.keys(nativeSlot))rows[i]=await nativeRow(dev,profile,+i);
  if(await currentProfile(dev)!==profile)throw Error('Active profile changed. Please read again.');
  return {profile,rows};
}
export async function writeNativeKey(dev,previous,i,value){
  const slot=nativeSlot[i],key=targetCode(i,value),old=previous?.rows[i];
  if(!dev.snapshot.extension.nativeKeys||slot===undefined||key===undefined||!old?.editable)
    throw Error('Current setting cannot be modified safely. Please read again.');
  const {profile}=previous;
  const fresh=await nativeRow(dev,profile,i);
  if(JSON.stringify(fresh)!==JSON.stringify(old)||await currentProfile(dev)!==profile)
    throw Error('This button or active profile has changed. Please read again.');
  if(fresh.first[0]===key&&!fresh.first[5])return previous;
  const data=new Uint8Array(63);
  data.set([85,170,81,5,profile,0,slot,0,key,0,key?20:0,0,key?40:0,0,2]);
  ensure(dev);
  assertWritable();
  await transfer(()=>dev.raw.sendReport(16,data));
  await pause(110);
  let row;
  for(let pass=0;pass<2;pass++){
    row=await nativeRow(dev,profile,i);
    if(await currentProfile(dev)!==profile||!row.editable||
       !same(row.first.slice(0,7),[key,0,key?20:0,0,key?40:0,0,0])||
       !same(row.next,old.next)||!same(row.mode,old.mode))
      throw Error('Could not verify readback for '+nativeName[i]+'. Please read again.');
  }
  return {profile,rows:{...previous.rows,[i]:row}};
}


async function readZone(dev,profile,zone){
  const b=await query(dev,16,profile,zone);
  if(b[7]>1||b[8]>4)throw Error(zones[zone]+' lighting data is invalid. Please read again.');
  return Array.from(b.slice(7,13));
}

export async function readLights(dev){
  const profile=await currentProfile(dev),rows=[];
  for(const z of zones.keys())rows.push(await readZone(dev,profile,z));
  return {profile,rows};
}

// Rows are [enabled, effect, brightness, r, g, b]. Do not round a brightness
// byte back to percent when changing another setting.
export async function writeLights(dev,previous,zone,row){
  ensure(dev);
  if(!dev.snapshot.extension.lights)throw Error('Current firmware supports viewing lighting only.');
  const {profile,rows}=previous;
  if(!byte(profile,3)||!byte(zone,3)||!Array.isArray(row)||row.length!==6||
     !Array.from(row).every(v=>byte(v))||row[0]>1||row[1]<1||row[1]>4)
    throw Error('Lighting parameters are out of range.');
  const targets=zone===3?[0,1,2]:[zone];
  const data=new Uint8Array(63);
  data.set([85,170,81,16,profile,zone,...row]);
  const stale='Controller settings have changed. Please read again.';
  if(await currentProfile(dev)!==profile)throw Error(stale);
  for(const z of targets)if(!same(await readZone(dev,profile,z),rows[z]))throw Error(stale);
  ensure(dev);
  assertWritable();
  await transfer(()=>dev.raw.sendReport(16,data));
  await pause(90);
  // A write has no positive acknowledgement. Check each physical zone, not
  // the virtual broadcast address. Do not retry an uncertain write.
  let confirmed;
  for(let pass=0;pass<2;pass++){
    if(pass)await pause(35);
    const state=await readLights(dev);
    if(state.profile!==profile)throw Error(stale);
    for(const z of zones.keys()){
      const expected=targets.includes(z)?row:rows[z];
      if(!same(state.rows[z],expected))throw Error(zones[z]+' zone readback did not match expected value. Please read again.');
    }
    confirmed=state;
  }
  return confirmed;
}

const palette=['#FF3859','#FF8500','#FFD21F','#3CD46F','#00E2DC','#2889FF','#0000FF','#955AFF','#FF5ACC','#FFFFFF'];
const panel=`
  <div class="llTitle"><h2>Lighting Settings</h2>
    <button class="button button-outline" data-ll="read">Read Again</button>
  </div>
  <div class="llZones" role="group" aria-label="Select lighting zone">${[1,0,2].map(z=>
    '<button data-zone="'+z+'"><i></i><span>'+zones[z]+'</span><small>Pending</small></button>').join('')}</div>
  <div class="llOptions">
    <button role="switch" aria-checked="false" data-ll="power"><span>Enable Lighting</span><i></i></button>
    <button role="switch" aria-checked="false" data-ll="all"><span>Sync All 3 Zones</span><i></i></button>
  </div>
  <div class="llHint" data-ll="scope"></div>
  <div class="llGrid">
    <div>
      <h3>Effect</h3>
      <div class="llModes" role="group" aria-label="Lighting effect">${modes.slice(1).map((m,i)=>
        '<button data-effect="'+(i+1)+'"><i></i>'+m+'</button>').join('')}</div>
      <label class="llLevel"><span>Brightness</span><output data-ll="percent"></output>
        <input data-ll="level" type="range" min="0" max="100" step="1" aria-label="Brightness percentage">
      </label>
    </div>
    <div>
      <h3>Color</h3>
      <div class="llColors">
        <label class="llPick"><input data-ll="picker" type="color" aria-label="Custom color"><span data-ll="hex"></span></label>
        <div class="llPalette">${palette.map(c=>'<button data-color="'+c+'" title="'+c+'" aria-label="Color '+c+'" style="--swatch:'+c+'"></button>').join('')}</div>
      </div>
      <div class="llRGB">${['R','G','B'].map((l,i)=>'<label>'+l+'<input data-channel="'+i+'" type="number" min="0" max="255" step="1" inputmode="numeric"></label>').join('')}</div>
      <small class="llHint" data-ll="dynamic">Rainbow and Flow cycle colors automatically on the controller.</small>
    </div>
  </div>
  <div role="status" data-ll="status"></div>`;

export function mountLights(root,run){
  root.innerHTML=panel;
  const el=k=>root.querySelector('[data-ll="'+k+'"]');
  const list=q=>Array.from(root.querySelectorAll(q));
  const buttons=list('[data-zone]'),effects=list('[data-effect]'),swatches=list('[data-color]');
  const fields=list('[data-channel]');
  let dev=null,visible=false,blocked=false,busy=false,epoch=0,timer;
  let actual=null,draft=null,selected=0,sync=false,pending=false,attempted=false;
  function note(message,error=false){
    el('status').textContent=message;
    el('status').classList.toggle('llError',error);
  }
  function paint(){
    const edit=!!(actual&&dev?.writable&&dev.snapshot.extension.lights&&(!blocked||busy));
    const lock=busy||blocked||pending;
    el('read').disabled=lock||!dev?.writable;
    for(const b of buttons){
      const z=+b.dataset.zone;
      const row=actual&&(z===selected||sync?draft:actual.rows[z]);
      b.disabled=!actual||lock||sync;
      b.setAttribute('aria-pressed',String(sync||z===selected));
      b.querySelector('small').textContent=!row?'Pending':row[0]&&row[1]?modes[row[1]]+' · '+percent(row[2])+'%':'Off';
      b.style.setProperty('--led',row?hex(row):'#546163');
      b.classList.toggle('llSpectrum',!!row&&row[1]>2);
      b.classList.toggle('llOff',!row||!row[0]||!row[1]||!row[2]);
    }
    el('power').disabled=!edit;
    el('power').setAttribute('aria-checked',String(!!(draft?.[0]&&draft[1])));
    el('all').disabled=!edit||lock;
    el('all').setAttribute('aria-checked',String(sync));
    el('scope').textContent=!actual?'':sync?'Adjusting HOME, Left, and Right together. Disable sync to edit individually.':
      'Adjusting the '+zones[selected]+' zone. Enable sync to apply these settings to all three zones.';
    for(const b of effects){
      b.disabled=!edit;
      b.setAttribute('aria-pressed',String(draft?.[1]===+b.dataset.effect));
    }
    const dynamic=draft?.[1]>2;
    el('dynamic').hidden=!dynamic;
    el('level').disabled=!edit;
    for(const b of [el('picker'),...fields,...swatches])b.disabled=!edit||dynamic;
    const c=draft?hex(draft):'#000000';
    const level=draft?percent(draft[2]):0;
    el('hex').textContent=draft?c:'—';
    el('picker').value=c;
    el('percent').textContent=draft?level+'%':'—';
    el('level').value=level;
    el('level').style.setProperty('--progress',level+'%');
    for(const b of swatches)b.setAttribute('aria-pressed',String(c===b.dataset.color));
    fields.forEach((f,i)=>{if(document.activeElement!==f)f.value=draft?draft[i+3]:''});
  }

  async function perform(write){
    if(busy||blocked||!visible||!dev?.writable)return;
    const generation=epoch,device=dev,zone=sync?3:selected;
    const row=draft?.slice(),before=actual;
    attempted=true;
    busy=true;
    pending=false;
    if(!write){
      sync=false;
      actual=draft=null;
    }
    note(write?'Applying and verifying lighting…':'Reading all three lighting zones…');
    paint();
    try{
      const data=await run(active=>{
        if(active!==device||generation!==epoch)throw Error('Controller was replaced.');
        return write?writeLights(active,before,zone,row):readLights(active);
      });
      if(generation!==epoch)return;
      actual=data;
      if(!pending)draft=actual.rows[selected].slice();
      note(write?(zone===3?'All three zones':zones[zone]+' zone')+' applied. Two readbacks match.':'Read all three lighting zones from controller.');
    }catch(e){
      if(generation!==epoch)return;
      actual=draft=null;
      pending=sync=false;
      clearTimeout(timer);timer=null;
      note((write?'Could not confirm lighting settings. ':'Read failed. ')+e.message,true);
    }finally{
      if(generation===epoch){
        busy=false;
        if(pending)schedule();
        paint();
      }
    }
  }
  function schedule(){
    if(!actual||!visible)return;
    const changed=(sync?actual.rows:[actual.rows[selected]]).some(r=>!same(r,draft));
    pending=busy||changed;
    if(!busy){
      if(changed){
        note('Adjusting…');
        timer??=setTimeout(()=>{timer=null;perform(true);},90);
      }else {clearTimeout(timer);timer=null;note('Matches current controller settings.');}
    }
    paint();
  }
  function edit(index,...values){
    if(!actual||!visible||!dev?.snapshot.extension.lights||!dev.writable)return;
    if(!guardWrite()){draft=actual.rows[selected].slice();paint();return;}
    draft.splice(index,values.length,...values);
    if(!draft[1])draft[1]=1;
    schedule();
  }
  el('read').onclick=()=>perform(false);
  for(const b of buttons)b.onclick=()=>{
    selected=+b.dataset.zone;
    draft=actual.rows[selected].slice();
    paint();
  };
  el('power').onclick=()=>edit(0,draft[0]&&draft[1]?0:1);
  el('all').onclick=()=>{
    sync=!sync;
    if(sync)edit(0,draft[0]);
    else paint();
  };
  for(const b of effects)b.onclick=()=>edit(1,+b.dataset.effect);
  el('level').oninput=e=>edit(2,Math.round(+e.target.value/100*255));
  const color=c=>edit(3,...c.slice(1).match(/../g).map(h=>parseInt(h,16)));
  for(const b of swatches)b.onclick=()=>color(b.dataset.color);
  el('picker').oninput=e=>color(e.target.value);
  fields.forEach((f,i)=>{
    f.oninput=()=>{if(draft && byte(f.valueAsNumber))edit(i+3,f.valueAsNumber);};
    f.onchange=()=>{
      if(!draft)return;
      if(!byte(f.valueAsNumber)){
        f.value=draft[i+3];
        note('RGB values must be integers from 0 to 255.',true);
      }else edit(i+3,f.valueAsNumber);
    };
    f.onkeydown=e=>{if(e.key==='Enter')f.blur()};
  });

  function update(next,locked,open){
    const show=!!next&&open;
    if(next!==dev||show!==visible){
      ++epoch;
      clearTimeout(timer);timer=null;
      dev=next;visible=show;
      actual=draft=null;
      selected=0;
      pending=attempted=busy=sync=false;
      note('');
    }
    const resume=blocked&&!locked;
    blocked=locked;
    if(!visible)return;
    paint();
    if(blocked||busy||!dev.writable)return;
    if(!attempted)perform(false);
    else if(resume&&pending)schedule();
  }
  update.drain=async()=>{
    const id=epoch;
    while(id===epoch && visible && (busy||pending)){
      if(isReadOnlyLocked()){clearTimeout(timer);timer=null;pending=false;break;}
      if(busy||blocked)await new Promise(resolve=>setTimeout(resolve,35));
      else {clearTimeout(timer);timer=null;await perform(true);}
    }
  };
  return update;
}
