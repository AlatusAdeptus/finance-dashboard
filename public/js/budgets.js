import { api } from './api.js';
import { el } from './format.js';
import { showMessage, showError } from './nav.js';

const form = document.getElementById('budget-form');
const rows = document.getElementById('rows');
const message = document.getElementById('message');
let saved = {};
let symbol = '$';

async function load() {
  try {
    const [categories, budgets, settings] = await Promise.all([
      api.get('/api/categories'), api.get('/api/budgets'), api.get('/api/settings'),
    ]);
    saved = budgets;
    symbol = settings.currencySymbol;
    const expense = categories.filter((c) => c.type === 'expense').sort((a, b) => a.name.localeCompare(b.name));
    rows.replaceChildren(...expense.map((c) =>
      el('tr', {},
        el('td', {}, el('label', { for: `b-${c.id}`, style: 'margin:0;color:inherit;font-size:inherit', text: c.name })),
        el('td', { class: 'money' },
          el('span', { class: 'muted', text: `${symbol} ` }),
          el('input', {
            id: `b-${c.id}`, type: 'number', min: '0.01', step: '0.01', inputmode: 'decimal',
            style: 'max-width:140px', 'data-id': c.id, value: budgets[c.id] ?? '',
          })))));
  } catch (err) {
    showError(message, err.message);
  }
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const changes = [];
  for (const input of rows.querySelectorAll('input[data-id]')) {
    const id = input.dataset.id;
    const raw = input.value.trim();
    const limit = raw === '' ? null : Number(raw);
    if ((saved[id] ?? null) !== limit) changes.push([id, limit]);
  }
  if (changes.length === 0) return showMessage(message, 'No changes to save.', 'ok');
  try {
    for (const [id, limit] of changes) saved = await api.put(`/api/budgets/${id}`, { limit });
    showMessage(message, 'Budgets saved.', 'ok');
    await load();
  } catch (err) {
    showError(message, err.message);
  }
});

load();
