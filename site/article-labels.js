'use strict';

function labelSlug(text, prefix) {
  const slug = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${prefix}-${slug || 'item'}`;
}

const figures = [...document.querySelectorAll('main figure:not(.community-gallery-item):not(.figure-lightbox)')]
  .filter(figure => figure.querySelector('figcaption'));
const figureNumbers = new Map();
let figureCounter = 0;
const figureGroups = new Map();
figures.forEach(figure => {
  const group = figure.dataset.figureGroup;
  if (group && !figureGroups.has(group)) figureGroups.set(group, ++figureCounter);
  const number = group ? figureGroups.get(group) : ++figureCounter;
  const panel = figure.dataset.figurePanel || '';
  const caption = figure.querySelector('figcaption');
  const label = caption.querySelector('.figure-number') ?? document.createElement('span');
  label.className = 'figure-number';
  label.textContent = `Figure ${number}${panel}.`;
  if (!label.parentElement) caption.prepend(label, document.createTextNode(' '));
  if (!figure.id) figure.id = labelSlug(caption.textContent.replace(/^Figure\s+\d+\.\s*/, ''), 'fig');
  figureNumbers.set(figure.id, `${number}${panel}`);
});

document.querySelectorAll('a[data-figure-ref]').forEach(link => {
  const number = figureNumbers.get(link.getAttribute('href').slice(1));
  if (number) link.textContent = `Figure ${number}`;
});

const tables = [...document.querySelectorAll('main table')].filter(table => table.querySelector('caption'));
tables.forEach((table, index) => {
  const caption = table.querySelector('caption');
  const label = caption.querySelector('.table-number') ?? document.createElement('span');
  label.className = 'table-number';
  label.textContent = `Table ${index + 1}.`;
  if (!label.parentElement) caption.prepend(label, document.createTextNode(' '));
  if (!table.id) table.id = labelSlug(caption.textContent.replace(/^Table\s+\d+\.\s*/, ''), 'tbl');
});
