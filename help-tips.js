// Plain-English help tooltips for dropdowns, options, and stick settings.
// Read-only UI overlay. Does not touch HID packets, values, or event logic.

const STEP_OPTS = {
  '1': 'Off. Every movement gets sent as is.',
  '2': 'Hides 1-count sensor chatter.',
  '4': 'Cleans up light shake. Slow turns still feel smooth.',
  '8': 'Good balance for movement sticks.',
  '16': 'Steadier, though slow aiming can feel slightly stepped.',
  '32': 'Blocks heavy shake. Noticeable notches when moving slowly.',
  '64': 'Very coarse. Small movements get grouped into big jumps.',
  'custom': 'Type any whole number from 1 to 255 (1 turns it off).'
};

const SNAP_OPTS = {
  '0': 'Off. Fastest reversals when flicking side to side.',
  '1': 'Light (~10 ms hold from 50% strength). Catches minor spring bounce.',
  '2': 'Adaptive (~12 ms dynamic). Scales with how hard you let go.',
  '3': 'Strong (~20 ms hold from 0%). Stops big bounces, can slow quick counter-flicks.'
};

const WINDOW_OPTS = {
  '1': 'No averaging. Instant reaction, raw sensor noise.',
  '2': '2 scans. Barely takes the edge off noise (0.25 ms at 8 kHz, 0.03 ms at 64 kHz).',
  '4': '4 scans. Light cleanup (0.50 ms at 8 kHz, 0.06 ms at 64 kHz).',
  '8': '8 scans. Calmer feel (1.0 ms at 8 kHz, 0.125 ms at 64 kHz, 0.063 ms at 128 kHz).',
  '16': '16 scans. Steady (2.0 ms at 8 kHz, 0.25 ms at 64 kHz, 0.125 ms at 128 kHz).',
  '32': '32 scans. Smoothest (4.0 ms at 8 kHz, 0.50 ms at 64 kHz, 0.25 ms at 128 kHz).'
};

const RADIAL_OPTS = {
  '0': 'Off. Push distance is untouched.',
  '1': 'Light (125 µs). Slightly steadies in-and-out wobble along the rim.',
  '2': 'Medium (250 µs). Calms shaky ring pressure. Fast flicks still skip it.',
  '3': 'Strong (500 µs). Steadied most, softer push-and-pull feel.'
};

const TURN_OPTS = {
  '0': 'Off. Stick angle changes right away.',
  '1': 'Light (125 µs). Trims tiny sideways drift on straight pushes.',
  '2': 'Medium (250 µs). Helps hold a straight line. Micro-turns feel a bit softer.',
  '3': 'Strong (500 µs). Holds straight lines hard. Quick direction nudges lag slightly.'
};

const LEGACY_OPTS = {
  'Legacy A: Steady': 'Old heavy setup. Grade A, Window 32, Bypass 64, Radial Strong, Angular Medium.',
  'Legacy B: Precision': 'Old precision setup. Grade B, Window 32, Bypass 48, Radial Medium, Angular Light.',
  'Legacy C: Balanced': 'Old everyday setup. Grade C, Window 16, Bypass 32, Radial Light, Angular Light.',
  'Legacy E: Agile': 'Old fast setup with no polar filtering. Grade E, Window 4, Bypass 16.',
  'Legacy F: True Raw': 'No polar filtering or averaging. Grade F, Window 1, Bypass 8.',
  '0': 'Window 1, Bypass 8, Polar Off. Keeps your current Grade.',
  '1': 'Window 4, Bypass 16, Polar Off. Keeps your current Grade.',
  '2': 'Window 8, Bypass 32, Polar Off. Keeps your current Grade.',
  '3': 'Window 4, Bypass 12, Polar Off. Keeps your current Grade.',
  '4': 'Window 16, Bypass 24, Radial Light, Angular Off. Keeps your current Grade.',
  '5': 'Window 32, Bypass 32, Radial Light, Angular Light. Keeps your current Grade.'
};

