// Session-only Read-Only Lock guard for all controller HID writes.
// Defaults to ON on every page load so accidental clicks or auto-save timers
// cannot write settings, switch slots, calibrate, or flash firmware.

export const LOCK_MESSAGE = 'Read-Only Lock is ON — unlock in top bar to write to controller';

let locked = true;
let lastToastAt = 0;
let toastTimer = null;

export function isReadOnlyLocked() {
  return locked;
}

export function readOnlyError() {
  return Object.assign(new Error(LOCK_MESSAGE), { readOnlyBlocked: true, rejected: true });
}

export function notifyReadOnlyBlocked(customMessage) {
  const now = performance.now();
  if (now - lastToastAt < 900) return;
  lastToastAt = now;
  const text = customMessage || LOCK_MESSAGE;
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = text;
  toast.dataset.safety = 'true';
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (toast.dataset.safety === 'true') {
      toast.hidden = true;
      delete toast.dataset.safety;
    }
  }, 3200);
}

export function guardWrite(customMessage) {
  if (!locked) return true;
  notifyReadOnlyBlocked(customMessage);
  return false;
}

export function assertWritable(customMessage) {
  if (!locked) return;
  notifyReadOnlyBlocked(customMessage);
  throw readOnlyError();
}

export function confirmDestructive(message) {
  if (!guardWrite()) return false;
  return window.confirm(message);
}

export function setReadOnlyLocked(next) {
  const value = Boolean(next);
  if (value === locked) return;
  locked = value;
  syncReadOnlyUI();
  window.dispatchEvent(new CustomEvent('ce40u:lockchange', { detail: { locked } }));
}

export function toggleReadOnlyLock() {
  setReadOnlyLocked(!locked);
}

export function syncReadOnlyUI() {
  const btn = document.getElementById('readOnlyLockButton');
  document.body.dataset.readOnly = String(locked);
  if (!btn) return;
  btn.setAttribute('aria-pressed', String(locked));
  btn.classList.toggle('is-locked', locked);
  btn.classList.toggle('is-unlocked', !locked);
  btn.innerHTML = locked
    ? '<span aria-hidden="true">🔒</span> Read-Only Lock: ON'
    : '<span aria-hidden="true">🔓</span> Writes Enabled';
  btn.title = locked
    ? 'Controller writes, auto-save, slot switches, and calibration writes are blocked. Click to unlock.'
    : 'Writes to the controller are ENABLED (CE40U & Ultimate Legend). Firmware flashing stays disabled. Click to re-lock.';
}

export function mountReadOnlyLock() {
  syncReadOnlyUI();
  const btn = document.getElementById('readOnlyLockButton');
  if (btn && !btn.dataset.wired) {
    btn.dataset.wired = 'true';
    btn.addEventListener('click', () => {
      toggleReadOnlyLock();
      const toast = document.getElementById('toast');
      if (toast) {
        toast.textContent = locked
          ? 'Read-Only Lock enabled — all controller writes are blocked.'
          : 'Writes unlocked — changes can now be sent to the controller (destructive resets ask for confirmation).';
        toast.dataset.safety = 'true';
        toast.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
          if (toast.dataset.safety === 'true') {
            toast.hidden = true;
            delete toast.dataset.safety;
          }
        }, 3000);
      }
    });
  }
}
