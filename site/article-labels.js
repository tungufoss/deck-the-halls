'use strict';

function labelSlug(text, prefix) {
  const slug = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${prefix}-${slug || 'item'}`;
}

function labelArticle() {
const figures = [...document.querySelectorAll('main figure')]
  .filter(figure => !figure.closest('.community-gallery-item, .figure-lightbox') && figure.querySelector(':scope > figcaption'));
const figureNumbers = new Map();
let figureCounter = 0;
const figureGroups = new Map();
figures.forEach(figure => {
  const group = figure.dataset.figureGroup;
  if (group && !figureGroups.has(group)) figureGroups.set(group, ++figureCounter);
  const number = group ? figureGroups.get(group) : ++figureCounter;
  const panel = figure.dataset.figurePanel || '';
  const caption = figure.querySelector(':scope > figcaption');
  const existingLabel = caption.querySelector('.figure-number');
  // Some older raw HTML captions embedded a plain manual figure label.
  if (!existingLabel && caption.firstChild?.nodeType === Node.TEXT_NODE) {
    caption.firstChild.textContent = caption.firstChild.textContent.replace(/^\s*Figure\s+\d+[a-z]?\.\s*/i, '');
  }
  const label = existingLabel ?? document.createElement('span');
  label.className = 'figure-number';
  label.textContent = `Figure ${number}${panel}.`;
  if (!label.parentElement) caption.prepend(label, document.createTextNode(' '));
  if (!figure.id) figure.id = labelSlug(caption.textContent.replace(/^Figure\s+\d+[a-z]?\.\s*/, ''), 'fig');
  figureNumbers.set(figure.id, {number, panel});
});

document.querySelectorAll('a[data-figure-ref], a[data-figure-group-ref]').forEach(link => {
  const target = link.getAttribute('href');
  if (!target?.startsWith('#')) return;
  const figure = figureNumbers.get(target.slice(1));
  if (figure) link.textContent = `Figure ${figure.number}${link.hasAttribute('data-figure-group-ref') ? '' : figure.panel}`;
});

const tables = [...document.querySelectorAll('main table')].filter(table => table.querySelector('caption'));
const tableNumbers = new Map();
let tableCounter = 0;
const tableGroups = new Map();
tables.forEach(table => {
  const group = table.dataset.tableGroup;
  if (group && !tableGroups.has(group)) tableGroups.set(group, ++tableCounter);
  const number = group ? tableGroups.get(group) : ++tableCounter;
  const panel = table.dataset.tablePanel || '';
  const caption = table.querySelector('caption');
  const label = caption.querySelector('.table-number') ?? document.createElement('span');
  label.className = 'table-number';
  label.textContent = 'Table ' + number + panel + '.';
  if (!label.parentElement) caption.prepend(label, document.createTextNode(' '));
  if (!table.id) table.id = labelSlug(caption.textContent.replace(/^Table\s+\d+[a-z]?\.\s*/, ''), 'tbl');
  tableNumbers.set(table.id, String(number) + panel);
  const wrapper = table.closest('.semantic-table[id]');
  if (wrapper) tableNumbers.set(wrapper.id, String(number) + panel);
});

document.querySelectorAll('a[data-table-ref]').forEach(link => {
  const target = link.getAttribute('href');
  if (!target?.startsWith('#')) return;
  const number = tableNumbers.get(target.slice(1));
  if (number) link.textContent = 'Table ' + number;
});
}

// Defer numbering until every deferred report script has inserted its figures.
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', labelArticle, {once: true});
} else {
  // Deferred scripts execute before DOMContentLoaded, even while interactive.
  if (document.readyState === 'interactive') document.addEventListener('DOMContentLoaded', labelArticle, {once: true});
  else labelArticle();
}
