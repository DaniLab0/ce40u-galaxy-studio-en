import {numberedReport,crc16,legendFirmwareVersion,legendBridgeFamily,isZdds4Tag,zdds4DisplayVersion} from './u2-codec.js?v=48';
import {transfer,LEGEND_LAYOUT} from './u2-lab07.js?v=48';
import {decodeTrace06} from './lab-trace.js';
import {KEYBOARD_OUTPUTS} from './protocol.js?v=48';
import {assertWritable} from './safety.js';

export function decodeExtension(report){
  const d=numberedReport(report,11);
  const bytes=new Uint8Array(d.buffer,d.byteOffset,64);
  const tag=String.fromCharCode(...bytes.slice(29,32));
  const family=legendBridgeFamily(tag);
  const fullBridge=['LC5','LC6','LC7'].includes(family);
  const macroBridge=fullBridge||tag==='LC4'||tag==='LMA';
  const firmware=legendFirmwareVersion(d);
  const nativeKeys=family==='LC7' || ['0.29','0.29.2','0.29.3'].includes(firmware);
  const version=nativeKeys?LEGEND_LAYOUT:tag;
  const galaxyVersion=nativeKeys?firmware:null;
  const isZdds4=isZdds4Tag(tag);
  const l30Like=tag==='L30'||isZdds4;
  if(version!==LEGEND_LAYOUT)
    throw Error('Please flash Ultimate Legend Galaxy Firmware 0.29+ and reconnect.');
  if(crc16(bytes.subarray(0,62))!==d.getUint16(62,true))throw Error('Button report checksum failed. Please reconnect.');
  const keys=unpackKeys(bytes,36);
  const keyboard=!!(bytes[61]&32);
  if(keys.some(k=>!choices[k]&&!(keyboard&&keyboardLabels[k]))||(bytes[60]&48)||((bytes[61]&16)&&(bytes[61]&96)!==96))throw Error('Invalid button mapping data.');
  const arc128=!!(bytes[60]&128), directMarkers=!!(bytes[60]&64), triggers=Array.from(bytes.slice(24,28));
  if(nativeKeys&&!arc128)throw Error('Unexpected 0.29 firmware capabilities.');
  if(arc128 && ((bytes[61]&112)!==112 || !validTriggers(triggers,l30Like&&bytes[28]===84)))throw Error('Invalid trigger settings or firmware identifier.');
  return {version,galaxyVersion,tag,keys,...(isZdds4?{isZdds4:true,zdds4Version:zdds4DisplayVersion(tag)}:{}),
    ...(l30Like && bytes[28]===87 ? {presets032:true}:{}),...(l30Like && bytes[28]===88 ? {sample033:true}:{}),
    ...(l30Like && bytes[28]===89 ? {sample033:true,sample034:true}:{}),
    ...(l30Like && bytes[28]===90 ? {sample033:true,precision:true}:{}),
    ...(l30Like && [80,84].includes(bytes[28]) ? {sample033:true,precision:true,defaultPrecision:true,...(bytes[28]===84?{triggerT1:true}:{})}:{}),
    ...(nativeKeys?{nativeKeys:true}:{}),
    ...(macroBridge?{macroBridge:true,fullBridge}:{}),
    ...(tag==='LMA'&&bytes[61]&8?{persistent:true}:{}),
    ...(arc128?{arc128,triggers}:{}),...(bytes[61]&16?{cal72:true}:{}),token:d.getUint32(32,true),...(bytes[61]&64?{lights:true}:{}),...(keyboard?{keyboard:true}:{}),...(directMarkers?{directMarkers:true}:{} )};
}
export async function readExtension(raw){
  return decodeExtension(await transfer(()=>raw.receiveFeatureReport(11)));
}
export function sourceFrame(report, includeKeyboard=false){
  const d=numberedReport(report,11);
  const {version,tag}=decodeExtension(d);
  // On the mapping page only, keep a verified A34 key transition if F11
  // sampled it before the next game packet replaced it.
  if(includeKeyboard && d.getUint8(4)===11 && d.getUint16(5,true)===0xb455 &&
     d.getUint8(7)===1 && d.getUint8(9)===0){
    const keyUsages=new Set();
    for(let i=0;i<8;i++)if(d.getUint8(8)&(1<<i))keyUsages.add(224+i);
    for(let i=10;i<16;i++){
      const code=d.getUint8(i);
      if(!code)continue;
      if(!(code>=4&&code<=107 || code>=224&&code<=231))return null;
      keyUsages.add(code);
    }
    return {version,tag,stamp:d.getUint32(0,true)>>>8,keyUsages:[...keyUsages]};
  }
  if(d.getUint8(4)!==24||d.getUint16(5,true)!==0xaa55)return null;
  const raw=d.getUint32(9,true),upper=d.getUint8(60)&15,seen=d.getUint8(61);
  return {version,tag,stamp:d.getUint32(0,true)>>>8,raw,upper,seen:seen&15,keyboard:!!(seen&128),
    buttons:(raw&0x1bffff)|(upper<<21),
    back:[d.getUint8(21),d.getUint8(22)]};
}
export function calibrationReady(device,tune){
  return tune.status===7 || !!(device?.legend && device.snapshot.extension &&
    tune.status===3 && tune.mode===10 && tune.labVersion===16);
}

