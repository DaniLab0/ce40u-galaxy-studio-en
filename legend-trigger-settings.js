import {readExtension} from './legend-extension.js?v=47';
import {changeProfile,readProfiles} from './legend-profiles.js?v=47';
import {readShape} from './legend-shape.js?v=47';
import {assertWritable} from './safety.js';

export const DEFAULT_TRIGGER_DEADZONE=7;
export const DEFAULT_TRIGGER_ZONES=Object.freeze(Array(4).fill(DEFAULT_TRIGGER_DEADZONE));
export const sameTriggers=(a,b)=>!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);

export async function saveLegendTriggerProfile(device,expected,signal=AbortSignal.timeout(6500)) {
  assertWritable();
  signal.throwIfAborted();
  const current=await readExtension(device);
  if(!current.arc128 || !sameTriggers(current.triggers,expected))
    throw Error('Trigger settings changed on the controller. Please reload.');

  // F10 saves the running settings in the selected boot slot. A controller
  // with no saved profile uses the first slot. Never replace a different slot.
  const bank=await readProfiles(device,signal);
  const shape=await readShape(device,signal);
  const slot=bank.boot||1;
  const result=await changeProfile(device,bank,shape.revision,2,slot,undefined,signal);
  const confirmed=await readExtension(device);
  if(!confirmed.arc128 || current.tag!==confirmed.tag || !sameTriggers(confirmed.triggers,expected))
    throw Error('Trigger readback after saving did not match. Please reload.');
  return {slot:result.state.boot,triggers:confirmed.triggers};
}
