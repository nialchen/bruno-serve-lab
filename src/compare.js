// Compare mode: the numbers of two serves side by side, big gaps highlighted.

import { METRICS, NOTABLE_SECONDS, formatMetric } from './metrics.js';
import { PHASES } from './phases.js';

/** Fills `root` with the comparison of two ServePanels. */
export function renderComparison(root, a, b) {
  if (!a.ready || !b.ready) {
    const hint = document.createElement('p');
    hint.className = 'hint';
    hint.textContent = 'Load a serve on both sides to compare their numbers.';
    root.replaceChildren(hint);
    return;
  }
  root.replaceChildren(...PHASES.map((phase) => phaseSection(phase, a, b)), timingSection(a, b));
}

function phaseSection(phase, a, b) {
  const frames = document.createElement('button');
  frames.type = 'button';
  frames.className = 'compare-frames';
  frames.title = 'Show this moment in both videos';
  frames.append(picture(a, phase.id), picture(b, phase.id));
  frames.addEventListener('click', () => [a, b].forEach((panel) => panel.showPhase(phase.id)));

  const rows = METRICS.map((metric) =>
    row(
      metric.name,
      a.result.phases[phase.id]?.[metric.id],
      b.result.phases[phase.id]?.[metric.id],
      (value) => formatMetric(metric, value),
      metric.notable,
    ),
  );
  return section('compare-phase', phase.name, frames, table(a, b, rows));
}

function timingSection(a, b) {
  const measured = (panel) => ({ value: panel.result.trophyToContact, caution: null });
  const seconds = (value) => `${value.toFixed(2).replace('-', '−')} s`;
  const rows = [row('Trophy to contact', measured(a), measured(b), seconds, NOTABLE_SECONDS)];
  return section('compare-timing', 'Timing', table(a, b, rows));
}

/** One table row. A gap is highlighted only when both numbers can be trusted. */
function row(name, cellA, cellB, format, notable) {
  const uncertain = Boolean(cellA?.caution || cellB?.caution);
  const gap = cellA && cellB ? cellB.value - cellA.value : null;

  const show = (cell) => dataCell(cell ? (cell.caution ? '≈ ' : '') + format(cell.value) : '–', cell?.caution);
  const difference = dataCell(gap === null ? '–' : (gap > 0 ? '+' : '') + format(gap), uncertain);
  difference.classList.add('difference');

  const label = document.createElement('th');
  label.scope = 'row';
  label.textContent = name;

  const tr = document.createElement('tr');
  tr.classList.toggle('notable', gap !== null && !uncertain && Math.abs(gap) >= notable);
  tr.append(label, show(cellA), show(cellB), difference);
  return tr;
}

function dataCell(content, uncertain) {
  const td = document.createElement('td');
  td.textContent = content;
  td.classList.toggle('uncertain', Boolean(uncertain));
  return td;
}

function table(a, b, rows) {
  const element = document.createElement('table');
  const head = element.createTHead().insertRow();
  head.append(document.createElement('td'));
  for (const title of [a.name, b.name, 'Difference']) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = title;
    th.title = title; // long serve names are cut off
    head.append(th);
  }
  element.createTBody().append(...rows);
  return element;
}

function section(className, title, ...content) {
  const element = document.createElement('section');
  element.className = className;
  const heading = document.createElement('h3');
  heading.textContent = title;
  element.append(heading, ...content);
  return element;
}

/** A copy of a key frame, because a canvas can only be in one place. */
function picture(panel, phaseId) {
  const copy = document.createElement('canvas');
  const source = panel.keyFrames[phaseId];
  if (source) {
    copy.width = source.width;
    copy.height = source.height;
    copy.getContext('2d').drawImage(source, 0, 0);
  }
  return copy;
}