export const choices=['Raw Output','↑','↓','←','→','Start','Back','L3','R3','LB','RB','Xbox Home','','A','B','X','Y','LT','RT','Disabled'];
export const keyId=usage=>usage>=224?usage+24:usage+140;
export const keyboardLabels=Object.freeze(Object.fromEntries(
  Object.entries({...KEYBOARD_OUTPUTS,71:'Scroll Lock'}).map(([id,s])=>[keyId(+id),s.replace('Numpad ','Num ')])));
// Firmware visits sources in UART bit order. UI puts HOME before MODE
// and the small button on the left before the one on the right.
// First ten UI slots unchanged, then LM/RM/LK/RK, X/A/B/Y, Back/Start, left/down/right/up.
const wire=[14,15,16,17,0,1,2,3,18,19,4,5,20,21,22,23,7,9,6,8,10,11,12,13];
function unpackKeys(bytes,offset){
  const keys=[];
  wire.forEach((k,i)=>keys[k]=bytes[offset+i]);
  return keys;
}
const sleep=ms=>new Promise(done=>setTimeout(done,ms));
export function keyRequest(keys,token,previous,keyboard=false){
  if(!Array.isArray(keys)||keys.length!==wire.length||!Array.from(keys).every(k=>Number.isInteger(k)&&(choices[k]||keyboard&&keyboardLabels[k]))||
     !Number.isInteger(token)||!token||token===previous||(token>>>0)!==token||(previous>>>0)!==previous)
    throw Error('Invalid mapping parameters.');
  const b=new Uint8Array(64),d=new DataView(b.buffer);
  b.set([11,76,77,55]);
  d.setUint32(4,previous,true);
  b.set(wire.map(k=>keys[k]),12);
  d.setUint32(8,token,true);
  d.setUint16(62,crc16(b.subarray(0,62)),true);
  return b;
}
export function checkedKeyPacket(packet,version,keyboard=false){
  if(packet.length!==64||version!==LEGEND_LAYOUT)throw Error('Button version mismatch.');
  const d=new DataView(packet.buffer,packet.byteOffset,64);
  const valid=keyRequest(unpackKeys(packet,12),d.getUint32(8,true),d.getUint32(4,true),keyboard);
  if(!valid.every((v,i)=>v===packet[i]))throw Error('Button command does not match controller version.');
  return valid;
}
export async function writeKeys(dev,keys,expected){
  const old=await readExtension(dev);
  if(old.version!==expected.version||old.keyboard!==expected.keyboard||keys.length!==old.keys.length||
     old.token!==expected.token||String(old.keys)!==String(expected.keys))
    throw Error('Controller mapping has changed. Please read again.');
  let token;
  do {token=crypto.getRandomValues(new Uint32Array(1))[0]} while(!token||token===old.token);
  const packet=keyRequest(keys,token,old.token,old.keyboard);
  assertWritable();
  await transfer(()=>dev.sendFeatureReport(11,packet.slice(1)));
  let ok=0;
  for(let i=0;i<20;i++){
    await sleep(25);
    const r=await readExtension(dev);
    if(r.version!==old.version||r.keyboard!==old.keyboard) break;
    if(r.token===old.token && !ok)continue;
    if(r.token!==token||String(r.keys)!==String(keys))break;
    if(++ok===2)return r;
  }
  throw Error('Did not receive a consistent mapping readback. Please read again or power-cycle to recover.');
}
export async function sampleSource(dev){
  const samples=[];
  for(let i=0;i<12&&samples.length<5;i++){
    if(i)await sleep(26);
    const d=numberedReport(await transfer(()=>dev.receiveFeatureReport(11)),11);
    const source=sourceFrame(d);
    if(!source)continue;
    const {stamp}=source;
    const t=decodeTrace06(await transfer(()=>dev.receiveFeatureReport(5)));
    if(t.mode!==10||t.fault||(t.status&3)!==3)throw Error('Input error. Please reconnect.');
    if(samples.some(s=>s.stamp===stamp||s.cycle===t.snapshotCycles))continue;
    samples.push({...source,cycle:t.snapshotCycles,output:t.buttons,adc:[t.raw[2],t.raw[5]],frame:Array.from(new Uint8Array(d.buffer,d.byteOffset+5,24))});
  }
  if(samples.length<5)throw Error('Did not receive continuously updating button data. Please check the connection.');
  return samples;
}
export function identify(samples,rest,step){
  if(samples.length!==5||!Number.isInteger(step)||step<0||step>10)return false;
  const back=samples[0].back;
  if(!samples.every(s=>String(s.back)===String(back)))return false;
  // LM01: a paddle sets both the UART button bit and its digital trigger.
  // The physical triggers move only the ADC. Do not infer either from XInput.
  const source=back[0]===255&&back[1]===0?2:back[1]===255&&back[0]===0?3:false;
  if(step>=7){
    const word=samples[0].buttons;
    if(!word||(word&(word-1))||!samples.every(s=>s.buttons===word))return false;
    if(back.some(Boolean)&&!(source===2&&word===64||source===3&&word===128))return false;
    if(!samples.every(s=>s.adc.every((v,i)=>Math.abs(v-rest.adc[i])<75)))return false;
    return {word,back:back.slice()};
  }
  const lower=step===5||step===6;
  if(lower&&!source)return false;
  const expected=lower?(source===2?0x40:0x80):[0,0,0,16,32][step];
  if(!samples.every(s=>s.buttons===expected))return false;
  if(!lower && back.some(Boolean))return false;
  if(step===0)return samples.every(s=>s.adc.every((v,i)=>Math.abs(v-rest.adc[i])<40));
  if(!samples.every(s=>s.adc.every((v,i)=>step===i+1?Math.abs(v-rest.adc[i])>150:Math.abs(v-rest.adc[i])<75)))return false;
  if(!lower)return true;
  return source;
}

