import {crc16, numberedReport, decodeSettings} from './legend-codec.js?v=47';
import {jointReport,readTriggers} from './u2-triggers.js?v=47';
import {readShape,sameShape,transfer,writeShape,validShape,nativeShape,CENTER_LIMIT} from './legend-shape.js?v=47';
import {validateCurve} from './protocol.js?v=47';
import {isTen, decodeTen, curveRecord, readKnots, setPointCount, loadKnots, resample, tenLinear,
  curveTypes, curveTicks, identifyCurve, linear, packResponse, unpackResponse, unpackCurve,
  bezierPoints, isBezier, validateBezier} from './u2-curves.js?v=47';
import {assertWritable, guardWrite, confirmDestructive, isReadOnlyLocked} from './safety.js';
import {diagnostic, firmwareFailure, saveFailure} from './legend-save-diagnostics.js?v=47';

const REJECTED=2, REFERENCE_CHANGED=6;
const axes=['Left Stick','Right Stick'];
const fields=[
  ['Inner Deadzone',99],['Outer Deadzone',99],['Anti-Deadzone',99],['X Sensitivity',200],['Y Sensitivity',200],
  ['Squareness Blend',100],['Axial Snap',40]
];
const defaults=[0,0,0,100,100,0,0,...linear];
const initialHandles=[30,10,70,90];
const handleNames=['Start','End'];
const same=(a,b)=>a.length===b.length && a.every((n,i)=>n===b[i]);

// Galaxy 0.29+ uses one 23-byte format. Rank 100 is reserved to reject obsolete slots.
export function packGalaxy(row) {
  const points=row.slice(7), bz=isBezier(points);
  if (!bz && !isTen(points) && (row[21]!==100 || row[22]!==100)) throw Error('Point 8 must stay at 100%, 100%.');
  const bytes=new Uint8Array(23), d=new DataView(bytes.buffer);
  const [inner,outer,anti,x,y,rim,snap]=row;
  d.setUint32(0,inner*10 | (outer*10<<10) | (anti*10<<20) | (snap<<30),true);
  d.setUint32(4,x+201*(y+201*rim) | ((snap>>2&3)<<22),true);
  if (isTen(points)) {
    decodeTen(points);
    bytes.set(points,7);
  } else if (bz) {
    bytes.set(packResponse(row).slice(7,15),7);
    bytes[21]=121;
  } else {
    const values=points.slice(0,14).map(v=>v*10);
    bytes.set(values,7);
    for(let axis=0;axis<2;axis++) {
      const [c,b,a]=[256,512,768].map(k=>values.filter((v,i)=>i%2===axis && v>=k).length);
      const rank=c*(c+1)*(c+2)/6+b*(b+1)/2+a;
      bytes[21+axis]=rank===100?120:rank;
    }
  }
  bytes[21]|=(snap&16)<<3;
  bytes[22]|=(snap&32)<<2;
  return bytes;
}

export function unpackGalaxy(bytes) {
  const d=new DataView(bytes.buffer,bytes.byteOffset,23);
  const zones=d.getUint32(0,true), gain=d.getUint32(4,true)&0x3fffff;
  const snap=(zones>>>30)|((bytes[6]>>6)<<2)|((bytes[21]>>7)<<4)|((bytes[22]>>7)<<5);
  const [x,y]=[bytes[21]&127,bytes[22]&127];
  if(x===100 || y===100 || (x===121 && y)) throw Error('Invalid curve tag.');
  const rank=n=>128+(n===120?100:n);
  const record=[...bytes.slice(7,21),x,y];
  if (isTen(record)) decodeTen(record);
  const tags=x===121?[66,90]:[rank(x),rank(y)];
  return [(zones&1023)/10,(zones>>>10&1023)/10,(zones>>>20&1023)/10,
    gain%201,Math.floor(gain/201)%201,Math.floor(gain/40401),snap,
    ...(isTen(record)?record:unpackCurve([...bytes.slice(7,21),...tags]))];
}

function validatePoints(row,version,fixed=false) {
  const points=row.slice(7);
  if (Number.isNaN(points[0]) && typeof points[1]==='string') throw Error(points[1]);
  if (isTen(points)) return decodeTen(points);
  if (isBezier(points)) {
    if (version<23) throw new Error('Cubic Bezier curves require version 0.23 or newer.');
    return validateBezier(points);
  }
  const fine=version>=21;
  if (!row.slice(7).every(n=>Number.isInteger(n*(fine?10:1))))
    throw new Error(fine?'Curve coordinates support at most one decimal place.':'Update to 0.21 to enter decimal values.');
  if (row.slice(7).some(n=>n<0||n>100)) throw new Error('Curve coordinates must be between 0 and 100.');
  validateCurve(Array.from({length:8},(_,i)=>({x:row[7+2*i]*10,y:row[8+2*i]*10})),version>=26 && !fixed);
}

function validate(values,version,fixed=false) {
  if (values.length!==46) throw new Error('Invalid mapping parameter length.');
  for (const [side,label] of axes.entries()) {
    const row=values.slice(side*23,side*23+23);
    fields.forEach(([name,max],i)=>{
      const decimal=version>=27 && i<3;
      const top=decimal ? 99.9 : i===5 ? max+1 : max;
      if (decimal && !Number.isInteger(row[i]*10)) throw new Error(label+' '+name+' accepts at most one decimal place.');
      if ((!decimal && !Number.isInteger(row[i])) || row[i]<0 || row[i]>top)
        throw new Error(label+' '+name+' is out of range.');
    });
    if (row[0]*10+row[1]*10>=1000) throw new Error(label+' Inner + Outer Deadzone must sum to less than 100%.');
    try { validatePoints(row,version,fixed); }
    catch (error) { throw new Error(label+' · '+error.message); }
  }
}

const nameEncoder=new TextEncoder();
const nameDecoder=new TextDecoder('utf-8',{fatal:true});
const slots=[1,2,3,4];
const saved=(mask,slot)=>!!(mask & (1<<(slot-1)));
const nextBoot=(boot,mask)=>saved(mask,boot) ? boot : slots.find(n=>saved(mask,n)) || 0;

function encodeName(text) {
  if (typeof text!=='string' || /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text))
    throw new Error('Please choose a different profile name.');
  const bytes=nameEncoder.encode(text.trim());
  if (bytes.length>24) throw new Error('Name is too long (max 24 characters; fewer for non-English text).');
  return bytes;
}

// F14 and F15 each carry two names, the six decimal digits and the same
// revision as F10. Discard the whole snapshot if a save races the reads.
async function readDetails(device,signal,revision,values) {
  const names=[];
  let digits;
  for (const id of [14,15]) {
    const d=numberedReport(await transfer(()=>device.receiveFeatureReport(id),signal),id);
    const bytes=new Uint8Array(d.buffer,d.byteOffset,64);
    if (bytes[1]!==27 || crc16(bytes.subarray(0,62))!==d.getUint16(62,true))
      throw new Error('Failed to read profile names. Please reconnect.');
    if (d.getUint32(2,true)!==revision) return null;
    const part=bytes.slice(6,12);
    if (part.some(n=>n>9) || (digits && !same(part,digits))) throw new Error('Invalid deadzone data. Please reconnect.');
    digits=part;
    for (const start of [12,36]) {
      const raw=bytes.slice(start,start+24);
      const end=raw.indexOf(0);
      try {
        const name=nameDecoder.decode(end<0 ? raw : raw.subarray(0,end));
        encodeName(name);
        names.push(name);
      } catch {
        // A damaged label must not prevent loading or replacing its slot.
        names.push('');
      }
    }
  }
  digits.forEach((digit,i)=>{
    const index=i<3 ? i : i+20;
    values[index]=(values[index]*10+digit)/10;
  });
  return names;
}

export async function readProfiles(device,signal,galaxy28=nativeShape(device)) {
  for (let attempt=0;attempt<3;attempt++) {
    const state=await profileSnapshot(device,signal,galaxy28);
    if (state) return state;
  }
  throw new Error('Profiles are changing. Please retry.');
}