const BOUND_OPTS = {
  '0': 'Natural stick shape. No reshaping.',
  '1': 'Even round ring (0.7071 max diagonal). Good for racing and 1.45+ sens Rocket League.',
  '2': 'Blends round corners toward a square using Squareness Blend.',
  '3': 'Pushes diagonals to 100% on both axes at once.'
};

const TRIGGER_OPTS = {
  '0': 'Starts the second you click Start Recording.',
  '3277': 'Waits until either stick moves past 10%.',
  '16384': 'Waits until either stick hits 50%. Handy for flick tests.',
  '26214': 'Waits until either stick hits 80%. Handy for snapback tests.'
};

const STRIDE_OPTS = {
  '1': 'Saves every batch. Most detail, shortest clip.',
  '2': 'Saves every 2nd batch. Twice as long.',
  '4': 'Saves every 4th batch.',
  '8': 'Saves every 8th batch.',
  '16': 'Saves every 16th batch. Good for slow circle sweeps.',
  '32': 'Saves every 32nd batch.',
  '64': 'Saves every 64th batch.',
  '128': 'Saves every 128th batch. Longest clip, fewest points per second.'
};

const AUTO_KIND_OPTS = {
  'snap': 'Tests Off, Light, Adaptive, and Strong on natural release bounce (Step locked at 1).',
  'reverse': 'Checks if Anti-Snapback slows you down when flicking straight to the opposite side.',
  'step': 'Compares Step 1, 8, 32, and 128 on slow pushes (Anti-Snapback turned off).',
  'usb': 'Tests actual packet rate across 1000–8000 Hz (1000 Hz only on slower USB ports).',
  'dual': 'Sweeps both sticks together at 8000 Hz (needs High-Speed USB).',
  'micro': 'Compares Grades D, E, and F (D8, E8, F8, F32) on slow up/down pushes.',
  'still': 'Records both sticks untouched at F32 to measure resting noise.'
};

const SHORTCUT_KEY_OPTS = {
  'off': 'No shortcut combo.',
  'back-start': 'Hold Back + Start for 0.8s to open the link.',
  'back': 'Hold Back for 0.8s.',
  'start': 'Hold Start for 0.8s.',
  'ls-rs': 'Hold both stick clicks (LS + RS) for 0.8s.'
};

