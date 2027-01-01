import {crc16, numberedReport, decodeSettings} from './u2-codec.js?v=48';
import {jointReport,readTriggers} from './u2-triggers.js?v=48';
import {readShape,sameShape,transfer} from './u2-lab07.js?v=48';
import {validateCurve} from './protocol.js?v=48';
import {isTen, decodeTen, curveRecord, readKnots, setPointCount, loadKnots, resample, tenLinear,
  curveTypes, curveTicks, identifyCurve, linear, packResponse, unpackResponse,
  bezierPoints, isBezier, validateBezier} from './u2-curves.js?v=48';
import {assertWritable, confirmDestructive, guardWrite} from './safety.js';

const axes=['Left Stick','Right Stick'];
const fields=[
  ['Inner Deadzone',99],['Outer Deadzone',99],['Anti-Deadzone',99],['X Sensitivity',200],['Y Sensitivity',200],
  ['Squareness Blend',100],['Axial Snap',40]
];
const defaults=[0,0,0,100,100,0,0,...linear];
const initialHandles=[30,10,70,90];
const handleNames=['Start','End'];
const same=(a,b)=>a.length===b.length && a.every((n,i)=>n===b[i]);

function validatePoints(row,version) {
  const points=row.slice(7);
  if (Number.isNaN(points[0]) && typeof points[1]==='string') throw Error(points[1]);
  if (isTen(points)) return decodeTen(points);
  if (isBezier(points)) {
    if (version<23) throw new Error('Cubic Bezier curves require firmware 0.23 or newer.');
    return validateBezier(points);
  }
  const fine=version>=21;
  if (!row.slice(7).every(n=>Number.isInteger(n*(fine?10:1))))
    throw new Error(fine?'Curve coordinates support at most 1 decimal place.':'Upgrade to 0.21 to enter decimals.');
  if (row.slice(7).some(n=>n<0||n>100)) throw new Error('Curve coordinates must be between 0 and 100.');
  validateCurve(Array.from({length:8},(_,i)=>({x:row[7+2*i]*10,y:row[8+2*i]*10})),version>=26);
}

function validate(values,version) {
  if (values.length!==46) throw new Error('Invalid mapping parameter length.');
  for (const [side,label] of axes.entries()) {
    const row=values.slice(side*23,side*23+23);
    fields.forEach(([name,max],i)=>{
      const decimal=version>=27 && i<3;
      const top=decimal ? 99.9 : i===5 ? max+1 : max;
      if (decimal && !Number.isInteger(row[i]*10)) throw new Error(label+' '+name+' supports at most 1 decimal place.');
      if ((!decimal && !Number.isInteger(row[i])) || row[i]<0 || row[i]>top)
        throw new Error(label+' '+name+' is out of range.');
    });
    if (row[0]*10+row[1]*10>=1000) throw new Error(label+': Inner + Outer Deadzone must be under 100%.');
    try { validatePoints(row,version); }
    catch (error) { throw new Error(label+' · '+error.message); }
  }
}

const nameEncoder=new TextEncoder();
const nameDecoder=new TextDecoder('utf-8',{fatal:true});
const slots=[1,2,3,4];
export const REFERENCE_CHANGED=6;
const saved=(mask,slot)=>!!(mask & (1<<(slot-1)));
const nextBoot=(boot,mask)=>saved(mask,boot) ? boot : slots.find(n=>saved(mask,n)) || 0;

function encodeName(text) {
  if (typeof text!=='string' || /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text))
    throw new Error('Choose a different profile name.');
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

export async function readProfiles(device,signal) {
  for (let attempt=0;attempt<3;attempt++) {
    const state=await profileSnapshot(device,signal);
    if (state) return state;
  }
  throw new Error('Profiles are changing. Please retry.');
}

