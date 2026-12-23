// Collapsible, strictly read-only Game Tuning Guide side panel.
// Matches the dark charcoal workbench theme in styles.css.

const GUIDE_HTML = `
  <div class="tg-head">
    <div>
      <h2>Game Tuning Guide</h2>
      <span class="tg-badge">Read-Only Reference</span>
    </div>
    <button type="button" class="tg-close" id="tuningGuideClose" aria-label="Close Tuning Guide">&times;</button>
  </div>
  <div class="tg-scroll">
    <details class="tg-universal" open>
      <summary>Universal Setup &amp; Real Firmware Math</summary>
      <div class="tg-universal-body">
        <ul>
          <li><strong>Calibrate assembled:</strong> Always calibrate with the faceplate fully snapped on, then verify <em>Resting Noise</em> and <em>Recenter Drift</em> stay well inside your in-game deadzone.</li>
          <li><strong>Avoid double deadzones:</strong> Keep controller <em>Inner Deadzone</em> at <code>0%</code> whenever a game has its own deadzone slider. Leave <em>Anti-Deadzone</em> at <code>0%</code> unless a game forces a large unadjustable deadzone.</li>
          <li><strong>Sampling &amp; Polling:</strong> Use at least <code>64 kHz</code> sampling (<code>13.5 MHz</code> ADC) with <code>2000 Hz</code> USB polling. At <code>8 kHz</code>, a 16–32 scan Smoothing Window spans <code>2–4 ms</code>; at <code>64–128 kHz</code> the same window is only <code>0.125–0.50 ms</code>. Only use <code>128 kHz</code> (<code>27 MHz</code> ADC) / <code>4000–8000 Hz</code> if resting noise stays low and your PC shows zero USB drops.</li>
        </ul>
        <div class="tg-callout">
          <strong>Quick Preset Warning:</strong> Main <code>A–F</code> buttons overwrite ADC Hysteresis Grade, Smoothing Window, Flick Bypass Threshold, Radial Stability, and Angular Stability. <strong>F: Rapid Snap</strong> still enables Medium (<code>250 &micro;s</code>) Radial &amp; Angular Stability; <strong>D: Tracking</strong> is the only A–F button with zero polar filtering. For true raw unfiltered output, set Expert Mode to <code>Grade F</code>, <code>Window 1</code>, <code>Radial Off</code>, <code>Angular Off</code> (or select <strong>Legacy F: True Raw</strong>).
        </div>
        <div class="tg-mech">
          <h3>Filter Mechanics Reference</h3>
          <dl>
            <dt>Step (Output Hysteresis)</dt>
            <dd><code>&le; 1</code> is off (raw counts out of <code>32,767</code>; bypasses zero-crossings and full rim).</dd>
            <dt>Radial &amp; Angular Stability</dt>
            <dd>Time constants <code>125 / 250 / 500 &micro;s</code> (Light / Medium / Strong). Bypassed below <code>2%</code> throw; auto-bypasses past a <code>0.59%</code> single-tick jump.</dd>
            <dt>Anti-Snapback</dt>
            <dd>Arms past <code>70%</code> deflection (perpendicular <code>&le; 40%</code>), triggers within <code>24 ms</code> of release (<strong>Light:</strong> <code>10 ms</code> from <code>50%</code> gain; <strong>Adaptive:</strong> <code>12 ms</code> dynamic; <strong>Strong:</strong> <code>20 ms</code> from <code>0%</code> gain), and cancels immediately past <code>65%</code> opposite push.</dd>
            <dt>Window Duration Math</dt>
            <dd>16-scan window = <code>2.0 ms</code> @ 8 kHz &middot; <code>0.25 ms</code> @ 64 kHz &middot; <code>0.125 ms</code> @ 128 kHz.</dd>
          </dl>
        </div>
      </div>
    </details>

    <div class="tg-tabs" role="tablist" aria-label="Game genre presets">
      <button type="button" role="tab" id="tgTabFps" data-tg-tab="fps" aria-selected="true" aria-controls="tgPanelFps">FPS</button>
      <button type="button" role="tab" id="tgTabRacing" data-tg-tab="racing" aria-selected="false" aria-controls="tgPanelRacing">Racing</button>
      <button type="button" role="tab" id="tgTabRl" data-tg-tab="rl" aria-selected="false" aria-controls="tgPanelRl">Rocket League</button>
    </div>

    <section id="tgPanelFps" class="tg-panel" role="tabpanel" aria-labelledby="tgTabFps">
      <p class="tg-games">CS2 &middot; Apex Legends &middot; Warzone &middot; Halo &middot; Deadlock</p>
      <div class="tg-card">
        <h3>Left Stick (Movement)</h3>
        <table class="tg-table">
          <tbody>
            <tr><th>Curve</th><td>Linear</td></tr>
            <tr><th>Inner / Outer DZ</th><td>0% / 0%</td></tr>
            <tr><th>Boundary Shape</th><td>Raw or Circle</td></tr>
            <tr><th>Step</th><td>4–8</td></tr>
            <tr><th>Anti-Snapback</th><td>Off or Light (stops release bounce without delaying counter-strafes)</td></tr>
          </tbody>
        </table>
      </div>
      <div class="tg-card">
        <h3>Right Stick (Aim)</h3>
        <table class="tg-table">
          <tbody>
            <tr><th>Curve</th><td>Linear (let the game handle curve unless it lacks one)</td></tr>
            <tr><th>Axial Snap</th><td>0% (prevents sticking on cardinals)</td></tr>
            <tr><th>Grade (Expert)</th><td>Grade E (0.25) or F (0.00)</td></tr>
            <tr><th>Smoothing Window</th><td>4–16 (at 64–128 kHz)</td></tr>
            <tr><th>Flick Bypass</th><td>24–48</td></tr>
            <tr><th>Radial / Angular</th><td>Off or Light (or start from <strong>D: Tracking</strong> or <strong>C: Balanced</strong>)</td></tr>
          </tbody>
        </table>
      </div>
      <div class="tg-card">
        <h3>Triggers</h3>
        <table class="tg-table">
          <tbody>
            <tr><th>Start DZ</th><td>2–5%</td></tr>
            <tr><th>End DZ</th><td>60–80% for hair-trigger actuation (if not using physical trigger stops)</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section id="tgPanelRacing" class="tg-panel" role="tabpanel" aria-labelledby="tgTabRacing" hidden>
      <p class="tg-games">Forza &middot; F1 &middot; Assetto Corsa &middot; Dirt Rally</p>
      <div class="tg-card">
        <h3>Left Stick (Steering)</h3>
        <table class="tg-table">
          <tbody>
            <tr><th>Boundary Shape</th><td>Circle (uniform rim-riding arcs)</td></tr>
            <tr><th>Axial Snap</th><td>0%</td></tr>
            <tr><th>Radial Stability</th><td>Light–Medium (steadies arc amplitude)</td></tr>
            <tr><th>Angular Stability</th><td>Off (keeps small steering corrections crisp)</td></tr>
            <tr><th>Step</th><td>1–4</td></tr>
            <tr><th>Grade (Expert)</th><td>Grade E (0.25) or F (0.00)</td></tr>
            <tr><th>Smoothing Window</th><td>8–16 (at 64–128 kHz)</td></tr>
          </tbody>
        </table>
      </div>
      <div class="tg-card">
        <h3>Steering Curve</h3>
        <p class="tg-copy">Use <strong>Linear</strong> for direct sim feel, or a gentle <strong>Precise / Cubic Bezier</strong> curve with a softer <code>0–35%</code> slope for highway and straight-line stability.</p>
      </div>
      <div class="tg-card">
        <h3>Triggers (Throttle / Brake)</h3>
        <table class="tg-table">
          <tbody>
            <tr><th>Start DZ</th><td>0–2%</td></tr>
            <tr><th>End DZ</th><td>0–5% (preserves full modulation range for trail-braking and traction control)</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section id="tgPanelRl" class="tg-panel" role="tabpanel" aria-labelledby="tgTabRl" hidden>
      <p class="tg-games">Rocket League</p>
      <div class="tg-card">
        <h3>Left Stick (Car / Aerial Control)</h3>
        <table class="tg-table">
          <tbody>
            <tr><th>Curve</th><td>Linear</td></tr>
            <tr><th>Inner / Outer DZ</th><td>0% / 0%</td></tr>
            <tr><th>Axial Snap</th><td>0%</td></tr>
            <tr><th>In-Game X/Y Sens</th><td>100%</td></tr>
          </tbody>
        </table>
      </div>
      <div class="tg-card">
        <h3>Boundary Shape Math</h3>
        <p class="tg-copy">At <code>0.05</code> in-game deadzone and <code>1.45+</code> aerial/steering sensitivity, strict <strong>Circle</strong> (<code>0.7071</code> diagonal) already reaches full <code>1.00</code> diagonal pitch/yaw. Use <strong>Circle</strong> at <code>1.45+</code> sens for clean radial travel, or <strong>Raw</strong> / slight <strong>Squareness Blend</strong> only below <code>1.35</code> sens.</p>
      </div>
      <div class="tg-card">
        <h3>Stick Feel &amp; Snapback</h3>
        <table class="tg-table">
          <tbody>
            <tr><th>Sampling Rate</th><td><code>64 kHz</code> or <code>128 kHz</code> (not 8 kHz)</td></tr>
            <tr><th>Grade (Expert)</th><td>Grade F (0.00) or <strong>Legacy F: True Raw</strong></td></tr>
            <tr><th>Smoothing Window</th><td>1–4</td></tr>
            <tr><th>Radial / Angular</th><td>Off / Off</td></tr>
            <tr><th>Step</th><td>1–4</td></tr>
            <tr><th>Anti-Snapback</th><td>Start <strong>Off</strong>; only switch to <strong>Light</strong> if a burst recording shows release snapback crossing your in-game deadzone (stronger suppression can delay rapid half-flips/speedflips)</td></tr>
          </tbody>
        </table>
      </div>
      <div class="tg-card">
        <h3>Triggers (Drive / Reverse)</h3>
        <table class="tg-table">
          <tbody>
            <tr><th>Start DZ</th><td>2–5%</td></tr>
            <tr><th>End DZ</th><td>5–10% (locks full throttle cleanly while keeping feathered dribble control)</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <p class="tg-foot">Reference only &mdash; this guide never writes settings automatically. Unlock Read-Only Lock in the top bar before applying any changes.</p>
  </div>
`;