const TIP_BY_ID = {
  leftStepChoice: {
    title: 'Step (Output Hysteresis)',
    body: 'Waits until the stick moves by this many counts (out of 32,767) before updating output. Skips this rule when crossing center or hitting the outer edge.',
    options: STEP_OPTS,
    tip: '1 to 4 stays crisp. 4 to 8 helps movement stay calm when resting.'
  },
  rightStepChoice: {
    title: 'Step (Output Hysteresis)',
    body: 'Waits until the stick moves by this many counts (out of 32,767) before updating aim. Skips this rule at center crossings and the outer edge.',
    options: STEP_OPTS,
    tip: 'Try 1 to 4 for aiming. Higher numbers can make slow micro-aim jump.'
  },
  leftSnap: {
    title: 'Anti-Snapback (Left Stick)',
    body: 'When you let go from a full push (>70%), the stick spring can rebound past center and twitch your character the other way. This briefly mutes that bounce within 24 ms of release, and turns back off past 65% opposite push.',
    options: SNAP_OPTS,
    tip: 'Start with Off or Light. Strong can delay quick counter-strafes or half-flips.'
  },
  rightSnap: {
    title: 'Anti-Snapback (Right Stick)',
    body: 'Mutes the brief spring rebound past center after you let go from a hard flick (>70%). Cancels right away if you push past 65% the other way.',
    options: SNAP_OPTS,
    tip: 'Leave Off or Light unless you actually see crosshair bounce on release.'
  },
  leftWindow: {
    title: 'Smoothing Window',
    body: 'Averages this many recent sensor scans to cut down noise. Real delay depends on your Stick Sampling Rate.',
    options: WINDOW_OPTS,
    tip: 'At 64 or 128 kHz, even 16 scans is only 0.125 to 0.25 ms. At 8 kHz it takes 2 ms.'
  },
  rightWindow: {
    title: 'Smoothing Window',
    body: 'Averages this many recent sensor scans to steady your aim. Actual window length depends on Stick Sampling Rate.',
    options: WINDOW_OPTS,
    tip: '4 to 16 at 64–128 kHz works well for FPS. Rocket League players usually run 1 to 4.'
  },
  leftThreshold: {
    title: 'Flick Bypass Threshold',
    body: 'Skips the smoothing window when you flick hard. Waits for 2 fast jumps in a row so a single random spike does not trip it.',
    tip: '4 to 1024 (lower kicks in sooner). Enter 0 to turn bypass off.'
  },
  rightThreshold: {
    title: 'Flick Bypass Threshold',
    body: 'Skips the smoothing window on quick aim flicks. Waits for 2 fast jumps in a row so one electrical blip will not trigger it.',
    tip: '24 to 48 fits most FPS aim settings. 0 disables bypass.'
  },
  leftRadial: {
    title: 'Radial Stability',
    body: 'Smooths changes in how far the stick is pushed from center. Skips pushes under 2% and jumps over 0.59% in a single tick.',
    options: RADIAL_OPTS,
    tip: 'Light or Medium helps hold smooth arcs in racing. Keep Off for raw Rocket League.'
  },
  rightRadial: {
    title: 'Radial Stability',
    body: 'Smooths changes in push distance on the aim stick. Skips pushes under 2% and jumps over 0.59% in a single tick.',
    options: RADIAL_OPTS,
    tip: 'F: Rapid Snap still sets this to Medium. Only D: Tracking turns both polar filters off.'
  },
  leftTurn: {
    title: 'Angular Stability',
    body: 'Smooths small left/right angle wobble so straight pushes drift less sideways. Skips pushes under 2% and fast jumps over 0.59%.',
    options: TURN_OPTS,
    tip: 'Usually Off for racing steering corrections and Rocket League.'
  },
  rightTurn: {
    title: 'Angular Stability',
    body: 'Smooths small angle wobble on the aim stick. Skips moves under 2% and fast jumps over 0.59%.',
    options: TURN_OPTS,
    tip: 'Off or Light keeps tracking quick.'
  },
  leftLegacy: {
    title: 'Legacy Presets',
    body: 'Older presets from earlier Galaxy firmware. Legacy Modes (top group) change Grade, Window, Bypass, and Polar Stability. Legacy Filter Combos (bottom group) leave your Grade alone.',
    options: LEGACY_OPTS,
    tip: 'Pick Legacy F: True Raw for completely unfiltered stick output.'
  },
  rightLegacy: {
    title: 'Legacy Presets',
    body: 'Older presets from earlier Galaxy firmware. Legacy Modes (top group) change Grade, Window, Bypass, and Polar Stability. Legacy Filter Combos (bottom group) leave your Grade alone.',
    options: LEGACY_OPTS,
    tip: 'Pick Legacy F: True Raw for completely unfiltered aim output.'
  },
  labTrigger: {
    title: 'Trigger Mode',
    body: 'Pick whether the 512-frame recording starts right away or waits until you move a stick.',
    options: TRIGGER_OPTS
  },
  labStride: {
    title: 'Capture Stride',
    body: 'Every recording stores 512 points total. Keeping every batch gives maximum zoom on fast flicks; skipping batches records for longer.',
    options: STRIDE_OPTS,
    tip: 'Stride 1 for flicks and latency. Stride 16 to 32 for slow stick sweeps.'
  },
  labHistory: {
    title: 'Session Recordings',
    body: 'Switch between 512-frame clips recorded in this session so you can compare them or export CSVs.',
    tip: 'Clips clear when you reload or disconnect.'
  },
  autoKind: {
    title: 'Test Item',
    body: 'Runs a guided movement check that temporarily swaps settings in RAM and prints a side-by-side comparison.',
    options: AUTO_KIND_OPTS
  },
  autoSide: {
    title: 'Stick',
    body: 'Pick which stick to test: Left (movement/steering) or Right (camera/aim).'
  },
  autoReps: {
    title: 'Runs per Level',
    body: 'How many tries you do for each setting.',
    options: {
      '1': '1 attempt per setting.',
      '3': '3 attempts per setting, keeping the middle value to filter out bad reps.'
    }
  },
  shortcutKey: {
    title: 'Controller Shortcut',
    body: 'Hold this combo for 0.8s to open your webpage through the Windows launcher app.',
    options: SHORTCUT_KEY_OPTS,
    tip: 'Only applies to the local Windows launcher (turned off on this static site).'
  },
  shortcutPad: {
    title: 'XInput Controller Slot',
    body: 'Which Windows player number (1 to 4) triggers the shortcut.',
    options: {
      '1': 'Player 1.',
      '2': 'Player 2.',
      '3': 'Player 3.',
      '4': 'Player 4.'
    }
  },
  mappingFirst: {
    title: 'Primary Output',
    body: 'What button your PC sees when you press this physical button.',
    tip: 'Set both Primary and Secondary to None to disable the button.'
  },
  mappingSecond: {
    title: 'Secondary Output',
    body: 'Presses a second controller button at the same time (like A + RB). Leave at None for a normal single button.'
  },
  oversamplingToggle: {
    title: 'Oversampling',
    body: 'Averages multiple sensor reads per update to steady the stick. Quick back-and-forth flips can feel a bit slower when on.'
  },
  antiJitterToggle: {
    title: 'Anti-Jitter',
    body: 'Cuts tiny sensor flicker on resting or slowly moving sticks. Needs firmware that supports it.'
  },
  usbRateLabel: {
    title: 'USB Polling Rate',
    body: 'How often the controller sends updates to your PC over USB. 250 Hz = every 4 ms, 1000 Hz = 1 ms, 2000 Hz = 0.5 ms, 8000 Hz = 0.125 ms.',
    tip: '2000 Hz is plenty for most setups. Only try 4000–8000 Hz if your PC drops zero packets.'
  },
  stickStep: {
    title: 'Step (Output Hysteresis)',
    body: 'Shared shake filter for both sticks. 1 turns it off; higher numbers ignore bigger tiny wobbles before sending an update.'
  }
};