async function profileSnapshot(device,signal,galaxy28) {
  const d=numberedReport(await transfer(()=>device.receiveFeatureReport(10),signal),10);
  const bytes=new Uint8Array(d.buffer,d.byteOffset,64);
  const profileVersion=bytes[4];
  if (galaxy28 && profileVersion!==16) throw Error('Ultimate Legend profile format mismatch.');
  const curveVersion=galaxy28?27:profileVersion;
  const hasTurbo=profileVersion>=22;
  const result=hasTurbo ? bytes[5]&15 : bytes[5];
  const boot=hasTurbo ? bytes[6]&15 : bytes[6];
  const mask=hasTurbo ? bytes[6]>>4 : bytes[7];
  const turbo=hasTurbo ? ((bytes[5]&0xf0)<<4)|bytes[7] : 0;
  if (d.getUint32(0)!==0x0a434541 || ![15,16,21,22,23,24,25,26,27].includes(profileVersion) || result>7 ||
      boot>4 || mask>15 || (!boot && mask) || (boot && !(mask & (1<<(boot-1)))) ||
      crc16(bytes.subarray(0,62))!==d.getUint16(62,true))
    throw new Error('Failed to read profiles. Please reconnect.');
  const fine=profileVersion>=21;
  const values=axes.flatMap((_,side)=>{
    const offset=16+23*side;
    const row=bytes.slice(offset,offset+23);
    return galaxy28?unpackGalaxy(row):unpackResponse(row,profileVersion);
  });
  const revision=d.getUint32(12,true);
  const names=profileVersion>=27 ? await readDetails(device,signal,revision,values) : [];
  if (!names) return null;
  validate(values,curveVersion,galaxy28);
  return {values,profileVersion,curveVersion,galaxy28,labVersion:fine?16:profileVersion,result,boot,mask,turbo,
    token:d.getUint32(8,true),revision,names};
}

function profileReport(current,shapeRevision,operation,slot,values,token) {
  const format=current.profileVersion??current.labVersion;
  if (operation===5) {
    if (format<25) throw new Error('Please update to 0.25 first.');
    return jointReport(values,shapeRevision,current.revision,token);
  }
  const editSlot=operation===6 || operation===7;
  const usesSlot=operation===2 || operation===3 || editSlot;
  if (editSlot && format<27) throw new Error('Please update to 0.27 first.');
  if ((!editSlot && ![1,2,3,4].includes(operation)) ||
      (usesSlot && (!Number.isInteger(slot) || slot<1 || slot>4)))
    throw new Error('Select profile slot 1 through 4.');
  const b=new Uint8Array(64), d=new DataView(b.buffer);
  b.set([10,83,69,65,format,operation,usesSlot?slot:0]);
  d.setUint32(8,token,true);
  d.setUint32(12,current.revision,true);
  if (operation===1) {
    validate(values,current.curveVersion??format,current.galaxy28);
    let digits=0;
    for (let side=0;side<2;++side) {
      const row=values.slice(side*23,side*23+23);
      if (format>=27) {
        for (let i=0;i<3;i++) {
          digits+=(row[i]*10%10)*10**(side*3+i);
          row[i]=Math.trunc(row[i]);
        }
      }
      b.set(current.galaxy28?packGalaxy(row):packResponse(row),16+23*side);
    }
    // APPLY_MAP has no slot. Its three control bytes fit the opcode plus 6 digits.
    b[5]|=digits<<4;
    b[6]=digits>>4;
    b[7]=digits>>12;
  } else if (operation===4) {
    if (format<22 || !Number.isInteger(values) || values<0 || values>0xfff)
      throw new Error('Check Turbo (Hold-to-Repeat) settings.');
    d.setUint16(16,values,true);
  } else {
    d.setUint32(16,shapeRevision,true);
    if (operation===2 && format===16 && values?.t1) {
      d.setUint32(20,0x3154,true);
      values.t1.forEach((n,i)=>d.setUint16(24+2*i,n,true));
    }
    if (operation===6 || (operation===2 && format>=27 && typeof values==='string'))
      b.set(encodeName(values),20);
  }
  d.setUint16(62,crc16(b.subarray(0,62)),true);
  return b;
}

export async function changeProfile(device,current,shapeRevision,operation,slot,values,signal,progress={}) {
  assertWritable();
  const send=state=>sendProfile(device,state,shapeRevision,operation,slot,values,signal,progress);
  try {
    return await send(current);
  } catch (error) {
    if (operation===2) throw saveFailure(error,progress.phase||'PF-100');
    // A LOAD has no Flash side effects. Retry only a confirmed refusal with
    // unchanged live settings, never a SAVE, a timeout or an ambiguous reply.
    if (error.loadFailure?.result!==REJECTED) throw error;
    return send(error.loadFailure);
  }
}

async function sendProfile(device,current,shapeRevision,operation,slot,values,signal,progress={}) {
  let token=crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  if (token===current.token) token=(token+1)>>>0 || 1;
  const format=current.profileVersion??current.labVersion;
  const packet=profileReport(current,shapeRevision,operation,slot,values,token);
  const joint=operation===5;
  const expectedNames=current.names?.slice() || [];
  let boot=joint ? current.boot||1 : operation===2 ? slot : current.boot;
  let expectedMask=boot ? current.mask | (1<<(boot-1)) : current.mask;
  if (operation===7) {
    expectedMask &= ~(1<<(slot-1));
    boot=nextBoot(boot,expectedMask);
    expectedNames[slot-1]='';
  } else if (operation===6 || (operation===2 && format>=27 && packet[20])) {
    expectedNames[slot-1]=values.trim();
  }
  progress.phase='PF-110';
  await transfer(()=>device.sendFeatureReport(packet[0],packet.subarray(1)),signal);
  const deadline=performance.now()+2200;
  let acknowledged=false;
  while (!signal.aborted && performance.now()<deadline) {
    progress.phase='PF-120';
    await new Promise(resolve=>setTimeout(resolve,25));
    const state=await readProfiles(device,signal);
    if (state.token!==token) continue;
    acknowledged=true;
    if (state.result!==1) {
      const refused=['','Controller did not apply deadzones and curves. Check settings and retry.',
        'Controller did not save Profile '+slot+'. Please retry.','Controller could not load Profile '+slot+'.'];
      const writeHint=operation===2?'.':' (error code 5). Note your current settings, replug USB, and verify the loaded profile.';
      const errors=['','',refused[operation] || 'Controller did not apply settings. Please retry.',
        'Settings changed — please read again.','No profile saved in this slot.',
        (slot?'Profile '+slot+' ':'Controller settings ')+'save failed'+writeHint,
        'Current calibration does not match the saved profile.','Please use a High-Speed USB connection.'];
      const reason=errors[state.result] || 'Operation did not complete.';
      const error=operation===2 ? firmwareFailure(state.result,reason) : Object.assign(new Error(reason),{result:state.result});
      error.rejected=state.revision===current.revision && state.mask===current.mask && state.boot===current.boot &&
        state.profileVersion===format && same(state.values,current.values);
      if (operation===3 && error.rejected && [REJECTED,REFERENCE_CHANGED].includes(state.result)) {
        if (state.result===REJECTED) {
          const tune=decodeSettings(await transfer(()=>device.receiveFeatureReport(6),signal));
          const shape=await readShape(device,signal);
          const settings=device.snapshot?.settings;
          if ((settings && tune.mode!==settings.mode) || tune.revision!==current.revision || shape.revision!==shapeRevision ||
              tune.labVersion!==current.labVersion || shape.labVersion!==current.labVersion)
            throw new Error('Controller settings changed. Please reconnect.');
        }
        error.loadFailure=state;
      }
      error.calibrationMismatch=operation===3 && state.result===REFERENCE_CHANGED && error.rejected;
      throw error;
    }
    const revision=(current.revision+1)>>>0;
    const stateMismatch=state.revision!==revision || state.mask!==expectedMask || state.boot!==boot;
    if (stateMismatch || (format>=27 && !same(state.names,expectedNames)) ||
        (operation!==3 && !same(state.values,operation===1 ? values : current.values)) ||
        (operation!==3 && state.turbo!==(operation===4 ? values : current.turbo))) {
      if (operation===2 && stateMismatch)
        throw diagnostic('PF-122','Profile readback mismatch. Expected rev/boot/mask '+[revision,boot,expectedMask].join('/')+
          ', got '+[state.revision,state.boot,state.mask].join('/')+'.');
      if (operation===2) throw diagnostic('PF-123','Profile contents changed from what was saved.');
      throw new Error('Settings were not confirmed. Please reconnect and verify.');
    }
    progress.phase='PF-130';
    const tune=decodeSettings(await transfer(()=>device.receiveFeatureReport(6),signal));
    // The main loop publishes F10 before its matching F6 snapshot.
    if (tune.revision===current.revision) continue;
    progress.phase='PF-140';
    const shape=await readShape(device,signal);
    const expectedShape=operation===3 || joint ? (shapeRevision+1)>>>0 : shapeRevision;
    progress.phase='PF-150';
    const settingsMismatch=tune.labVersion!==current.labVersion || state.profileVersion!==format ||
      state.labVersion!==current.labVersion || tune.revision!==state.revision || tune.token!==token || tune.result!==1;
    const shapeMismatch=shape.labVersion!==current.labVersion || (operation!==1 && shape.revision!==expectedShape);
    if (operation===2 && settingsMismatch)
      throw diagnostic('PF-132','Feel snapshot mismatch after save. Feel rev '+tune.revision+', profile rev '+state.revision+
        ', token '+(tune.token===token?'match':'mismatch')+', feel result '+tune.result+'.');
    if (operation===2 && shapeMismatch)
      throw diagnostic('PF-141','Stick calibration snapshot mismatch. Expected rev '+expectedShape+', got '+shape.revision+'.');
    if (settingsMismatch || shapeMismatch)
      throw new Error('Controller changed during the operation. Please reconnect.');
    if (joint) {
      if (tune.mode!==values.mode || !sameShape(values.shape,shape.shape))
        throw new Error('Stick calibration readback mismatch. Please reconnect.');
      const saved=await readTriggers(device,signal);
      if (saved.mode!==values.mode) throw new Error('Controller mode switched.');
      if (!saved.ready || !same(saved.limits,values.limits)) continue;
    }
    return {state,tune,shape};
  }
  if (operation===2) {
    signal.throwIfAborted();
    if (acknowledged) throw diagnostic('PF-131','Save acknowledged, but feel snapshot update timed out.');
    throw diagnostic('PF-121','Timed out waiting for save confirmation. Write result unknown.');
  }
  throw new Error('Save result not confirmed. Please reconnect and verify.');
}