export function mountTuningGuide() {
  const toggleBtn = document.getElementById('tuningGuideToggle');
  if (document.getElementById('tuningGuideDrawer')) return;

  const backdrop = document.createElement('div');
  backdrop.id = 'tuningGuideBackdrop';
  backdrop.className = 'tg-backdrop';
  backdrop.hidden = true;

  const drawer = document.createElement('aside');
  drawer.id = 'tuningGuideDrawer';
  drawer.className = 'tg-drawer';
  drawer.setAttribute('aria-label', 'Game Tuning Guide');
  drawer.hidden = true;
  drawer.innerHTML = GUIDE_HTML;

  document.body.append(backdrop, drawer);

  const closeBtn = drawer.querySelector('#tuningGuideClose');
  const tabs = Array.from(drawer.querySelectorAll('[data-tg-tab]'));
  const panels = {
    fps: drawer.querySelector('#tgPanelFps'),
    racing: drawer.querySelector('#tgPanelRacing'),
    rl: drawer.querySelector('#tgPanelRl')
  };

  function setOpen(open) {
    drawer.hidden = !open;
    backdrop.hidden = !open;
    document.body.classList.toggle('guide-open', open);
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', String(open));
  }

  function selectTab(id) {
    for (const tab of tabs) {
      const active = tab.dataset.tgTab === id;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
    }
    for (const [key, panel] of Object.entries(panels)) {
      panel.hidden = key !== id;
    }
  }

  toggleBtn?.addEventListener('click', () => setOpen(drawer.hidden));
  closeBtn?.addEventListener('click', () => setOpen(false));
  backdrop.addEventListener('click', () => setOpen(false));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !drawer.hidden) setOpen(false);
  });
  for (const tab of tabs) {
    tab.addEventListener('click', () => selectTab(tab.dataset.tgTab));
  }

  selectTab('fps');
  setOpen(false);
}