const BOUND_TIP = {
  title: 'Boundary Shape',
  body: 'Controls what happens when you push diagonally all the way into the plastic shell corner.',
  options: BOUND_OPTS,
  tip: 'In Rocket League, 1.45+ sens already hits full diagonal pitch/yaw on Circle.'
};

const DIRECTION_TIP = {
  title: 'Stick Direction',
  body: 'Lets a button act like pushing a stick full tilt in one direction.',
  options: {
    '1': 'Left Stick full left.',
    '2': 'Left Stick full right.',
    '3': 'Left Stick full up.',
    '4': 'Left Stick full down.',
    '5': 'Right Stick full left.',
    '6': 'Right Stick full right.',
    '7': 'Right Stick full up.',
    '8': 'Right Stick full down.'
  }
};

const LEGEND_KEY_TIP = {
  title: 'Button Mapping Choices',
  body: 'Raw Output keeps the factory button. Pick another button to swap it, pick a Keyboard key (multiple buttons can fire at once), or pick Disabled to turn it off.'
};

const SECTION_TIPS = [
  {
    selector: '.grade-title',
    tip: {
      title: 'ADC Hysteresis Grade',
      body: 'How hard the raw sensor resists tiny wobbles before reversing direction. On 0.11+ firmware (including 0.29.3): A = 4.00, B = 3.00, C = 2.00, D = 0.50, E = 0.25, F = 0.00 (off). Older 0.6–0.10 firmware used D = 1.00 and E = 0.50.',
      tip: 'Pick E or F if you want minimal resistance.'
    }
  },
  {
    selector: '#tuneRates > summary',
    tip: {
      title: 'Sampling & Polling Rates',
      body: 'Sampling Rate (kHz) is how fast the controller reads its own sticks. Polling Rate (Hz) is how fast it reports to your PC over USB.',
      tip: '64 kHz sampling with 2000 Hz USB polling keeps smoothing delay under 0.5 ms.'
    }
  },
  {
    selector: '#u2Presets > summary',
    tip: {
      title: 'Dual-Stick Performance Mode',
      body: 'Changes Smoothing Window and Flick Bypass on both sticks at once and bumps sampling rate to at least 64 kHz.',
      tip: 'Raw Direct Output sets Window to 1 (no averaging).'
    }
  },
  {
    selector: '.axis-flips',
    tip: {
      title: 'Axis Flip',
      body: 'Inverts left/right (X) or up/down (Y) in hardware, useful if a game has no invert toggle.'
    }
  },
  {
    selector: '#leftMode',
    tip: {
      title: 'Quick Presets (A–F)',
      body: 'Each button sets Grade, Window, Flick Bypass, Radial, and Angular Stability together. D: Tracking is the only A–F preset with zero polar filtering. F: Rapid Snap still turns on Medium (250 µs) Radial and Angular Stability.',
      tip: 'Open Expert Mode to change each knob yourself.'
    }
  },
  {
    selector: '#rightMode',
    tip: {
      title: 'Quick Presets (A–F)',
      body: 'Each button sets Grade, Window, Flick Bypass, Radial, and Angular Stability together. D: Tracking is the only A–F preset with zero polar filtering. F: Rapid Snap still turns on Medium (250 µs) Radial and Angular Stability.',
      tip: 'For pure unfiltered output: Grade F, Window 1, Radial Off, Angular Off.'
    }
  }
];