// Galaxy F7 corrects the four half-axes. F10 then selects a boundary per stick.
// Never infer a measured rim from a blank or endpoint-only draft.
export function defaultRim(shape,calibrated=false) {
  // A module can have a perfectly round stick on just one side. Editing
  // a curve must not turn off the measured correction on the other.
  if (calibrated || !validShape(shape,true)) return shape;
  const measured=shape.rim.every(side=>side.some((v,i)=>i%2 && v!==32767) &&
    side.every((v,i)=>i%2 || v<=32767));
  const flags=(shape.flags & ~8) | (measured?4:0);
  return flags===shape.flags?shape:{...shape,flags};
}

export async function applyBoundary(device,bank,profile,values,signal) {
  const current=await readShape(device,signal);
  if(current.revision!==profile.revision || !sameShape(profile.shape,current.shape))
    throw Error('Calibration changed. Please read again.');
  if(!current.shape.center50 && [7,30].some(i=>isTen(values.slice(i,i+16))))
    throw Error('10-point curves require T2 firmware.');
  validate(values,bank.curveVersion??bank.profileVersion,bank.galaxy28);
  const mapChanged=!same(values,bank.values);
  const next=defaultRim(current.shape,current.factoryState!==undefined || current.moduleCalibration);
  let active=current;
  if(next!==current.shape) {
    const before=await readProfiles(device,signal);
    if(before.revision!==bank.revision || !same(before.values,bank.values))
      throw Error('Stick settings changed. Please read again.');
    active=await writeShape(device,next,current.revision,signal,current.labVersion);
  }
  try {
    if(!mapChanged) {
      const state=await readProfiles(device,signal);
      const tune=decodeSettings(await transfer(()=>device.receiveFeatureReport(6),signal));
      if(state.revision!==bank.revision || tune.revision!==bank.revision || !same(state.values,values))
        throw Error('Controller settings changed. Please read again.');
      return {state,shape:active,tune};
    }
    const result=await changeProfile(device,bank,active.revision,1,0,values,signal);
    if(result.shape.revision!==active.revision || !sameShape(result.shape.shape,next))
      throw Error('8-Direction Rim Calibration changed. Please read again.');
    return result;
  } catch(e) {
    if(active!==current) throw Error('Calibration updated, but boundary shape was not confirmed. '+e.message);
    throw e;
  }
}

const algorithms=['Raw','Circle','Circle-to-Square','Square'];
const boundMode=n=>n===0?0:n===1?1:n===101?3:2;
const boundName=n=>boundMode(n)===2?'Circle-to-Square '+(n-1)+'%':algorithms[boundMode(n)];
function outline(mode,blend=50) {
  // Illustrate the firmware's radius/max-axis interpolation on a unit circle.
  return Array.from({length:64},(_,i)=>{
    const a=i*Math.PI/32, x=Math.cos(a), y=Math.sin(a);
    const r=mode===0 ? 1+0.044*Math.sin(3*a)+0.03*Math.sin(2*a) :
      1+([0,0,blend/100,1][mode])*(1/Math.max(Math.abs(x),Math.abs(y))-1);
    return (i?'L':'M')+(20+16*r*x).toFixed(2)+' '+(20-16*r*y).toFixed(2);
  }).join('')+'Z';
}
const hints=['Reduces drift','Reaches full output sooner','Offsets game deadzone','Horizontal speed','Vertical speed','Higher = closer to square','Easier straight pushes'];
const ticks=[0,25,50,75,100];
const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
const signedLevel=(n,fine=false)=>(n>0?'+':'')+n.toFixed(fine?1:0);

function editor(name,index) {
  function slider(i) {
    const [label,max]=fields[i];
    const id='response-'+index+'-'+i;
    return `<div class="response-field" data-field="${i}">
      <label for="${id}">${label}<small>${hints[i]}</small></label>
      <input type="range" data-range="${i}" min="0" max="${max}" step="1" aria-label="${name} ${label}">
      <span class="number-wrap"><input id="${id}" type="number" data-param="${i}"
        min="0" max="${max}" step="1" required aria-label="${name} ${label} percentage">%</span>
    </div>`;
  }
  const curve=Array.from({length:10},(_,i)=>`
    <div class="response-node">
      <span>${i+1}</span>
      ${['Input','Output'].map((label,k)=>`<input type="number" inputmode="decimal" min="0" max="100" step="1" required
        aria-label="${name} Point ${i+1} ${label} percentage" data-param="${7+i*2+k}">`).join('')}
    </div>`).join('');
  function preview(type) {
    const path=type ? 'M1 21 '+type.levels.get(0).reduce((d,n,i,values)=>
      i%2 ? d+'L'+(1+values[i-1]*0.36)+' '+(21-n*0.2) : d,'') : 'M1 21 C20 21 18 1 37 1';
    return `<svg viewBox="0 0 38 22" aria-hidden="true"><path d="${path}"/></svg>`;
  }
  const labels=ticks.map(n=>`<span>${n}%</span>`).join('');
  const handles=handleNames.map((label,i)=>`
    <div class="response-handle">
      <strong>${label}</strong>
      ${['X','Y'].map((axis,k)=>`<label>${axis}<input type="number" inputmode="decimal"
        data-handle="${i*2+k}" aria-label="${name} ${label} control point ${axis} percentage"
        min="0" max="100" step="0.1" required></label>`).join('')}
    </div>`).join('');
  return `<section class="response-layout" data-response="${index}" aria-label="${name}" hidden>
    <div class="response-curve">
      <div class="tune-row">
        <h3>Response Curve</h3>
        <div class="response-current">
          <button type="button" data-adjust="-1" aria-label="${name} decrease curve by 0.1" hidden>−</button>
          <output data-curve-name></output>
          <button type="button" data-adjust="1" aria-label="${name} increase curve by 0.1" hidden>+</button>
        </div>
      </div>
      <div class="response-types" role="group" aria-label="${name} curve type">
        ${curveTypes.map(type=>`<button type="button" data-curve="${type.id}"
          ${type.id==='linear'?'data-linear':''}>${preview(type)}${type.name}</button>`).join('')}
        <button type="button" data-curve="bezier" hidden>${preview()}Cubic Bezier</button>
      </div>
      <p class="response-guide">
        <span class="response-tooltip" hidden></span>
        <span data-curve-hint></span>
      </p>
      <div class="response-adjust">
        <label for="curve-level-${index}">Curve Fine-Tune</label>
        <div class="response-scale">
          <input id="curve-level-${index}" data-curve-level type="range" min="-5" max="5" step="1"
            aria-label="${name} curve fine-tune" aria-describedby="curve-adjust-${index}">
          <div class="response-ticks">
            ${curveTicks.map(n=>`<button type="button" tabindex="-1" data-level="${n}">${signedLevel(n)}</button>`).join('')}
          </div>
        </div>
        <span class="response-sr" id="curve-adjust-${index}">Lower moves closer to linear; higher amplifies the curve effect.</span>
      </div>
      <div class="response-chart-area">
        <div class="response-plot">
          <div class="response-cross" hidden></div>
          <div class="axis-y" aria-hidden="true">${labels}</div>
          <div class="axis-x" aria-hidden="true">${labels}</div>
          <canvas aria-label="${name} response curve (horizontal: input, vertical: output)"></canvas>
          ${Array.from({length:10},(_,i)=>`<button type="button" class="response-dot" data-dot="${i}"
            aria-label="${name} Point ${i+1}" aria-describedby="response-help-${index}"></button>`).join('')}
          <span class="response-end" hidden></span>
        </div>
      </div>
      <span class="response-sr" id="response-help-${index}">Use Left/Right arrows for input and Up/Down arrows for output.</span>
      <div class="response-points">
        <div class="response-labels"><span>Point</span><span>Input %</span><span>Output %</span></div>
        ${curve}
      </div>
      <div class="knot-footer"><p class="response-note" data-end-note></p>
        <button class="response-link" type="button" data-reset-inputs hidden>Reset Even Inputs</button>
        <button class="response-link" type="button" data-convert-knots hidden></button></div>
      <div class="response-handles" hidden>${handles}</div>
    </div>
    <div class="response-controls">
      <h3>Deadzones</h3>
      ${slider(0)}${slider(1)}${slider(2)}
      <p class="anti-hint" data-anti-hint></p>
      <h3>Sensitivity & Direction</h3>
      ${slider(3)}${slider(4)}${slider(6)}
      <section data-rim-picker hidden>
        <div class="tune-row"><h3>Boundary Shape</h3><span data-rim-state></span></div>
        <div class="rim-modes" role="group" aria-label="${name} boundary shape">
          ${algorithms.map((label,i)=>`<button type="button" data-rim-mode="${i}" aria-pressed="false">
            <svg viewBox="0 0 40 40" aria-hidden="true"><path d="${outline(i)}"/></svg>${label}</button>`).join('')}
        </div>
        <p data-rim-hint></p>
      </section>
      <label class="response-bound">Boundary Shape
        <select data-bound aria-label="${name} boundary shape">
          <option value="0">Raw</option><option value="1">Circle</option>
          <option value="2">Circle-to-Square</option><option value="3">Square</option>
        </select>
      </label>
      ${slider(5)}
    </div>
  </section>`;
}