export function validTriggers(t,t1=false){
  if(t1)return Array.isArray(t)&&t.length===4&&Array.from(t).every(x=>Number.isInteger(x)&&x>=0&&x<=255)
    && [0,2].every(i=>(t[i]&127)+t[i+1]<=100);
  return Array.isArray(t)&&t.length===4&&Array.from(t).every(x=>Number.isInteger(x)&&x>=0&&x<=99)&&t[0]+t[1]<100&&t[2]+t[3]<100;
}
export function triggerRequest(prev,next,t1=false,action=0){
  if(action && (!t1 || ![1,2].includes(action) || String(prev)!==String(next)))throw Error('Unsupported calibration command.');
  if(!validTriggers(prev,t1)||!validTriggers(next,t1))throw Error('Start and end deadzones on each side must sum to less than 100%.');
  const bytes=new Uint8Array(64);
  bytes.set([11,76,84,49,...prev,...next,action]);
  new DataView(bytes.buffer).setUint16(62,crc16(bytes.subarray(0,62)),true);
  return bytes;
}
export async function applyTriggers(device,prev,next){
  assertWritable();
  const old=await readExtension(device);
  if(!old.arc128 || String(old.triggers)!==String(prev))throw Error('Trigger settings have changed. Please read again.');
  const packet=triggerRequest(prev,next,!!old.triggerT1);
  await transfer(()=>device.sendFeatureReport(11,packet.slice(1)));
  let ok=0;
  for(let i=0;i<16;i++){
    await sleep(28);
    const r=await readExtension(device);
    if(!r.arc128 || r.token!==old.token || String(r.keys)!==String(old.keys))break;
    if(!ok && String(r.triggers)===String(prev) && String(next)!==String(prev))continue;
    if(String(r.triggers)!==String(next))break;
    if(++ok===2)return r;
  }
  throw Error('Trigger readback did not match. Please read again and verify.');
}