const RESPONSE_FIELD_TIPS = {
  '0': {
    title: 'Inner Deadzone',
    body: 'Ignores tiny movement near center to hide stick drift. Range 0–99%.',
    tip: 'Leave at 0% if the game already has a deadzone slider so they do not stack.'
  },
  '1': {
    title: 'Outer Deadzone',
    body: 'Hits 100% output before the stick touches the shell edge. Range 0–99%.',
    tip: 'Leave at 0% unless you want shorter stick throw.'
  },
  '2': {
    title: 'Anti-Deadzone',
    body: 'Jumps stick output outward from center to counter a forced in-game deadzone. Range 0–99%.',
    tip: 'Leave at 0% unless a game has a big deadzone you cannot lower.'
  },
  '3': {
    title: 'X Sensitivity',
    body: 'Scales left/right speed (0–200%). 100% is normal unchanged speed.'
  },
  '4': {
    title: 'Y Sensitivity',
    body: 'Scales up/down speed (0–200%). 100% is normal unchanged speed.'
  },
  '5': {
    title: 'Squareness Blend',
    body: 'Only does anything when Boundary Shape is set to Circle-to-Square. Higher pulls diagonals closer to a square corner (0–100%).',
    tip: 'Useful in Rocket League below 1.35 sens. Above 1.45, stick with Circle.'
  },
  '6': {
    title: 'Axial Snap',
    body: 'Pulls nearly horizontal or vertical pushes onto exact 0°/90° lines (0–40%).',
    tip: 'Keep at 0% for FPS, Racing, and Rocket League so diagonals never feel stuck.'
  }
};

// Shared floating popover state
let pop, popTitle, popBody, popList, popTip, activeBtn = null, hideTimer = null;

function ensurePopover() {
  if (pop) return;
  pop = document.createElement('div');
  pop.className = 'ht-pop';
  pop.id = 'helpTipPopover';
  pop.setAttribute('role', 'tooltip');
  pop.hidden = true;
  pop.innerHTML =
    '<div class="ht-pop-head"><strong class="ht-pop-title"></strong><button type="button" class="ht-pop-close" aria-label="Close help">&times;</button></div>' +
    '<p class="ht-pop-body"></p>' +
    '<ul class="ht-pop-list" hidden></ul>' +
    '<p class="ht-pop-tip" hidden></p>';
  document.body.append(pop);
  popTitle = pop.querySelector('.ht-pop-title');
  popBody = pop.querySelector('.ht-pop-body');
  popList = pop.querySelector('.ht-pop-list');
  popTip = pop.querySelector('.ht-pop-tip');
  pop.querySelector('.ht-pop-close').addEventListener('click', closeTip);
  pop.addEventListener('mouseenter', () => clearTimeout(hideTimer));
  pop.addEventListener('mouseleave', scheduleClose);
}

