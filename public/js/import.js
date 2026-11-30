import { api } from './api.js';
import { el, formatMoney, shortDate } from './format.js';
import { showMessage, showError } from './nav.js';

const DATE_FORMATS = ['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY', 'DD.MM.YYYY'];
const $ = (id) => document.getElementById(id);
const message = $('message');
const steps = { file: $('step-file'), map: $('step-map'), review: $('step-review'), done: $('step-done') };

const state = { csvText: '', preview: null, mappings: {}, categories: [], symbol: '$', lastMapping: null, newCount: 0 };

function show(...names) {
  for (const [name, node] of Object.entries(steps)) node.hidden = !names.includes(name);
}

function columnLabels() {
  const header = $('hasHeader').checked ? state.preview.rows[0] ?? [] : [];
  return Array.from({ length: state.preview.columnCount }, (_, i) => header[i] ? `${header[i]} (column ${i + 1})` : `Column ${i + 1}`);
}

function fillColumnSelects() {
  const labels = columnLabels();
  for (const select of document.querySelectorAll('select.col')) {
    const keep = select.value;
    select.replaceChildren(...labels.map((label, i) => el('option', { value: i, text: label })));
    if (keep !== '' && Number(keep) < labels.length) select.value = keep;
  }
}

function guessColumns() {
  const header = (state.preview.rows[0] ?? []).map((h) => h.toLowerCase());
  const find = (...words) => header.findIndex((h) => words.some((w) => h.includes(w)));
  const set = (id, i) => { if (i >= 0) $(id).value = i; };
  set('dateColumn', find('date'));
  set('descriptionColumn', find('desc', 'detail', 'payee', 'narrative', 'memo', 'name'));
  set('amountColumn', find('amount', 'value'));
  set('debitColumn', find('debit', 'paid out', 'money out', 'withdrawal'));
  set('creditColumn', find('credit', 'paid in', 'money in', 'deposit'));
  if (find('debit', 'paid out') >= 0 && find('credit', 'paid in') >= 0 && find('amount') < 0) {
    document.querySelector('input[name="amountMode"][value="debitCredit"]').checked = true;
  }
}

function renderPreview() {
  const rows = state.preview.rows;
  $('preview').replaceChildren(el('tbody', {}, rows.map((r, i) =>
    el('tr', {}, Array.from({ length: state.preview.columnCount }, (_, c) =>
      el(i === 0 && $('hasHeader').checked ? 'th' : 'td', { text: r[c] ?? '' }))))));
}

function syncAmountMode() {
  const mode = document.querySelector('input[name="amountMode"]:checked').value;
  $('signed-fields').hidden = mode !== 'signed';
  $('dc-fields').hidden = mode !== 'debitCredit';
}

function readMapping() {
  const mode = document.querySelector('input[name="amountMode"]:checked').value;
  const num = (id) => Number($(id).value);
  const m = {
    hasHeader: $('hasHeader').checked,
    dateColumn: num('dateColumn'),
    dateFormat: $('dateFormat').value,
    descriptionColumn: num('descriptionColumn'),
    amountMode: mode,
    decimalComma: $('decimalComma').checked,
  };
  if (mode === 'signed') Object.assign(m, { amountColumn: num('amountColumn'), invertSign: $('invertSign').checked });
  else Object.assign(m, { debitColumn: num('debitColumn'), creditColumn: num('creditColumn') });
  return m;
}

function applyMapping(m) {
  $('hasHeader').checked = Boolean(m.hasHeader);
  fillColumnSelects();
  renderPreview();
  const set = (id, v) => { if (v !== undefined && v < state.preview.columnCount) $(id).value = v; };
  set('dateColumn', m.dateColumn);
  set('descriptionColumn', m.descriptionColumn);
  set('amountColumn', m.amountColumn);
  set('debitColumn', m.debitColumn);
  set('creditColumn', m.creditColumn);
  $('dateFormat').value = m.dateFormat;
  document.querySelector(`input[name="amountMode"][value="${m.amountMode}"]`).checked = true;
  $('invertSign').checked = Boolean(m.invertSign);
  $('decimalComma').checked = Boolean(m.decimalComma);
  syncAmountMode();
}

function fillSaved() {
  const names = Object.keys(state.mappings).sort();
  $('saved-wrap').hidden = names.length === 0;
  $('saved').replaceChildren(el('option', { value: '', text: 'Choose…' }), ...names.map((n) => el('option', { value: n, text: n })));
}

