import { api } from './api.js';
import { el } from './format.js';
import { showMessage, showError, confirmAction } from './nav.js';
import { renderRulePreview } from './rulePreview.js';

const currencyForm = document.getElementById('currency-form');
const currencyInput = document.getElementById('currency');
const currencyMessage = document.getElementById('currency-message');
const rulesList = document.getElementById('rules');
const rulesMessage = document.getElementById('rules-message');
const mappingsList = document.getElementById('mappings');
const mappingsMessage = document.getElementById('mappings-message');

let categories = [];
let symbol = '$';

const categoryName = (id) => categories.find((c) => c.id === id)?.name ?? 'Unknown';

function categorySelect(selectedId, label) {
  const choosable = categories.filter((c) => c.id !== 'uncategorized').sort((a, b) => a.name.localeCompare(b.name));
  return el('select', { 'aria-label': label },
    choosable.map((c) => el('option', { value: c.id, selected: c.id === selectedId, text: c.name })));
}

function ruleRow(rule) {
  const li = el('li');
  const preview = el('div', { style: 'flex-basis:100%' });

  const showView = () => {
    li.replaceChildren(
      el('span', { class: 'grow' }, 'Contains ', el('strong', { text: `"${rule.contains}"` }), ` goes to ${categoryName(rule.categoryId)}`),
      el('span', { class: 'actions' },
        el('button', { class: 'link', type: 'button', text: 'Apply to Uncategorized', onclick: applyPreview }),
        el('button', { class: 'link', type: 'button', text: 'Edit', onclick: showEdit }),
        el('button', { class: 'link danger', type: 'button', text: 'Delete', onclick: remove })),
      preview,
    );
  };
  const showEdit = () => {
    const text = el('input', { type: 'text', value: rule.contains, maxlength: 100, 'aria-label': 'Description contains' });
    const select = categorySelect(rule.categoryId, 'Category');
    const form = el('form', { class: 'form-row grow' },
      el('div', { class: 'field wide' }, el('label', { text: 'Description contains' }, ), text),
      el('div', { class: 'field' }, el('label', { text: 'Category' }), select),
      el('button', { class: 'primary', type: 'submit', text: 'Save rule' }),
      el('button', { type: 'button', text: 'Cancel', onclick: showView }));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        Object.assign(rule, await api.put(`/api/rules/${rule.id}`, { contains: text.value, categoryId: select.value }));
        showMessage(rulesMessage, 'Rule saved.', 'ok');
        showView();
      } catch (err) {
        showError(rulesMessage, err.message);
      }
    });
    li.replaceChildren(form);
    text.focus();
  };
  const applyPreview = async () => {
    try {
      const { matches } = await api.get(`/api/rules/${rule.id}/matches`);
      if (matches.length === 0) {
        showMessage(rulesMessage, `No Uncategorized transactions contain "${rule.contains}".`, 'ok');
        return;
      }
      showMessage(rulesMessage, '');
      renderRulePreview(preview, { rule, matches, categoryName: categoryName(rule.categoryId), symbol });
    } catch (err) {
      showError(rulesMessage, err.message);
    }
  };
  const remove = async () => {
    if (!confirmAction(`Delete the rule for "${rule.contains}"? Transactions already categorized keep their category.`)) return;
    try {
      await api.del(`/api/rules/${rule.id}`);
      showMessage(rulesMessage, 'Rule deleted.', 'ok');
      await loadRules();
    } catch (err) {
      showError(rulesMessage, err.message);
    }
  };
  showView();
  return li;
}

async function loadRules() {
  const rules = await api.get('/api/rules');
  rulesList.replaceChildren(...(rules.length
    ? rules.map(ruleRow)
    : [el('li', { class: 'muted', text: 'No rules yet. When you change the category of a transaction, you can save a rule from there.' })]));
}

function loadMappings(settings) {
  const names = Object.keys(settings.importMappings ?? {}).sort();
  mappingsList.replaceChildren(...(names.length
    ? names.map((name) => el('li', {},
      el('span', { class: 'grow', text: name }),
      el('button', {
        class: 'link danger', type: 'button', text: 'Delete',
        onclick: async () => {
          if (!confirmAction(`Delete the saved mapping "${name}"?`)) return;
          try {
            await api.del(`/api/settings/mappings/${encodeURIComponent(name)}`);
            showMessage(mappingsMessage, `Deleted ${name}.`, 'ok');
            loadMappings(await api.get('/api/settings'));
          } catch (err) {
            showError(mappingsMessage, err.message);
          }
        },
      })))
    : [el('li', { class: 'muted', text: 'None saved. You can save a mapping when you import a CSV.' })]));
}

currencyForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const settings = await api.put('/api/settings', { currencySymbol: currencyInput.value });
    symbol = settings.currencySymbol;
    currencyInput.value = symbol;
    showMessage(currencyMessage, `Amounts now show as ${symbol}1,234.56.`, 'ok');
  } catch (err) {
    showError(currencyMessage, err.message);
  }
});

async function load() {
  try {
    const [settings, cats] = await Promise.all([api.get('/api/settings'), api.get('/api/categories')]);
    categories = cats;
    symbol = settings.currencySymbol;
    currencyInput.value = symbol;
    loadMappings(settings);
    await loadRules();
  } catch (err) {
    showError(rulesMessage, err.message);
  }
}

load();
