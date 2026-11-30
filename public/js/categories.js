import { api } from './api.js';
import { el } from './format.js';
import { showMessage, showError, confirmAction } from './nav.js';

const addForm = document.getElementById('add-form');
const addMessage = document.getElementById('add-message');
const listMessage = document.getElementById('list-message');
const lists = { expense: document.getElementById('expense-list'), income: document.getElementById('income-list') };

function row(category) {
  const li = el('li');
  const showView = () => {
    li.replaceChildren(
      el('span', { class: 'grow', text: category.name }),
      el('span', { class: 'actions' },
        el('button', { class: 'link', type: 'button', text: 'Rename', onclick: showEdit }),
        el('button', { class: 'link danger', type: 'button', text: 'Delete', onclick: remove })),
    );
  };
  const showEdit = () => {
    const input = el('input', { type: 'text', value: category.name, maxlength: 50, 'aria-label': `New name for ${category.name}` });
    const form = el('form', { class: 'form-row grow' },
      el('div', { class: 'field wide' }, input),
      el('button', { class: 'primary', type: 'submit', text: 'Save' }),
      el('button', { type: 'button', text: 'Cancel', onclick: showView }));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const updated = await api.put(`/api/categories/${category.id}`, { name: input.value });
        category.name = updated.name;
        showMessage(listMessage, `Renamed to ${updated.name}.`, 'ok');
        showView();
      } catch (err) {
        showError(listMessage, err.message);
      }
    });
    li.replaceChildren(form);
    input.focus();
  };
  const remove = async () => {
    if (!confirmAction(`Delete "${category.name}"? Its transactions move to Uncategorized, and its budget and rules are removed.`)) return;
    try {
      const { movedTransactions } = await api.del(`/api/categories/${category.id}`);
      showMessage(listMessage, `Deleted ${category.name}. Moved ${movedTransactions} ${movedTransactions === 1 ? 'transaction' : 'transactions'} to Uncategorized.`, 'ok');
      await load();
    } catch (err) {
      showError(listMessage, err.message);
    }
  };
  showView();
  return li;
}

async function load() {
  try {
    const categories = await api.get('/api/categories');
    for (const type of ['expense', 'income']) {
      const items = categories.filter((c) => c.type === type).sort((a, b) => a.name.localeCompare(b.name));
      lists[type].replaceChildren(...(items.length ? items.map(row) : [el('li', { class: 'muted', text: 'None yet.' })]));
    }
  } catch (err) {
    showError(listMessage, err.message);
  }
}

addForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('new-name');
  try {
    const created = await api.post('/api/categories', { name: name.value, type: document.getElementById('new-type').value });
    showMessage(addMessage, `Added ${created.name}.`, 'ok');
    name.value = '';
    await load();
  } catch (err) {
    showError(addMessage, err.message);
  }
});

load();
