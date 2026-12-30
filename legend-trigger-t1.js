import {decodeTrace06} from './lab-trace.js';
import {numberedReport} from './u2-codec.js?v=43';
import {transfer} from './u2-lab07.js?v=43';
import {decodeExtension,triggerRequest} from './legend-extension.js?v=43';
import {readProfiles} from './legend-profiles.js?v=43';
import {assertWritable} from './safety.js';
import {diagnostic} from './legend-save-diagnostics.js?v=43';

const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const sides=[0,1];
export const CLEAR_T1=[65535,65535,65535,65535];
export function validT1(a) {
  return Array.isArray(a) && a.length===4 && (a.every(x=>x===65535) ||
    a.every(x=>Number.isInteger(x)&&x>=0&&x<=4095) &&
    sides.every(i=>Math.abs(a[i*2]-a[i*2+1])>=240));
}
export async function readT1(device,signal) {
  for(let n=0;n<20;n++) {
    const d=numberedReport(await transfer(()=>device.receiveFeatureReport(11),signal),11);
    const ext=decodeExtension(d);
    if(!ext.triggerT1)throw diagnostic('TR-101','Update Ultimate Legend firmware to Trigger T1 first.');
    if(d.getUint8(4)===24 && d.getUint16(5,true)===0xaa55) {
      const bounds=[13,15,17,19].map(i=>d.getUint16(i,true));
      const learning=d.getUint8(7)===1;
      if(!learning&&bounds.some(Boolean) && (!validT1(bounds)||bounds[0]===65535))
        throw diagnostic('TR-102','Calibration record is incomplete. '+describeT1(bounds)+'.');
      return {bounds,zones:ext.triggers,learning};
    }
    await wait(25);
  }
  throw diagnostic('TR-103','No valid trigger input received yet. Release all buttons and retry.');
}
export const describeT1=limits=>limits.some(Boolean)?
  ['LT','RT'].map((side,i)=>side+' '+limits[2*i]+' → '+limits[2*i+1]).join('  '):'Auto-detect travel';
export async function snapshotT1(device,signal) {
  const state=await readT1(device,signal);
  const {revision}=await readProfiles(device,signal,true);
  if(state.learning)throw diagnostic('TR-104','Previous calibration did not finish. Release both triggers and replug.');
  return {...state,revision};
}
export function checkT1Snapshot(a,b) {
  if(a.revision!==b.revision)
    throw diagnostic('TR-105','Profile revision changed from '+a.revision+' to '+b.revision+'. Please recapture.');
  if(String(a.zones)!==String(b.zones))
    throw diagnostic('TR-106','Trigger deadzone changed during capture. Previous '+a.zones+', current '+b.zones+'.');
  if(String(a.bounds)!==String(b.bounds))
    throw diagnostic('TR-107','Trigger calibration record changed during capture. Previous '+describeT1(a.bounds)+', current '+describeT1(b.bounds)+'.');
}
async function learnCommand(device,zones,enter,signal) {
  assertWritable();
  const request=triggerRequest(zones,zones,true,enter?1:2);
  await transfer(()=>device.sendFeatureReport(11,request.slice(1)),signal);
  for(let i=0;i<15;i++){
    await wait(20);
    const state=await readT1(device,signal);
    if(state.learning===enter)return state;
  }
  throw diagnostic(enter?'TR-011':'TR-012','Controller did not confirm '+(enter?'entering':'exiting')+' calibration state. Please replug.');
}
// Start and finish are user actions. The device owns the four samples,
// direction, endpoints and range extension. No browser-derived calibration.
export async function captureT1(device,signal,phase,update,finish) {
  assertWritable();
  const previous=await snapshotT1(device,signal);
  const trace=async()=>{
    const t=decodeTrace06(await transfer(()=>device.receiveFeatureReport(5),signal));
    if(t.mode!==10||t.fault||(t.status&3)!==3)throw diagnostic('TR-013','Controller input not ready. Check connection.');
    return t;
  };
  let last=(await trace()).generation,stamp=performance.now();
  try{
    let state=await learnCommand(device,previous.zones,true,signal);
    phase('Pull LT and RT all the way down and release fully 2–3 times, then click Finish Calibration.');
    while(true){
      signal.throwIfAborted();
      const t=await trace();
      if(((t.generation-last)>>>0)>0x7fffffff || performance.now()-stamp>1500)
        throw diagnostic('TR-014','Controller input interrupted. Please recapture.');
      if(t.generation!==last){last=t.generation;stamp=performance.now();}
      if(!state.learning||String(state.zones)!==String(previous.zones))throw diagnostic('TR-015','Controller calibration state or deadzone changed. Please recalibrate.');
      const limits=state.bounds;
      const ready=[0,2].map(i=>Math.abs(limits[i]-limits[i+1])>=240&&limits[i+1]!==0);
      update([t.lt,t.rt],ready);
      if(finish?.() && ready.every(Boolean)){
        if(!validT1(limits))throw diagnostic('TR-108','Controller returned invalid trigger travel. Please recalibrate.');
        return {kind:'legend',previous,limits};
      }
      await wait(45);
      state=await readT1(device,signal);
    }
  }finally{
    // Even a cancelled session must release the temporary learning state.
    if(device.opened!==false){
      const now=await readT1(device);
      if(now.learning)await learnCommand(device,now.zones,false);
    }
  }
}
export async function prepareT1(device,previous,limits,signal) {
  if(!validT1(limits))throw diagnostic('TR-108','Invalid trigger calibration parameters.');
  const state=await snapshotT1(device,signal);
  if(previous)checkT1Snapshot(previous,state);
  return {t1Save:true,limits,previous:state};
}

export function verifyT1(check,expected,zones) {
  if(check.learning)throw diagnostic('TR-203','Controller is still in calibration state after saving.');
  if(String(check.bounds)!==String(expected))
    throw diagnostic('TR-201','Trigger travel readback mismatch.\nExpected '+describeT1(expected)+'\nActual '+describeT1(check.bounds));
  if(String(check.zones)!==String(zones))
    throw diagnostic('TR-202','Trigger deadzone readback mismatch. Expected '+zones+', actual '+check.zones+'.');
}
