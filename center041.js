// 0.41 F7 keeps 46 bytes per slot.
// Manual is absolute in factory coordinates. A pair [0,0] is distinct from null.
export const ADV_LIMIT=4915;
const WIDTH=2*ADV_LIMIT+1, AREA=WIDTH*WIDTH;
const MIN=13108, BASE=32768-MIN;
const sides=[0,1], zero=[0,0];
const pair=(a,i)=>a.slice(i*2,i*2+2);
const coords=(a,max)=>Array.isArray(a)&&a.length===2&&[...a].every(v=>Number.isInteger(v)&&Math.abs(v)<=max);
const check=ok=>{if(!ok)throw Error('Invalid layered center data. Please reconnect the controller.')};

export function advancedPair(shape,i){
  const l=shape.layers;
  return (l?.enabled && l.advanced[i]?.xy)||zero;
}
export function sourceName(shape,i){
  const l=shape.layers;
  if(l.manual[i])return 'Custom Center';
  return l.enabled && l.advanced[i] ? (l.advanced[i].kind==='release'?'4-Way Recenter':'Resting Center') : 'Factory';
}
export function withLayers(shape,changes={}){
  const layers={...shape.layers,...changes};
  delete layers.legacy;
  const active=layers.manual.some(Boolean)||(layers.enabled&&layers.advanced.some(Boolean));
  const next={...shape,center50:true,layers,flags:(shape.flags&12)|Number(active),soft:[0,0]};
  next.center=sides.flatMap(i=>layers.manual[i]||advancedPair(next,i));
  return next;
}
export function validLayers(shape){
  const l=shape.layers;
  if(!l)return l===undefined;
  if(!shape.center50||typeof l.enabled!=='boolean'||!Array.isArray(l.manual)||l.manual.length!==2||
     !Array.isArray(l.advanced)||l.advanced.length!==2)return false;
  for(const i of sides){
    const m=l.manual[i],a=l.advanced[i];
    if(m!==null&&!coords(m,16384))return false;
    if(a!==null&&(!a||!['center','release'].includes(a.kind)||!coords(a.xy,ADV_LIMIT)))return false;
    const p=m||advancedPair(shape,i);
    if(!p.every((v,k)=>v===shape.center[i*2+k]))return false;
  }
  return true;
}
export function sameLayers(a,b){
  const x=a.layers,y=b.layers;
  if(!x||!y)return x===y;
  return x.enabled===y.enabled && sides.every(i=>
    String(x.manual[i])===String(y.manual[i])&&x.advanced[i]?.kind===y.advanced[i]?.kind&&
    String(x.advanced[i]?.xy)===String(y.advanced[i]?.xy));
}
export function unpack041(raw){
  const f=raw.flags;
  if(!(f&128)){
    // 0.4 had no provenance bit. Preserve every enabled, nonzero legacy correction.
    check(f<=15);
    const manual=sides.map(i=>(f&1)&&pair(raw.center,i).some(Boolean)?pair(raw.center,i):null);
    return {...raw,center50:true,flags:(f&~1)|Number(manual.some(Boolean)),center:f&1?raw.center:[0,0,0,0],layers:{manual,advanced:[null,null],enabled:true,legacy:raw}};
  }
  check(!(f&2));
  const manual=[],advanced=[],rim=[[],[]];
  for(const i of sides){
    const m=pair(raw.center,i);
    manual.push(f&(16<<i)?m:null);
    check(manual[i]||!m.some(Boolean));
    let code=raw.soft[i];
    for(let k=0;k<4;k++){
      const [lo,hi]=pair(raw.rim[i],k),word=lo+hi*65536;
      code+=(word>>>29)<<(16+3*k);
      const n=word&0x1fffffff;
      rim[i].push(MIN+n%BASE,MIN+Math.floor(n/BASE));
    }
    check(code<=AREA*2);
    const v=(code-1)%AREA;
    advanced.push(code?{kind:code>AREA?'release':'center',xy:[v%WIDTH-ADV_LIMIT,Math.floor(v/WIDTH)-ADV_LIMIT]}:null);
  }
  const shape=withLayers({...raw,rim},{manual,advanced,enabled:!(f&64)});
  check((f&1)===(shape.flags&1)&&(shape.flags&5));
  return shape;
}
export function pack041(s){
  if(s.layers?.legacy){
    const original=unpack041(s.layers.legacy);
    if(sameLayers(original,s)&&original.flags===s.flags&&String(original.center)===String(s.center)&&
       String(original.soft)===String(s.soft)&&String(original.rim)===String(s.rim))return s.layers.legacy;
  }
  check(validLayers(s)&&s.layers&&(s.flags&5)&&!(s.flags&2)&&!s.soft.some(Boolean));
  const {enabled,manual,advanced}=s.layers;
  // Clearing both layers restores the legacy layout, including for rollback.
  if(enabled&&!manual.some(Boolean)&&!advanced.some(Boolean)&&!(s.flags&1)){
    return {flags:s.flags,center:s.center,soft:s.soft,rim:s.rim};
  }
  const flags=128|(enabled?0:64)|(manual[0]?16:0)|(manual[1]?32:0)|s.flags;
  const rim=[[],[]],soft=[];
  for(const i of sides){
    const adv=advanced[i];
    const code=adv?1+adv.xy[0]+ADV_LIMIT+(adv.xy[1]+ADV_LIMIT)*WIDTH+(adv.kind==='release'?AREA:0):0;
    soft.push(code&65535);
    for(let k=0;k<4;k++){
      const [a,d]=pair(s.rim[i],k);
      check(a>=MIN&&a<32768&&d>=MIN&&d<=39320);
      const word=a-MIN+(d-MIN)*BASE+((code>>>(16+3*k)&7)*2**29);
      rim[i].push(word&65535,word>>>16);
    }
  }
  const wire={flags,center:manual.flatMap(m=>m||zero),soft,rim};
  check(unpack041(wire).flags===s.flags);
  return wire;
}
