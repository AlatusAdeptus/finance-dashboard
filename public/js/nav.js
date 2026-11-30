import { el } from './format.js';

const LINKS = [
  ['/', 'Dashboard'],
  ['/transactions.html', 'Transactions'],
  ['/import.html', 'Import'],
  ['/budgets.html', 'Budgets'],
  ['/categories.html', 'Categories'],
  ['/settings.html', 'Settings'],
];

function renderNav() {
  const nav = document.getElementById('nav');
  if (!nav) return;
  nav.setAttribute('aria-label', 'Main');
  const here = location.pathname === '/index.html' ? '/' : location.pathname;
  nav.replaceChildren(
    el('ul', {}, LINKS.map(([href, label]) =>
      el('li', {}, el('a', { href, 'aria-current': href === here ? 'page' : null, text: label })))),
  );
}

/** Show a message in a container; kind is 'error' | 'ok' | 'attention'. Empty text clears it. */
export function showMessage(container, text, kind = 'error') {
  container.className = `message ${kind}`;
  container.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  container.textContent = text ?? '';
}

export function showError(container, message) {
  showMessage(container, message, 'error');
}

export function confirmAction(message) {
  return window.confirm(message);
}

// Tell the server this window is open. When started from the desktop icon, the server
// stops itself once no window has checked in for a while.
const HEARTBEAT_MS = 20000;
const STOPPED_TEXT = 'The app has stopped. Close this window and double-click the icon to reopen it.';
let failures = 0;
let banner = null;

async function heartbeat() {
  try {
    const res = await fetch('/api/heartbeat', { method: 'POST' });
    if (!res.ok) throw new Error(String(res.status));
    failures = 0;
    banner?.remove();
    banner = null;
  } catch {
    failures++;
    if (failures >= 2 && !banner) {
      banner = el('div', { class: 'message error', role: 'alert', text: STOPPED_TEXT });
      document.querySelector('main')?.prepend(banner);
    }
  }
}

renderNav();
heartbeat();
setInterval(heartbeat, HEARTBEAT_MS);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') heartbeat();
});
