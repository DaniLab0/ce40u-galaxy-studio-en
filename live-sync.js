import {isReadOnlyLocked, notifyReadOnlyBlocked} from './safety.js';

// Only user edits call schedule. Coalesce drags, serialize device transactions,
// and never replay a failed write or a request from a previous connection.
// In this mirror, Read-Only Lock blocks scheduling and flushing so locked edits
// are never sent automatically or replayed when unlocked later.
export function liveSync(send, blocked = () => false) {
  let timer, due = 0, pending = false, running = null, generation = 0;
  function arm() {
    clearTimeout(timer);
    if (!pending || running) return;
    timer = setTimeout(flush, Math.max(0, due - performance.now()));
  }
  function schedule(delay = 65, typing = false) {
    if (isReadOnlyLocked()) {
      notifyReadOnlyBlocked();
      return;
    }
    const at = performance.now() + delay;
    due = !pending || typing ? at : Math.min(due, at);
    pending = true;
    arm();
  }
  async function flush() {
    clearTimeout(timer);
    if (running || !pending) return;
    if (isReadOnlyLocked()) {
      pending = false;
      notifyReadOnlyBlocked();
      return;
    }
    if (blocked()) { timer = setTimeout(flush, 40); return; }
    const id = generation;
    pending = false;
    // Mark as busy before the first synchronous render inside send().
    running = true;
    try {
      const task = send();
      if (generation !== id) return;
      running = Promise.resolve(task);
      await running;
    } finally {
      if (id === generation) { running = null; arm(); }
    }
  }
  function reset() {
    ++generation;
    clearTimeout(timer);
    pending = false;
    running = null;
  }
  return {
    schedule, reset,
    get pending() { return pending; },
    get busy() { return !!running; },
    async drain() {
      const id = generation;
      while (id === generation && (pending || running)) {
        if (isReadOnlyLocked()) { pending = false; break; }
        if (running) await running;
        else if (blocked()) await new Promise(resolve => setTimeout(resolve, 35));
        else await flush();
      }
    }
  };
}
