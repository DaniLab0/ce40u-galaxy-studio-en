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
  <div class="tg-scroll" id="tgScroll">
    <details class="tg-universal" id="tgUniversal">
      <summary>Universal Setup &amp; Real Firmware Math</summary>
      <div class="tg-universal-body">
        <ul>
          <li><strong>Calibrate assembled:</strong> Always calibrate with the faceplate fully snapped on, then verify <em>Resting Noise</em> and <em>Recenter Drift</em> stay well inside your in-game deadzone.</li>
          <li><strong>Avoid double deadzones:</strong> Keep controller <em>Inner Deadzone</em> at <code>0%</code> whenever a game has its own deadzone slider. Leave <em>Anti-Deadzone</em> at <code>0%</code> unless a game forces a large unadjustable deadzone.</li>
          <li><strong>Sampling &amp; Polling:</strong> Use at least <code>64 kHz</code> sampling (<code>13.5 MHz</code> ADC) with <code>2000 Hz</code> USB polling. At <code>8 kHz</code>, a 16-32 scan Smoothing Window spans <code>2-4 ms</code>; at <code>64-128 kHz</code> the same window is only <code>0.125-0.50 ms</code>. Only use <code>128 kHz</code> (<code>27 MHz</code> ADC) / <code>4000-8000 Hz</code> if resting noise stays low and your PC shows zero USB drops.</li>
        </ul>
        <div class="tg-callout">
          <strong>Quick Preset Warning:</strong> Main <code>A-F</code> buttons overwrite ADC Hysteresis Grade, Smoothing Window, Flick Bypass Threshold, Radial Stability, and Angular Stability. <strong>F: Rapid Snap</strong> still enables Medium (<code>250 &micro;s</code>) Radial &amp; Angular Stability; <strong>D: Tracking</strong> is the only A-F button with zero polar filtering. For true raw unfiltered output, set Expert Mode to <code>Grade F</code>, <code>Window 1</code>, <code>Radial Off</code>, <code>Angular Off</code> (or select <strong>Legacy F: True Raw</strong>).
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

    <div class="tg-tabs tg-tabs-4" role="tablist" aria-label="Tuning guide sections">
      <button type="button" role="tab" id="tgTabFps" data-tg-tab="fps" aria-selected="true" aria-controls="tgPanelFps">FPS</button>
      <button type="button" role="tab" id="tgTabRacing" data-tg-tab="racing" aria-selected="false" aria-controls="tgPanelRacing">Racing</button>
      <button type="button" role="tab" id="tgTabRl" data-tg-tab="rl" aria-selected="false" aria-controls="tgPanelRl">Rocket League</button>
      <button type="button" role="tab" id="tgTabAll" data-tg-tab="all" aria-selected="false" aria-controls="tgPanelAll">All Settings</button>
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
            <tr><th>Step</th><td>4-8</td></tr>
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
            <tr><th>Smoothing Window</th><td>4-16 (at 64-128 kHz)</td></tr>
            <tr><th>Flick Bypass</th><td>24-48</td></tr>
            <tr><th>Radial / Angular</th><td>Off or Light (or start from <strong>D: Tracking</strong> or <strong>C: Balanced</strong>)</td></tr>
          </tbody>
        </table>
      </div>
      <div class="tg-card">
        <h3>Triggers</h3>
        <table class="tg-table">
          <tbody>
            <tr><th>Start DZ</th><td>2-5%</td></tr>
            <tr><th>End DZ</th><td>60-80% for hair-trigger actuation (if not using physical trigger stops)</td></tr>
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
            <tr><th>Radial Stability</th><td>Light-Medium (steadies arc amplitude)</td></tr>
            <tr><th>Angular Stability</th><td>Off (keeps small steering corrections crisp)</td></tr>
            <tr><th>Step</th><td>1-4</td></tr>
            <tr><th>Grade (Expert)</th><td>Grade E (0.25) or F (0.00)</td></tr>
            <tr><th>Smoothing Window</th><td>8-16 (at 64-128 kHz)</td></tr>
          </tbody>
        </table>
      </div>
      <div class="tg-card">
        <h3>Steering Curve</h3>
        <p class="tg-copy">Use <strong>Linear</strong> for direct sim feel, or a gentle <strong>Precise / Cubic Bezier</strong> curve with a softer <code>0-35%</code> slope for highway and straight-line stability.</p>
      </div>
      <div class="tg-card">
        <h3>Triggers (Throttle / Brake)</h3>
        <table class="tg-table">
          <tbody>
            <tr><th>Start DZ</th><td>0-2%</td></tr>
            <tr><th>End DZ</th><td>0-5% (preserves full modulation range for trail-braking and traction control)</td></tr>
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
            <tr><th>Smoothing Window</th><td>1-4</td></tr>
            <tr><th>Radial / Angular</th><td>Off / Off</td></tr>
            <tr><th>Step</th><td>1-4</td></tr>
            <tr><th>Anti-Snapback</th><td>Start <strong>Off</strong>; only switch to <strong>Light</strong> if a burst recording shows release snapback crossing your in-game deadzone (stronger suppression can delay rapid half-flips/speedflips)</td></tr>
          </tbody>
        </table>
      </div>
      <div class="tg-card">
        <h3>Triggers (Drive / Reverse)</h3>
        <table class="tg-table">
          <tbody>
            <tr><th>Start DZ</th><td>2-5%</td></tr>
            <tr><th>End DZ</th><td>5-10% (locks full throttle cleanly while keeping feathered dribble control)</td></tr>
          </tbody>
        </table>
      </div>
    </section>

    <section id="tgPanelAll" class="tg-panel tg-ref-panel" role="tabpanel" aria-labelledby="tgTabAll" hidden>
      <div class="tg-filter-bar" role="group" aria-label="Filter settings by section">
        <button type="button" class="tg-chip is-active" data-tg-filter="all">All</button>
        <button type="button" class="tg-chip tg-chip-feel" data-tg-filter="feel">Stick Feel</button>
        <button type="button" class="tg-chip tg-chip-dz" data-tg-filter="dz">Deadzone &amp; Curves</button>
        <button type="button" class="tg-chip tg-chip-cal" data-tg-filter="cal">Calibration</button>
        <button type="button" class="tg-chip tg-chip-more" data-tg-filter="more">Buttons &amp; More</button>
        <button type="button" class="tg-chip tg-chip-bar" data-tg-filter="bar">Top Bar</button>
      </div>

      <section class="tg-sec tg-sec-bar" data-tg-sec="bar">
        <div class="tg-sec-head"><span class="tg-dot"></span><h3>Top Bar &amp; Safety</h3><span class="tg-tag">Controls</span></div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Read-Only Lock</strong><span class="tg-pill">Default ON</span></div>
          <p>Blocks all writes, auto-saves, slot switches, and calibration writes while ON. Resets to ON on every page load. Unlock before applying edits. Destructive resets and profile deletes ask to confirm.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Firmware Updates (External)</strong><span class="tg-pill">Info Only</span></div>
          <p>Links to <code>ce40u.michong.vip</code> for flashing firmware or Factory 1.09 recovery. Static and offline copies never flash firmware.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Offline Copy</strong><span class="tg-pill">ZIP ~2.0 MB</span></div>
          <p>Downloads this full page with plain-text guides and readable local-server scripts so you can run it locally with zero internet.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Tuning Guide</strong><span class="tg-pill">Read-Only</span></div>
          <p>This side panel: setup math, FPS / Racing / Rocket League starting points, and the full settings reference.</p>
        </div>
      </section>

      <section class="tg-sec tg-sec-feel" data-tg-sec="feel">
        <div class="tg-sec-head"><span class="tg-dot"></span><h3>Stick Feel</h3><span class="tg-tag">u2-tune / legend-tune</span></div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Quick Presets (A-F)</strong><span class="tg-pill">Bundle</span></div>
          <p>Sets Grade, Smoothing Window, Flick Bypass, Radial, and Angular Stability together. Only <strong>D: Tracking</strong> leaves both polar filters off. <strong>F: Rapid Snap</strong> still enables Medium (250 &micro;s) Radial and Angular.</p>
          <table class="tg-mini">
            <thead><tr><th>Preset</th><th>Grade</th><th>Win</th><th>Bypass</th><th>Radial / Angular</th></tr></thead>
            <tbody>
              <tr><td>A: Steady</td><td>D</td><td>32</td><td>64</td><td>Strong / Strong</td></tr>
              <tr><td>B: Precision</td><td>E</td><td>32</td><td>48</td><td>Strong / Med</td></tr>
              <tr><td>C: Balanced</td><td>E</td><td>32</td><td>40</td><td>Light / Light</td></tr>
              <tr><td>D: Tracking</td><td>F</td><td>32</td><td>32</td><td>Off / Off</td></tr>
              <tr><td>E: Agile</td><td>D</td><td>16</td><td>32</td><td>Med / Light</td></tr>
              <tr><td>F: Rapid Snap</td><td>F</td><td>16</td><td>24</td><td>Med / Med</td></tr>
            </tbody>
          </table>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Step (Output Hysteresis)</strong><span class="tg-pill">Dropdown</span></div>
          <p>Waits until the stick moves by this many counts (out of 32,767) before sending a change. Skipped when crossing center or hitting the outer edge.</p>
          <ul class="tg-opts">
            <li><code>1</code> <b>Fine/Off</b> (Legend: Ultra-Fine): Off. Raw output.</li>
            <li><code>2</code> <b>Very Fine</b> (Legend: Fine): Hides 1-count chatter.</li>
            <li><code>4</code> <b>Smooth</b>: Light shake cleanup.</li>
            <li><code>8</code> <b>Balanced</b>: Good for movement sticks.</li>
            <li><code>16</code> <b>Stable</b>: Steadier; slow aim feels slightly stepped.</li>
            <li><code>32</code> <b>Stepped</b> (Legend: Coarse): Heavy shake block; visible notches.</li>
            <li><code>64</code> <b>Coarse</b> (Legend: Heavy Coarse): Groups small moves into big jumps.</li>
            <li><code>Custom</code>: Any whole number 1-255 (1 turns it off).</li>
          </ul>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Anti-Snapback</strong><span class="tg-pill">Dropdown</span></div>
          <p>Mutes brief spring bounce past center after letting go from &gt;70% throw (perpendicular &le;40%). Fires within 24 ms of release and cancels past 65% opposite push.</p>
          <ul class="tg-opts">
            <li><b>Off:</b> No damping. Fastest reversals.</li>
            <li><b>Light:</b> ~10 ms hold from 50% strength.</li>
            <li><b>Adaptive:</b> ~12 ms dynamic hold based on release snap.</li>
            <li><b>Strong:</b> ~20 ms hold from 0%. Can slow quick counter-flicks.</li>
          </ul>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Axis Flip (X / Y)</strong><span class="tg-pill">Legend</span></div>
          <p>Inverts left/right or up/down direction in hardware where supported.</p>
        </div>

        <div class="tg-subhead">Expert Mode</div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>ADC Hysteresis Grade (A-F)</strong><span class="tg-pill">Buttons</span></div>
          <p>How hard the raw sensor resists tiny wobbles before reversing. Firmware 0.11+ (incl. 0.29.3): <code>A 4.00</code> &middot; <code>B 3.00</code> &middot; <code>C 2.00</code> &middot; <code>D 0.50</code> &middot; <code>E 0.25</code> &middot; <code>F 0.00 (off)</code>. (Older 0.6-0.10 firmware used D = 1.00, E = 0.50.)</p>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Smoothing Window</strong><span class="tg-pill">Dropdown</span></div>
          <p>Averages recent scans to cut noise. Real time depends on Stick Sampling Rate:</p>
          <table class="tg-mini">
            <thead><tr><th>Scans</th><th>8 kHz</th><th>64 kHz</th><th>128 kHz</th></tr></thead>
            <tbody>
              <tr><td>1 (Off)</td><td>no avg</td><td>no avg</td><td>no avg</td></tr>
              <tr><td>2</td><td>0.25 ms</td><td>0.03 ms</td><td>0.016 ms</td></tr>
              <tr><td>4</td><td>0.50 ms</td><td>0.06 ms</td><td>0.031 ms</td></tr>
              <tr><td>8</td><td>1.00 ms</td><td>0.125 ms</td><td>0.063 ms</td></tr>
              <tr><td>16</td><td>2.00 ms</td><td>0.25 ms</td><td>0.125 ms</td></tr>
              <tr><td>32</td><td>4.00 ms</td><td>0.50 ms</td><td>0.25 ms</td></tr>
            </tbody>
          </table>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Flick Bypass Threshold</strong><span class="tg-pill">0 or 4-1024</span></div>
          <p>Skips smoothing on fast flicks after 2 consecutive fast jumps (ignores single spikes). Lower kicks in sooner; 0 disables bypass.</p>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Radial Stability</strong><span class="tg-pill">Dropdown</span></div>
          <p>Smooths push distance from center. Skips &lt;2% throw and &gt;0.59% single-tick jumps.</p>
          <ul class="tg-opts">
            <li><b>Off:</b> Untouched push distance.</li>
            <li><b>Light:</b> 125 &micro;s. Slight rim-pressure smoothing.</li>
            <li><b>Medium:</b> 250 &micro;s. Calms shaky ring pressure.</li>
            <li><b>Strong:</b> 500 &micro;s. Strongest distance smoothing.</li>
          </ul>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Angular Stability</strong><span class="tg-pill">Dropdown</span></div>
          <p>Smooths small angle wobble on straight pushes. Skips &lt;2% throw and &gt;0.59% single-tick jumps.</p>
          <ul class="tg-opts">
            <li><b>Off:</b> Stick angle changes immediately.</li>
            <li><b>Light:</b> 125 &micro;s. Trims tiny sideways drift.</li>
            <li><b>Medium:</b> 250 &micro;s. Holds straighter lines; micro-turns soften.</li>
            <li><b>Strong:</b> 500 &micro;s. Holds straight lines hardest.</li>
          </ul>
        </div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Legacy Presets</strong><span class="tg-pill">Dropdown</span></div>
          <p><b>Legacy Modes</b> (top 5) overwrite Grade, Window, Bypass, and Polar. <b>Legacy Filter Combos</b> (bottom 6) keep your current Grade.</p>
          <ul class="tg-opts">
            <li><b>Legacy A: Steady:</b> Grade A, Win 32, Bypass 64, R Strong, T Med.</li>
            <li><b>Legacy B: Precision:</b> Grade B, Win 32, Bypass 48, R Med, T Light.</li>
            <li><b>Legacy C: Balanced:</b> Grade C, Win 16, Bypass 32, R Light, T Light.</li>
            <li><b>Legacy E: Agile:</b> Grade E, Win 4, Bypass 16, Polar Off.</li>
            <li><b>Legacy F: True Raw:</b> Grade F, Win 1, Bypass 8, Polar Off.</li>
            <li><b>Direct 1-Scan (Fast):</b> Win 1, Bypass 8, Polar Off.</li>
            <li><b>Responsive:</b> Win 4, Bypass 16, Polar Off.</li>
            <li><b>Balanced:</b> Win 8, Bypass 32, Polar Off.</li>
            <li><b>Snap Stop (Quick Stop):</b> Win 4, Bypass 12, Polar Off.</li>
            <li><b>Tracking / Strafing:</b> Win 16, Bypass 24, R Light, T Off.</li>
            <li><b>Precision:</b> Win 32, Bypass 32, R Light, T Light.</li>
          </ul>
        </div>

        <div class="tg-subhead">Rates &amp; Profiles</div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Stick Sampling Rate</strong><span class="tg-pill">up to 128 kHz</span></div>
          <p>How fast the controller reads its stick sensors (64 kHz = 13.5 MHz ADC; 128 kHz = 27 MHz ADC). Use 64+ kHz so smoothing stays short.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>USB Polling Rate</strong><span class="tg-pill">250-8000 Hz</span></div>
          <p>How often updates reach your PC over USB. 2000 Hz = 0.5 ms; 8000 Hz = 0.125 ms (needs High-Speed USB).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Dual-Stick Performance Mode</strong><span class="tg-pill">Shortcut</span></div>
          <p>Changes Window + Flick Bypass on both sticks together and raises sampling to at least 64 kHz. Raw Direct Output sets Window to 1.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Controller Profiles (Slots 1-4)</strong><span class="tg-pill">Onboard</span></div>
          <p>Separate saved configs onboard. Switching, saving, or deleting writes to the controller (blocked while locked). On 0.15+ firmware, Stick Feel edits auto-save when unlocked.</p>
        </div>
      </section>

      <section class="tg-sec tg-sec-dz" data-tg-sec="dz">
        <div class="tg-sec-head"><span class="tg-dot"></span><h3>Deadzone &amp; Curves</h3><span class="tg-tag">Response / Triggers</span></div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Inner Deadzone</strong><span class="tg-pill">0-99%</span></div>
          <p>Ignores small movement near center to hide drift. Leave at 0% if the game already has its own deadzone slider so they do not stack.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Outer Deadzone</strong><span class="tg-pill">0-99%</span></div>
          <p>Hits 100% output before the stick touches the shell edge.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Anti-Deadzone</strong><span class="tg-pill">0-99%</span></div>
          <p>Jumps output outward from center to counter a large forced in-game deadzone. Leave at 0% unless you cannot lower the game's deadzone.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>X / Y Sensitivity</strong><span class="tg-pill">0-200%</span></div>
          <p>Scales horizontal and vertical speed independently (100% = unchanged).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Boundary Shape</strong><span class="tg-pill">Dropdown</span></div>
          <p>Controls diagonal outer-edge shape when pushing into a shell corner:</p>
          <ul class="tg-opts">
            <li><b>Raw:</b> Natural stick shape, no reshaping.</li>
            <li><b>Circle:</b> Round ring (0.7071 diagonal). Great for racing and 1.45+ sens Rocket League (0.05 DZ).</li>
            <li><b>Circle-to-Square:</b> Blends round edges toward a square using Squareness Blend.</li>
            <li><b>Square:</b> Pushes diagonals to 100% on both axes at once.</li>
          </ul>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Squareness Blend</strong><span class="tg-pill">0-100%</span></div>
          <p>Only active when Boundary Shape is set to Circle-to-Square.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Axial Snap</strong><span class="tg-pill">0-40%</span></div>
          <p>Pulls near-horizontal/vertical pushes onto exact 0/90&deg; lines. Keep at 0% for FPS, Racing, and Rocket League.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Response Curve (8-Point / Cubic Bezier)</strong><span class="tg-pill">Curve</span></div>
          <p><b>Linear</b> (1:1 output) is best when the game tunes its own curve. Presets: <b>Quick, Precise, Steady, Digital, Dynamic</b>. <b>Cubic Bezier</b> lets you drag Start/End handles to shape the curve.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Triggers (Start / End Deadzone)</strong><span class="tg-pill">LT / RT</span></div>
          <p><b>Start DZ</b> ignores light touches up to that travel %. <b>End DZ</b> hits full 100% earlier (60-80% acts like a hair-trigger).</p>
        </div>
      </section>

      <section class="tg-sec tg-sec-cal" data-tg-sec="cal">
        <div class="tg-sec-head"><span class="tg-dot"></span><h3>Calibration</h3><span class="tg-tag">Lab / Tests</span></div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Calibration Switches</strong><span class="tg-pill">Faceplate On</span></div>
          <ul class="tg-opts">
            <li><b>Center Offset Calibration:</b> Zeroes out resting stick drift.</li>
            <li><b>Center Return Damping:</b> Helps sticks settle cleanly on release.</li>
            <li><b>8-Direction Rim Calibration:</b> Maps full outer travel across 8 directions.</li>
            <li><b>Circular Magnitude Cap:</b> Caps diagonal travel cleanly to circle output.</li>
          </ul>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Resting Noise / Recenter Drift / Endpoint Reach</strong><span class="tg-pill">Checks</span></div>
          <p>Local checks confirming idle wobble, return-to-center error, and full rim reach stay safely inside your in-game deadzone.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Trigger Mode / Start Mode</strong><span class="tg-pill">Dropdown</span></div>
          <p>Controls when high-speed 512-frame recording begins:</p>
          <ul class="tg-opts">
            <li><b>Start immediately:</b> Starts on click.</li>
            <li><b>Any axis &gt; 10%:</b> Waits for a light nudge.</li>
            <li><b>Any axis &gt; 50%:</b> Good for flick tests.</li>
            <li><b>Any axis &gt; 80%:</b> Good for snapback tests.</li>
          </ul>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Capture Stride / Record Stride</strong><span class="tg-pill">Dropdown</span></div>
          <p>Every clip holds 512 points total: <code>1</code> (every batch, max detail, shortest clip), <code>2</code>, <code>4</code>, <code>8</code>, <code>16</code> (slow circles), <code>32</code>, <code>64</code>, or <code>128</code> batches (longest clip, fewest points/sec).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Session Recordings History</strong><span class="tg-pill">Dropdown</span></div>
          <p>Switches between 512-frame clips captured in this session for comparison or CSV export. Clears on refresh or disconnect.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Auto Test: Test Item</strong><span class="tg-pill">Dropdown</span></div>
          <ul class="tg-opts">
            <li><code>snap</code>: Compares Anti-Snapback Off / Light / Adaptive / Strong (Step = 1).</li>
            <li><code>reverse</code>: Checks if Anti-Snapback delays opposite-direction flicks.</li>
            <li><code>step</code>: Compares Step 1, 8, 32, and 128 on slow pushes (Snap = Off).</li>
            <li><code>usb</code>: Measures real packet rate across 1000-8000 Hz.</li>
            <li><code>dual</code>: Sweeps both sticks at 8000 Hz (High-Speed USB required).</li>
            <li><code>micro</code>: Compares D8, E8, F8, and F32 on slow Y-axis pushes.</li>
            <li><code>still</code>: Records both sticks untouched at F32 (resting noise).</li>
          </ul>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Auto Test: Stick &amp; Runs per Level</strong><span class="tg-pill">Dropdowns</span></div>
          <p><b>Stick:</b> Left Stick or Right Stick. <b>Runs per Level:</b> <code>1 run</code> (quick check) or <code>3 runs - Median</code> (drops outlier tries).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Latency Test</strong><span class="tg-pill">Read-Only</span></div>
          <p>Measures internal controller delay from finished ADC scan to USB send (excludes PC, game, and monitor delay).</p>
        </div>
      </section>

      <section class="tg-sec tg-sec-more" data-tg-sec="more">
        <div class="tg-sec-head"><span class="tg-dot"></span><h3>Buttons, Lighting &amp; More</h3><span class="tg-tag">Extras</span></div>

        <div class="tg-item">
          <div class="tg-item-top"><strong>Primary / Secondary Output</strong><span class="tg-pill">Dropdowns</span></div>
          <p>CE40U Dual-Key dialog. <b>Primary</b> is the main button your PC sees (set both to None to disable). <b>Secondary</b> presses a second button at the same time (e.g., A + RB).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Stick Direction (Bindings Picker)</strong><span class="tg-pill">Dropdown</span></div>
          <p>Makes a button act like pushing a stick full tilt: <code>1-4</code> Left Stick (Left / Right / Up / Down), <code>5-8</code> Right Stick (Left / Right / Up / Down).</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Button Output Choice (Legend 0.29.3)</strong><span class="tg-pill">Dropdown</span></div>
          <ul class="tg-opts">
            <li><b>Raw Output:</b> Keeps the factory button.</li>
            <li><b>Controller buttons:</b> D-Pad, Start/Back, L3/R3, LB/RB, Xbox Home, A/B/X/Y, LT/RT (M3 can toggle lights).</li>
            <li><b>Keyboard key:</b> Sends that key while held (multi-key OK).</li>
            <li><b>Disabled:</b> Sends nothing.</li>
            <li><b>Unread / Other config (-1)</b> &amp; <b>Legacy keyboard map (-2):</b> Preserved special states.</li>
          </ul>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Select Controller (Button Test)</strong><span class="tg-pill">Dropdown</span></div>
          <p>Chooses which connected browser gamepad to display live inputs from.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Game Category &amp; Themes (My Presets)</strong><span class="tg-pill">Dropdown</span></div>
          <p>Local browser storage only. Tags presets as <b>FPS, Racing, Action,</b> or <b>Custom</b>. Themes: Sage, Night, Warm Orange.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Back Paddles &amp; Extra Bumpers</strong><span class="tg-pill">Extras</span></div>
          <p>Configures M1 / M2 / LM / RM / LK / RK inputs where supported.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Turbo (Hold-to-Repeat)</strong><span class="tg-pill">Compatible FW</span></div>
          <p>Repeats a held button automatically on firmware versions that support Turbo.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Rumble / Vibration</strong><span class="tg-pill">0-100%</span></div>
          <p>Maximum strength for Left and Right vibration motors.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Home LED / Lighting</strong><span class="tg-pill">LED</span></div>
          <p>Power, effect (Solid / Breathing / Rainbow / Flow), brightness, and color.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Oversampling &amp; Anti-Jitter</strong><span class="tg-pill">Classic Non-U2</span></div>
          <p>Oversampling averages multiple sensor reads (steadier, slightly slower on fast flips). Anti-Jitter cuts tiny resting or slow-move flicker.</p>
        </div>
        <div class="tg-item">
          <div class="tg-item-top"><strong>Webpage Shortcut</strong><span class="tg-pill">0.26+ FW</span></div>
          <p>Stores an HTTPS homepage on the controller. Windows launcher dropdowns (API off on static hosts): <b>Controller Shortcut</b> (Off, Back+Start, Back, Start, LS+RS; hold 0.8s) and <b>XInput Slot</b> (1, 2, 3, or 4).</p>
        </div>
      </section>
    </section>

    <p class="tg-foot">Reference only. This guide never writes settings automatically. Unlock Read-Only Lock in the top bar before applying any changes.</p>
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
  const universal = drawer.querySelector('#tgUniversal');
  const scroller = drawer.querySelector('#tgScroll');
  const tabs = Array.from(drawer.querySelectorAll('[data-tg-tab]'));
  const panels = {
    fps: drawer.querySelector('#tgPanelFps'),
    racing: drawer.querySelector('#tgPanelRacing'),
    rl: drawer.querySelector('#tgPanelRl'),
    all: drawer.querySelector('#tgPanelAll')
  };
  const filterBtns = Array.from(drawer.querySelectorAll('[data-tg-filter]'));
  const refSections = Array.from(drawer.querySelectorAll('[data-tg-sec]'));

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
    // Give the full reference wall slightly more breathing room on wide screens,
    // and auto-collapse Universal Setup so the color-coded wall sits front and center.
    const isAll = id === 'all';
    drawer.classList.toggle('tg-wide', isAll);
    document.body.classList.toggle('guide-wide', isAll);
    if (universal) universal.open = !isAll;
    if (scroller) scroller.scrollTop = 0;
  }

  function applyFilter(cat) {
    for (const btn of filterBtns) {
      const active = btn.dataset.tgFilter === cat;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const sec of refSections) {
      sec.hidden = cat !== 'all' && sec.dataset.tgSec !== cat;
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
  for (const btn of filterBtns) {
    btn.addEventListener('click', () => applyFilter(btn.dataset.tgFilter));
  }

  applyFilter('all');
  selectTab('fps');
  setOpen(false);
}
