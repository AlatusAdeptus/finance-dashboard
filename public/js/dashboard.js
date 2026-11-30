import { api } from './api.js';
import { el, formatMoney, monthLabel, shiftMonth, currentMonth, isMonth, shortDate } from './format.js';
import { showError } from './nav.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
let month = isMonth(params.get('month')) ? params.get('month') : currentMonth();
let chart = null;

// Distinct, colorblind-friendlier series colors; Uncategorized always gets grey.
const SERIES = ['#3366a8', '#d99a1e', '#2f9e8f', '#b3443a', '#7a5cb8', '#5f8f2f', '#c2648a', '#8c6d3f', '#4c8fd6', '#a0a73a'];
const UNCAT_COLOR = '#8b94a5';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function renderHeader(d) {
  const s = d.currencySymbol;
  $('month-title').textContent = monthLabel(month);
  $('month-link').href = `/transactions.html?month=${month}`;
  const net = $('net');
  net.textContent = formatMoney(d.net, s);
  net.className = `net-figure ${d.net >= 0 ? 'in' : 'out'}`;
  $('net-label').textContent = d.net >= 0 ? 'left over this month' : 'more out than in this month';
  $('total-in').textContent = formatMoney(d.totalIn, s);
  $('total-out').textContent = formatMoney(d.totalOut, s);
  const total = d.totalIn + d.totalOut;
  $('split').replaceChildren(...(total > 0 ? [
    el('span', { class: 'in', style: `width:${(d.totalIn / total) * 100}%` }),
    el('span', { class: 'out', style: `width:${(d.totalOut / total) * 100}%` }),
  ] : []));
}

function renderUncategorized(d) {
  const box = $('uncategorized');
  if (!d.uncategorizedCount) return box.replaceChildren();
  const n = d.uncategorizedCount;
  box.replaceChildren(el('div', { class: 'message attention' },
    `${n} ${n === 1 ? 'transaction needs' : 'transactions need'} a category. `,
    el('a', { href: `/transactions.html?month=${month}&categoryId=uncategorized`, text: 'Sort them now' })));
}

function renderChart(d) {
  const wrap = $('chart-wrap');
  if (chart) { chart.destroy(); chart = null; }
  if (d.byCategory.length === 0) {
    wrap.replaceChildren(el('p', { class: 'empty', text: 'No spending this month.' }));
    return;
  }
  if (typeof window.Chart !== 'function') {
    wrap.replaceChildren(el('ul', { class: 'list' }, d.byCategory.map((c) =>
      el('li', {}, el('span', { text: c.name }), el('span', { class: 'money', text: formatMoney(c.spent, d.currencySymbol) })))));
    return;
  }
  const canvas = el('canvas', { role: 'img', 'aria-label': `Spending by category: ${d.byCategory.map((c) => `${c.name} ${formatMoney(c.spent, d.currencySymbol)}`).join(', ')}` });
  wrap.replaceChildren(el('div', { class: 'chart-box' }, canvas));
  let i = 0;
  const colors = d.byCategory.map((c) => (c.categoryId === 'uncategorized' ? UNCAT_COLOR : SERIES[i++ % SERIES.length]));
  chart = new window.Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: d.byCategory.map((c) => c.name),
      datasets: [{ data: d.byCategory.map((c) => c.spent), backgroundColor: colors, borderColor: css('--surface'), borderWidth: 2 }],
    },
    options: {
      maintainAspectRatio: false,
      cutout: '62%',
      animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 400 },
      plugins: {
        legend: { position: 'right', labels: { color: css('--ink'), boxWidth: 12, padding: 10 } },
        tooltip: { callbacks: { label: (ctx) => `${ctx.label}: ${formatMoney(ctx.parsed, d.currencySymbol)}` } },
      },
    },
  });
}

function renderBudgets(d) {
  const box = $('budgets');
  if (d.budgets.length === 0) {
    box.replaceChildren(el('p', { class: 'empty' }, 'No budgets set. ', el('a', { href: '/budgets.html', text: 'Set monthly limits' })));
    return;
  }
  box.replaceChildren(...d.budgets.map((b) => {
    const pct = b.limit > 0 ? Math.min(100, (b.spent / b.limit) * 100) : 0;
    return el('div', { class: `budget${b.over ? ' over' : ''}` },
      el('div', { class: 'budget-head' },
        el('span', { text: b.name }),
        el('span', { class: 'money' },
          `${formatMoney(b.spent, d.currencySymbol)} of ${formatMoney(b.limit, d.currencySymbol)}`,
          b.over ? ` (${formatMoney(b.spent - b.limit, d.currencySymbol)} over)` : '')),
      el('div', {
        class: 'bar', role: 'progressbar', 'aria-label': `${b.name} budget used`,
        'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(pct),
      }, el('span', { style: `width:${pct}%` })));
  }));
}

function renderRecent(d) {
  const box = $('recent');
  if (d.recent.length === 0) {
    box.replaceChildren(el('p', { class: 'empty' }, 'No transactions this month. ',
      el('a', { href: '/transactions.html', text: 'Add one' }), ' or ', el('a', { href: '/import.html', text: 'import a CSV file' }), '.'));
    return;
  }
  box.replaceChildren(el('div', { class: 'table-wrap' }, el('table', {}, el('tbody', {}, d.recent.map((t) =>
    el('tr', {},
      el('td', { text: shortDate(t.date) }),
      el('td', { text: t.description }),
      el('td', { class: t.categoryId === 'uncategorized' ? 'muted' : null, text: d.categoryNames[t.categoryId] ?? 'Uncategorized' }),
      el('td', { class: `money ${t.type === 'income' ? 'in' : 'out'}`, text: formatMoney(t.type === 'income' ? t.amount : -t.amount, d.currencySymbol) })))))));
}

async function load() {
  history.replaceState(null, '', `?month=${month}`);
  try {
    const [d, categories] = await Promise.all([api.get(`/api/dashboard?month=${month}`), api.get('/api/categories')]);
    d.categoryNames = Object.fromEntries(categories.map((c) => [c.id, c.name]));
    renderHeader(d);
    renderUncategorized(d);
    renderChart(d);
    renderBudgets(d);
    renderRecent(d);
  } catch (err) {
    showError($('message'), err.message);
  }
}

$('prev').addEventListener('click', () => { month = shiftMonth(month, -1); load(); });
$('next').addEventListener('click', () => { month = shiftMonth(month, 1); load(); });

load();
