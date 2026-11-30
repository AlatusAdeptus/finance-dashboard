// Pages beat every HEARTBEAT_MS. Background windows can be throttled to about one timer per minute,
// so IDLE_MS must comfortably exceed 60s to avoid stopping while a window is still open.
export const HEARTBEAT_MS = 20000;
export const IDLE_MS = 150000;
export const STARTUP_MS = 120000;

export function createAutoExit({ idleMs = IDLE_MS, startupMs = STARTUP_MS, onExit }) {
  let timer = null;
  let exited = false;

  const arm = (ms) => {
    clearTimeout(timer);
    if (exited) return;
    timer = setTimeout(() => {
      if (exited) return;
      exited = true;
      onExit();
    }, ms);
    timer?.unref?.();
  };

  arm(startupMs);

  return {
    beat() { arm(idleMs); },
    stop() { clearTimeout(timer); timer = null; },
  };
}