function scheduleClose() {
  clearTimeout(hideTimer);
  hideTimer = setTimeout(closeTip, 140);
}

function closeTip() {
  clearTimeout(hideTimer);
  if (pop) pop.hidden = true;
  if (activeBtn) {
    activeBtn.setAttribute('aria-expanded', 'false');
    activeBtn = null;
  }
}

function optionLabelFor(selectEl, value) {
  if (!selectEl) return value;
  const opt = Array.from(selectEl.options).find(o => o.value === value || o.textContent.trim() === value);
  return opt ? opt.textContent.trim() : value;
}

function openTip(btn, tip, targetSelect) {
  ensurePopover();
  clearTimeout(hideTimer);
  if (activeBtn && activeBtn !== btn) activeBtn.setAttribute('aria-expanded', 'false');
  activeBtn = btn;
  btn.setAttribute('aria-expanded', 'true');

  popTitle.textContent = tip.title;
  popBody.textContent = tip.body;

  if (tip.options && Object.keys(tip.options).length) {
    const currentVal = targetSelect ? targetSelect.value : null;
    const currentText = targetSelect?.selectedOptions?.[0]?.textContent?.trim() || null;
    popList.replaceChildren();
    for (const [key, desc] of Object.entries(tip.options)) {
      const li = document.createElement('li');
      const strong = document.createElement('strong');
      strong.textContent = optionLabelFor(targetSelect, key) + ': ';
      li.append(strong, document.createTextNode(desc));
      if (currentVal !== null && (key === currentVal || key === currentText)) {
        li.classList.add('ht-current');
      }
      popList.append(li);
    }
    popList.hidden = false;
  } else {
    popList.hidden = true;
  }

  if (tip.tip) {
    popTip.textContent = tip.tip;
    popTip.hidden = false;
  } else {
    popTip.hidden = true;
  }

  pop.hidden = false;
  const r = btn.getBoundingClientRect();
  const pw = pop.offsetWidth;
  const ph = pop.offsetHeight;
  const margin = 10;
  let left = r.left + r.width / 2 - pw / 2;
  left = Math.max(margin, Math.min(left, window.innerWidth - pw - margin));
  let top = r.bottom + 8;
  if (top + ph > window.innerHeight - margin && r.top - ph - 8 >= margin) {
    top = r.top - ph - 8;
  } else if (top + ph > window.innerHeight - margin) {
    top = Math.max(margin, window.innerHeight - ph - margin);
  }
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
}

function makeBadge(tip, targetSelect) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ht-btn';
  btn.textContent = '?';
  btn.setAttribute('aria-label', 'Help: ' + tip.title);
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', 'helpTipPopover');

  const show = () => openTip(btn, tip, targetSelect);
  btn.addEventListener('mouseenter', show);
  btn.addEventListener('focus', show);
  btn.addEventListener('mouseleave', scheduleClose);
  btn.addEventListener('blur', () => {
    setTimeout(() => {
      if (activeBtn === btn && !pop?.matches(':hover')) closeTip();
    }, 100);
  });
  btn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (activeBtn === btn && pop && !pop.hidden) closeTip();
    else show();
  });
  return btn;
}

function applyOptionTitles(selectEl, optionsMap) {
  if (!selectEl || !optionsMap) return;
  for (const opt of selectEl.options) {
    if (opt.disabled && !opt.value) continue;
    const desc = optionsMap[opt.value] || optionsMap[opt.textContent.trim()];
    if (desc && !opt.title) opt.title = desc;
  }
}

