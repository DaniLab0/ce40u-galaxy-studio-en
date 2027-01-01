// Galaxy Studio 0.41 — CN-aligned shell enhancement (Light/Dark, sidebar, orbital cards, Quick-Tune)
// Wraps existing DOM controls non-destructively so all mirror features and safety guards keep working.

const THEME_KEY = 'galaxy-studio-theme';
const MODEL_KEY = 'galaxy-studio-model';

const ICONS = {
  grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 3v3m0 12v3M3 12h3m12 0h3"/><circle cx="12" cy="12" r="2.2"/></svg>',
  curve: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m7 16 4-5 4 2 5-7"/></svg>',
  feel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 21v-7m0-4V3m8 18v-9m0-4V3m8 18v-5m0-4V3M2 14h4m4-6h4m4 8h4"/></svg>',
  pad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="5"/><path d="M6 12h4m-2-2v4m7-2h.01m3-2h.01"/></svg>',
  light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6m-5 4h4M12 2a7 7 0 0 0-4 12.7c.7.6 1 1.4 1 2.3h6c0-.9.3-1.7 1-2.3A7 7 0 0 0 12 2Z"/></svg>',
  test: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 7-6-14-3 7H2"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4m0-11-6.8 4"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z"/></svg>',
  spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  fw: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4"/></svg>',
  zip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
  panel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M9 3v18"/></svg>',
  menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5L20 7"/></svg>',
  chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>'
};

function getInitialTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {}
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme, lightBtn, darkBtn) {
  document.body.dataset.ui = theme;
  try { localStorage.setItem(THEME_KEY, theme); } catch {}
  if (lightBtn) lightBtn.setAttribute('aria-pressed', String(theme === 'light'));
  if (darkBtn) darkBtn.setAttribute('aria-pressed', String(theme === 'dark'));
}

