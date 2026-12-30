// Studio codes describe what the browser observed. Only FW-* comes from a
// matching F10 reply. A timeout or a failed comparison cannot identify a USB
// disconnect, a bad flash page, or whether a write has persisted.
const phases = {
  'TR-100':'checking trigger calibration state',
  'TR-110':'applying trigger deadzone',
  'TR-200':'reading saved trigger data',
  'PF-000':'profile update not yet confirmed',
  'PF-100':'checking current profile',
  'PF-110':'sending save command',
  'PF-120':'reading profile confirmation',
  'PF-130':'reading stick feel settings',
  'PF-140':'reading stick calibration',
  'PF-150':'verifying saved result'
};
const writeHint='Note your settings, replug USB, and reconnect to verify the profile. Include your firmware version if reporting an issue.';

export function diagnostic(code, detail) {
  return Object.assign(new Error('['+code+'] '+detail), {diagnosticCode:code,detail});
}

// Called only after validating both the report and the request token.
export function firmwareFailure(result, reason) {
  const failure=diagnostic('FW-'+String(result).padStart(2,'0'),'Firmware returned error code '+result+'. '+reason);
  if (result===5) failure.message+=writeHint;
  return Object.assign(failure,{result});
}

export function saveFailure(error, phase) {
  if (error?.diagnosticCode) return error;
  const detail=error?.name==='AbortError'?'Operation timed out or was canceled.':error?.message||'No valid response received.';
  const failure=diagnostic(phase,'Error while '+phases[phase]+'. '+detail);
  return Object.assign(failure,{cause:error,rejected:error?.rejected,beforeSave:error?.beforeSave});
}

export function saveNotice(error, progress, firmware) {
  const {action,slot,phase,pass}=progress;
  const failure=saveFailure(error,phase);
  const code=failure.diagnosticCode;
  const disconnected=code==='HID-01';
  const beforeSave=['TR-100','TR-110','PF-100'].includes(phase);
  const title=disconnected?'Controller Disconnected':action+(beforeSave?' Not Saved':code==='FW-05'?' Failed':' Unconfirmed');
  const heading=title+' ['+code+']';
  const context='Ultimate Legend · Web Driver 0.41 · Firmware '+(firmware||'Unknown')+' · Profile '+slot;
  const step=[disconnected&&action,pass&&'Pass '+pass+'/2',
    code!==phase&&!code.startsWith('FW-')&&('During '+phases[phase]),
    beforeSave&&'Save command was not sent'].filter(Boolean).join(' · ');
  const hint=disconnected?'Please reconnect and verify the current profile.':
    code==='FW-05'?writeHint:
    'The connection was closed. Reconnect to verify the saved profile.';
  return {title:heading,message:[context,step,failure.detail,hint].filter(Boolean).join('\n')};
}