function setBezier(row,enabled) {
  row.classList.toggle('is-bezier',enabled);
  row.querySelector('.response-handles').hidden=!enabled;
  row.querySelectorAll('.response-adjust,.response-points,.response-note').forEach(el=>el.hidden=enabled);
}

function draw(canvas,points) {
  const {width,height}=canvas.getBoundingClientRect();
  if (!width||!height) return;
  const scale=window.devicePixelRatio||1;
  canvas.width=Math.round(width*scale);
  canvas.height=Math.round(height*scale);
  const c=canvas.getContext('2d');
  if (!c) return;
  c.scale(scale,scale);
  const css=getComputedStyle(canvas);
  const color=css.getPropertyValue('--green').trim();
  c.lineWidth=1;
  c.strokeStyle=css.getPropertyValue('--line').trim();
  for(const tick of ticks) {
    const x=Math.round(width*tick/100)+0.5;
    const y=Math.round(height*tick/100)+0.5;
    c.beginPath();
    c.moveTo(x,0); c.lineTo(x,height);
    c.moveTo(0,y); c.lineTo(width,y);
    c.stroke();
  }
  c.beginPath();
  c.moveTo(0,height);
  c.lineTo(width,0);
  c.strokeStyle=css.getPropertyValue('--muted').trim();
  c.setLineDash([5,5]);
  c.stroke();
  c.setLineDash([]);
  if (!points) return;
  const path=new Path2D();
  path.moveTo(0,height);
  if (isBezier(points)) {
    const [x1,y1,x2,y2]=points.slice(0,4).map((n,i)=>i%2 ? height*(100-n)/100 : width*n/100);
    c.lineWidth=1.5;
    c.strokeStyle=color;
    c.globalAlpha=0.75;
    c.beginPath();
    c.moveTo(0,height);
    c.lineTo(x1,y1);
    c.moveTo(width,0);
    c.lineTo(x2,y2);
    c.stroke();
    c.globalAlpha=1;
    path.bezierCurveTo(x1,y1,x2,y2,width,0);
  } else {
    for (let i=0;i<points.length;i+=2) path.lineTo(width*points[i]/100,height*(100-points[i+1])/100);
    path.lineTo(width,height*(100-points.at(-1))/100);
  }
  c.lineWidth=2.5;
  c.lineJoin='round';
  c.strokeStyle=color;
  c.stroke(path);
  path.lineTo(width,height);
  path.closePath();
  const shade=c.createLinearGradient(0,0,0,height);
  shade.addColorStop(0,color+'40');
  shade.addColorStop(1,color+'05');
  c.fillStyle=shade;
  c.fill(path);
}

