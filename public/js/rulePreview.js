import { api } from './api.js';
import { el, formatMoney, shortDate } from './format.js';

/**
 * Shows "Apply to N Uncategorized transactions?" with the list, and applies on confirm.
 * onDone(moved) is called after apply or dismiss (moved = 0 when dismissed).
 */
export function renderRulePreview(container, { rule, matches, categoryName, symbol, onDone }) {
  if (matches.length === 0) {
    container.replaceChildren(el('div', { class: 'message ok', role: 'status', text: 'Rule saved. No Uncategorized transactions match it yet.' }));
    onDone?.(0);
    return;
  }
  const status = el('div', { class: 'message', role: 'status' });
  const plural = matches.length === 1 ? 'transaction' : 'transactions';
  const applyBtn = el('button', { class: 'primary', type: 'button', text: `Move ${matches.length} to ${categoryName}` });
  const skipBtn = el('button', { type: 'button', text: 'Leave them' });

  applyBtn.addEventListener('click', async () => {
    applyBtn.disabled = true;
    try {
      const { moved } = await api.post(`/api/rules/${rule.id}/apply`);
      container.replaceChildren(el('div', { class: 'message ok', role: 'status', text: `Moved ${moved} to ${categoryName}.` }));
      onDone?.(moved);
    } catch (err) {
      applyBtn.disabled = false;
      status.className = 'message error';
      status.textContent = err.message;
    }
  });
  skipBtn.addEventListener('click', () => {
    container.replaceChildren(el('div', { class: 'message ok', role: 'status', text: 'Rule saved. Existing transactions were left as they are.' }));
    onDone?.(0);
  });

  container.replaceChildren(
    el('div', { class: 'message attention' },
      el('p', { text: `${matches.length} Uncategorized ${plural} contain "${rule.contains}". Move them to ${categoryName}?` }),
      el('div', { class: 'table-wrap' },
        el('table', {},
          el('tbody', {}, matches.map((t) =>
            el('tr', {},
              el('td', { text: shortDate(t.date) }),
              el('td', { text: t.description }),
              el('td', { class: `money ${t.type === 'income' ? 'in' : 'out'}`, text: formatMoney(t.type === 'income' ? t.amount : -t.amount, symbol) })))))),
      status,
      el('div', { class: 'actions' }, applyBtn, skipBtn)),
  );
}
