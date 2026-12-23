import {choices,identify,sampleSource,readExtension,writeKeys,keyId,keyboardLabels} from './legend-extension.js';
import {readNativeKeys,writeNativeKey,nativeValue,nativeDefaults,nativeTargets,nativeConflict,query,currentProfile} from './legend-light.js';
import {KEYBOARD_OUTPUTS} from './protocol.js';
import {transfer,LEGEND_LAYOUT} from './u2-lab07.js';
import {rearShapes} from './legend-rear.js';
import {assertWritable,confirmDestructive} from './safety.js';

const sameMacro=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const macroKeyboardOutputs=KEYBOARD_OUTPUTS;
const macroSleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const macroWithin=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
const macroStepAt=async(dev,profile,key,i)=>{
  const b=await query(dev,5,profile,key,i);
  if(b[14]>1||b[15]>2)throw Error('Unrecognized macro step flag.');
  if(!b[8]||b[14])return null;
  return {code:b[8],hold:b[9]*256+b[10],gap:b[11]*256+b[12],type:b[13]===2?1:b[13]};
};
const readMacroSetting=async(dev,key)=>{
  if(!dev.snapshot.extension.nativeKeys||!macroWithin(key,0,7))throw Error('Button not supported.');
  const profile=await currentProfile(dev),steps=[];
  for(let i=0;i<20;i++){const step=await macroStepAt(dev,profile,key,i);if(!step)break;steps.push(step);}
  const b=await query(dev,18,profile,key);
  if(await currentProfile(dev)!==profile)throw Error('Active profile or button settings changed. Please read again.');
  return {profile,kind:'macro',key,value:{trigger:b[7],loop:b[8],steps}};
};
const macroSend=async(dev,sub,fields)=>{
  if(!dev.writable||!dev.snapshot.extension.macroBridge)throw Error('Current firmware does not support 0.29.3 mapping-slot writes.');
  const payload=new Uint8Array(63); payload.set([85,170,81,sub,...fields]);
  assertWritable();
  await transfer(()=>dev.raw.sendReport(16,payload)); await macroSleep(85);
};
const writeMacroSetting=async(dev,old,value)=>{
  if(!dev.snapshot.extension.macroBridge)throw Error('Requires Ultimate Legend 0.29.3 mapping-bridge firmware.');
  if(!value||!macroWithin(value.trigger,0,1)||!macroWithin(value.loop,0,1)||!Array.isArray(value.steps)||value.steps.length!==1)throw Error('Keyboard mapping must be a single-step configuration.');
  const step=value.steps[0];
  const keyboard=step.type===1&&Object.prototype.hasOwnProperty.call(macroKeyboardOutputs,step.code);
  const gamepad=step.type===0&&macroWithin(step.code,1,40)&&(nativeTargets && Object.values(nativeTargets).includes(step.code)||step.code===40&&old.key===2);
  if(!keyboard&&!gamepad||!macroWithin(step.hold,1,10000)||!macroWithin(step.gap,0,10000))throw Error('Unsupported mapping output.');
  const extension=await readExtension(dev);
  if(!extension.macroBridge||!sameMacro(await readMacroSetting(dev,old.key),old))throw Error('Active profile or button settings changed. Please read again.');
  const profile=old.profile;
  if(step.type===0){
    const target=Object.keys(nativeTargets).find(n=>nativeTargets[n]===step.code);
    if(target!==undefined&&nativeConflict(extension.keys,+target))throw Error('Target button already has a Galaxy mapping. Restore its Raw Output first.');
  }
  if(await currentProfile(dev)!==profile)throw Error('Active profile or button settings changed. Please read again.');
  await macroSend(dev,5,[profile,step.type,old.key,0,step.code,step.hold>>8,step.hold&255,step.gap>>8,step.gap&255,0,2]);
  await macroSend(dev,5,[profile,step.type,old.key,1,0,0,0,0,0,0,2]);
  await macroSend(dev,18,[profile,old.key,value.trigger,value.loop]);
  const expected={profile,kind:'macro',key:old.key,value};
  for(let i=0;i<2;i++){const actual=await readMacroSetting(dev,old.key);if(!sameMacro(actual,expected))throw Error('Mapping-slot readback did not match target. Stopped.');}
  return expected;
};
const download=(name,content,type='application/json')=>{const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(new Blob([content],{type}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000);};

const steps=['Release all buttons','Hold LT fully','Hold RT fully','Hold LB','Hold RB','Hold lower-left paddle','Hold lower-right paddle','Hold upper-left paddle','Hold upper-right paddle','Hold L3','Hold R3'];
const labels=['Left Bumper LB','Right Bumper RB','Lower-Left Paddle M1','Lower-Right Paddle M2','Left Stick Click L3','Right Stick Click R3','HOME','MODE','Left Small Button M3','Right Small Button M4','Upper-Left Paddle LM','Upper-Right Paddle RM','Left Extra Bumper LK','Right Extra Bumper RK','X','A','B','Y','BACK','START','D-Pad Left','D-Pad Down','D-Pad Right','D-Pad Up'];
const defaults=['LB','RB','LT','RT','L3','R3','Xbox Home','Xbox Home','Toggle Lights','Raw 0x0800','L3','R3','LB','RB','X','A','B','Y','Back','Start','←','↓','→','↑'];
const short=['LB','RB','M1','M2','L3','R3','HOME','MODE','M3','M4','LM','RM','LK','RK','X','A','B','Y','BACK','START','←','↓','→','↑','LT','RT'];
const rawNames=['X','A','B','Y','LB','RB','Lower-Left Paddle','Lower-Right Paddle','Back','Start','L3','R3','←','↓','→','↑','MODE','Right Small Button','','HOME','Left Small Button','LM','RM','LK','RK'];
const bits=[4,5,6,7,10,11,19,16,20,17,21,22,23,24,0,1,2,3,8,9,12,13,14,15].map(n=>2**n);
// The artwork is transparent. One path per target, including ABXY and D-pad.
const anchors=[
 [164,112,0,-28],[768,112,931,-28],[297,590,190,675],[639,590,742,675],
 [302,217,-10,156],[552,312,948,555],[467,181,414,-28],[467,251,517,-28],
 [256,282,-10,237],[608,366,948,473],[398,549,371,675],[538,549,561,675],
 [209,78,207,-28],[723,78,724,-28],[585,233,948,314],[629,273,948,390],[669,237,948,237],[627,195,948,154],
 [409,214,310,-28],[525,214,621,-28],[349,324,-10,391],[383,362,-10,473],[419,324,-10,555],[383,288,-10,314],
 [115,69,103,-28],[816,69,828,-28]
];
// Reuse the baseline layout so the button test page keeps its controller anchors.
export const testLayout={
  image:new URL('./legend-zdu.svg',import.meta.url).href,
  positions:['A','B','X','Y','LB','RB','LT','RT','BACK','START','L3','R3','↑','↓','←','→','HOME'].map(name=>{
    const [x,y]=anchors[short.indexOf(name)];
    return {x:x/931.67*100,y:y/644.51*100};
  })
};
const pos=(x,y)=>'left:'+((x+120)/1172*100)+'%;top:'+((y+64)/780*100)+'%';
const elbow=['0,112','931,112','190,590','742,590','118,156','825,555 552,379',
  '414,105 467,148','517,106 489,148 489,228','118,237','806,473','371,600','561,600','207,48','724,48',
  '820,314 692,256 608,249','806,390 629,303','824,237','824,154',
  '310,127 379,191','621,127 551,191','112,391','118,473','118,555 419,380','118,314',
  '103,30','828,30'];
const traces=()=>'<svg class="lgTraces" viewBox="-120 -64 1172 780" aria-hidden="true">'+
  Object.entries(rearShapes).map(([i,paths])=>'<g data-key="rear'+i+'" class="lgRearShape">'+paths.map(d=>'<path d="'+d+'"/>').join('')+'</g>').join('')+
  anchors.map(([x,y,u,v],i)=>'<g data-key="line'+i+'"><polyline points="'+u+','+v+' '+elbow[i]+' '+x+','+y+'"/><circle cx="'+x+'" cy="'+y+'" r="4"/></g>').join('')+'</svg>';
const board=()=>'<div class="lgBoard"><img draggable="false" alt="Ultimate Legend controller button layout diagram" src="legend-zdu.svg">'+traces()+
  anchors.map(([x,y,u,v],i)=>{
    const info=i>=24;
    return '<button type="button" class="lgTag '+(u<0||u>940?'side ':'')+(info?'analog':'')+'" data-key="map'+i+'" style="'+pos(u,v)+'" '+(info?'disabled':'')+' title="'+(labels[i]||short[i]+' analog trigger output')+'"><b>'+short[i]+'</b><span data-key="to'+i+'">'+(info?'Analog':'')+'</span></button>'+
      '<button type="button" class="lgHit" tabindex="-1" aria-hidden="true" data-key="hit'+i+'" style="'+pos(x,y)+'" '+(info?'disabled':'')+'></button>';
  }).join('')+'</div>';
const keyboardRows=[
 [41,58,59,60,61,62,63,64,65,66,67,68,69],
 [53,30,31,32,33,34,35,36,37,38,39,45,46,42],
 [43,20,26,8,21,23,28,24,12,18,19,47,48,49],
 [57,4,22,7,9,10,11,13,14,15,51,52,40],
 [225,29,27,6,25,5,17,16,54,55,56,229],
 [224,227,226,44,230,231,101,228],
 [70,71,72,73,74,75,76,77,78,80,82,81,79],
 [83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99]
];
const keyboardKeys=keyboardRows.flat().map(keyId);
const outputName=(value,k)=>value?keyboardLabels[value]?'Keyboard · '+keyboardLabels[value]:choices[value]:defaults[k];
const chooser=()=>'<dialog class="lgChoice" data-key="chooser" aria-labelledby="lgTitle"><div class="lgChoiceHead"><h2 id="lgTitle" data-key="chooseTitle"></h2><button type="button" data-key="cancel" aria-label="Close">×</button></div><p data-key="chooseHint"></p>'+
  '<div class="lgTabs"><button data-key="padTab">Controller Buttons</button><button data-key="kbTab">Keyboard Keys</button></div><div data-key="padPanel">'+
  [[13,14,15,16],[9,10,17,18],[7,8,6,5],[3,1,2,4],[0,11,19]].map(row=>'<div class="lgChoices">'+
    row.map(k=>'<button type="button" data-key="pick'+k+'">'+(k===0?'Default':choices[k])+'</button>').join('')+'</div>').join('')+'</div>'+
  '<div data-key="kbPanel" hidden><p data-key="kbHelp"></p><div data-key="kbGrid">'+keyboardRows.map((row,i)=>
    (i===7?'<h3>Numpad</h3>':'')+'<div class="lgRow">'+row.map(id=>{
      const k=keyId(id),s=keyboardLabels[k];
      return '<button type="button" data-key="pick'+k+'" title="'+s+'" class="'+(id===44?'space':s.length>3?'wide':'')+'">'+s.replace('Num ','').replace('Print Screen','PrtSc').replace('Scroll Lock','ScrLk').replace('Backspace','Bksp').replace('Space','Space')+'</button>';
    }).join('')+'</div>').join('')+'</div></div></dialog>';
function names(word,labels){
  const found=[];
  for(let i=0;i<32;i++)if(word&(1<<i))found.push(labels[i]||'0x'+(2**i).toString(16));
  return found;
}
export function mountKeys(root,run){
  const el=k=>root.querySelector('[data-key="'+k+'"]');
  const grid=ids=>'<div class="legendKeyGrid">'+ids.map(i=>
    '<label data-key="tile'+i+'"><span data-key="title'+i+'">'+labels[i]+'</span><select data-key="'+i+'">'+choices.map((c,j)=>c?'<option value="'+j+'">'+c+'</option>':'').join('')+
    '<optgroup label="Keyboard" data-key="opt'+i+'">'+keyboardKeys.map(k=>'<option value="'+k+'">Keyboard · '+keyboardLabels[k]+'</option>').join('')+'</optgroup></select><small data-key="now'+i+'"></small></label>').join('')+'</div>';
  root.innerHTML='<div class="lgTop"><h2>Button Mapping · 0.29.3</h2><span data-key="intro"></span></div>'+
    '<div class="legendKeyLive"><div>Physical Input<strong data-key="source"></strong></div>'+
    '<div>Controller Output<strong data-key="output"></strong></div><div data-key="kbLive">Keyboard Output<strong data-key="kbOut"></strong></div></div>'+
    '<div class="lgSlots" data-key="slots" hidden><div><b>Factory Extra-Button Mapping</b><p data-key="slotNote" role="status"></p></div>'+
    '<button class="button button-outline" data-key="inspect">Read Factory Config</button></div>'+
    '<p data-key="note" role="status"></p>'+board()+chooser()+
    '<div class="lgFoot"><span data-key="seen"></span><span>LT / RT show analog output</span></div>'+
    '<div class="legendActions"><button class="button button-accent" data-key="apply">Apply & Verify</button>'+
    '<button class="button button-outline" data-key="sticks">Reset L3 / R3 Only</button>'+
    '<button class="button button-outline" data-key="reset">Reset All to Default</button>'+
    '<button class="button button-ghost" data-key="read">Read Again</button>'+
    '<details class="lgList"><summary>All Buttons · List View</summary>'+
    '<h3>Back Paddles & Extra Bumpers</h3>'+grid([10,11,2,3,12,13,0,1])+
    '<h3>Sticks & Function Buttons</h3>'+grid([4,5,8,9,6,7,18,19])+
    '<h3>Face Buttons & D-Pad</h3>'+grid([15,16,14,17,20,23,21,22])+'</details>'+
    '<details><summary>Button Diagnostics</summary><p data-key="shared"></p>'+
    '<p data-key="guide"></p>'+
    '<div class="legendActions"><button class="button button-outline" data-key="sample"></button>'+
    '<button class="button button-outline" data-key="compare">Compare Upper Paddles vs L3 / R3</button>'+
    '<button class="button button-ghost" data-key="again">Restart Detection</button>'+
    '<button class="button button-ghost" data-key="export">Export Diagnostic Log</button></div>'+
    '<p data-key="comparison" role="status"></p></details>';
  let device,current,step,order,history,rest,locked,busy,uncertain,observed,compare;
  let previousStamp,lastSource,lastTrace,previousCycle;
  const note=s=>el('note').textContent=s;
  const select=i=>el(String(i));
  let editing=-1,slots=null,nativeMacros=null,attempted=false,visible=false;
  const extNames=['LM','RM','LK','RK'];
  const isNative=k=>!!current?.nativeKeys&&[8,10,11,12,13].includes(k);
  const nativeMacroSlots={10:4,11:5,12:6,13:7};
  const keyboardWire=Object.fromEntries(Object.keys({...KEYBOARD_OUTPUTS,71:'Scroll Lock'}).map(raw=>[keyId(+raw),+raw]));
  // LM/RM/LK/RK use the original macro slots 4–7 for keyboard output.
  // Some factory reports identify the device as LM9 even though those slots
  // are readable, so the mapping page must not hide the keyboard chooser just
  // because the direct keyboard flag is absent.
  const nativeKeyboard=k=>[10,11,12,13].includes(k)&&
    (!!current?.nativeKeys||!!current?.macroBridge||!!nativeMacros?.[k]);
  const keyboardAvailable=k=>!!current?.keyboard||nativeKeyboard(k);
  const nativeChoices=k=>k===0||Object.hasOwn(nativeTargets,k);
  function nativeMacroValue(k){
    if(!nativeKeyboard(k)||!nativeMacros?.[k])return null;
    const value=nativeMacros[k].value;
    if(!value||value.loop||!Array.isArray(value.steps)||value.steps.length!==1)return null;
    const s=value.steps[0];
    if(s?.type===1&&Object.hasOwn({...KEYBOARD_OUTPUTS,71:'Scroll Lock'},s.code))return keyId(s.code);
    if(s?.type!==0)return null;
    if(s.code===nativeDefaults[k])return 0;
    const target=Object.keys(nativeTargets).find(n=>nativeTargets[n]===s.code);
    return target===undefined?null:+target;
  }
  const nativeMacroEmpty=k=>{
    const value=nativeMacros?.[k]?.value;
    return nativeKeyboard(k)&&!!value&&!value.loop&&Array.isArray(value.steps)&&value.steps.length===0;
  };
  const displayed=k=>!isNative(k)?current?.keys[k]??0:nativeMacroValue(k)??nativeValue(k,slots?.rows[k])??(slots?.rows[k]?.editable?-2:-1);
  const effectiveName=(value,k)=>value===-1?(slots?.rows[k]?'Other config':'Unread'):value===-2?'Legacy keyboard map':outputName(value,k);
  const pop=el('chooser');
  function tab(kb){
    const native=isNative(order[editing]);
    kb=kb&&(!native||nativeKeyboard(order[editing]));
    el('kbTab').hidden=native&&!nativeKeyboard(order[editing]);
    el('padPanel').hidden=kb;
    el('kbPanel').hidden=!kb;
    el('padTab').setAttribute('aria-pressed',String(!kb));
    el('kbTab').setAttribute('aria-pressed',String(kb));
    const keyboard=keyboardAvailable(order[editing]);
    pop.classList.toggle('lgWide',kb&&keyboard);
    el('kbGrid').hidden=!keyboard;
    el('kbHelp').textContent=keyboard?'Each physical button can be mapped to one keyboard key. Multiple buttons may be pressed together.':'Please flash Galaxy Firmware 0.29 keyboard-mapping U2 and reconnect first.';
  }
  el('padTab').onclick=()=>tab(false);
  el('kbTab').onclick=()=>tab(true);
  function choose(i){
    if(select(i).disabled)return;
    editing=i;
    const value=Number(select(i).value),native=isNative(order[i]);
    el('chooseTitle').textContent='Remap '+labels[i];
    el('chooseHint').textContent='Current: '+effectiveName(value,order[i])+
      (native?' · modifies active factory profile':device.live?' · click a target to apply immediately':' · click Apply after selecting')+'.';
    for(const k of [...choices.keys(),...keyboardKeys])if(k!==12){
      const button=el('pick'+k);
      const keyboard=!!keyboardLabels[k];
      button.hidden=native&&!(nativeChoices(k)||(nativeKeyboard(order[i])&&keyboard));
      button.disabled=native&&!keyboard&&!!nativeConflict(current.keys,k||({10:7,11:8,12:9,13:10}[order[i]]));
      button.title=button.disabled?'Target button has a Galaxy mapping. Restore its Raw Output first.':keyboardLabels[k]||'';
      button.textContent=k===0?(native?'Factory default · '+defaults[order[i]]:'Default'):button.textContent;
      button.setAttribute('aria-pressed',String(k===value));
    }
    tab(!!keyboardLabels[value]);
    pop.showModal();
    (el('pick'+value)||el('pick0')).focus();
  }
  labels.forEach((_,i)=>{
    el('map'+i).onclick=()=>choose(i);
    if(anchors[i][0]!=null)el('hit'+i).onclick=()=>choose(i);
    const parts=['map','hit','line'].map(prefix=>el(prefix+i));
    const highlight=on=>parts.forEach(node=>node.classList.toggle('linked',on));
    for(const node of parts.slice(0,2)){
      node.onpointerenter=node.onfocus=()=>highlight(true);
      node.onpointerleave=node.onblur=()=>highlight(false);
    }
  });
  el('cancel').onclick=()=>pop.close();
  for(const j of [...choices.keys(),...keyboardKeys]){
    if(j!==12)el('pick'+j).onclick=()=>{
      const i=editing;
      pop.close();
      if(i<0||select(i).disabled||Number(select(i).value)===j)return;
      if(isNative(order[i]))return changeNative(i,j);
      select(i).value=String(j);
      return select(i).onchange();
    };
  }
  function light(i,on){
    if(i<labels.length)el('tile'+i).classList.toggle('pressed',!!on);
    el('map'+i).classList.toggle('pressed',!!on);
    el('line'+i).classList?.toggle('pressed',!!on);
    if(anchors[i][0]!=null)el('hit'+i).classList.toggle('pressed',!!on);
  }
  function showSeen(mask){
    const hits=extNames.filter((_,i)=>mask>>i&1);
    el('seen').textContent=hits.length?'Detected this session: '+hits.join('  ·  '):'Press LM, RM, LK, RK to verify signals';
  }
  function load(){
    for(const [i,k] of order.entries()){
      const native=isNative(k),selectEl=select(i);
      if(!selectEl.querySelector('option[value="-1"]')){
        selectEl.add(new Option('Unread / Other config','-1',false,false));
        selectEl.add(new Option('Legacy keyboard map','-2',false,false));
      }
      selectEl.options[0].textContent='Default · '+defaults[k];
      selectEl.querySelector('option[value="-1"]').disabled=true;
      selectEl.querySelector('option[value="-2"]').disabled=true;
      for(const option of selectEl.options)if(+option.value>=0){
        const value=+option.value;
        option.disabled=native&&!(nativeChoices(value)||(nativeKeyboard(k)&&!!keyboardLabels[value]));
        option.hidden=option.disabled;
      }
      selectEl.value=String(displayed(k));
    }
  }
  function restart(){
    step=0;order=labels.map((_,i)=>i);history=[];rest=null;observed=[];compare=false;load();note('');
  }
  function compareReport(){
    return ['Left','Right'].map((side,i)=>{
      const upper=observed[i],stick=observed[i+2];
      if(!upper)return '';
      const fmt=x=>'0x'+x.word.toString(16).toUpperCase();
      const a=side+' upper paddle '+fmt(upper);
      if(!stick)return a;
      const same=upper.word===stick.word&&String(upper.back)===String(stick.back);
      const source=names(upper.word,rawNames).join(' + ');
      const result=same?'Identical signal (linked remap)':upper.word===stick.word?'Different extra signal — export diagnostic log':
        'Distinct signal — upper paddle sends '+source;
      return a+' / '+(i?'R3':'L3')+' '+fmt(stick)+': '+result;
    }).filter(Boolean).join('. ');
  }
  function draw(){
    const supported=current?.version===LEGEND_LAYOUT,total=steps.length;
    const lock=!supported||!device?.writable||locked||busy;
    el('shared').textContent=current?.nativeKeys?'Factory extra buttons emit their configured target signal. Check "Controller Output" — when two physical buttons share the same output, the input map cannot distinguish which one was pressed.':
      'Press and release each button to confirm controller input.';
    el('kbLive').hidden=!current?.keyboard;
    el('slots').hidden=!current?.nativeKeys;
    el('inspect').disabled=lock||!current?.nativeKeys;
    el('comparison').textContent=compareReport();
    el('comparison').hidden=!observed.length;
    el('compare').disabled=lock||uncertain;
    el('compare').hidden=compare&&step<total;
    el('intro').textContent=!supported?'Connect an Ultimate Legend Galaxy controller first.':
      !device.writable?'Click "Enable Tuning" at the top first.':
      'Click a button or label on the diagram. '+(device.live?'Selecting a target applies immediately.':'Click "Apply & Verify" after selecting.');
    el('guide').textContent=step>=total?'Detection complete.':'You can remap directly. Follow the prompts below if you want to verify paddle positions.';
    el('sticks').disabled=lock||uncertain||!(current.keys[4]||current.keys[5]);
    el('sample').hidden=step>=total;
    const progress=compare?(step?step-5:1)+' / 5':(step+1)+' / '+total;
    el('sample').textContent=step>=total?'Detection complete':busy?'Reading…':progress+' · '+steps[step]+' — click to sample';
    el('sample').disabled=lock||uncertain||step>=total;
    el('again').disabled=lock||uncertain;
    el('export').disabled=!history.length||busy;
    el('read').disabled=lock;
    el('reset').textContent=current?.nativeKeys?'Reset Galaxy Mappings':'Reset All to Default';
    el('reset').disabled=lock||uncertain||!current.keys.some(Boolean);
    let changed=false;
    for(const [i,k] of order.entries()){
       const native=isNative(k),direct=nativeMacroValue(k)!==null;
       const macroEmpty=nativeMacroEmpty(k);
       const disabled=lock||uncertain||native&&!slots?.rows[k]?.editable&&!direct&&!macroEmpty;
      select(i).disabled=el('map'+i).disabled=disabled;
      if(anchors[i][0]!=null)el('hit'+i).disabled=disabled;
      const pick=+select(i).value;
       const keyboard=keyboardAvailable(k);
       el('opt'+i).hidden=el('opt'+i).disabled=!keyboard;
      const to=effectiveName(pick,k);
      el('to'+i).hidden=!uncertain&&!pick&&to.toUpperCase()===short[i];
      el('to'+i).textContent=uncertain?'Awaiting read':to.replace('Xbox Home','Home').replace('Raw 0x0800','Default').replace('Keyboard · ','⌨ ').replace('Print Screen','PrtSc').replace('Scroll Lock','ScrLk').replace('Backspace','Bksp').replace('Num Enter','Num ↵').replace('Num Lock','Num');
      el('map'+i).title=labels[i]+' → '+to;
      el('map'+i).setAttribute?.('aria-label',el('map'+i).title);
      if(el('map'+i).classList)el('map'+i).classList.toggle('changed',!!pick);
      el('map'+i).classList?.toggle('kb',!!keyboardLabels[pick]);
      const value=displayed(k);
      el('now'+i).textContent=!supported?'Disconnected':uncertain?'Awaiting readback':(native?'Factory profile · ':'Current · ')+effectiveName(value,k);
      if(!native&&value!==+select(i).value)changed=true;
    }
    el('apply').disabled=lock||uncertain||!changed;
    el('apply').hidden=!!device?.live;
  }
  function slotNote(message){
    el('slotNote').textContent=message;
  }
  function refreshNative(){
    return task(async active=>{
      attempted=true;
      slotNote('Reading active factory profile…');
      slots=null;nativeMacros=null;load();draw();
      try{
        const result=await run(async dev=>{
          const rows=await readNativeKeys(dev);
          let macros=null;
          // Read the four factory macro slots whenever they are available.
          // LMA advertises macroBridge, while some LM9-compatible reports do
          // not expose that bit even though the slots can still be inspected.
          macros={};
          for(const [k,key] of Object.entries(nativeMacroSlots)){
            try{macros[k]=await readSetting(dev,'macro',key)}catch(e){
              if(dev.snapshot.extension.macroBridge)throw e;
            }
          }
          if(!Object.keys(macros).length)macros=null;
          return {rows,macros};
        });
        if(active!==device)return;
        slots=result.rows;nativeMacros=result.macros;load();
        slotNote('Factory profile '+(result.rows.profile+1)+'. Single-button mappings can be adjusted here; direct keyboard mappings use the same picker. Multi-step and looping macros are preserved.');
      }catch(e){
        if(active===device)slotNote('Read failed. '+e.message);
      }
    });
  }
  el('inspect').onclick=refreshNative;
  function directNativeTarget(k,value){
    if(value===0)return {type:0,code:nativeDefaults[k]};
    if(Object.hasOwn(nativeTargets,value))return {type:0,code:nativeTargets[value]};
    const code=keyboardWire[value];
    return nativeKeyboard(k)&&code!==undefined?{type:1,code}:null;
  }
  function changeNativeMacro(i,value,target){
    const k=order[i],before=nativeMacros?.[k],slot=nativeMacroSlots[k];
    if(slot===undefined||!target){load();draw();return;}
    return task(async active=>{
      try{
        const result=await run(async dev=>{
          if(dev!==active)throw Error('Controller was replaced.');
          // Read lazily so the chooser also works when the automatic slot
          // inspection has not completed yet.
          const fresh=await readMacroSetting(dev,slot);
          if(before&&!sameMacro(fresh,before)||(await readExtension(dev)).token!==current.token)
            throw Error('This button or active profile has changed. Please read again.');
          const next={trigger:fresh.value.trigger,loop:fresh.value.loop,steps:[{code:target.code,hold:20,gap:40,type:target.type}]};
          return writeMacroSetting(dev,fresh,next);
        });
        if(active!==device)return;
        nativeMacros={...nativeMacros,[k]:result};
        load();
        note(labels[i]+' set to '+effectiveName(value,k)+'. Factory macro-slot readback passed.');
      }catch(e){
        if(active===device){nativeMacros=null;load();slotNote('Please read the factory profile again before modifying.');throw e;}
      }
    });
  }
  function changeNative(i,value){
    const k=order[i];
     const direct=nativeMacroValue(k),target=directNativeTarget(k,value);
     // An empty or disabled LMA macro has no direct value yet, but it is still
     // a writable macro slot. Keyboard selections must enter that path too.
     if(target&&((target.type===1&&nativeKeyboard(k))||direct!==null))
       return changeNativeMacro(i,value,target);
    if(!slots?.rows[k]?.editable||!nativeChoices(value)){load();draw();return;}
    return task(async active=>{
      try{
        const before=slots;
        const result=await run(async dev=>{
          if(dev!==active)throw Error('Controller was replaced.');
          const fresh=await readExtension(dev);
          const effective=value||({10:7,11:8,12:9,13:10}[k]);
          if(nativeConflict(fresh.keys,effective)||fresh.keys[k])
            throw Error('A Galaxy mapping conflicts with the factory slot or target output. Restore the Galaxy mapping first.');
          return writeNativeKey(dev,before,k,value);
        });
        if(active!==device)return;
        slots=result;load();
        note(labels[i]+' set to '+effectiveName(displayed(k),k)+'. Two readbacks passed.'+
          (k===8&&value?' Press M3 once to verify output and lighting.':''));
      }catch(e){
        if(active===device){
          slots=null;load();
          slotNote('Please read the factory profile again before modifying.');
          throw e;
        }
      }
    });
  }
  async function task(fn){
    if(busy||locked||!device?.writable)return;
    const active=device;
    busy=true;draw();
    try {await fn(active)} catch(e){
      if(active!==device)return;
      if(!uncertain)history.push({phase:steps[step],error:e.message});
      note(e.message+(uncertain?' Click "Read Again" to confirm the current controller mapping.':' You can export the diagnostic log.'));
    }
    finally {if(active===device){busy=false;draw()}}
  }
  el('sample').onclick=()=>task(async active=>{
    const samples=await run(sampleSource);
    if(device!==active)return;
    const result=identify(samples,rest??samples[0],step);
    history.push({phase:steps[step],samples,result});
    if(!result||(step===6&&result===order[2])){
      const s=samples.at(-1);
      const why=step>=5&&s.adc.some((v,i)=>Math.abs(v-rest.adc[i])>=75)?
        'Physical trigger travel detected — release triggers and press only the paddle.':step===6&&result===order[2]?
        'Same channel as the left paddle — press the opposite side instead.':'Hold the requested button steadily, release all others, and click Sample.';
      note('Requested button not detected. '+why+' Readings: buttons 0x'+s.buttons.toString(16)+', paddles '+s.back.join(' / ')+'. Export the diagnostic log if this persists.');return;
    }
    if(step===0)rest=samples[0];
    if(step===5)order.splice(2,2,result,5-result);
    if(step===5)for(const i of [2,3]){
      select(i).value=current.keys[order[i]];
      select(i).options[0].textContent='Default · '+defaults[order[i]];
    }
    note(steps[step]+' · Passed. '+(step===steps.length-1?'You can release now.':'Release and continue to the next step.'));
    if(step>=7)observed[step-7]=result;
    step=compare&&step===0?7:step+1;
  });
  el('compare').onclick=()=>{
    step=0;observed=[];rest=null;compare=true;history=[];
    note('Release all buttons and click Sample first, then follow the prompts to compare. Read-only signal check.');draw();
  };
  el('export').onclick=()=>download('Legend-Keys-'+Date.now()+'.json',JSON.stringify({current,history},null,2));
  el('again').onclick=()=>{restart();draw()};
  for(let i=0;i<labels.length;i++)select(i).onchange=()=>{
    if(isNative(order[i]))return changeNative(i,+select(i).value);
    draw();
    if(device?.live && !el('apply').disabled){
      note('Syncing mapping…');
      return update('apply');
    }
    note(el('apply').disabled?'':'Draft ready to apply.');
  };
  function update(kind){
    return task(async active=>{
      const keys=current.keys.slice();
      if(kind==='reset')keys.fill(0);
      if(kind==='sticks')keys[4]=keys[5]=0;
      if(kind==='apply')order.forEach((k,i)=>{if(!isNative(k))keys[k]=+select(i).value});
      uncertain=true;
      const [next,rows]=await run(async dev=>[
        kind==='read'?await readExtension(dev):await writeKeys(dev,keys,current),
        kind==='read'&&current.nativeKeys?await readNativeKeys(dev):null
      ]);
      if(device!==active)return;
      current=next;active.lastMapping=next;uncertain=false;load();
      if(rows){slots=rows;load();slotNote('Read factory profile '+(rows.profile+1)+'.');}
      note(kind==='read'?'Controller mapping read again.':'Mapping applied.');
    });
  }
  for(const kind of ['read','apply','reset','sticks'])el(kind).onclick=()=>{
    if(kind==='reset'&&!confirmDestructive(current?.nativeKeys?'Reset all Galaxy button mappings to default?':'Reset all button mappings to default?'))return;
    return update(kind);
  };
  function sync(next,blocked,open=false){
    visible=open;
    if(device!==next||!order){
      device=next;current=next?.snapshot.extension;busy=false;uncertain=false;restart();
      if(pop.open)pop.close();
      editing=-1;
      slots=null;
        nativeMacros=null;
      attempted=false;
      slotNote('Factory profile will be read automatically after tuning is enabled.');
      el('kbOut').textContent='Waiting for input';
      showSeen(0);
      if(el('map0').classList)anchors.forEach((_,i)=>light(i,false));
      el('to24').textContent=el('to25').textContent='Analog';
      previousStamp=previousCycle=lastSource=lastTrace=undefined;
      el('source').textContent=el('output').textContent='Waiting for input';
    }
    locked=blocked;draw();
    if(visible&&!locked&&!busy&&!attempted&&current?.nativeKeys&&device?.writable)
      queueMicrotask(()=>{if(device===next&&visible&&!locked&&!busy&&!attempted)refreshNative()});
  }
  sync.invalidateNative=()=>{
    slots=null;attempted=false;
    if(device&&current){load();draw();}
  };
  sync.input=(active,source,trace)=>{
    if(active!==device)return;
    const now=performance.now();
    if(source&&source.stamp!==previousStamp){
      previousStamp=source.stamp;lastSource=now;
      const word=source.buttons,pressed=names(word,rawNames);
      const keys=order.flatMap(k=>word&bits[k]&&keyboardLabels[current.keys[k]]?[keyboardLabels[current.keys[k]]]:[]);
      el('kbOut').textContent=[...new Set(keys)].join(' + ')||'Released';
      el('source').textContent=pressed.length?pressed.join(' + '):'Released';
      showSeen(source.seen);
      order.forEach((k,i)=>light(i,word&bits[k]));
    }else if(lastSource==null||now-lastSource>320){
      el('source').textContent='Waiting for input';
      el('kbOut').textContent='Waiting for input';
      for(const i of order.keys())light(i,false);
    }
    if(trace.snapshotCycles!==previousCycle){
      previousCycle=trace.snapshotCycles;lastTrace=now;
      light(24,trace.lt);light(25,trace.rt);
      el('to24').textContent=String(trace.lt);
      el('to25').textContent=String(trace.rt);
      const target=names(trace.buttons,choices.slice(1));
      if(trace.lt)target.push('LT '+trace.lt);
      if(trace.rt)target.push('RT '+trace.rt);
      el('output').textContent=target.join(' + ')||'No button output';
    }else if(now-lastTrace>320){light(24,false);light(25,false);el('to24').textContent=el('to25').textContent='—';el('output').textContent='Waiting for output';}
  };
  return sync;
}
