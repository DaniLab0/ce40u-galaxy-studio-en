import { numberedReport, LAB10_HZ } from './u2-codec.js?v=48';

export function decodeTrace06(view) {
  const d=numberedReport(view,5);
  const bytes=new Uint8Array(d.buffer,d.byteOffset,64).slice();
  if (d.getUint32(0)!==0x05455035) throw new Error('No stick data received. Please reconnect.');
  bytes[0]=0x43;
  return {...decodeTrace(new DataView(bytes.buffer)),firmware:'0.6'};
}

// Captured by firmware/tools/replay_lab.py from the ARM 0.4 and 0.5 lab images.
export const armTraces = [
  '434550340a0300000300000003000000d0241000d02410000008ff0fea0000000008a6020000ff7f018000000000ff7f018000002ac900400000000004000100',
  '434550340b0500050800000005000000b81ba40038d7a4000008ff0fea0000000008a602fcffff7f0180fcff8000800080008000000008000000000008000100'
];
export const armTraces05 = [
  '434550350abb0000030000000300000002000000d02410000008ff0fea0000000008a6020000ff7f018000000000ff7f018000002ac900400000020004000100',
  '434550350b85000504000000050000000300000038d7a4000008ff0fea0000000008a602fcffff7f0180fcff80008000800080000000080000000a0008000100'
];

export function decodeTrace(view) {
  if (view.byteLength === 65 && view.getUint8(0) === 0)
    view = new DataView(view.buffer, view.byteOffset + 1, 64);
  if (view.byteLength !== 64 || ![0x43455034,0x43455035].includes(view.getUint32(0)) || ![10,11].includes(view.getUint8(4)))
    throw new Error('No valid 0.4 or 0.5 diagnostic data received.');
  const u8 = i => view.getUint8(i), u16 = i => view.getUint16(i, true), u32 = i => view.getUint32(i, true);
  const version = u8(3) - 48, state = u8(5);
  const values = (offset, n, signed = false) => Array.from({length:n}, (_,i) =>
    signed ? view.getInt16(offset+2*i, true) : u16(offset+2*i));
  const axes = values(44,4,u8(4)===10);
  const result = {
    version, mode:u8(4), status:state & 7, flags:u8(6), fault:u8(7), report:u32(8), generation:u32(12),
    raw:values(24,6), local:values(36,4,true), lt:u8(52), rt:u8(53), buttons:u16(54),
    uartErrors:u16(60), unhandled:u16(62)
  };
  if (result.raw.some(x=>x>4095) || (result.mode===11 && axes.some(x=>x>255)) || (version===4 && state>7))
    throw new Error('Diagnostic field out of range. Reading stopped.');
  if (version===4)
    return {...result, adcCycles:u32(16), submitCycles:u32(20), usb:axes, drops:u32(56)};
  return {...result, completed:u32(16), snapshotCycles:u32(20), candidate:axes,
    drops:u16(56), inputs:u16(58), msft:!!(state&8), xusb:!!(state&16), vendor:!!(state&32),
    out:!!(state&64), busy:!!(state&128)};
}

export function traceCSV(rows) {
  const live = rows[0]?.t.version===5;
  const timed = ['0.10','0.11','0.12','0.13','0.14','0.15','0.16'].includes(rows[0]?.t.firmware);
  const header = 'source,host_ms,mode,status,source_flags,fault,'+
    (live ? 'ep81_submitted,generation,ep81_completed,snapshot_cycles,' : 'report_seq,generation,adc_cycles,submit_cycles,')+
    'adc4,adc5,adc6,adc7,adc8,adc9,q15_0,q15_1,q15_2,q15_3,'+
    (live ? 'candidate_0,candidate_1,candidate_2,candidate_3,candidate_lt,candidate_rt,candidate_button_word,'
          : 'usb_0,usb_1,usb_2,usb_3,lt,rt,button_word,')+
    'dropped_min,uart_errors,unhandled'+
    (live ? ',u1_inputs_mod65536,msft100_seen,xusb10_seen,xusb_query_seen,ep02_out_seen,ep81_busy' : '')+(timed?',clock_hz':'');
  return [header,...rows.map(({source,ms,t}) => {
    if ((t.version===5)!==live) throw new Error('Different diagnostic versions must be exported separately.');
    return [source,ms,t.mode,t.status,t.flags,t.fault,t.report,t.generation,
      ...(live ? [t.completed,t.snapshotCycles] : [t.adcCycles,t.submitCycles]),
      ...t.raw,...t.local,...(live ? t.candidate : t.usb),t.lt,t.rt,t.buttons,t.drops,t.uartErrors,t.unhandled,
      ...(live ? [t.inputs,+t.msft,+t.xusb,+t.vendor,+t.out,+t.busy] : []),...(timed?[LAB10_HZ]:[])].join(',');
  })].join('\r\n')+'\r\n';
}