$('file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  showMessage(message, '');
  try {
    state.csvText = await file.text();
    state.preview = await api.post('/api/import/preview', { csvText: state.csvText });
    fillSaved();
    fillColumnSelects();
    guessColumns();
    syncAmountMode();
    renderPreview();
    show('file', 'map');
    steps.map.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    show('file');
    showError(message, err.message);
  }
});

$('saved').addEventListener('change', (e) => { if (e.target.value) applyMapping(state.mappings[e.target.value]); });
$('hasHeader').addEventListener('change', () => { fillColumnSelects(); renderPreview(); });
for (const r of document.querySelectorAll('input[name="amountMode"]')) r.addEventListener('change', syncAmountMode);

const STATUS_LABEL = { new: 'New', duplicate: 'Already imported', error: 'Problem' };

$('map-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  showMessage(message, '');
  const mapping = readMapping();
  try {
    const { rows, counts } = await api.post('/api/import/parse', { csvText: state.csvText, mapping });
    state.lastMapping = mapping;
    state.newCount = counts.new;
    const latest = rows.filter((r) => r.status === 'new').map((r) => r.date).sort().pop();
    $('uncat-link').href = `/transactions.html?categoryId=uncategorized${latest ? `&month=${latest.slice(0, 7)}` : ''}`;
    const catName = (id) => state.categories.find((c) => c.id === id)?.name ?? '';
    $('review-rows').replaceChildren(...rows.map((r) =>
      el('tr', { class: r.status === 'duplicate' ? 'is-duplicate' : null },
        el('td', {}, el('span', { class: `pill ${r.status}`, text: STATUS_LABEL[r.status] })),
        el('td', { text: r.date ? shortDate(r.date) : '' }),
        el('td', {}, r.description || el('span', { class: 'muted', text: `Row ${r.line}` }),
          r.error ? el('div', { class: 'small', style: 'color:var(--out)', text: r.error }) : null),
        el('td', { class: r.categoryId === 'uncategorized' ? 'muted' : null, text: r.categoryId ? catName(r.categoryId) : '' }),
        el('td', { class: `money ${r.type === 'income' ? 'in' : 'out'}`, text: r.amount === undefined ? '' : formatMoney(r.type === 'income' ? r.amount : -r.amount, state.symbol) }))));
    const parts = [`${counts.new} new`];
    if (counts.duplicate) parts.push(`${counts.duplicate} already imported and will be skipped`);
    if (counts.error) parts.push(`${counts.error} with problems that will be skipped`);
    $('review-summary').textContent = `${parts.join(', ')}.`;
    $('commit').disabled = counts.new === 0;
    $('commit').textContent = counts.new === 0 ? 'Nothing new to import' : `Import ${counts.new} ${counts.new === 1 ? 'transaction' : 'transactions'}`;
    show('review');
  } catch (err) {
    showError(message, err.message);
  }
});

$('back').addEventListener('click', () => show('file', 'map'));

$('commit').addEventListener('click', async () => {
  $('commit').disabled = true;
  try {
    const saveMappingAs = $('saveAs').value.trim();
    const r = await api.post('/api/import/commit', { csvText: state.csvText, mapping: state.lastMapping, saveMappingAs });
    if (saveMappingAs) state.mappings[saveMappingAs] = state.lastMapping;
    $('done-summary').textContent =
      `Imported ${r.imported}, skipped ${r.duplicates} ${r.duplicates === 1 ? 'duplicate' : 'duplicates'}, ${r.errors} ${r.errors === 1 ? 'error' : 'errors'}.`;
    show('done');
  } catch (err) {
    $('commit').disabled = false;
    showError(message, err.message);
  }
});

$('again').addEventListener('click', () => {
  $('file').value = '';
  $('saveAs').value = '';
  state.csvText = '';
  fillSaved();
  show('file');
});

async function init() {
  $('dateFormat').replaceChildren(...DATE_FORMATS.map((f) => el('option', { value: f, text: f })));
  try {
    const [settings, categories] = await Promise.all([api.get('/api/settings'), api.get('/api/categories')]);
    state.mappings = settings.importMappings ?? {};
    state.symbol = settings.currencySymbol;
    state.categories = categories;
  } catch (err) {
    showError(message, err.message);
  }
  show('file');
}

init();
