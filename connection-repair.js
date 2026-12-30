import { IAP_DEVICE } from './u2-iap-update.js?v=39';

// Both controllers share their USB IDs. Never forget unrelated gamepads or
// upgrade interfaces, even if the user previously allowed them on this site.
const filters = [
  {vendorId: 0x413d, productId: 0x2104},
  {vendorId: 0x413d, productId: 0xce05, usagePage: 0xff40, usage: 4}
];

export function mountConnectionRepair({isBoard, available, reset, connect}) {
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'repairConnection';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', 'connectionRepair');
  button.innerHTML = 'Connection trouble? <strong>Repair</strong>';
  document.querySelector('#connectPanel [data-hint]')?.before(button);

  const dialog = document.createElement('dialog');
  dialog.id = 'connectionRepair';
  dialog.setAttribute('aria-labelledby', 'repairTitle');
  dialog.setAttribute('aria-describedby', 'repairStatus');
  dialog.innerHTML = `
    <h2 id="repairTitle">Repair Controller Connection</h2>
    <p id="repairStatus" role="status"></p>
    <button type="button" data-missing hidden>My controller isn't listed</button>
    <div class="repair-actions">
      <button type="button" class="button button-outline" data-cancel>Cancel</button>
      <button type="button" class="button button-accent" data-retry>Clear Permission &amp; Reconnect</button>
    </div>`;
  document.body.append(dialog);
  const status = dialog.querySelector('#repairStatus');
  const cancel = dialog.querySelector('[data-cancel]');
  const retry = dialog.querySelector('[data-retry]');
  const missing = dialog.querySelector('[data-missing]');
  let busy = false;
  let pickOnly = false;

  function eligible(device) {
    return isBoard(device) || (device.vendorId === 0x413d && device.productId === 0x2104);
  }

  function failed(message) {
    status.textContent = message;
    missing.hidden = true;
    retry.textContent = 'Try Again';
  }

  function noSelection() {
    status.textContent = 'No controller selected. Check your USB cable, switch to XBOX mode, and pick the controller from the list.';
    retry.textContent = 'Select Controller';
    missing.hidden = false;
  }

  function waitForUpgrade() {
    status.textContent = 'Controller appears to be in update mode. Wait for any update to finish and exit update mode before retrying.';
    retry.textContent = 'Check Again';
    return false;
  }

  async function clearPermission() {
    const devices = await navigator.hid.getDevices();
    if (devices.some(d =>
      (d.vendorId === IAP_DEVICE.vendorId && d.productId === IAP_DEVICE.productId) ||
      (d.vendorId === 0x413d && d.productId === 0xce52))) return waitForUpgrade();
    if (pickOnly) return true;
    const candidates = devices.filter(eligible);
    if (candidates.length > 1) {
      status.textContent = 'Multiple controllers detected. Unplug extra controllers and retry with only one connected.';
      return false;
    }
    await reset();
    const previous = candidates[0];
    if (!previous) return true;
    if (previous.opened) await previous.close();
    if (typeof previous.forget !== 'function') {
      status.textContent = 'Click the site settings icon in your address bar, remove this controller permission, then click Select Controller.';
      pickOnly = true;
      retry.textContent = 'Select Controller';
      return false;
    }
    await previous.forget();
    return true;
  }

  async function repair() {
    // Use the same lock as the firmware writer in other tabs. Release it
    // before waiting for the user to select a controller.
    const ready = navigator.locks
      ? await navigator.locks.request('ce40u-update', {ifAvailable: true},
        lock => lock ? clearPermission() : waitForUpgrade())
      : await clearPermission();
    if (!ready) return;
    pickOnly = true;
    if (navigator.userActivation?.isActive === false) {
      retry.textContent = 'Select Controller';
      status.textContent = 'Click Select Controller to re-allow access.';
      return;
    }
    status.textContent = 'Pick your controller in the browser popup and click Connect.';
    let devices;
    try {
      devices = await navigator.hid.requestDevice({filters});
    } catch (error) {
      if (error.name === 'NotFoundError') return noSelection();
      throw error;
    }
    if (!devices.length) return noSelection();
    const selected = devices.find(isBoard) || devices.find(eligible);
    pickOnly = false;
    if (!selected) {
      status.textContent = 'Select Classic Equation Ultra or Ultimate Legend in XBOX mode and retry.';
      return;
    }
    status.textContent = 'Identifying controller…';
    if (await connect(selected)) {
      dialog.close();
      return;
    }
    failed('Still unable to connect. Close other controller apps and try a different USB port.');
  }

  button.onclick = () => {
    if (!available() || dialog.open) return;
    pickOnly = false;
    missing.hidden = true;
    retry.hidden = !navigator.hid;
    status.textContent = navigator.hid
      ? 'Connect only one controller in XBOX mode. Continuing clears this site’s saved USB permission for it so you can re-select it cleanly.'
      : 'This browser does not support WebHID. Open Galaxy Studio in Chrome or Edge on desktop to reconnect your controller.';
    retry.textContent = 'Clear Permission & Reconnect';
    dialog.showModal();
  };
  cancel.onclick = () => dialog.close();
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  missing.onclick = () => failed('Connect directly with a data-capable USB cable in XBOX mode and try again.');
  retry.onclick = async () => {
    if (busy || !available()) return;
    busy = cancel.disabled = retry.disabled = true;
    missing.hidden = true;
    status.textContent = 'Checking connection…';
    try {
      await repair();
    } catch (error) {
      pickOnly = false;
      failed(error.name === 'NotAllowedError' || error.name === 'SecurityError'
        ? 'Browser blocked access. Allow controller permission in site settings and retry.'
        : 'Connection reset failed. Close other Galaxy Studio tabs and replug the controller.');
    } finally {
      busy = cancel.disabled = retry.disabled = false;
    }
  };
  return button;
}