async function profileSnapshot(device,signal) {
  const d=numberedReport(await transfer(()=>device.receiveFeatureReport(10),signal),10);
  const bytes=new Uint8Array(d.buffer,d.byteOffset,64);
  const profileVersion=bytes[4];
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
    return unpackResponse(bytes.slice(offset,offset+23),profileVersion);
  });
  const revision=d.getUint32(12,true);
  const names=profileVersion>=27 ? await readDetails(device,signal,revision,values) : [];
  if (!names) return null;
  validate(values,profileVersion);
  return {values,profileVersion,labVersion:fine?16:profileVersion,result,boot,mask,turbo,
    token:d.getUint32(8,true),revision,names};
}

function profileReport(current,shapeRevision,operation,slot,values,token) {
  const format=current.profileVersion??current.labVersion;
  if (operation===5) {
    if (format<25) throw new Error('Upgrade to firmware 0.25 first.');
    return jointReport(values,shapeRevision,current.revision,token);
  }
  const editSlot=operation===6 || operation===7;
  const usesSlot=operation===2 || operation===3 || editSlot;
  if (editSlot && format<27) throw new Error('Upgrade to firmware 0.27 first.');
  if ((!editSlot && ![1,2,3,4].includes(operation)) ||
      (usesSlot && (!Number.isInteger(slot) || slot<1 || slot>4)))
    throw new Error('Choose Profile 1 to 4.');
  const b=new Uint8Array(64), d=new DataView(b.buffer);
  b.set([10,83,69,65,format,operation,usesSlot?slot:0]);
  d.setUint32(8,token,true);
  d.setUint32(12,current.revision,true);
  if (operation===1) {
    validate(values,format);
    let digits=0;
    for (let side=0;side<2;++side) {
      const row=values.slice(side*23,side*23+23);
      if (format>=27) {
        for (let i=0;i<3;i++) {
          digits+=(row[i]*10%10)*10**(side*3+i);
          row[i]=Math.trunc(row[i]);
        }
      }
      b.set(packResponse(row),16+23*side);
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
    if (operation===6 || (operation===2 && format>=27 && typeof values==='string'))
      b.set(encodeName(values),20);
  }
  d.setUint16(62,crc16(b.subarray(0,62)),true);
  return b;
}

export async function changeProfile(device,current,shapeRevision,operation,slot,values,signal) {
  assertWritable();
  if (operation===1 && [7,30].some(i=>isTen(values.slice(i,i+16)))) {
    const live=await readShape(device,signal);
    if (!live.shape.center50) throw Error('Update firmware to 0.4 before using 10-point curves.');
  }
  const token=crypto.getRandomValues(new Uint32Array(1))[0] || 1;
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
  await transfer(()=>device.sendFeatureReport(packet[0],packet.subarray(1)),signal);
  const deadline=performance.now()+2200;
  while (!signal.aborted && performance.now()<deadline) {
    await new Promise(resolve=>setTimeout(resolve,25));
    const state=await readProfiles(device,signal);
    if (state.token!==token) continue;
    const errors=['','','Parameters rejected.','Settings changed — please reload.','No profile saved in this slot.',
      'Controller write failed.','Current calibration does not match the saved profile.','Use a High-Speed USB connection.'];
    if (state.result!==1) {
      const error=new Error(errors[state.result] || 'Operation did not complete.');
      error.result=state.result;
      error.rejected=state.revision===current.revision;
      throw error;
    }
    if (state.revision!==((current.revision+1)>>>0) || state.mask!==expectedMask ||
        state.boot!==boot || (format>=27 && !same(state.names,expectedNames)) ||
        (operation!==3 && !same(state.values,operation===1 ? values : current.values)) ||
        (operation!==3 && state.turbo!==(operation===4 ? values : current.turbo)))
      throw new Error('Settings were not confirmed. Reconnect and verify.');
    const tune=decodeSettings(await transfer(()=>device.receiveFeatureReport(6),signal));
    // The main loop publishes F10 before its matching F6 snapshot.
    if (tune.revision===current.revision) continue;
    const shape=await readShape(device,signal);
    const expectedShape=operation===3 || joint ? (shapeRevision+1)>>>0 : shapeRevision;
    if (tune.labVersion!==current.labVersion || shape.labVersion!==current.labVersion ||
        state.profileVersion!==format || state.labVersion!==current.labVersion || tune.revision!==state.revision ||
        tune.token!==token || tune.result!==1 || (operation!==1 && shape.revision!==expectedShape))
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
  throw new Error('Save could not be confirmed. Reconnect and verify.');
}

const hints=['Reduces drift','Reaches full output sooner','Offsets in-game deadzone','Left / right movement','Up / down movement','Higher is closer to square','Easier straight pushes'];
const ticks=[0,25,50,75,100];
const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
const signedLevel=(n,fine=false)=>(n>0?'+':'')+n.toFixed(fine?1:0);

function editor(name,index) {
  function slider(i) {
    const [label,max]=fields[i];
    const id='response-'+index+'-'+i;
    return `<div class="response-field" data-field="${i}">
      <label for="${id}"><span class="rf-title">${label}</span><small>${hints[i]}</small></label>
      <input type="range" data-range="${i}" min="0" max="${max}" step="1" aria-label="${name} ${label}">
      <span class="number-wrap"><input id="${id}" type="number" data-param="${i}"
        min="0" max="${max}" step="1" required aria-label="${name} ${label} percent">%</span>
    </div>`;
  }
  const curve=Array.from({length:10},(_,i)=>`
    <div class="response-node">
      <span>${i+1}</span>
      ${['Input','Output'].map((label,k)=>`<input type="number" inputmode="decimal" min="0" max="100" step="1" required
        aria-label="${name} point ${i+1} ${label} percent" data-param="${7+i*2+k}">`).join('')}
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
        data-handle="${i*2+k}" aria-label="${name} ${label} control point ${axis} percent"
        min="0" max="100" step="0.1" required></label>`).join('')}
    </div>`).join('');
  return `<section class="response-layout" data-response="${index}" aria-label="${name}" hidden>
    <div class="response-curve">
      <div class="tune-row">
        <h3>Response Curve</h3>
        <div class="response-current">
          <button type="button" data-adjust="-1" aria-label="${name} curve decrease 0.1" hidden>−</button>
          <output data-curve-name></output>
          <button type="button" data-adjust="1" aria-label="${name} curve increase 0.1" hidden>+</button>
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
            aria-label="${name} Curve Fine-Tune" aria-describedby="curve-adjust-${index}">
          <div class="response-ticks">
            ${curveTicks.map(n=>`<button type="button" tabindex="-1" data-level="${n}">${signedLevel(n)}</button>`).join('')}
          </div>
        </div>
        <span class="response-sr" id="curve-adjust-${index}">Left is closer to linear; right is more pronounced.</span>
      </div>
      <div class="response-chart-area">
        <div class="response-plot">
          <div class="response-cross" hidden></div>
          <div class="axis-y" aria-hidden="true">${labels}</div>
          <div class="axis-x" aria-hidden="true">${labels}</div>
          <canvas aria-label="${name} response curve, X axis input, Y axis output"></canvas>
          ${Array.from({length:10},(_,i)=>`<button type="button" class="response-dot" data-dot="${i}"
            aria-label="${name} point ${i+1}" aria-describedby="response-help-${index}"></button>`).join('')}
          <span class="response-end" hidden></span>
        </div>
      </div>
      <span class="response-sr" id="response-help-${index}">Use Left/Right arrows for Input and Up/Down arrows for Output.</span>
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
      <h3>Deadzone</h3>
      ${slider(0)}${slider(1)}${slider(2)}
      <p class="anti-hint" data-anti-hint></p>
      <h3>Sensitivity &amp; Direction</h3>
      ${slider(3)}${slider(4)}${slider(6)}
      <div class="response-bound-block">
        <div class="tune-row response-bound-head">
          <h3>Boundary Shape</h3>
          <span class="response-bound-active" data-bound-label></span>
        </div>
        <div class="response-bound-cards" role="group" aria-label="${name} Boundary Shape">
          <button type="button" data-bound-card="0" aria-pressed="false">
            <svg viewBox="0 0 28 28" aria-hidden="true"><path d="M14 4c5.8 0 9.6 3.5 9.8 9.2.2 6-3.7 10.6-9.8 10.8-6 .2-10-4-9.8-10.2C4.4 7.8 8.2 4 14 4Z"/></svg>
            <span>Raw</span>
          </button>
          <button type="button" data-bound-card="1" aria-pressed="false">
            <svg viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="9.5"/></svg>
            <span>Circle</span>
          </button>
          <button type="button" data-bound-card="2" aria-pressed="false">
            <svg viewBox="0 0 28 28" aria-hidden="true"><path d="M14 4.5c6.5 0 9.5 3 9.5 9.5s-3 9.5-9.5 9.5-9.5-3-9.5-9.5 3-9.5 9.5-9.5Z"/></svg>
            <span>Rounded</span>
          </button>
          <button type="button" data-bound-card="3" aria-pressed="false">
            <svg viewBox="0 0 28 28" aria-hidden="true"><rect x="5" y="5" width="18" height="18" rx="1.5"/></svg>
            <span>Square</span>
          </button>
        </div>
        <p class="response-bound-desc" data-bound-desc></p>
        <label class="response-bound" hidden>Boundary Shape
          <select data-bound aria-label="${name} Boundary Shape">
            <option value="0">Raw</option><option value="1">Circle</option>
            <option value="2">Circle-to-Square</option><option value="3">Square</option>
          </select>
        </label>
      </div>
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
    const type=bezier ? {id:'bezier',name:'Cubic Bezier',hint:'Drag the two control points. Higher responds faster; lower is steadier.'} : preset?.type;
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
  return (data,locked,version)=>{
    const fine=version>=21;
    bezierButton.hidden=version<23;
    bezier=row.classList.contains('is-bezier');
    const ten=!bezier && useTen();
    const pinned=version<26;
    param(21).readOnly=param(22).readOnly=!ten && pinned;
    param(25).readOnly=param(26).readOnly=true;
    scale=(ten||fine)?10:1;
    level.step=fine?'0.1':'1';
    row.querySelectorAll('.response-points input').forEach(input=>input.step=String(scale===10?0.1:1));
    try { validatePoints(data,version); points=ten?readKnots(row):data.slice(7); }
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
      !ten && pinned ? 'Upgrade to firmware 0.26 to edit point 8.' :
      !ten && points && points[14]<100 ? 'Above '+points[14]+'% input, curve output stays at '+points[15]+'%.' :
      ten && points && points[18]<100 ? 'Above '+points[18]+'% input, curve output stays at '+points[19]+'%.' : '';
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
  <div class="tune-row"><h3>Turbo (Hold-to-Repeat)</h3><button class="response-link" data-clear-turbo>Clear All</button></div>
  <p>Hold selected buttons to repeat; release to stop. Back paddles follow the mapped controller button.</p>
  <div class="tune-choices turbo-keys" role="group" aria-label="Turbo buttons">
    ${turboKeys.map(([bit,name,alias])=>`<button type="button" data-turbo-key="${bit}" aria-pressed="false">
      <strong>${name}</strong><small>${alias}</small></button>`).join('')}
  </div>
  <h3>Turbo Speed</h3>
  <div class="tune-choices turbo-speed" role="group" aria-label="Repeats per second">
    ${turboSpeeds.map(([code,hz])=>`<button type="button" data-turbo-speed="${code}">${hz} /s</button>`).join('')}
  </div>
  <div class="tune-row tune-footer"><span data-turbo-state role="status"></span>
    <button class="button button-ghost" data-turbo-undo>Undo Changes</button>
  </div>
</section>`;

export function mountProfiles(root,{onEdit,onSlot,onRetry,openFactoryCalibration}) {
  root.innerHTML=`<div data-editor>
    <div class="tune-row response-toolbar">
      <div class="response-switch" role="group" aria-label="Choose stick">
        ${axes.map((name,i)=>`<button data-stick-choice="${i}">${name}</button>`).join('')}
      </div>
      <button class="response-link" data-reset>Reset This Stick</button>
    </div>
    ${axes.map(editor).join('')}`+
    '<div class="tune-row tune-footer"><span data-validation role="status"></span>'+
    '<button class="button button-ghost" data-undo>Undo Changes</button></div></div>'+
    turboEditor+
    '<section class="tune-rate"><div class="tune-row"><h3>Controller Profiles</h3>'+
    '<div class="tune-actions"><span data-reply role="status"></span>'+
    '<button class="button button-accent" data-profile-calibrate hidden>Go to Factory Calibration</button>'+
    '<button class="response-link" data-retry hidden>Retry</button></div></div>'+
    '<div class="tune-choices slot-choices" role="group" aria-label="Choose profile">'+
    slots.map(i=>'<button data-slot="'+i+'"><strong></strong><small></small></button>').join('')+'</div>'+
    '<div class="slot-edit" hidden><label for="slotName">Profile Name</label>'+
    '<input id="slotName" data-slot-name type="text" autocomplete="off" spellcheck="false" aria-describedby="slotHint">'+
    '<button class="response-link" data-op="7">Delete Profile</button></div>'+
    '<p id="slotHint" role="status" hidden></p></section>';
  const find=s=>root.querySelector(s);
  const rows=[...root.querySelectorAll('[data-response]')];
  const switches=[...root.querySelectorAll('[data-stick-choice]')];
  const curves=rows.map(row=>bindCurve(row,edited));
  const keys=[...root.querySelectorAll('[data-turbo-key]')];
  const speeds=[...root.querySelectorAll('[data-turbo-speed]')];
  let turbo=0;
  let state,previous,locked=false,composing=false,side=0,tenReady=false;
  const nameInput=find('[data-slot-name]');
  const nameHint=find('#slotHint');
  const calibrate=find('[data-profile-calibrate]');
  const retry=find('[data-retry]');
  const reply=find('[data-reply]');
  const remove=find('[data-op="7"]');
  const slotLabel=n=>state.names[n-1] ? 'Profile '+n+' "'+state.names[n-1]+'"' : 'Profile '+n;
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
    row.querySelector('[data-bound]').value=boundary===0?'0':boundary===1?'1':boundary===101?'3':'2';
    row.querySelectorAll('[data-param]').forEach(input=>{
      const i=+input.dataset.param;
      if (i<7) input.value=i===5?Math.max(0,boundary-1):data[i];
    });
    loadKnots(row,bezier?linear:points,tenReady);
  }
  function edit(data) {
    rows.forEach((row,i)=>fill(row,data.slice(i*23,i*23+23)));
  }
  function changes() {
    const v=values();
    let error='',nameError='';
    try { validate(v,state.profileVersion); } catch (e) { error=e.message; }
    const name=nameInput.value.trim();
    if (state.profileVersion>=27 && !composing) {
      try { encodeName(name); } catch (e) { nameError=e.message; }
    }
    return {values:v,curveChanged:!same(v,state.values),turbo,name,error,nameError,composing};
  }
  function render(status) {
    const {values:v,error,nameError}=status.input || changes();
    const info=find('[data-validation]');
    info.textContent=error;
    info.classList.toggle('tune-invalid',!!error);
    root.querySelectorAll('button,input,select').forEach(el=>el.disabled=locked);
    const boundMeta=[
      ['Raw','Keeps the natural calibrated rim.'],
      ['Circle','Normalizes outer reach to a smooth circle.'],
      ['Rounded','Blends smoothly from circle toward square.'],
      ['Square','Extends diagonals to full square corners.']
    ];
    root.dataset.activeStick=String(side);
    rows.forEach((row,i)=>{
      const data=v.slice(i*23,i*23+23);
      const changed=!same(data,state.values.slice(i*23,i*23+23));
      row.hidden=side!==i;
      switches[i].setAttribute('aria-pressed',String(side===i));
      switches[i].classList.toggle('response-dirty',changed);
      const boundVal=row.querySelector('[data-bound]').value;
      const blend=boundVal==='2';
      const [bLabel,bDesc]=boundMeta[+boundVal]||boundMeta[0];
      const bLblEl=row.querySelector('[data-bound-label]');
      const bDescEl=row.querySelector('[data-bound-desc]');
      if (bLblEl) bLblEl.textContent=bLabel;
      if (bDescEl) bDescEl.textContent=bDesc;
      row.querySelectorAll('[data-bound-card]').forEach(btn=>{
        btn.setAttribute('aria-pressed',String(btn.dataset.boundCard===boundVal));
      });
      row.querySelector('[data-field="5"]').hidden=!blend;
      row.querySelector('[data-param="5"]').disabled=locked||!blend;
      row.querySelectorAll('[data-range]').forEach(range=>{
        const input=row.querySelector('[data-param="'+range.dataset.range+'"]');
        if (+range.dataset.range<3) {
          const decimal=state.profileVersion>=27;
          input.step=range.step=decimal?'0.1':'1';
          input.max=range.max=decimal?'99.9':'99';
          input.inputMode=decimal?'decimal':'numeric';
        }
        range.disabled=input.disabled;
        range.value=input.value||0;
        range.style.setProperty('--progress',(100*range.valueAsNumber/Number(range.max))+'%');
      });
      row.querySelector('[data-anti-hint]').textContent=data[2]>0 && data[2]<100
        ? 'Active output starts at '+data[2]+'%. Too high makes light pushes jump.'
        : 'Raise slightly if light pushes feel unresponsive. Rest still returns zero.';
      curves[i](data,locked,state.profileVersion);
    });
    find('[data-undo]').disabled=locked || same(v,previous.values);
    for (const button of keys)
      button.setAttribute('aria-pressed',String(!!(turbo & (1<<button.dataset.turboKey))));
    for (const button of speeds)
      button.setAttribute('aria-pressed',String(+button.dataset.turboSpeed===((turbo>>8)&3)));
    const names=turboKeys.filter(([bit])=>turbo & (1<<bit)).map(([,name])=>name);
    find('[data-turbo-state]').textContent=names.length ? names.join(', ') : 'Turbo is off';
    find('[data-clear-turbo]').disabled=locked || !names.length;
    find('[data-turbo-undo]').disabled=locked || turbo===previous.turbo;
    const named=state.profileVersion>=27;
    const selected=status.slot;
    find('.slot-edit').hidden=!named;
    remove.hidden=!named || !saved(state.mask,selected);
    remove.disabled=locked || status.pending;
    nameHint.hidden=!nameError;
    nameHint.classList.toggle('tune-invalid',!!nameError);
    nameInput.setAttribute('aria-invalid',String(!!nameError));
    nameHint.textContent=nameError;
    retry.hidden=!status.failure;
    retry.disabled=locked || composing || !!nameError || !!error || status.invalid;
    calibrate.hidden=!status.canCalibrate;
    calibrate.disabled=locked;
    reply.textContent=status.text;
    reply.classList.toggle('tune-invalid',!!status.failure || status.invalid || !!status.referenceChanged);
    root.querySelectorAll('[data-slot]').forEach(b=>{
      const n=+b.dataset.slot;
      b.querySelector('strong').textContent=state.names[n-1] || 'Profile '+n;
      const label=n===selected ? (state.boot===n?'Boot profile':'Active') :
        saved(state.mask,n) ? 'Click to switch' : 'Copy current';
      b.querySelector('small').textContent=(state.names[n-1]?'Profile '+n+' · ':'')+label;
      b.disabled=locked || composing || !!status.failure || status.invalid;
      b.setAttribute('aria-pressed',String(n===selected));
    });
  }
  function edited() {
    if (state && !locked) onEdit();
  }
  nameInput.addEventListener('compositionstart',()=>{composing=true;edited();});
  nameInput.addEventListener('compositionend',()=>{composing=false;edited();});
  root.oninput=e=>{
    if (e.target===nameInput) {
      if (e.isComposing) composing=true;
      return edited();
    }
    const row=e.target.closest('[data-response]');
    if (!row) return;
    const bound=row.querySelector('[data-bound]');
    const amount=row.querySelector('[data-param="5"]');
    if (e.target===bound) amount.value=[0,0,50,100][+bound.value];
    if (e.target.hasAttribute('data-range')) {
      row.querySelector('[data-param="'+e.target.dataset.range+'"]').value=e.target.value;
    }
    edited();
  };
  root.onclick=e=>{
    const b=e.target.closest('button');
    if (!state || !b || locked || b.disabled || b.hasAttribute('data-dot')) return;
    if (b===retry) return onRetry();
    if (b===calibrate) return openFactoryCalibration?.();
    if (b.dataset.slot) {
      const n=Number(b.dataset.slot);
      if (b.getAttribute('aria-pressed')!=='true') {
        if (!guardWrite()) return;
        onSlot(saved(state.mask,n)?3:2,n);
      }
      return;
    }
    if (b===remove) {
      const slot=state.boot;
      const boot=nextBoot(slot,state.mask & ~(1<<(slot-1)));
      const after=boot ? slotLabel(boot) : 'default settings';
      if (!confirmDestructive('Delete Profile '+slot+' from the controller? ('+slotLabel(slot)+') This cannot be undone. Next boot will use '+after+'.'))
        return;
      onSlot(7,slot);
      return;
    }
    if (b.hasAttribute('data-stick-choice')) {
      side=Number(b.dataset.stickChoice);
      root.dataset.activeStick=String(side);
      rows.forEach((row,i)=>{
        row.hidden=side!==i;
        switches[i].setAttribute('aria-pressed',String(side===i));
      });
      return;
    }
    if (b.hasAttribute('data-bound-card')) {
      const row=b.closest('[data-response]');
      if (!row) return;
      const bound=row.querySelector('[data-bound]');
      const amount=row.querySelector('[data-param="5"]');
      bound.value=b.dataset.boundCard;
      amount.value=[0,0,50,100][+bound.value];
      edited();
      return;
    }
    if (b.hasAttribute('data-turbo-key')) turbo^=1<<b.dataset.turboKey;
    if (b.hasAttribute('data-turbo-speed')) turbo=(turbo&0xcff) | (+b.dataset.turboSpeed<<8);
    if (b.hasAttribute('data-clear-turbo')) turbo&=0x300;
    if (b.hasAttribute('data-turbo-undo')) turbo=previous.turbo;
    if (b.hasAttribute('data-reset')) fill(rows[side],defaults);
    if (b.hasAttribute('data-undo')) edit(previous.values);
    edited();
  };
  function sync(next,disabled,status) {
    root.hidden=!next;
    if (!next) {
      state=null;
      composing=false;
      return;
    }
    if (!state) side=0;
    const changedMode=tenReady!==!!status.tenReady;
    tenReady=!!status.tenReady;
    if (!state || changedMode || status.replace) {
      edit(next.values);
      turbo=next.turbo;
      nameInput.placeholder='Profile '+status.slot;
      nameInput.value=next.names[status.slot-1] || '';
      composing=false;
    }
    state=next;
    previous=status.previous || state;
    locked=disabled;
    render(status);
  }
  return {sync,changes};
}