function mountStudioShell() {
  if (document.body.dataset.studioMounted) return;
  document.body.dataset.studioMounted = '1';
  document.body.classList.add('studio-has-rail');

  const appShell = document.querySelector('.app-shell');
  const main = appShell?.querySelector('main');
  const connectPanel = document.getElementById('connectPanel');
  if (!appShell || !main || !connectPanel) return;

  // Ambient backdrop FX
  const fx = document.createElement('div');
  fx.className = 'studio-backdrop-fx';
  fx.setAttribute('aria-hidden', 'true');
  document.body.prepend(fx);

  // Mobile rail backdrop
  const mobileBackdrop = document.createElement('div');
  mobileBackdrop.className = 'studio-rail-backdrop';
  mobileBackdrop.hidden = true;
  document.body.append(mobileBackdrop);

  // Sidebar
  const rail = document.createElement('aside');
  rail.className = 'studio-rail';
  rail.setAttribute('aria-label', 'Galaxy Studio Navigation');
  rail.innerHTML = `
    <button type="button" class="studio-brand" id="studioHomeBrand" aria-label="Galaxy Studio Overview">
      <img src="galaxy-logo.svg" width="38" height="38" alt="">
      <span class="studio-brand-text">Galaxy <b>Studio</b></span>
      <span class="studio-brand-ver">0.42</span>
    </button>
    <nav class="studio-nav" aria-label="Sections">
      <button type="button" class="studio-nav-btn" data-studio-nav="overview" aria-current="page">
        ${ICONS.grid}<span class="studio-nav-label">Device Overview</span>
      </button>
      <span class="studio-nav-section">Controller Tuning</span>
      <button type="button" class="studio-nav-btn" data-studio-nav="calibration">
        ${ICONS.cal}<span class="studio-nav-label">Calibration</span>
      </button>
      <button type="button" class="studio-nav-btn" data-studio-nav="sticks">
        ${ICONS.curve}<span class="studio-nav-label">Deadzone &amp; Curves</span>
      </button>
      <button type="button" class="studio-nav-btn" data-studio-nav="performance">
        ${ICONS.feel}<span class="studio-nav-label">Stick Feel</span>
      </button>
      <button type="button" class="studio-nav-btn" data-studio-nav="buttons">
        ${ICONS.pad}<span class="studio-nav-label">Buttons</span>
      </button>
      <span class="studio-nav-section">Device Tools</span>
      <button type="button" class="studio-nav-btn" data-studio-nav="lighting">
        ${ICONS.light}<span class="studio-nav-label">Lighting</span>
      </button>
      <button type="button" class="studio-nav-btn" data-studio-nav="test">
        ${ICONS.test}<span class="studio-nav-label">Input Test</span>
      </button>
      <button type="button" class="studio-nav-btn" data-studio-nav="share">
        ${ICONS.share}<span class="studio-nav-label">Share &amp; Backup</span>
      </button>
    </nav>
    <div class="studio-rail-foot">
      <button type="button" class="studio-foot-btn" data-studio-proxy="whatsNewToggle">
        ${ICONS.spark}<span class="studio-rail-foot-label">What&apos;s New</span>
      </button>
      <button type="button" class="studio-foot-btn" data-studio-proxy="allSettingsToggle">
        ${ICONS.list}<span class="studio-rail-foot-label">All Settings</span>
      </button>
      <button type="button" class="studio-foot-btn" data-studio-proxy="tuningGuideToggle">
        ${ICONS.book}<span class="studio-rail-foot-label">Tuning Guide</span>
      </button>
      <button type="button" class="studio-foot-btn is-accent" data-studio-proxy="externalFirmwareButton">
        ${ICONS.fw}<span class="studio-rail-foot-label">Official Updater &#8599;</span>
      </button>
      <button type="button" class="studio-foot-btn" data-studio-proxy="offlineDownloadButton">
        ${ICONS.zip}<span class="studio-rail-foot-label">Download Site (ZIP)</span>
      </button>
      <div class="studio-rail-footer-brand">Galaxy <span>&times;</span> Ralmia</div>
    </div>
  `;
  document.body.prepend(rail);

  // Sticky top header
  const topbar = document.createElement('header');
  topbar.className = 'studio-topbar';
  topbar.innerHTML = `
    <div class="studio-top-left">
      <button type="button" class="studio-icon-btn studio-mobile-menu" id="studioMobileMenu" aria-label="Open navigation">${ICONS.menu}</button>
      <button type="button" class="studio-icon-btn studio-collapse-btn" id="studioCollapseBtn" aria-label="Toggle sidebar">${ICONS.panel}</button>
      <span class="studio-vdiv"></span>
      <button type="button" class="studio-model-switch" id="studioModelSwitch" title="Switch selected controller model">
        ${ICONS.pad}<span id="studioModelLabel">CE40U</span>
      </button>
      <span class="studio-vdiv"></span>
      <div class="studio-profiles-bar" id="studioProfilesBar">
        <span>Profile</span>
        <div class="studio-profile-pills" role="group" aria-label="Profile slot">
          <button type="button" data-studio-slot="1" aria-pressed="true">1</button>
          <button type="button" data-studio-slot="2" aria-pressed="false">2</button>
          <button type="button" data-studio-slot="3" aria-pressed="false">3</button>
          <button type="button" data-studio-slot="4" aria-pressed="false">4</button>
        </div>
      </div>
    </div>
    <div class="studio-top-right" id="studioTopRight">
      <div class="studio-theme-toggle" role="group" aria-label="Color theme">
        <button type="button" id="studioThemeLight" aria-label="Light mode" aria-pressed="true">${ICONS.sun}</button>
        <button type="button" id="studioThemeDark" aria-label="Dark mode" aria-pressed="false">${ICONS.moon}</button>
      </div>
    </div>
  `;
  main.prepend(topbar);

  // Move live statusBadge & readOnlyLockButton into topbar (preserving all listeners)
  const topRight = topbar.querySelector('#studioTopRight');
  const statusBadge = document.getElementById('statusBadge');
  const lockBtn = document.getElementById('readOnlyLockButton');
  const restoreBtn = document.getElementById('restoreDefaults');
  const themeToggle = topbar.querySelector('#studioThemeLight').parentElement;
  if (restoreBtn) topRight.insertBefore(restoreBtn, themeToggle);
  if (statusBadge) topRight.insertBefore(statusBadge, themeToggle);
  if (lockBtn) topRight.insertBefore(lockBtn, themeToggle);

  // Theme setup & topbar offline preview note
  const lightBtn = topbar.querySelector('#studioThemeLight');
  const darkBtn = topbar.querySelector('#studioThemeDark');
  const previewNote = document.createElement('span');
  previewNote.id = 'studioPreviewNote';
  previewNote.className = 'studio-preview-note';
  previewNote.textContent = 'Offline preview · connect to save';
  previewNote.hidden = true;
  topRight.insertBefore(previewNote, themeToggle);
  applyTheme(getInitialTheme(), lightBtn, darkBtn);
  lightBtn.onclick = () => applyTheme('light', lightBtn, darkBtn);
  darkBtn.onclick = () => applyTheme('dark', lightBtn, darkBtn);

  // Sidebar collapse & mobile drawer
  const closeMobile = () => {
    document.body.classList.remove('studio-mobile-open');
    mobileBackdrop.hidden = true;
  };
  topbar.querySelector('#studioCollapseBtn').onclick = () => {
    document.body.classList.toggle('studio-collapsed');
  };
  topbar.querySelector('#studioMobileMenu').onclick = () => {
    const open = document.body.classList.toggle('studio-mobile-open');
    mobileBackdrop.hidden = !open;
  };
  mobileBackdrop.onclick = closeMobile;

  // Proxy footer actions straight to the existing mirror buttons
  rail.querySelectorAll('[data-studio-proxy]').forEach(btn => {
    btn.onclick = () => {
      closeMobile();
      document.getElementById(btn.dataset.studioProxy)?.click();
    };
  });

  // Model selection state (CE40U / ZDU01 / ZDDS4)
  const MODEL_LIST = ['CE40U', 'ZDU01', 'ZDDS4'];
  const MODEL_NAMES = { CE40U: 'Classic Equation', ZDU01: 'Ultimate Legend', ZDDS4: 'ZDDS4' };
  const MODEL_FULL = { CE40U: 'Classic Equation CE40U', ZDU01: 'Ultimate Legend ZDU01', ZDDS4: 'ZDDS4' };
  let selectedModel = 'CE40U';
  try {
    const saved = localStorage.getItem(MODEL_KEY);
    if (MODEL_LIST.includes(saved)) selectedModel = saved;
  } catch {}
  const modelLabel = topbar.querySelector('#studioModelLabel');

  // Enhance #connectPanel into CN's Overview layout (without breaking any IDs)
  const cards = Array.from(connectPanel.querySelectorAll('.pad-card'));
  const steps = document.getElementById('connectSteps');
  const hint = connectPanel.querySelector('[data-hint]');
  const offlineTest = document.getElementById('offlineTest');
  const offlineShare = document.getElementById('offlineShareCodes');

  const head = document.createElement('div');
  head.className = 'studio-overview-head';
  head.innerHTML = `
    <div>
      <h1>Device Overview</h1>
      <p id="studioOverviewSub">Switch to <strong>XBOX mode</strong>, connect via USB data cable, and select your controller. Unlock Read-Only Lock before applying changes. <button type="button" class="studio-inline-link" id="studioGuideLink" aria-haspopup="dialog" aria-controls="connectionGuideDialog">Connection Guide &#8599;</button></p>
    </div>
    <div class="studio-device-actions">
      <button type="button" class="studio-pill-btn" data-ov-proxy="externalFirmwareButton">${ICONS.fw} Official Updater &#8599;</button>
      <button type="button" class="studio-pill-btn" data-ov-proxy="offlineDownloadButton">${ICONS.zip} Download Site (ZIP)</button>
    </div>
  `;
  head.querySelectorAll('[data-ov-proxy]').forEach(btn => {
    btn.onclick = () => document.getElementById(btn.dataset.ovProxy)?.click();
  });
  if (steps) steps.hidden = true;

  // Connection Guide dialog matching CN's concise 3-step + troubleshooting layout
  const guideDialog = document.createElement('dialog');
  guideDialog.id = 'connectionGuideDialog';
  guideDialog.className = 'studio-guide-dialog';
  guideDialog.setAttribute('aria-labelledby', 'studioGuideTitle');
  guideDialog.innerHTML = `
    <div class="sg-head">
      <div>
        <h2 id="studioGuideTitle">Connection Guide</h2>
        <p class="sg-sub">Quick steps to connect, manage profiles, and troubleshoot USB detection.</p>
      </div>
      <button type="button" class="sg-close" id="studioGuideClose" aria-label="Close guide">&times;</button>
    </div>
    <ol class="sg-steps">
      <li>
        <span class="sg-num">1</span>
        <div>
          <strong>Connect Controller</strong>
          <p>Switch to <strong>XBOX mode</strong> and connect directly with a <strong>USB data cable</strong>. Choose your controller below, then select it in the browser popup.</p>
          <div class="sg-devices">
            <button type="button" data-sg-connect="CE40U">
              <img src="ce40u-front.png" alt="">
              <span><b>CE40U</b><small>Connect &#8594;</small></span>
            </button>
            <button type="button" data-sg-connect="ZDU01">
              <img src="legend-front.png" alt="">
              <span><b>Ultimate Legend</b><small>Connect &#8594;</small></span>
            </button>
            <button type="button" data-sg-connect="ZDDS4">
              <img src="zdds4-front.png" alt="">
              <span><b>ZDDS4</b><small>Connect &#8594;</small></span>
            </button>
          </div>
        </div>
      </li>
      <li>
        <span class="sg-num">2</span>
        <div>
          <strong>Switch &amp; Save Profiles</strong>
          <p>Use the <strong>Profile 1&ndash;4</strong> bar at the top (or Stick Feel &rarr; Profiles) to switch slots. Always wait for save confirmation before unplugging. On CE40U, picking an empty slot copies your active settings; on Legend, empty slots label whether they copy stick feel or the full profile.</p>
        </div>
      </li>
      <li>
        <span class="sg-num">3</span>
        <div>
          <div class="sg-row-head">
            <strong>Check Controller Input</strong>
            <button type="button" class="studio-inline-link" id="studioGuideInputTest">Input Test &#8594;</button>
          </div>
          <p>Move both sticks, press triggers gently, and confirm buttons highlight before playing. You can browse tabs anytime offline without a controller plugged in.</p>
        </div>
      </li>
    </ol>
    <details class="sg-trouble">
      <summary>Can&rsquo;t find your controller?</summary>
      <p>Close any other controller configurator tabs and keep only <strong>one controller</strong> plugged in. Verify it is in <strong>XBOX mode</strong> and try a different data-capable USB cable.</p>
      <p>If the browser blocked access, click the <strong>site settings icon left of the address bar</strong> and allow HID / USB device access, then reload.</p>
    </details>
    <div class="sg-foot">
      <button type="button" class="button button-outline" id="studioGuideDone">Got it</button>
    </div>
  `;
  document.body.append(guideDialog);

  const openGuide = () => {
    if (!guideDialog.open) guideDialog.showModal();
  };
  head.querySelector('#studioGuideLink').onclick = openGuide;
  guideDialog.querySelector('#studioGuideClose').onclick = () => guideDialog.close();
  guideDialog.querySelector('#studioGuideDone').onclick = () => guideDialog.close();
  guideDialog.addEventListener('click', ev => {
    if (ev.target === guideDialog) guideDialog.close();
  });
  guideDialog.querySelector('#studioGuideInputTest').onclick = () => {
    guideDialog.close();
    navigate('test');
  };
  guideDialog.querySelectorAll('[data-sg-connect]').forEach(btn => {
    btn.onclick = () => {
      const code = btn.dataset.sgConnect;
      setSelectedModel(code);
      guideDialog.close();
      const targetBtn = document.getElementById(
        code === 'ZDDS4' ? 'zdds4Connect' : code === 'ZDU01' ? 'legendConnect' : 'connectButton'
      );
      if (targetBtn && !targetBtn.disabled) targetBtn.click();
    };
  });

  const pair = document.createElement('div');
  pair.className = 'studio-pair';

  cards.forEach((card, idx) => {
    const isZdds4 = !!card.querySelector('#zdds4Title');
    const isLegend = !isZdds4 && (idx === 1 || !!card.querySelector('#legendTitle'));
    const code = isZdds4 ? 'ZDDS4' : isLegend ? 'ZDU01' : 'CE40U';
    card.dataset.model = code;
    const img = card.querySelector('img');
    const h1 = card.querySelector('h1');

    const cardHead = document.createElement('div');
    cardHead.className = 'studio-card-head';
    const titleWrap = document.createElement('div');
    if (h1) titleWrap.append(h1);
    const codeEl = document.createElement('span');
    codeEl.className = 'studio-model-code';
    codeEl.textContent = code;
    titleWrap.append(codeEl);

    const dot = document.createElement('span');
    dot.className = 'studio-choice-dot';
    dot.setAttribute('aria-hidden', 'true');
    dot.innerHTML = ICONS.check;
    cardHead.append(titleWrap, dot);

    const scene = document.createElement('div');
    scene.className = 'studio-scene';
    const outerOrbit = document.createElement('span');
    outerOrbit.className = 'studio-orbit is-outer';
    outerOrbit.setAttribute('aria-hidden', 'true');
    const innerOrbit = document.createElement('span');
    innerOrbit.className = 'studio-orbit';
    innerOrbit.setAttribute('aria-hidden', 'true');
    scene.append(outerOrbit, innerOrbit);
    if (img) scene.append(img);

    card.prepend(scene);
    card.prepend(cardHead);
    card.addEventListener('click', ev => {
      if (ev.target.closest('button')) return;
      setSelectedModel(code);
    });
    pair.append(card);
  });

  // Wire ZDDS4 Connect button (Stock ZDDS4 viewer or Galaxy 0.42 D4 handoff)
  const zdds4Btn = document.getElementById('zdds4Connect');
  const zdds4Host = document.getElementById('zdds4StockHost');
  let zdds4Stock = null;
  if (zdds4Btn && zdds4Host) {
    zdds4Btn.addEventListener('click', async ev => {
      ev.stopPropagation();
      setSelectedModel('ZDDS4');
      if (!('hid' in navigator)) {
        const toast = document.getElementById('toast');
        if (toast) {
          toast.textContent = 'WebHID requires Chrome, Edge, or another Chromium browser.';
          toast.hidden = false;
        }
        return;
      }
      try {
        const mod = await import('./zdds4-stock.js?v=48');
        const devices = await navigator.hid.requestDevice({
          filters: [mod.ZDDS4_STOCK_FILTER, mod.ZDDS4_GALAXY_FILTER]
        });
        if (!devices.length) return;
        const dev = devices[0];
        if (mod.isStockZdds4Device(dev)) {
          zdds4Stock ??= mod.mountZdds4Stock(zdds4Host, {
            onClose: () => {
              connectPanel.hidden = false;
              zdds4Host.hidden = true;
            },
            onOpenUpdater: () => document.getElementById('externalFirmwareButton')?.click()
          });
          connectPanel.hidden = true;
          zdds4Host.hidden = false;
          await zdds4Stock.connect(dev);
        } else {
          // Galaxy ZDDS4 (D42-D45) uses the existing Legend/Galaxy WebHID pipeline
          const legendBtn = document.getElementById('legendConnect');
          if (legendBtn && !legendBtn.disabled) legendBtn.click();
        }
      } catch (err) {
        connectPanel.hidden = false;
        zdds4Host.hidden = true;
        const toast = document.getElementById('toast');
        if (toast) {
          toast.textContent = err?.message || 'Could not connect ZDDS4.';
          toast.hidden = false;
          setTimeout(() => { toast.hidden = true; }, 4500);
        }
      }
    });
  }

  const extras = document.createElement('div');
  extras.className = 'studio-overview-extras';
  if (offlineTest) extras.append(offlineTest);
  if (offlineShare) extras.append(offlineShare);

  const quickTitle = document.createElement('h2');
  quickTitle.className = 'studio-quick-title';
  quickTitle.textContent = 'Quick Tune';

  const quick = document.createElement('div');
  quick.className = 'studio-quick';
  quick.innerHTML = `
    <button type="button" class="studio-quick-card" data-studio-quick="performance">
      <span class="studio-quick-icon">${ICONS.feel}</span>
      <span class="studio-quick-body">
        <strong>Stick Feel</strong>
        <small>Grades A–H, sampling &amp; anti-snapback</small>
      </span>
      <span class="studio-quick-chev">${ICONS.chev}</span>
    </button>
    <button type="button" class="studio-quick-card is-violet" data-studio-quick="buttons">
      <span class="studio-quick-icon">${ICONS.pad}</span>
      <span class="studio-quick-body">
        <strong>Button Mapping</strong>
        <small>Remaps, combos, macros &amp; turbo</small>
      </span>
      <span class="studio-quick-chev">${ICONS.chev}</span>
    </button>
    <button type="button" class="studio-quick-card is-green" data-studio-quick="test">
      <span class="studio-quick-icon">${ICONS.test}</span>
      <span class="studio-quick-body">
        <strong>Input Test</strong>
        <small>Buttons, triggers &amp; stick outer rim</small>
      </span>
      <span class="studio-quick-chev">${ICONS.chev}</span>
    </button>
  `;

  connectPanel.prepend(quick);
  connectPanel.prepend(quickTitle);
  connectPanel.prepend(extras);
  if (hint) connectPanel.prepend(hint);
  connectPanel.prepend(pair);
  connectPanel.prepend(head);

  function setSelectedModel(code) {
    selectedModel = code;
    try { localStorage.setItem(MODEL_KEY, code); } catch {}
    modelLabel.textContent = MODEL_NAMES[code] || code;
    cards.forEach(card => card.classList.toggle('is-selected', card.dataset.model === code));
  }
  setSelectedModel(selectedModel);

  topbar.querySelector('#studioModelSwitch').onclick = () => {
    const idx = MODEL_LIST.indexOf(selectedModel);
    setSelectedModel(MODEL_LIST[(idx + 1) % MODEL_LIST.length]);
    const sub = document.getElementById('studioCalSub');
    if (sub) {
      sub.textContent = `${MODEL_FULL[selectedModel] || selectedModel} · Connect your controller to start calibration.`;
    }
  };

  // Profile 1–4 topbar switcher proxies into active #u2Profiles slot buttons when present
  const slotBtns = Array.from(topbar.querySelectorAll('[data-studio-slot]'));
  slotBtns.forEach(btn => {
    btn.onclick = () => {
      const slot = btn.dataset.studioSlot;
      const real = document.querySelector(`#u2Profiles [data-slot="${slot}"], #u2Profiles .slot-grid button:nth-child(${slot})`);
      if (real && !real.disabled) real.click();
      else navigate('performance');
    };
  });

  // Sync navigation between sidebar & real workbench-tabs
  function setActiveNav(key) {
    rail.querySelectorAll('.studio-nav-btn').forEach(btn => {
      const isCur = btn.dataset.studioNav === key;
      if (isCur && btn.getAttribute('aria-current') !== 'page') btn.setAttribute('aria-current', 'page');
      else if (!isCur && btn.hasAttribute('aria-current')) btn.removeAttribute('aria-current');
    });
  }

  function navigate(target) {
    closeMobile();
    window.dispatchEvent(new CustomEvent('studio:browse', { detail: { target } }));
    syncState();
  }

  rail.querySelector('#studioHomeBrand').onclick = () => navigate('overview');
  rail.querySelectorAll('.studio-nav-btn').forEach(btn => {
    btn.onclick = () => navigate(btn.dataset.studioNav);
  });
  quick.querySelectorAll('[data-studio-quick]').forEach(btn => {
    btn.onclick = () => navigate(btn.dataset.studioQuick);
  });

  // Wire Share Codes JSON Config Backup proxies to real #importButton / #exportButton / My Presets
  function bindJsonProxies() {
    const jImp = document.getElementById('scJsonImportBtn');
    const jExp = document.getElementById('scJsonExportBtn');
    const jPre = document.getElementById('scOpenPresetsBtn');
    const realImp = document.getElementById('importButton');
    const realExp = document.getElementById('exportButton');
    if (jImp && realImp && !jImp.dataset.bound) {
      jImp.dataset.bound = '1';
      jImp.onclick = () => realImp.click();
    }
    if (jExp && realExp && !jExp.dataset.bound) {
      jExp.dataset.bound = '1';
      jExp.onclick = () => realExp.click();
    }
    if (jPre && !jPre.dataset.bound) {
      jPre.dataset.bound = '1';
      jPre.onclick = () => {
        document.querySelector('[data-workbench-page="buttons"]')?.click();
        document.querySelector('[data-page="personal"]')?.click();
      };
    }
    if (jImp && realImp && jImp.disabled !== realImp.disabled) jImp.disabled = realImp.disabled;
    if (jExp && realExp && jExp.disabled !== realExp.disabled) jExp.disabled = realExp.disabled;
  }

  // Mount CN-aligned Calibration Guide for offline Calibration browsing
  const outerTestEl = document.getElementById('outerTest');
  const CAL_GUIDES = [
    {
      title: 'Factory Calibration',
      hint: 'Best first step after stick swaps or short outer reach',
      note: 'Completing Factory Calibration resets Custom Center, Advanced Center, and measured outer rim data across all 4 profiles.',
      steps: [
        ['Release both sticks', 'Place the controller flat on a desk, open Factory Calibration, and click Start Calibration.'],
        ['Trace the outer rim', 'Slowly rotate both sticks 3 full circles while lightly riding the edge ring the whole way around.'],
        ['Release and verify', 'Let both sticks return naturally to center, click Finish Calibration, and wait for the readback check.']
      ],
      cta: 'Check Actual Output →'
    },
    {
      title: 'Advanced Calibration',
      hint: 'Fine-tune recentering and reach in each direction',
      note: 'Passing the first two stages is enough for normal play. The later reach stages depend heavily on the physical stick hardware.',
      steps: [
        ['Resting center', 'Lay the controller flat, let go of both sticks, and hold still for 2 seconds.'],
        ['4-way recentering', 'Push both sticks together right, up, left, and down as prompted, releasing cleanly between each direction.'],
        ['4-way edge endpoints', 'Push to the outer ring in the same order and hold steady until the next prompt appears.'],
        ['8-way outer sweep', 'Slowly circle both sticks along the rim twice (~4 seconds per loop), then release when prompted.']
      ],
      cta: 'Check Actual Output →'
    },
    {
      title: 'Custom Center',
      hint: 'Offset the resting zero point independently per stick',
      note: 'Connect your controller to sample resting drift, then click Confirm Save to store the offset into the active profile.',
      steps: [
        ['Select a stick', 'Open Custom Center and choose Left Stick or Right Stick.'],
        ['Sample and zero out', 'With both sticks released, click One-Click Zero and wait roughly 2 seconds while it captures.'],
        ['Fine-tune target', 'Zoom in and drag the target dot, or enter X / Y percentages directly to check predicted output.']
      ],
      cta: 'Check Actual Output →'
    },
    {
      title: 'Trigger Calibration',
      hint: 'Verify LT and RT rest and full-pull travel',
      note: 'Trigger calibration applies across all profiles. Per-profile trigger deadzones remain independent.',
      steps: [
        ['Release fully', 'Set both triggers to full-travel mode, release LT and RT completely, and click Start Calibration.'],
        ['Pull to the stop', 'Pull LT and RT fully 3 times each, pausing briefly at the bottom before releasing all the way.'],
        ['Confirm output', 'Finish capture when prompted and verify both triggers read 0% at rest and 100% fully pressed.']
      ],
      cta: 'Check Actual Output →'
    }
  ];
  let calMode = 'guide';
  let calIndex = 0;
  let calWrap = null;
  let calSubLabel = null;
  let calGuideList = null;
  let calGuideDetail = null;
  let calTabBtns = [];

  let lastCalKey = '';
  const renderCalGuide = () => {
    if (!calWrap) return;
    const nextKey = `${selectedModel}|${calMode}|${calIndex}`;
    if (nextKey === lastCalKey) return;
    lastCalKey = nextKey;
    if (calSubLabel) {
      const name = selectedModel === 'ZDU01' ? 'Ultimate Legend ZDU01' : 'Classic Equation CE40U';
      const nextSub = `${name} · Connect your controller to start calibration.`;
      if (calSubLabel.textContent !== nextSub) calSubLabel.textContent = nextSub;
    }
    calTabBtns.forEach(btn => {
      const active = btn.dataset.calMode === calMode;
      const str = String(active);
      if (btn.getAttribute('aria-pressed') !== str) btn.setAttribute('aria-pressed', str);
      if (btn.classList.contains('is-active') !== active) btn.classList.toggle('is-active', active);
    });
    if (calGuideList) {
      calGuideList.querySelectorAll('button').forEach((btn, i) => {
        const str = String(i === calIndex);
        if (btn.getAttribute('aria-pressed') !== str) btn.setAttribute('aria-pressed', str);
      });
    }
    if (calGuideDetail) {
      const item = CAL_GUIDES[calIndex];
      calGuideDetail.innerHTML = `
        <h2>${item.title}</h2>
        <p class="scg-note">${item.note}</p>
        <ol class="scg-steps">
          ${item.steps.map(([headTxt, bodyTxt]) => `<li><b>${headTxt}</b><p>${bodyTxt}</p></li>`).join('')}
        </ol>
        <button type="button" class="scg-cta" data-cal-go-outer>${item.cta}</button>
      `;
      calGuideDetail.querySelector('[data-cal-go-outer]')?.addEventListener('click', () => {
        calMode = 'outer';
        syncState();
      });
    }
    const calPanel = calWrap.querySelector('#studioCalGuide');
    const hideGuide = calMode !== 'guide';
    if (calPanel && calPanel.hidden !== hideGuide) calPanel.hidden = hideGuide;
    const hideOuter = calMode === 'guide';
    if (outerTestEl && outerTestEl.classList.contains('studio-cal-hidden') !== hideOuter) {
      outerTestEl.classList.toggle('studio-cal-hidden', hideOuter);
    }
  };

  if (outerTestEl && outerTestEl.parentElement) {
    calWrap = document.createElement('div');
    calWrap.id = 'studioCalOffline';
    calWrap.hidden = true;
    calWrap.innerHTML = `
      <div class="studio-cal-tabs" role="tablist" aria-label="Calibration sections">
        <button type="button" data-cal-mode="guide" aria-pressed="true" class="is-active">Calibration Guide</button>
        <button type="button" data-cal-mode="outer" aria-pressed="false">Outer Rim Test</button>
      </div>
      <section id="studioCalGuide" class="scg-root">
        <div class="scg-head">
          <h1>Calibration Guide</h1>
          <p id="studioCalSub"></p>
        </div>
        <div class="scg-layout">
          <div class="scg-list">
            ${CAL_GUIDES.map((g, i) => `
              <button type="button" data-cal-idx="${i}" aria-pressed="${i === 0}">
                <span class="scg-icon" aria-hidden="true">${i === 0 ? ICONS.cal : i === 1 ? ICONS.feel : i === 2 ? ICONS.test : ICONS.pad}</span>
                <span class="scg-text"><b>${g.title}</b><small>${g.hint}</small></span>
                <span class="scg-chev" aria-hidden="true">${ICONS.chev}</span>
              </button>
            `).join('')}
          </div>
          <section class="scg-detail" id="studioCalDetail"></section>
        </div>
      </section>
    `;
    outerTestEl.parentElement.insertBefore(calWrap, outerTestEl);
    calSubLabel = calWrap.querySelector('#studioCalSub');
    calGuideList = calWrap.querySelector('.scg-list');
    calGuideDetail = calWrap.querySelector('#studioCalDetail');
    calTabBtns = Array.from(calWrap.querySelectorAll('[data-cal-mode]'));
    calTabBtns.forEach(btn => {
      btn.onclick = () => {
        calMode = btn.dataset.calMode;
        syncState();
      };
    });
    calGuideList.querySelectorAll('[data-cal-idx]').forEach(btn => {
      btn.onclick = () => {
        calIndex = Number(btn.dataset.calIdx);
        renderCalGuide();
      };
    });
  }

  // Keep nav highlight, repair button (+ its ? badge), preview note, and JSON backup buttons synced
  let syncing = false;
  let observer = null;
  const syncState = () => {
    if (syncing) return;
    syncing = true;
    try {
      bindJsonProxies();
      // Move #repairConnection (and its paired ? tooltip badge) together into overview actions
      const repairBtn = document.getElementById('repairConnection');
      const actions = head.querySelector('.studio-device-actions');
      if (repairBtn && actions && repairBtn.parentElement !== actions) {
        const next = repairBtn.nextElementSibling;
        actions.append(repairBtn);
        if (next?.classList.contains('ht-btn')) actions.append(next);
      }
      // Show subtle offline preview pill when browsing tabs without a controller
      const statusText = statusBadge?.querySelector('span')?.textContent || '';
      const isOfflinePreview = connectPanel.hidden && statusText === 'Disconnected';
      if (previewNote.hidden === isOfflinePreview) previewNote.hidden = !isOfflinePreview;
      // Offline Calibration Guide toggle vs live Outer Rim Test
      const page = document.body.dataset.studioPage;
      const showOfflineCal = isOfflinePreview && page === 'outerTest';
      if (calWrap) {
        if (calWrap.hidden === showOfflineCal) calWrap.hidden = !showOfflineCal;
        if (document.body.classList.contains('studio-cal-offline') !== showOfflineCal) {
          document.body.classList.toggle('studio-cal-offline', showOfflineCal);
        }
        if (showOfflineCal) {
          renderCalGuide();
          const calPanel = calWrap.querySelector('#studioCalGuide');
          const hideGuide = calMode !== 'guide';
          if (calPanel && calPanel.hidden !== hideGuide) calPanel.hidden = hideGuide;
          const hideOuter = calMode === 'guide';
          if (outerTestEl && outerTestEl.classList.contains('studio-cal-hidden') !== hideOuter) {
            outerTestEl.classList.toggle('studio-cal-hidden', hideOuter);
          }
        } else if (outerTestEl && outerTestEl.classList.contains('studio-cal-hidden')) {
          outerTestEl.classList.remove('studio-cal-hidden');
        }
      }
      // Keep profile slot bar synced when #u2Profiles exists
      const profilesBar = topbar.querySelector('#studioProfilesBar');
      const slotButtons = Array.from(document.querySelectorAll('#u2Profiles [data-slot]'));
      if (profilesBar) {
        slotBtns.forEach(btn => {
          const idx = btn.dataset.studioSlot;
          const match = slotButtons.find(el => el.dataset.slot === idx);
          const pressed = match ? match.getAttribute('aria-pressed') === 'true' || match.classList.contains('is-active') : idx === '1';
          if (btn.getAttribute('aria-pressed') !== String(pressed)) btn.setAttribute('aria-pressed', String(pressed));
        });
      }
      // Keep Left=Blue / Right=Violet active-side attribute & live Trigger Deadzone travel bar synced
      const stickPageEl = document.getElementById('stickPage');
      if (stickPageEl) {
        const rightSel = stickPageEl.querySelector('[data-stick="right"]')?.getAttribute('aria-pressed') === 'true';
        const side = rightSel ? 'right' : 'left';
        if (stickPageEl.dataset.activeSide !== side) stickPageEl.dataset.activeSide = side;
      }
      const trigPageEl = document.getElementById('triggerPage');
      if (trigPageEl) {
        const rightTrig = trigPageEl.querySelector('[data-trigger="right"]')?.getAttribute('aria-pressed') === 'true';
        const side = rightTrig ? 'right' : 'left';
        if (trigPageEl.dataset.activeSide !== side) trigPageEl.dataset.activeSide = side;
        syncTriggerBar();
      }
      // Sync active sidebar button (including Input Test)
      if (connectPanel.hidden) {
        if (page === 'buttonTest') {
          setActiveNav('test');
        } else {
          const selectedTab = document.querySelector('.workbench-tabs button.selected, .workbench-tabs button.active, .workbench-tabs button[aria-current="page"]');
          const activeKey = selectedTab?.dataset.workbenchPage;
          if (activeKey) setActiveNav(activeKey);
        }
      } else {
        setActiveNav('overview');
      }
    } finally {
      if (observer) observer.takeRecords();
      syncing = false;
    }
  };

  // CN-style Trigger Deadzone live effective-travel bar
  const trigPageInit = document.getElementById('triggerPage');
  let trigBarLabel = null;
  let trigBarFill = null;
  const syncTriggerBar = () => {
    if (!trigBarLabel || !trigBarFill) return;
    const tIn = document.getElementById('triggerInner');
    const tOut = document.getElementById('triggerOuter');
    const start = Math.max(0, Math.min(99, Number(tIn?.value || 0)));
    const end = Math.max(0, Math.min(99, Number(tOut?.value || 0)));
    const stopPct = Math.max(start, 100 - end);
    const label = `${start}% – ${stopPct}%`;
    if (trigBarLabel.textContent !== label) trigBarLabel.textContent = label;
    const leftVal = `${start}%`;
    const rightVal = `${Math.max(0, 100 - stopPct)}%`;
    if (trigBarFill.style.left !== leftVal) trigBarFill.style.left = leftVal;
    if (trigBarFill.style.right !== rightVal) trigBarFill.style.right = rightVal;
  };
  if (trigPageInit && !trigPageInit.querySelector('.studio-trig-bar')) {
    const fields = trigPageInit.querySelector('.settings-fields');
    if (fields) {
      const bar = document.createElement('div');
      bar.className = 'studio-trig-bar';
      bar.innerHTML = '<div class="studio-trig-head"><span>Effective travel</span><strong id="studioTrigRange">0% – 100%</strong></div><div class="studio-trig-track"><i id="studioTrigFill"></i></div>';
      trigPageInit.insertBefore(bar, fields);
      trigBarLabel = bar.querySelector('#studioTrigRange');
      trigBarFill = bar.querySelector('#studioTrigFill');
      syncTriggerBar();
    }
  }

  // Keep --progress synced on range inputs so Firefox & Chromium always render crisp fill tracks
  const syncRangeProgress = el => {
    if (!el || el.type !== 'range') return;
    const min = Number(el.min || 0);
    const max = Number(el.max || 100);
    const val = Number(el.value || 0);
    const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
    const next = `${pct}%`;
    if (el.style.getPropertyValue('--progress') !== next) el.style.setProperty('--progress', next);
  };
  document.querySelectorAll('input[type="range"]').forEach(syncRangeProgress);
  document.addEventListener('input', ev => {
    if (ev.target?.matches?.('input[type="range"]')) {
      syncRangeProgress(ev.target);
      if (ev.target.id === 'triggerInner' || ev.target.id === 'triggerOuter') syncTriggerBar();
    } else if (ev.target?.id === 'triggerInnerNumber' || ev.target?.id === 'triggerOuterNumber') {
      requestAnimationFrame(syncTriggerBar);
    }
  });
  document.addEventListener('change', ev => {
    if (ev.target?.matches?.('input[type="range"]')) syncRangeProgress(ev.target);
    if (ev.target?.id === 'triggerInner' || ev.target?.id === 'triggerOuter' || ev.target?.id === 'triggerInnerNumber' || ev.target?.id === 'triggerOuterNumber') syncTriggerBar();
  });

  observer = new MutationObserver(() => syncState());
  syncState();
  observer.observe(main, { attributes: true, subtree: true, attributeFilter: ['hidden', 'disabled', 'class', 'aria-selected', 'aria-current', 'data-studio-page'] });
  observer.observe(document.body, { attributes: true, attributeFilter: ['data-studio-page', 'class'] });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountStudioShell, { once: true });
} else {
  mountStudioShell();
}