function attachToHost(host, tip, targetSelect, key) {
  if (!host || host.dataset.htBound === key) return;
  if (host.querySelector('.ht-btn[data-ht-key="' + CSS.escape(key) + '"]')) return;
  host.dataset.htBound = key;
  const badge = makeBadge(tip, targetSelect);
  badge.dataset.htKey = key;

  // .response-bound is a CSS grid: col 1 holds label text, col 2/-1 holds select.
  if (host.classList.contains('response-bound')) {
    const sel = host.querySelector(':scope > select');
    const wrap = document.createElement('span');
    wrap.className = 'ht-label-wrap';
    while (host.firstChild && host.firstChild !== sel) wrap.append(host.firstChild);
    wrap.append(badge);
    host.insertBefore(wrap, sel);
    return;
  }
  const inlineTitle = host.matches('.grade-title') ? host.querySelector(':scope > strong')
    : host.matches('#tuneRates > summary') ? host.querySelector('#tuneRateTitle')
    : null;
  if (inlineTitle) {
    inlineTitle.append(badge);
    return;
  }
  const small = host.querySelector(':scope > small');
  if (small) {
    host.insertBefore(badge, small);
    return;
  }
  const firstControl = host.querySelector(':scope > select, :scope > input');
  if (firstControl) host.insertBefore(badge, firstControl);
  else host.append(badge);
}

function hostForControl(el) {
  if (!el) return null;
  if (el.id) {
    const explicit = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (explicit) return explicit;
  }
  const wrapping = el.closest('label');
  if (wrapping) return wrapping;
  return el.parentElement;
}

function decorate() {
  for (const [id, tip] of Object.entries(TIP_BY_ID)) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (el.tagName === 'SELECT') applyOptionTitles(el, tip.options);
    const host = hostForControl(el);
    if (host) attachToHost(host, tip, el.tagName === 'SELECT' ? el : null, id);
  }

  for (const sel of document.querySelectorAll('select[data-bound]')) {
    applyOptionTitles(sel, BOUND_TIP.options);
    const host = sel.closest('label') || sel.parentElement;
    if (host) attachToHost(host, BOUND_TIP, sel, 'bound');
  }

  for (const sel of document.querySelectorAll('select[aria-label="Stick direction"]')) {
    applyOptionTitles(sel, DIRECTION_TIP.options);
    if (!sel.title) sel.title = DIRECTION_TIP.body;
    const prev = sel.previousElementSibling;
    if (sel.parentElement && !sel.parentElement.querySelector(':scope > .ht-btn[data-ht-dir="1"]')) {
      const badge = makeBadge(DIRECTION_TIP, sel);
      badge.dataset.htDir = '1';
      if (prev) sel.after(badge); else sel.before(badge);
    }
  }

  for (const field of document.querySelectorAll('.response-field[data-field]')) {
    const tip = RESPONSE_FIELD_TIPS[field.dataset.field];
    const label = field.querySelector('label');
    if (tip && label) attachToHost(label, tip, null, 'resp-' + field.dataset.field);
  }

  const legendGridHeading = document.querySelector('#legendKeys .lgTop h2');
  if (legendGridHeading) attachToHost(legendGridHeading, LEGEND_KEY_TIP, null, 'legendKeys');
  for (const sel of document.querySelectorAll('#legendKeys select[data-key]')) {
    for (const opt of sel.options) {
      if (opt.title) continue;
      if (opt.textContent === 'Raw Output') opt.title = 'Keeps the factory button.';
      else if (opt.textContent === 'Disabled') opt.title = 'Sends nothing when pressed.';
      else if (opt.textContent.startsWith('Keyboard · ')) opt.title = 'Sends this keyboard key while held.';
    }
  }

  for (const { selector, tip } of SECTION_TIPS) {
    for (const node of document.querySelectorAll(selector)) {
      if (selector === '#leftMode' || selector === '#rightMode') {
        const heading = node.parentElement?.querySelector('h3');
        if (heading) attachToHost(heading, tip, null, selector);
      } else {
        attachToHost(node, tip, null, selector);
      }
    }
  }
}

let rafId = null;
function scheduleDecorate() {
  if (rafId) return;
  rafId = requestAnimationFrame(() => {
    rafId = null;
    decorate();
  });
}

export function mountHelpTips() {
  ensurePopover();
  decorate();

  const observer = new MutationObserver(scheduleDecorate);
  observer.observe(document.body, { childList: true, subtree: true });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeTip();
  });
  document.addEventListener('click', e => {
    if (pop && !pop.hidden && !pop.contains(e.target) && !e.target.closest('.ht-btn')) {
      closeTip();
    }
  });
  window.addEventListener('resize', closeTip);
}
