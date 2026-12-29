const sides=[['motorLeft','Left Motor'],['motorRight','Right Motor']];

function channel([key,title],index) {
  const wave=(index ? [3,7,15,9,4,12,19,10,4,13,7,3] : [3,6,12,17,12,6,4,10,15,11,6,3])
    .map((h,i)=>'<path d="M'+(i*4+2)+' '+(20-h)+'v'+(h*2)+'"/>').join('');
  return `<div class="motor-channel">
    <div class="motor-caption"><label for="${key}">${title}</label>
      <svg width="48" height="40" viewBox="0 0 48 40" aria-hidden="true">${wave}</svg>
    </div>
    <div class="motor-level"><output for="${key}">—</output><span>%</span></div>
    <input type="range" min="0" max="100" step="1" id="${key}" disabled>
    <div class="motor-ends"><span>Off</span><span>100%</span></div>
  </div>`;
}

export function mountMotors(root,edit,pulse) {
  if (!root) return {sync(){},update(){}};
  root.innerHTML=`<div class="motor-card">
    <header><h2>Rumble Strength</h2><div role="status" id="motorSync"></div></header>
    <p id="motorNotice">Reading controller settings…</p>
    <div id="motorControls" hidden>
      <div class="motor-pair">${sides.map(channel).join('')}</div>
      <div class="motor-actions">
        <button type="button" class="button button-outline" id="motorMute">Mute Both</button>
        <button type="button" class="button button-outline" id="motorFull">Restore Default</button>
      </div>
      <section id="motorR2" hidden>
        <div class="motor-test">
          <div><h3>Motor Self-Test</h3><p>Close games first. Tests one side at a time (~0.25 s pulse).</p></div>
          <div class="motor-actions">
            <button type="button" class="button button-outline" id="testLeft">Test Left</button>
            <button type="button" class="button button-outline" id="testRight">Test Right</button>
          </div>
        </div>
        <p id="pulseResult" role="status"></p>
        <p id="motorMuted" hidden>One or both motors are muted in factory U1 settings, so that test button is disabled. Check your controller’s stock rumble settings first.</p>
        <div class="motor-section"><h3>Rumble Diagnostics</h3><span>This power cycle</span></div>
        <dl class="motor-metrics">
          <div><dt>Game Command · L / R</dt><dd id="motorGame"></dd></div>
          <div><dt>Latest Output · L / R</dt><dd id="motorPwm"></dd></div>
          <div><dt>Motor Timer</dt><dd id="motorTimer"></dd></div>
          <div><dt>Driver Pin Readback</dt><dd id="motorPins"></dd></div>
          <div><dt>PA3 Level</dt><dd id="motorPower"></dd></div>
          <div><dt>U1 Motor Cap</dt><dd id="motorCap"></dd></div>
        </dl>
        <p>Commands and output use 0–255 scale and hold the last non-zero reading. Self-test pulses are not counted as game commands. Pin readback confirms control signals only; check the controller physically for real vibration.</p>
      </section>
    </div>
  </div>`;
  const get=id=>root.querySelector('#'+id);
  const controls=get('motorControls'),notice=get('motorNotice'),sync=get('motorSync');
  const channels=sides.map(([key])=>{
    const range=get(key),out=root.querySelector('output[for="'+key+'"]');
    range.oninput=()=>edit({[key]:range.valueAsNumber},160);
    return {range,out,key};
  });
  get('motorMute').onclick=()=>edit({motorLeft:0,motorRight:0},0);
  get('motorFull').onclick=()=>edit({motorLeft:100,motorRight:100},0);
  const tests=[get('testLeft'),get('testRight')];
  const result=get('pulseResult');
  let owner=null,busy=false,edge=null,changed=0,observed=false,disabled=true;
  function buttons() {
    tests.forEach((button,i)=>button.disabled=busy || disabled || channels[i].range.valueAsNumber===0 ||
      !!owner?.feelPending || !!owner?.write || !!owner?.profileSaving || !!owner?.profileSaveQueued ||
      !!owner?.job || !owner?.device.live || !!button.mutedByU1);
  }
  function update(d,s) {
    if (owner!==s) {
      owner=s; edge=null; changed=0; observed=false; result.textContent=''; busy=false;
    }
    if (!d) return;
    const f=d.flags,now=performance.now();
    if (edge!==(f&16)) {
      observed=edge!==null;
      changed=now;
      edge=f&16;
    }
    const value=(id,txt)=>{if(get(id).textContent!==txt)get(id).textContent=txt;};
    value('motorGame',f&2?d.game.join(' / '):f&1?'No non-zero command':'No data yet');
    value('motorPwm',d.pwm.some(Boolean)?d.pwm.join(' / '):'No output yet');
    value('motorTimer',now-changed>2000?'No updates seen':observed && (f&32)?'Running':'Checking…');
    value('motorPins',((f&128)?'L high':'L idle')+' · '+((f&4)?'R high':'R idle'));
    value('motorPower',f&8?'High':'Low');
    value('motorCap',!d.limits?'Not received':d.leftMuted&&d.rightMuted?'Both muted':
      d.leftMuted?'Left muted':d.rightMuted?'Right muted':'Caps received');
    get('motorMuted').hidden=!d.leftMuted && !d.rightMuted;
    tests[0].mutedByU1=d.leftMuted;
    tests[1].mutedByU1=d.rightMuted;
    buttons();
  }
  tests.forEach((button,i)=>button.onclick=async()=>{
    if (button.disabled || busy || !owner) return;
    const current=owner;
    busy=true;
    buttons();
    result.classList.remove('motor-error');
    result.textContent='Sending pulse command…';
    try {
      await pulse(i+1);
      if (owner===current) result.textContent='Controller confirmed '+sides[i][1]+' pulse.';
    } catch(e) {
      if (owner===current) {
        result.classList.add('motor-error');
        result.textContent=e.message || 'Pulse test failed. Please reconnect.';
      }
    } finally {
      setTimeout(()=>{if (owner===current) {busy=false; buttons();}},650);
    }
  });
  return {
    update,
    sync(active,draft,s,blocked) {
      const ready=!!active?.supportsMotors;
      controls.hidden=!ready;
      get('motorR2').hidden=!active?.motorStatus;
      notice.hidden=!!active?.motorStatus && active.mode===10;
      notice.textContent=!active?'Reading controller settings…':!ready?
        'This firmware does not support rumble tuning. Requires Ultimate Legend 0.4 (Rumble R2).':
        !active.motorStatus?'First-gen rumble firmware connected. Update to Rumble R2 for self-test and diagnostics.':
        'Settings can still be saved in this mode. Live game rumble requires Xbox (XInput) mode.';
      sync.hidden=!ready;
      if(!ready) {update(null,null); return;}
      const slot=s?.activeSlot || s?.profiles?.boot || 1;
      const failed=s?.profileSaveFailed;
      const paused=blocked || !s?.device?.live;
      const dirty=channels.some(({key})=>(draft[key] ?? active.config[key])!==active.config[key]);
      sync.classList.toggle('motor-error',!!failed);
      sync.textContent=s?.feelPending || s?.write?'Applying…':
        s?.profileSaving || s?.profileSaveQueued?'Saving to Profile '+slot+'…':
        s?.protectedSlot===slot?'Auto-save paused — verify boot profile first':
        failed?'Save unconfirmed — reload profile':
        dirty?'Pending — click Apply Settings in Stick Feel':
        s?.unsavedProfile?'Applied (not yet saved)':
        'Profile '+slot+' · Synced';
      for (const {range,out,key} of channels) {
        const value=draft[key] ?? active.config[key];
        range.value=String(value);
        range.style.setProperty('--level',value+'%');
        range.setAttribute('aria-valuetext',value===0?'Off':value+'%');
        range.disabled=paused;
        out.value=String(value);
      }
      disabled=paused || active.mode!==10 || !active.motorStatus;
      update(active.motorStatus,s);
      get('motorMute').disabled=paused || channels.every(({key})=>draft[key]===0);
      get('motorFull').disabled=paused || channels.every(({key})=>draft[key]===100);
    }
  };
}
