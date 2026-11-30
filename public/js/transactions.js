import { api } from './api.js';
import { el, formatMoney, monthLabel, shiftMonth, currentMonth, isMonth, shortDate, todayIso } from './format.js';
import { showMessage, showError, confirmAction } from './nav.js';
import { renderRulePreview } from './rulePreview.js';

const params = new URLSearchParams(location.search);
const state = {
  month: isMonth(params.get('month')) ? params.get('month') : currentMonth(),
  categoryId: params.get('categoryId') ?? '',
  q: '',
  categories: [],
  symbol: '$',
  editing: null, // transaction being edited
};

const $ = (id) => document.getElementById(id);
const form = $('tx-form');
const formMessage = $('form-message');
const listMessage = $('list-message');
const ruleOffer = $('rule-offer');
const categorySelect = $('category');
const filterSelect = $('filter-category');

const categoryName = (id) => state.categories.find((c) => c.id === id)?.name ?? 'Uncategorized';
const selectedType = () => form.querySelector('input[name="type"]:checked').value;
const byName = (a, b) => a.name.localeCompare(b.name);

function syncUrl() {
  const p = new URLSearchParams({ month: state.month });
  if (state.categoryId) p.set('categoryId', state.categoryId);
  history.replaceState(null, '', `?${p}`);
}

function fillCategoryOptions(keep) {
  const type = selectedType();
  const options = state.categories
    .filter((c) => c.type === type)
    .sort(byName)
    .concat(state.categories.filter((c) => c.type === 'any'));
  categorySelect.replaceChildren(...options.map((c) => el('option', { value: c.id, text: c.name })));
  if (keep && options.some((c) => c.id === keep)) categorySelect.value = keep;
}

function fillFilterOptions() {
  filterSelect.replaceChildren(
    el('option', { value: '', text: 'All categories' }),
    ...[...state.categories].sort(byName).map((c) => el('option', { value: c.id, text: c.name })),
  );
  filterSelect.value = state.categoryId;
}

function resetForm() {
  state.editing = null;
  form.reset();
  $('date').value = state.month === currentMonth() ? todayIso() : `${state.month}-01`;
  fillCategoryOptions();
  $('form-title').textContent = 'Add a transaction';
  $('submit').textContent = 'Add transaction';
  $('cancel-edit').hidden = true;
}

function startEdit(tx) {
  state.editing = tx;
  ruleOffer.replaceChildren();
  showMessage(formMessage, '');
  form.querySelector(`input[name="type"][value="${tx.type}"]`).checked = true;
  $('date').value = tx.date;
  $('description').value = tx.description;
  $('amount').value = tx.amount;
  fillCategoryOptions(tx.categoryId);
  $('form-title').textContent = 'Edit transaction';
  $('submit').textContent = 'Save changes';
  $('cancel-edit').hidden = false;
  $('form-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  $('description').focus({ preventScroll: true });
}

function offerRule(tx) {
  const categoryLabel = categoryName(tx.categoryId);
  const text = el('input', { type: 'text', value: tx.description, maxlength: 100, 'aria-label': 'Description contains' });
  const offer = el('form', { class: 'message attention' },
    el('p', {}, `Always put descriptions containing this text in ${categoryLabel}?`),
    el('div', { class: 'form-row' },
      el('div', { class: 'field wide' }, text),
      el('button', { class: 'primary', type: 'submit', text: 'Save rule' }),
      el('button', { type: 'button', text: 'No thanks', onclick: () => ruleOffer.replaceChildren() })));
  offer.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const { rule, matches } = await api.post('/api/rules', { contains: text.value, categoryId: tx.categoryId });
      renderRulePreview(ruleOffer, {
        rule, matches, categoryName: categoryLabel, symbol: state.symbol,
        onDone: (moved) => { if (moved) loadList(); },
      });
    } catch (err) {
      showError(formMessage, err.message);
    }
  });
  ruleOffer.replaceChildren(offer);
  text.focus();
}

