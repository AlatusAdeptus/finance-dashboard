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

renderNav();