// Round and clamp in integer steps so adjacent decimal points stay distinct.
function bindCurve(row,changed) {
  const canvas=row.querySelector('canvas');
  const level=row.querySelector('[data-curve-level]');
  const types=[...row.querySelectorAll('[data-curve]')];
  const bezierButton=row.querySelector('[data-curve="bezier"]');
  const handles=[...row.querySelectorAll('[data-handle]')];
  const steps=[...row.querySelectorAll('[data-level]')];
  const dots=[...row.querySelectorAll('[data-dot]')];
  const param=i=>row.querySelector('[data-param="'+i+'"]');
  const cross=row.querySelector('.response-cross');
  const tooltip=row.querySelector('.response-tooltip');
  const nudges=[...row.querySelectorAll('[data-adjust]')];
  let drag,points,active,preset,scale,bezier;
  new ResizeObserver(()=>draw(canvas,points)).observe(canvas);

  const mode=row.querySelector('[data-convert-knots]');
  const useTen=()=>row.classList.contains('ten-knots');
  const resetInputs=row.querySelector('[data-reset-inputs]');
  resetInputs.onclick=()=>{
    if(!useTen()||!points||resetInputs.hidden||resetInputs.disabled)return;
    if(!confirm('Reset input stops to 10%, 20% … 100% while keeping output values?'))return;
    setPointCount(row,true,points.map((n,i)=>i%2?n:tenLinear[i]));
    changed();
  };
  mode.onclick=()=>{
    if(!points||bezier||row.dataset.tenCapable!=='1')return;
    const ten=!useTen();
    if(!confirm('Switch to '+(ten?'10':'8')+' points by resampling the current curve? Fine feel may shift slightly.'))return;
    row.dataset.legacyLine='0';
    setPointCount(row,ten,resample(points,ten));
    row.dataset.preferEight=ten?'0':'1';
    changed();
  };
  function select(type,adjustment) {
    const limit=type.limit??5;
    const next=type.levels.get(type.id==='linear'?0:clamp(adjustment,-limit,limit));
    if (!next) return;
    setBezier(row,false);
    const ten=useTen() || (bezier && row.dataset.tenCapable==='1');
    setPointCount(row,ten,ten?resample(next,true):next);
  }
  types.forEach(button=>{
    const type=curveTypes.find(t=>t.id===button.dataset.curve);
    button.onclick=()=>button===bezierButton ? setBezier(row,true) : select(type,preset?.level??0);
  });
  level.oninput=()=>select(preset.type,level.valueAsNumber);
  steps.forEach(button=>{
    button.onclick=()=>select(preset.type,Number(button.dataset.level));
  });

  nudges.forEach(button=>{
    button.onclick=()=>select(preset.type,(Math.round(preset.level*10)+Number(button.dataset.adjust))/10);
  });

  function showPreset(locked) {
    preset=points && identifyCurve(points);
    const type=bezier ? {id:'bezier',name:'Cubic Bezier',hint:'Drag the two control points. Higher responds faster; lower feels steadier.'} : preset?.type;
    const adjustable=type?.levels?.size>1;
    const value=preset?.level??0;
    const limit=type?.limit??5;
    types.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.curve===type?.id)));
    const current=row.querySelector('[data-curve-name]');
    const fine=scale>1;
    nudges.forEach(button=>{
      button.hidden=!adjustable || !fine;
      button.disabled=locked || button.hidden || value*Number(button.dataset.adjust)>=limit;
    });
    const name=adjustable ? type.name+' '+signedLevel(value,fine) : type?.name??'Custom';
    if (current.value!==name) current.value=name;
    row.querySelector('[data-curve-hint]').textContent=type?.hint??'Drag points or edit values below to shape the curve.';
    row.querySelector('.response-adjust').hidden=!adjustable;
    level.disabled=locked||!adjustable;
    level.min=-limit;
    level.max=limit;
    level.value=value;
    level.style.setProperty('--progress',((value+limit)*50/limit)+'%');
    level.setAttribute('aria-valuetext',signedLevel(value,fine));
    steps.forEach((button,i)=>{
      const stop=curveTicks[i]*limit/5;
      if (Number(button.dataset.level)!==stop) {
        button.dataset.level=stop;
        button.textContent=signedLevel(stop);
      }
      button.disabled=level.disabled;
      button.classList.toggle('is-current',adjustable && stop===value);
    });
  }

  function highlight(dot) {
    active=dot;
    tooltip.hidden=!dot;
    const index=dot ? Number(dot.dataset.dot) : -1;
    row.querySelectorAll('.response-points input').forEach(input=>{
      input.classList.toggle('response-highlight',Math.floor((+input.dataset.param-7)/2)===index);
    });
    handles.forEach((input,i)=>input.classList.toggle('response-highlight',Math.floor(i/2)===index));
    dots.forEach(item=>item.classList.toggle('is-active',item===dot));
    cross.hidden=!dot;
    if (dot) {
      cross.style.width=dot.style.left;
      cross.style.height=dot.style.bottom;
      tooltip.textContent=dot.dataset.coords;
    }
  }
  function move(dot,x,y) {
    if (!points||dot.disabled) return;
    const i=+dot.dataset.dot*2;
    if (bezier) {
      x=clamp(Math.round(x*scale)/scale,i ? points[0] : 0,i ? 100 : points[2]);
      y=clamp(Math.round(y*scale)/scale,0,100);
      if (x===points[i] && y===points[i+1]) return;
      handles[i].value=x;
      handles[i+1].value=y;
    } else {
      const min=i ? points[i-2]*scale+1 : 0;
      const max=i===points.length-2 ? 100*scale : points[i+2]*scale-1;
      x=clamp(Math.round(x*scale),min,max)/scale;
      y=x===0 ? 0 : clamp(Math.round(y*scale)/scale,i ? points[i-1] : 0,points[i+3]??100);
      if (x===points[i] && y===points[i+1]) return;
      param(7+i).value=x;
      param(8+i).value=y;
    }
    changed();
  }
  row.querySelectorAll('.response-points input').forEach(input=>{
    input.onfocus=()=>highlight(dots[Math.floor((+input.dataset.param-7)/2)]);
    input.onblur=()=>highlight(null);
  });
  for (const dot of dots) {
    dot.onpointerenter=dot.onfocus=()=>{if (!drag) highlight(dot);};
    dot.onpointerleave=dot.onblur=()=>{if (!drag) highlight(null);};
    dot.onpointerdown=e=>{
      if (e.button!==0 || !e.isPrimary || !points || dot.disabled) return;
      const rect=canvas.getBoundingClientRect();
      const i=+dot.dataset.dot*2;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,startX:points[i],startY:points[i+1],rect};
      dot.setPointerCapture(e.pointerId);
      highlight(dot);
    };
    dot.onpointermove=e=>{
      if (drag?.id!==e.pointerId) return;
      move(dot,drag.startX+(e.clientX-drag.x)*100/drag.rect.width,
        drag.startY-(e.clientY-drag.y)*100/drag.rect.height);
    };
    dot.onlostpointercapture=()=>{drag=null;highlight(null);};
    dot.onkeydown=e=>{
      const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,-1],ArrowUp:[0,1]}[e.key];
      if (!delta || !points) return;
      e.preventDefault();
      highlight(dot);
      const i=+dot.dataset.dot*2;
      move(dot,points[i]+delta[0]/scale,points[i+1]+delta[1]/scale);
    };
  }
  return (data,locked,version,fixed=false)=>{
    const fine=version>=21;
    bezierButton.hidden=version<23;
    bezier=row.classList.contains('is-bezier');
    const ten=!bezier && useTen();
    const pinned=fixed || version<26;
    param(21).readOnly=param(22).readOnly=!ten && pinned;
    param(25).readOnly=param(26).readOnly=true;
    scale=(ten||fine)?10:1;
    level.step=fine?'0.1':'1';
    row.querySelectorAll('.response-points input').forEach(input=>input.step=String(scale===10?0.1:1));
    try { validatePoints(data,version,fixed); points=ten?readKnots(row):data.slice(7); }
    catch { points=ten && data[9]===true ? readKnots(row) : null; }
    const full=ten && data[9]===true;
    resetInputs.hidden=!full;
    resetInputs.disabled=locked||!full;
    mode.hidden=bezier || row.dataset.tenCapable!=='1';
    mode.disabled=locked || !points;
    mode.textContent=ten?'Switch to 8 points':'Switch to 10 points';
    showPreset(locked);
    row.querySelector('.response-end').hidden=!bezier;
    const note=row.querySelector('[data-end-note]');
    note.textContent=full ? 'Custom X inputs locked — click Reset Even Inputs to re-enable presets.' :
      !ten && fixed ? 'Point 8 is fixed at 100% → 100%.' :
      !ten && version<26 ? 'Update to 0.26 to adjust Point 8.' :
      !ten && points && points[14]<100 ? 'Beyond '+points[14]+'%, output holds at '+points[15]+'%.' :
      ten && points && points[18]<100 ? 'Beyond '+points[18]+'%, output holds at '+points[19]+'%.' : '';
    note.classList.toggle('tune-invalid',full);
    note.hidden=bezier||!note.textContent;
    if (!points || locked || row.hidden || (bezier && active && +active.dataset.dot>=2)) {
      drag=null;
      highlight(null);
    }
    dots.forEach((dot,i)=>{
      dot.hidden=!points || (bezier?i>=2:i>=(ten?10:8));
      dot.disabled=locked || dot.hidden || (ten?i===9:i===7 && pinned);
      if (dot.hidden) return;
      const x=points[2*i],y=points[2*i+1];
      dot.style.left=x+'%';
      dot.style.bottom=y+'%';
      dot.dataset.coords=bezier ? handleNames[i]+' · X '+x+'%  Y '+y+'%' : 'Input '+x+'%  →  Output '+y+'%';
      dot.setAttribute('aria-label','Point '+(i+1)+', '+dot.dataset.coords);
      if (active===dot) highlight(dot);
    });
    if (!row.hidden) draw(canvas,points);
  };
}

// Output bits follow the game report before its XInput / DS4 conversion.
const turboKeys=[
  [1,'A','×'],[2,'B','○'],[0,'X','□'],[3,'Y','△'],
  [4,'LB','L1'],[5,'RB','R1'],[6,'LT','L2'],[7,'RT','R2'],
  [10,'L3','Left Stick Click'],[11,'R3','Right Stick Click']
];
const turboSpeeds=[[1,5],[0,10],[2,15],[3,20]];
const turboEditor=`<section data-turbo-editor hidden>
  <div class="tune-row"><h3>Turbo (Hold-to-Repeat)</h3><button class="response-link" data-clear-turbo>Disable All</button></div>
  <p>Hold a selected button to repeat presses; release to stop. Back paddles follow their mapped controller button.</p>
  <div class="tune-choices turbo-keys" role="group" aria-label="Turbo buttons">
    ${turboKeys.map(([bit,name,alias])=>`<button type="button" data-turbo-key="${bit}" aria-pressed="false">
      <strong>${name}</strong><small>${alias}</small></button>`).join('')}
  </div>
  <h3>Repeat Rate</h3>
  <div class="tune-choices turbo-speed" role="group" aria-label="Presses per second">
    ${turboSpeeds.map(([code,hz])=>`<button type="button" data-turbo-speed="${code}">${hz} /s</button>`).join('')}
  </div>
  <div class="tune-row tune-footer"><span data-turbo-state role="status"></span>
    <div class="tune-actions"><button class="button button-ghost" data-turbo-undo>Undo Changes</button>
      <button class="button button-outline" data-turbo-stop>Turn Off All Turbo</button>
      <button class="button button-accent" data-op="4">Apply Turbo</button></div>
  </div>
</section>`;