function txRow(tx) {
  const signed = tx.type === 'income' ? tx.amount : -tx.amount;
  return el('tr', {},
    el('td', { text: shortDate(tx.date) }),
    el('td', { text: tx.description }),
    el('td', { class: tx.categoryId === 'uncategorized' ? 'muted' : null, text: categoryName(tx.categoryId) }),
    el('td', { class: `money ${tx.type === 'income' ? 'in' : 'out'}`, text: formatMoney(signed, state.symbol) }),
    el('td', { class: 'row-actions' },
      el('button', { class: 'link', type: 'button', text: 'Edit', onclick: () => startEdit(tx) }),
      el('button', {
        class: 'link danger', type: 'button', text: 'Delete',
        onclick: async () => {
          if (!confirmAction(`Delete "${tx.description}" (${formatMoney(signed, state.symbol)}) on ${shortDate(tx.date)}?`)) return;
          try {
            await api.del(`/api/transactions/${tx.id}`);
            if (state.editing?.id === tx.id) resetForm();
            showMessage(listMessage, 'Transaction deleted.', 'ok');
            await loadList();
          } catch (err) {
            showError(listMessage, err.message);
          }
        },
      })));
}

async function loadList() {
  $('title').textContent = `Transactions in ${monthLabel(state.month)}`;
  syncUrl();
  const p = new URLSearchParams({ month: state.month });
  if (state.categoryId) p.set('categoryId', state.categoryId);
  if (state.q) p.set('q', state.q);
  try {
    const txs = await api.get(`/api/transactions?${p}`);
    const filtered = state.categoryId || state.q;
    $('rows').replaceChildren(...(txs.length
      ? txs.map(txRow)
      : [el('tr', {}, el('td', { colspan: 5, class: 'muted', text: filtered ? 'Nothing matches these filters this month.' : 'No transactions this month. Add one above or import a CSV.' }))]));
  } catch (err) {
    showError(listMessage, err.message);
  }
}

form.addEventListener('change', (e) => {
  if (e.target.name === 'type') fillCategoryOptions(categorySelect.value);
});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = {
    date: $('date').value,
    description: $('description').value,
    amount: Number($('amount').value),
    type: selectedType(),
    categoryId: categorySelect.value,
  };
  const previous = state.editing;
  try {
    if (previous) {
      const saved = await api.put(`/api/transactions/${previous.id}`, body);
      showMessage(formMessage, 'Changes saved.', 'ok');
      resetForm();
      if (saved.categoryId !== previous.categoryId && saved.categoryId !== 'uncategorized') offerRule(saved);
    } else {
      await api.post('/api/transactions', body);
      showMessage(formMessage, 'Transaction added.', 'ok');
      ruleOffer.replaceChildren();
      resetForm();
      $('description').focus();
    }
    await loadList();
  } catch (err) {
    showError(formMessage, err.message);
  }
});

$('cancel-edit').addEventListener('click', () => { resetForm(); showMessage(formMessage, ''); });
$('prev').addEventListener('click', () => { state.month = shiftMonth(state.month, -1); if (!state.editing) resetForm(); loadList(); });
$('next').addEventListener('click', () => { state.month = shiftMonth(state.month, 1); if (!state.editing) resetForm(); loadList(); });
filterSelect.addEventListener('change', () => { state.categoryId = filterSelect.value; loadList(); });

let searchTimer;
$('search').addEventListener('input', (e) => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { state.q = e.target.value.trim(); loadList(); }, 250);
});

async function init() {
  try {
    const [categories, settings] = await Promise.all([api.get('/api/categories'), api.get('/api/settings')]);
    state.categories = categories;
    state.symbol = settings.currencySymbol;
    if (state.categoryId && !categories.some((c) => c.id === state.categoryId)) state.categoryId = '';
    fillFilterOptions();
    resetForm();
    await loadList();
  } catch (err) {
    showError(listMessage, err.message);
  }
}

init();
