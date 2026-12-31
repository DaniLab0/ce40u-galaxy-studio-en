import { getPads, usbGamepad } from './button-test-ui.js';

const tau = 2 * Math.PI;
// Plot the same 32 directional peaks that the original test uses for scoring.
const directions = 32;
const sectorAngle = tau / directions;
export const newSweep = () => new Float64Array(directions);

export function sampleSweep(sweep, x, y) {
  const radius = Math.hypot(x, y);
  if (!Number.isFinite(radius) || radius < 0.2) return;
  const index = (Math.round(Math.atan2(y, x) / sectorAngle) + directions) % directions;
  sweep[index] = Math.max(sweep[index], radius);
}

export function sweepResult(peaks) {
  let count = 0, sum = 0, minimum = Infinity;
  for (const radius of peaks) {
    if (!radius) continue;
    sum += (1 - radius) ** 2;
    minimum = Math.min(minimum, radius);
    count++;
  }
  if (count < directions) return { count, error: null, minimum: null };
  return { count, error: 100 * Math.sqrt(sum / count), minimum: 100 * minimum };
}

function color(radius) {
  const d = Math.min(1, Math.abs(radius - 1) / .15) * 2;
  const rgb = d < 1 ? [40 + 150*d, 110 - 70*d, 230 - 40*d]
    : [190 + 65*(d-1), 40 - 20*(d-1), 190 - 160*(d-1)];
  return 'rgba(' + rgb.map(Math.floor).join(',') + ',0.45)';
}

// Both the calibration monitor and the full test use a 720 × 720 backing canvas.
export function drawSweep(ctx,sweep,x,y,range=1) {
  // Only the plot is magnified. Colour and scoring use the measured radii.
  const scale = 140 / range;
  ctx.setTransform(2,0,0,2,360,360);
  ctx.clearRect(-180,-180,360,360);
  const circle = (radius, stroke) => {
    ctx.beginPath();
    ctx.arc(0,0,radius,0,tau);
    ctx.strokeStyle = stroke;
    ctx.stroke();
  };
  const isLight = typeof document !== 'undefined' && document.body?.dataset?.ui === 'light';
  ctx.lineWidth = 1;
  circle(70, isLight ? '#1e2f4f2b' : '#ffffff25');
  ctx.beginPath();
  ctx.moveTo(-150,0); ctx.lineTo(150,0);
  ctx.moveTo(0,-150); ctx.lineTo(0,150);
  ctx.stroke();
  sweep.forEach((r, i) => {
    if (!r) return;
    const start = (i - 0.5) * sectorAngle;
    ctx.beginPath();
    ctx.moveTo(0,0);
    const radius = range < 1 ? Math.min(140,scale*r) : scale*r;
    ctx.arc(0,0,radius,start+.0075,start+sectorAngle-.0075);
    ctx.closePath();
    ctx.fillStyle = color(r);
    ctx.fill();
  });
  ctx.lineWidth = 1.5;
  circle(140, isLight ? '#1e2f4f66' : '#ffffffad');
  if (x || y) {
    ctx.beginPath();
    ctx.moveTo(0,0); ctx.lineTo(scale*x,scale*y);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(scale*x,scale*y,6,0,tau);
    ctx.fillStyle = '#ef5350';
    ctx.fill();
  }
  return sweepResult(sweep);
}

function draw(view) {
  const { ctx, sweep, x, y } = view;
  const { error, count, minimum } = drawSweep(ctx,sweep,x,y);
  view.score.textContent = error === null ? '—' : error.toFixed(1) + '%';
  view.count.textContent = count + ' / ' + directions + ' directions';
  view.minimum.textContent = 'Min reach ' + (minimum === null ? '—' : minimum.toFixed(1) + '%');
  view.axes.textContent = 'X ' + x.toFixed(3) + '   Y ' + y.toFixed(3);
}

export function mountOuterTest(root, trace) {
  root.innerHTML = `
    <div class="outer-tools">
      <p>Slowly spin each stick along the outer rim until all ${directions} directions fill in.</p>
      <span role="status"></span>
      <button class="button button-outline" type="button" data-clear>Clear</button>
      <button class="button button-accent" type="button" data-toggle>Start Test</button>
    </div>
    <div class="outer-pair">
      ${['Left Stick','Right Stick'].map(label => `
        <figure>
          <figcaption>${label}<span></span></figcaption>
          <div class="outer-plot">
            <canvas width="720" height="720" aria-label="${label} outer rim sweep"></canvas>
            <div>Outer Rim Error<strong></strong><span></span></div>
          </div>
          <output></output>
        </figure>`).join('')}
    </div>
    <div class="outer-key">Radius Error <span>0%</span><i></i><span>15%+</span></div>`;
  const views = [...root.querySelectorAll('figure')].map(fig => ({
    ctx: fig.querySelector('canvas').getContext('2d'),
    axes: fig.querySelector('output'), count: fig.querySelector('figcaption span'),
    score: fig.querySelector('strong'), minimum: fig.querySelector('.outer-plot span')
  }));
  const button = root.querySelector('[data-toggle]');
  const status = root.querySelector('[role=status]');
  let running = false, frame, epoch, visible, source, lastReport;
  function setStatus(message) {
    if (status.textContent !== message) status.textContent = message;
  }
  function clear() {
    for (const view of views) {
      view.sweep = newSweep();
      view.x = view.y = 0;
      draw(view);
    }
    source = null;
    // A cached peak from before Start or Clear can mask a short direction.
    lastReport = running ? trace() : null;
    if (running) setStatus('Waiting for stick output');
  }
  function stop(message) {
    running = false;
    cancelAnimationFrame(frame);
    button.textContent = 'Start Test';
    setStatus(message);
  }
  function tick() {
    if (!running) return;
    frame = requestAnimationFrame(tick);
    if (document.hidden) return;
    const report = trace();
    if (report && report.generation === lastReport?.generation &&
        report.snapshotCycles === lastReport?.snapshotCycles) return;
    const pads = report === undefined ? getPads() : [usbGamepad(report)];
    const pad = pads.length === 1 && pads[0];
    if (!pad || pad.axes?.length < 4 || !pad.axes?.slice(0,4).every(Number.isFinite)) {
      if (source && report === undefined) clear();
      setStatus(pads.length > 1 ? 'Connect only one controller' : 'Waiting for stick output');
      return;
    }
    const id = pad.index + ':' + pad.id;
    if (source && source !== id) clear();
    source = id;
    lastReport = report;
    setStatus(report === undefined ? 'Testing · Gamepad' : 'Testing · USB');
    const axis = i => Math.max(-1,Math.min(1,pad.axes[i]));
    views.forEach((view,i) => {
      const x = axis(i*2), y = axis(i*2+1);
      if (view.x === x && view.y === y) return;
      view.x = x;
      view.y = y;
      sampleSweep(view.sweep,x,y);
      draw(view);
    });
  }
  button.onclick = () => {
    if (!visible) return;
    if (running) return stop('Test stopped');
    running = true;
    clear();
    button.textContent = 'Stop Test';
    tick();
  };
  root.querySelector('[data-clear]').onclick = () => {
    clear();
    if (!running) stop('Ready');
  };
  if (typeof MutationObserver !== 'undefined' && document.body) {
    new MutationObserver(() => {
      if (views.every(v => v.sweep)) views.forEach(draw);
    }).observe(document.body, { attributes: true, attributeFilter: ['data-ui'] });
  }
  return {
    get running() { return running; },
    show(open, session) {
      if (epoch !== session || (visible && !open)) {
        stop('Ready');
        clear();
      }
      epoch = session;
      visible = open;
    }
  };
}