export function mountProfiles(root,command,openFactoryCalibration,onEditing=()=>{}) {
  root.innerHTML=`<div data-editor>
    <div class="tune-row response-toolbar">
      <div class="response-switch" role="group" aria-label="Select stick">
        ${axes.map((name,i)=>`<button data-stick-choice="${i}">${name}</button>`).join('')}
      </div>
      <button class="response-link" data-reset>Reset This Stick</button>
    </div>
    ${axes.map(editor).join('')}`+
    '<div class="tune-row tune-footer"><span data-validation role="status"></span><div class="tune-actions">'+
    '<button class="button button-ghost" data-undo>Undo Changes</button>'+
    '<button class="button button-accent" data-op="1">Apply Settings</button></div></div></div>'+
    turboEditor+
    '<section class="tune-rate"><div class="tune-row"><h3>Controller Profiles</h3><span data-boot></span></div>'+
    '<div data-native-link hidden><p data-native-status role="status"></p>'+
    '<button class="button button-outline" data-native-sync hidden>Sync Onboard Slot</button></div>'+
    '<div class="tune-choices slot-choices" role="group" aria-label="Select profile">'+
    slots.map(i=>'<button data-slot="'+i+'"><strong></strong><small></small></button>').join('')+'</div>'+
    '<div class="slot-edit" hidden><label for="slotName">Profile Name</label>'+
    '<input id="slotName" data-slot-name type="text" autocomplete="off" spellcheck="false" aria-describedby="slotHint">'+
    '<button class="button button-outline" data-op="6">Save Name</button>'+
    '<button class="response-link" data-op="7">Delete Profile</button></div>'+
    '<p id="slotHint" role="status" hidden></p>'+
    '<p data-save-hint></p><p class="tune-invalid" data-profile-warning role="status" hidden></p>'+
    '<div class="tune-actions tune-footer"><button class="button button-outline" data-op="3">Reload Current Profile</button>'+
    '<button class="button button-outline" data-replace-slot hidden></button>'+
    '<button class="button button-accent" data-op="2">Save to Controller</button>'+
    '<button class="button button-outline" data-profile-calibrate hidden>Go to Factory Calibration</button></div>'+
    '<p data-reply role="status"></p></section>';
  const find=s=>root.querySelector(s);
  const rows=[...root.querySelectorAll('[data-response]')];
  const switches=[...root.querySelectorAll('[data-stick-choice]')];
  const curves=rows.map(row=>bindCurve(row,edited));
  const keys=[...root.querySelectorAll('[data-turbo-key]')];
  const speeds=[...root.querySelectorAll('[data-turbo-speed]')];
  let turbo=0;
  let state,selected=1,locked=false,baseDirty=false,side=0,axisShape=null;
  let preserveRim=false,lastCalibration,composing=false;
  let timer,pending=false,sending=false,generation=0;
  let bootFailure,failedLoad,queuedSlot=0,switching=false;
  let slotInfo={},feedback;
  const nameInput=find('[data-slot-name]');
  const nameHint=find('#slotHint');
  const rename=find('[data-op="6"]');
  const remove=find('[data-op="7"]');
  const calibrate=find('[data-profile-calibrate]');
  const warning=find('[data-profile-warning]');
  const replace=find('[data-replace-slot]');
  const slotLabel=n=>state.names[n-1] ? 'Profile '+n+' "'+state.names[n-1]+'"' : 'Profile '+n;
  const localCenter=()=>axisShape?.center.some(value=>Math.abs(value)>(axisShape.center50?16384:CENTER_LIMIT));
  const localWarning='Center offset exceeds ±10%. Please recalibrate before saving this profile.';
  function selectSlot(n) {
    selected=n;
    nameInput.placeholder='Profile '+n;
    nameInput.value=state.names[n-1] || '';
  }
  let tenReady=false;
  const values=()=>rows.flatMap(row=>{
    const bezier=row.classList.contains('is-bezier');
    const list=Array.from({length:7},(_,i)=>row.querySelector('[data-param="'+i+'"]').valueAsNumber);
    if (!bezier) list.push(...curveRecord(row));
    else list.push(...bezierPoints(...Array.from(row.querySelectorAll('[data-handle]'),el=>el.valueAsNumber)));
    if (row.querySelector('[data-bound]').value==='0') list[5]=0;
    else list[5]=list[5]>=0 ? list[5]+1 : NaN;
    return list;
  });
  function fill(row,data) {
    const boundary=data[5];
    const points=data.slice(7);
    const bezier=isBezier(points);
    setBezier(row,bezier);
    row.querySelectorAll('[data-handle]').forEach((el,i)=>el.value=bezier?points[i]:initialHandles[i]);
    row.querySelector('[data-bound]').value=String(boundMode(boundary));
    row.dataset.blend=boundary>1&&boundary<101?String(boundary-1):'50';
    row.querySelectorAll('[data-param]').forEach(input=>{
      const i=+input.dataset.param;
      if (i<7) input.value=i===5?Math.max(0,boundary-1):data[i];
    });
    loadKnots(row,bezier?linear:points,tenReady);
  }
  function edit(data) {
    rows.forEach((row,i)=>fill(row,data.slice(i*23,i*23+23)));
  }
  function render() {
    if (!state) return;
    const editorLocked=locked && !sending;
    const v=values();
    const mapDirty=!same(v,state.values);
    onEditing(pending || sending || switching || !!queuedSlot,baseDirty || mapDirty);
    const baseline=axisShape && defaultRim(axisShape,preserveRim);
    const enable=baseline!==axisShape;
    const dirty=mapDirty||enable;
    let error='';
    try { validate(v,state.curveVersion??state.profileVersion,state.galaxy28); } catch (e) { error=e.message; }
    const info=find('[data-validation]');
    info.textContent=error || (baseDirty?'Finish or undo Stick Feel changes first':
      enable?'Applying will use existing rim calibration; each stick controls its own boundary shape.':
      axisShape?'Current: Left '+boundName(state.values[5])+' · Right '+boundName(state.values[28])+(mapDirty?' · unapplied changes':''):
      dirty?'Unapplied changes':'In sync');
    info.classList.toggle('tune-invalid',!!error);
    root.querySelectorAll('button,input,select').forEach(el=>el.disabled=locked);
    if (sending) find('[data-editor]').querySelectorAll('button,input,select').forEach(el=>el.disabled=false);
    rows.forEach((row,i)=>{
      const data=v.slice(i*23,i*23+23);
      const changed=!same(data,state.values.slice(i*23,i*23+23));
      row.hidden=side!==i;
      switches[i].setAttribute('aria-pressed',String(side===i));
      switches[i].classList.toggle('response-dirty',changed);
      const blend=row.querySelector('[data-bound]').value==='2';
      row.querySelector('.response-bound').hidden=!!axisShape;
      row.querySelector('[data-rim-picker]').hidden=!axisShape;
      if (axisShape) {
        const mode=+row.querySelector('[data-bound]').value;
        const percent=Number.isFinite(data[5])?clamp(data[5]-1,0,100):50;
        if (blend && percent>0 && percent<100) row.dataset.blend=String(percent);
        row.querySelectorAll('[data-rim-mode]').forEach((button,k)=>{
          button.setAttribute('aria-pressed',String(mode===k));
          if (k===2) button.querySelector('path').setAttribute('d',outline(2,blend?percent:+row.dataset.blend));
        });
        row.querySelector('[data-rim-state]').textContent=boundName(data[5]);
        const detail=['Keeps the natural calibrated rim outline.','Clamps only overshoot beyond the unit circle.',
          'Squareness Blend '+percent+'% — higher reaches closer to corners.','Extends diagonals toward corners while keeping cardinal reach unchanged.'][mode];
        row.querySelector('[data-rim-hint]').textContent=detail;
      }
      row.querySelector('[data-field="5"]').hidden=!blend;
      row.querySelector('[data-param="5"]').disabled=editorLocked||!blend;
      row.querySelectorAll('[data-range]').forEach(range=>{
        const input=row.querySelector('[data-param="'+range.dataset.range+'"]');
        if (+range.dataset.range<3) {
          const decimal=(state.curveVersion??state.profileVersion)>=27;
          input.step=range.step=decimal?'0.1':'1';
          input.max=range.max=decimal?'99.9':'99';
          input.inputMode=decimal?'decimal':'numeric';
        }
        range.disabled=input.disabled;
        range.value=input.value||0;
        range.style.setProperty('--progress',(100*range.valueAsNumber/Number(range.max))+'%');
      });
      row.querySelector('[data-anti-hint]').textContent=data[2]>0 && data[2]<100
        ? 'Initial output starts at '+data[2]+'%. Too high will cause a jump on light deflection.'
        : 'Raise slightly if light pushes feel unresponsive. Center stays at zero.';
      curves[i](data,editorLocked,state.curveVersion??state.profileVersion,state.galaxy28);
    });
    find('[data-undo]').disabled=locked || !!queuedSlot || !mapDirty;
    find('[data-op="1"]').textContent=enable?'Apply Settings & Rim':'Apply Settings';
    find('[data-op="1"]').disabled=locked || (pending && !!queuedSlot) || baseDirty || !dirty || !!error;
    const turboDirty=turbo!==state.turbo;
    for (const button of keys)
      button.setAttribute('aria-pressed',String(!!(turbo & (1<<button.dataset.turboKey))));
    for (const button of speeds)
      button.setAttribute('aria-pressed',String(+button.dataset.turboSpeed===((turbo>>8)&3)));
    const names=turboKeys.filter(([bit])=>turbo & (1<<bit)).map(([,name])=>name);
    find('[data-turbo-state]').textContent=baseDirty?'Finish or undo Stick Feel changes first':
      (turboDirty?'Unapplied · ':'')+(names.length ? names.join(', ') : 'Turbo off');
    find('[data-clear-turbo]').disabled=locked || !names.length;
    find('[data-turbo-undo]').disabled=locked || !turboDirty;
    const stopTurbo=find('[data-turbo-stop]');
    if (stopTurbo) stopTurbo.disabled=locked || (!names.length && !state.turbo);
    find('[data-op="4"]').disabled=locked || baseDirty || !turboDirty || state.profileVersion<22;
    const blockSlots=locked || sending || pending || mapDirty || baseDirty || turboDirty || switching || !!queuedSlot;
    const named=state.profileVersion>=27;
    const exists=saved(state.mask,selected);
    const changedName=nameInput.value.trim()!==(state.names[selected-1]||'');
    let nameError='';
    if (named) {
      try { encodeName(nameInput.value); } catch (e) { nameError=e.message; }
    }
    find('.slot-edit').hidden=!named;
    rename.hidden=remove.hidden=!named || !exists;
    rename.disabled=blockSlots || !changedName || !!nameError;
    remove.disabled=blockSlots;
    const resetName=changedName && !nameInput.value.trim();
    rename.textContent=resetName?'Reset Name':'Save Name';
    nameHint.hidden=!named;
    nameHint.classList.toggle('tune-invalid',!!nameError);
    nameInput.setAttribute('aria-invalid',String(!!nameError));
    nameHint.textContent=nameError || (resetName?'Resets label to "Profile '+selected+'" while keeping saved settings.':
      exists?'Click Save Name to update only the profile label.':'Optional name (max 24 UTF-8 bytes / 24 ASCII letters).');
    find('[data-op="2"]').disabled=blockSlots || !!nameError || resetName;
    find('[data-op="3"]').disabled=blockSlots || !exists;
    const bootRejected=bootFailure?.slot===selected && bootFailure.result===REJECTED;
    const skipped=bootFailure?.slot===selected && !failedLoad;
    replace.hidden=!failedLoad || failedLoad.slot===selected;
    replace.disabled=blockSlots;
    if (!replace.hidden) replace.textContent='Overwrite '+slotLabel(failedLoad.slot);
    calibrate.hidden=!skipped || bootFailure.result!==REFERENCE_CHANGED || !openFactoryCalibration || !slotInfo.hasTriggers;
    calibrate.disabled=blockSlots;
    warning.hidden=!skipped && !failedLoad;
    const free=slots.find(n=>!saved(state.mask,n));
    if (!warning.hidden) {
      const issue=failedLoad || bootFailure;
      let reason;
      if (issue.result===REFERENCE_CHANGED) {
        reason=failedLoad ? slotLabel(issue.slot)+' calibration does not match — switch canceled. Original profile preserved. ' :
          'Boot loaded feel and curves, but center calibration did not match. Release both sticks and click "Reload Current Profile". ';
      } else {
        reason=slotLabel(issue.slot)+' could not be loaded — original profile preserved. ';
        if (issue.slot!==selected && !bootRejected) reason+='Still using '+slotLabel(selected)+'. ';
        reason+=issue.slot===selected?'Click "Reload Current Profile" to retry. ':'Click '+slotLabel(issue.slot)+' again to retry. ';
      }
      warning.textContent=reason+(free?'You can save current settings to Profile '+free+'.':'All four slots are full.');
    }
    const pendingPage=baseDirty?'Stick Feel':mapDirty?'Deadzones & Curves':turboDirty?'Turbo (Hold-to-Repeat)':'';
    const applyingFeel=slotInfo.feelPending || slotInfo.writing;
    const applyingCurve=pending || sending;
    find('[data-save-hint]').hidden=!warning.hidden && !localCenter() && !pendingPage;
    find('[data-save-hint]').classList.toggle('tune-invalid',!!localCenter());
    find('[data-save-hint]').textContent=switching || queuedSlot?'Switching profile…':
      pendingPage && !applyingCurve && !applyingFeel?'Apply or undo changes under "'+pendingPage+'" first.':
      localCenter() ? (state.mask===15?'All four profile slots are occupied. ':'')+localWarning :
      slotInfo.protectedSlot===selected?'Original slot is protected. Click "Reload Current Profile" or save to an empty slot.':
      slotInfo.autoPersist ? (slotInfo.profileSaveFailed?'Auto-save not confirmed. Reload the current profile to check.':
        slotInfo.profileSaving?'Auto-saving to '+slotLabel(selected)+'…':
        slotInfo.profileSaveQueued || slotInfo.unsaved?'Applied — auto-saving to '+slotLabel(selected)+'.':
        'Changes apply and auto-save to '+slotLabel(selected)+' (when Read-Only Lock is off).') :
      'Switching profiles saves current feel and curves. Click "Save to Controller" before unplugging.';
    find('[data-boot]').textContent=bootRejected?'Boot profile not loaded':
      state.boot?'Boot profile: '+slotLabel(state.boot):'Boot profile: Defaults';
    const link=slotInfo.link,notice=find('[data-native-status]'),retry=find('[data-native-sync]');
    find('[data-native-link]').hidden=!link;
    if (link) {
      notice.textContent=slotInfo.linkWarning || ('Aligned with onboard slot '+link.actual+
        '. Switching profiles uses the matching onboard slot for lighting, mappings, macros, and turbo. Empty slots copy Galaxy settings only and keep existing onboard content.');
      notice.classList.toggle('tune-invalid',!!slotInfo.linkWarning);
      retry.hidden=!slotInfo.linkWarning;
      retry.disabled=blockSlots || slotInfo.protectedSlot===selected || (!!state.boot && state.boot!==selected);
    }
    const canSwitch=!switching && !queuedSlot && (!locked || sending || slotInfo.writing) &&
      (!baseDirty || applyingFeel) && (!mapDirty || applyingCurve) &&
      !turboDirty && !error && !changedName;
    root.querySelectorAll('[data-slot]').forEach(b=>{
      const n=+b.dataset.slot;
      b.querySelector('strong').textContent=state.names[n-1] || 'Profile '+n;
      const label=n===selected ? (bootRejected?'Not loaded':slotInfo.protectedSlot===n?'Needs check':exists?'Active':'Unsaved') :
        saved(state.mask,n)?'Saved · Click to switch':link?'Copy Galaxy · Slot '+n:'Copy current profile';
      b.querySelector('small').textContent=(state.names[n-1]?'Profile '+n+' · ':'')+label;
      b.disabled=!canSwitch;
      b.setAttribute('aria-pressed',String(n===selected));
    });
    renderReply(!!pendingPage || changedName);
  }
  const reply=find('[data-reply]');
  function setReply(text='',invalid=false) {
    feedback=text ? {text,invalid} : null;
    renderReply();
  }
  function renderReply(draftChanged=false) {
    const syncing=pending || sending || slotInfo.writing || (baseDirty && slotInfo.feelPending);
    const unsaved=state && slotInfo.unsaved && !switching && !queuedSlot;
    let text=feedback?.text || '';
    let invalid=!!feedback?.invalid;
    if (syncing) {
      text='Syncing…';
      invalid=false;
    } else if (draftChanged && !invalid) {
      text='Unsaved changes.';
      invalid=true;
    } else if (unsaved && !text) {
      text=slotInfo.protectedSlot===selected?'Auto-save paused — original slot preserved.':
        slotInfo.autoPersist ? (slotInfo.profileSaveFailed?'Auto-save not confirmed. Reload the current profile to check.':
        slotInfo.profileSaving || slotInfo.profileSaveQueued ?
        'Applied — auto-saving to '+slotLabel(selected)+'.':'Applied — saving to '+slotLabel(selected)+'.') :
        'Applied — not saved to '+slotLabel(selected)+' yet.';
      invalid=!slotInfo.autoPersist;
    }
    if (reply.textContent!==text) reply.textContent=text;
    reply.classList.toggle('tune-invalid',invalid);
  }
  // A card click may arrive while F6 or the curve editor is still writing.
  // Wait for the last readback before saving the outgoing slot.
  async function switchWhenReady() {
    if (!queuedSlot || locked || sending || pending || slotInfo.feelPending) return;
    const slot=queuedSlot;
    queuedSlot=0;
    if (isReadOnlyLocked()) {
      guardWrite();
      render();
      return;
    }
    if (baseDirty || !same(values(),state.values) || turbo!==state.turbo) {
      render();
      return;
    }
    const id=generation;
    const load=saved(state.mask,slot);
    switching=true;
    failedLoad=null;
    setReply();
    try {
      if (localCenter()) throw Error(localWarning);
      const noRetry=slotInfo.profileSaveFailed || bootFailure?.slot===selected || slotInfo.protectedSlot===selected;
      if (slotInfo.unsaved && noRetry && load)
        throw Error('Current profile is unconfirmed. Save manually or choose an empty slot.');
      if (!noRetry && (!state.boot || slotInfo.unsaved)) {
        await command(2,selected);
        if (id!==generation) return;
      }
      if (load) {
        await command(3,slot);
        if (id!==generation) return;
        bootFailure=null;
      }
      // LOAD updates RAM only. Commit the confirmed settings for next boot.
      if (state.boot!==slot) await command(2,slot);
      if (id!==generation) return;
      if (slotInfo.linkWarning) setReply('Galaxy profile saved; onboard slot unconfirmed.',true);
      else setReply((load?'Loaded ':'Copied to ')+slotLabel(slot)+'.');
    } catch (error) {
      if (id!==generation) return;
      if (error.loadFailure) failedLoad={slot,result:error.loadFailure.result};
      else {
        setReply(selected===slot && state.boot!==slot ?
          'Switched to '+slotLabel(slot)+', but saving boot profile failed. '+error.message : error.message,true);
      }
    } finally {
      if (id===generation) {
        switching=false;
        render();
      }
    }
  }
  function queueLive(delay=38) {
    if (!slotInfo.live || !state || isReadOnlyLocked()) return;
    pending=true;
    clearTimeout(timer);
    timer=setTimeout(flush,delay);
  }
  async function flush() {
    if (!state || !pending || !slotInfo.live || isReadOnlyLocked()) { pending=false; return; }
    if (locked || sending || (baseDirty && slotInfo.feelPending)) { timer=setTimeout(flush,45); return; }
    pending=false;
    render();
    if (find('[data-op="1"]').disabled) return switchWhenReady();
    const id=generation;
    sending=true;
    setReply();
    try {
      await command(1,0,values());
    } catch (error) {
      if (id!==generation) return;
      clearTimeout(timer);
      pending=false;
      queuedSlot=0;
      setReply(error.message,true);
    } finally {
      if (id===generation) {
        sending=false;
        render();
        switchWhenReady();
      }
    }
  }
  function edited(delay=70) {
    queueLive(delay);
    render();
  }
  nameInput.oncompositionstart=()=>{composing=true;};
  nameInput.oncompositionend=()=>{composing=false;render();};
  root.oninput=e=>{
    if (e.target===nameInput) return render();
    const row=e.target.closest('[data-response]');
    if (!row) return;
    const bound=row.querySelector('[data-bound]');
    const amount=row.querySelector('[data-param="5"]');
    if (e.target===bound) amount.value=[0,0,50,100][+bound.value];
    if (e.target.hasAttribute('data-range')) {
      row.querySelector('[data-param="'+e.target.dataset.range+'"]').value=e.target.value;
    }
    edited(e.target.type==='number'?220:65);
  };
  root.onclick=async e=>{
    const b=e.target.closest('button');
    if (!state || !b || b.disabled) return;
    if (b.hasAttribute('data-native-sync')) {
      if (!guardWrite()) return;
      const id=generation;
      try {
        await slotInfo.retryLink();
        if (id===generation) setReply('Synced to onboard slot '+selected+'.');
      } catch (error) { if (id===generation) setReply(error.message,true); }
      return;
    }
    if (b.dataset.slot) {
      const slot=Number(b.dataset.slot);
      if (slot===selected) return;
      if (!guardWrite()) return;
      queuedSlot=slot;
      setReply();
      render();
      return switchWhenReady();
    }
    if (locked && !sending) return;
    if (b.hasAttribute('data-dot')) return;
    if (b.hasAttribute('data-stick-choice')) side=Number(b.dataset.stickChoice);
    const row=rows[side];
    if (b.hasAttribute('data-rim-mode')) {
      const mode=b.dataset.rimMode;
      row.querySelector('[data-bound]').value=mode;
      row.querySelector('[data-param="5"]').value=mode==='2'?row.dataset.blend:mode==='3'?100:0;
    }
    if (b.hasAttribute('data-turbo-key')) turbo^=1<<b.dataset.turboKey;
    if (b.hasAttribute('data-turbo-speed')) turbo=(turbo&0xcff) | (+b.dataset.turboSpeed<<8);
    if (b.hasAttribute('data-clear-turbo')) turbo&=0x300;
    if (b.hasAttribute('data-turbo-undo')) turbo=state.turbo;
    if (b.hasAttribute('data-reset')) fill(row,defaults);
    if (b.hasAttribute('data-undo')) edit(state.values);
    if (b.matches('[data-rim-mode],[data-curve],[data-level],[data-adjust],[data-reset]')) queueLive();
    if (b.hasAttribute('data-undo') || b.dataset.op==='1') { pending=false; clearTimeout(timer); }
    if (b.hasAttribute('data-turbo-stop')) {
      if (!guardWrite()) return;
      turbo&=0x300;
      const id=generation;
      sending=true;
      setReply('Turning off turbo…');
      render();
      try {
        await command(4,selected,turbo);
        if (id!==generation || !state) return;
        setReply('All turbo disabled.');
      } catch (err) {
        if (id!==generation || !state) return;
        setReply(err.message,true);
      } finally {
        if (id===generation) { sending=false; render(); }
      }
      return;
    }
    if (b===calibrate) {
      openFactoryCalibration?.();
      return;
    }
    render();
    const op=b===replace?2:+b.dataset.op;
    const target=b===replace?failedLoad.slot:selected;
    if (!op) return;
    if (!guardWrite()) return;
    if (op===3 && slotInfo.unsaved &&
        !confirmDestructive('Reloading '+slotLabel(target)+' discards unsaved changes. Continue?')) return;
    if (op===2 && (saved(state.mask,target)||localCenter()||slotInfo.protectedSlot===target)) {
      const action=saved(state.mask,target)?'overwrite ':'save to ';
      const caution=failedLoad?.slot===target || bootFailure?.slot===target || slotInfo.protectedSlot===target?
        'This profile was not fully loaded. Overwriting cannot be undone.\n\n':'';
      const centerWarning=localCenter()?localWarning+'\n\n':'';
      if (!confirmDestructive(caution+centerWarning+'Use current settings to '+action+slotLabel(target)+' and load it on boot?')) return;
    }
    if (op===7) {
      const boot=nextBoot(state.boot,state.mask & ~(1<<(selected-1)));
      const after=boot ? slotLabel(boot) : 'defaults';
      if (!confirmDestructive('Delete '+slotLabel(selected)+' from the controller? This cannot be undone. Next boot will load '+after+'.')) return;
    }
    setReply('Processing…');
    const id=generation;
    try {
      let payload;
      if (op===1) payload=values();
      if (op===4) payload=turbo;
      if (op===6 || (op===2 && state.profileVersion>=27)) payload=nameInput.value;
      await command(op,target,payload,op===2);
      if (id!==generation || !state) return;
      if (op===2 || op===3) {
        failedLoad=null;
        bootFailure=null;
      }
      if ([2,3,6,7].includes(op)) {
        selectSlot(selected);
        render();
      }
      if ((op===2||op===3)&&slotInfo.linkWarning) return setReply('Galaxy operation complete; onboard slot unconfirmed.',true);
      setReply({
        2:'Saved to '+slotLabel(selected)+'. Will load automatically on next boot.'+(slotInfo.temporaryShift?' This firmware cannot save Shift Layer.':''),
        3:'Loaded '+slotLabel(selected)+'.',
        6:slotInfo.unsaved?'Name saved; current settings are not saved yet.':'Profile name saved to controller.',
        7:'Deleted Profile '+selected+'.'
      }[op],op===6 && slotInfo.unsaved);
    } catch (e) {
      if (id!==generation || !state) return;
      if (e.loadFailure) {
        failedLoad={slot:target,result:e.loadFailure.result};
        setReply();
        render();
        return;
      }
      setReply(e.message,true);
    }
  };
  return (next,busy,dirty,current={})=>{
    const {profile=null,factoryComplete=false}=current;
    slotInfo=current;
    axisShape=profile?.shape;
    preserveRim=profile?.factoryState!==undefined || !!profile?.moduleCalibration;
    root.hidden=!next;
    if (!next) {
      lastCalibration=undefined;
      generation++;
      clearTimeout(timer);
      sending=pending=composing=false;
      state=null;
      setReply();
      failedLoad=null;
      queuedSlot=0;
      switching=false;
      bootFailure=null;
      return;
    }
    const capable=!!axisShape?.center50;
    const capabilityChanged=tenReady!==capable;
    tenReady=capable;
    const first=!state;
    // A live edit supersedes the previous save result. A poll or a tab change does not.
    if (!first && next.revision!==state.revision) feedback=null;
    const activeSlot=current.slot || next.boot || 1;
    const resetLabel=first || selected!==activeSlot || next.names[selected-1]!==state.names[selected-1] ||
      saved(next.mask,selected)!==saved(state.mask,selected);
    if (first) side=0;
    if (!state || next.turbo!==state.turbo) turbo=next.turbo;
    if (!state || capabilityChanged || next.profileVersion!==state.profileVersion || (!sending && !same(next.values,state.values))) edit(next.values);
    // F10 retains the last result. Only a tokenless reply describes startup.
    if ((first || next!==state) && next.boot && !next.token && [REJECTED,REFERENCE_CHANGED].includes(next.result))
      bootFailure={slot:next.boot,result:next.result};
    if (next!==state && !next.token && next.result===0 && bootFailure?.result===REFERENCE_CHANGED)
      bootFailure=null;
    if (factoryComplete && bootFailure?.result===REFERENCE_CHANGED) bootFailure=null;
    if (factoryComplete && profile?.revision!==lastCalibration) {
      if (failedLoad?.result===REFERENCE_CHANGED) failedLoad=null;
      lastCalibration=profile.revision;
    }
    state=next;
    if (resetLabel) selectSlot(activeSlot);
    locked=busy;
    baseDirty=dirty;
    render();
    if (queuedSlot) queueMicrotask(switchWhenReady);
  };
}
