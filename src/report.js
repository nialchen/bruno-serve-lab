// The one-page report: drawn on a canvas, then saved as PNG or PDF.

import { listCautions } from './analysis.js';
import { KEYFRAME } from './keyframe.js';
import { METRICS, formatMetric } from './metrics.js';
import { pictureToPdf } from './pdf.js';
import { PHASES } from './phases.js';

const PAGE = { width: 1700, height: 2200 }; // US Letter at 200 dots per inch
const MARGIN = 110;
const INNER = PAGE.width - 2 * MARGIN;
const COLOR = { brown: '#4E3629', red: '#C00404', soft: '#75645B', line: '#D9D0CB', tint: '#F6F3F1', white: '#FFFFFF' };
const text = (size, weight = 400) => `${weight} ${size}px Barlow, sans-serif`;
const display = (size, weight = 700) => `${weight} ${size}px "Barlow Condensed", sans-serif`;

/** `keyFrames` maps each phase id to a canvas from renderKeyFrame(). */
export async function saveReport(format, { name, serve, markers, result, keyFrames }) {
  await Promise.all([text(30), text(30, 600), display(40), display(40, 600)].map((font) => document.fonts.load(font)));
  const canvas = drawReport({ name, serve, markers, result, keyFrames });

  let blob;
  if (format === 'pdf') {
    const jpeg = await toBlob(canvas, 'image/jpeg', 0.92);
    blob = pictureToPdf(new Uint8Array(await jpeg.arrayBuffer()), canvas.width, canvas.height);
  } else {
    blob = await toBlob(canvas, 'image/png');
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'serve'}-report.${format}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function drawReport({ name, serve, markers, result, keyFrames }) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, PAGE);
  const ctx = canvas.getContext('2d');
  const write = (string, x, y, font, color = COLOR.brown, align = 'left') => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.fillText(string, x, y);
  };
  const right = PAGE.width - MARGIN;

  ctx.fillStyle = COLOR.white;
  ctx.fillRect(0, 0, PAGE.width, PAGE.height);

  // Header band
  ctx.fillStyle = COLOR.brown;
  ctx.fillRect(0, 0, PAGE.width, 210);
  write('Bruno Serve Lab', MARGIN, 88, display(44, 600), '#E3D8D2');
  write(fit(ctx, name, INNER - 420, display(76)), MARGIN, 168, display(76), COLOR.white);
  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  write(today, right, 88, text(30), '#E3D8D2', 'right');
  write(serve.setup.hand === 'right' ? 'Right-handed' : 'Left-handed', right, 164, text(30), COLOR.white, 'right');

  // Key frames
  const gap = 40;
  const pictureWidth = (INNER - 2 * gap) / 3;
  const pictureHeight = (pictureWidth * KEYFRAME.height) / KEYFRAME.width;
  let y = 280;
  PHASES.forEach((phase, i) => {
    const x = MARGIN + i * (pictureWidth + gap);
    ctx.drawImage(keyFrames[phase.id], x, y, pictureWidth, pictureHeight);
    write(phase.name, x, y + pictureHeight + 52, display(42));
    write(describeMoment(serve, markers, phase.id), x, y + pictureHeight + 92, text(28), COLOR.soft);
  });
  y += pictureHeight + 160;

  // Headline numbers
  const headline = [
    ['Trophy to contact', `${result.trophyToContact.toFixed(2)} s`],
    ['Contact height', result.contactHeight ? `${result.contactHeight.value.toFixed(2)}× standing height` : '–'],
  ];
  ctx.fillStyle = COLOR.tint;
  ctx.fillRect(MARGIN, y, INNER, 150);
  headline.forEach(([label, value], i) => {
    const x = MARGIN + 40 + (i * INNER) / 2;
    write(label, x, y + 52, text(28), COLOR.soft);
    write(value, x, y + 118, display(62));
  });
  y += 230;

  // Metrics table
  const columns = PHASES.map((_, i) => MARGIN + 760 + i * ((INNER - 760) / 2));
  PHASES.forEach((phase, i) => write(phase.short[0].toUpperCase() + phase.short.slice(1), columns[i], y, text(30, 600), COLOR.brown, 'right'));
  y += 24;
  for (const metric of METRICS) {
    ctx.fillStyle = COLOR.line;
    ctx.fillRect(MARGIN, y, INNER, 2);
    write(metric.name, MARGIN, y + 54, text(32));
    PHASES.forEach((phase, i) => {
      const cell = result.phases[phase.id]?.[metric.id];
      const value = (cell?.caution ? '≈ ' : '') + formatMetric(metric, cell?.value);
      write(value, columns[i], y + 56, display(44, 600), cell?.caution ? COLOR.soft : COLOR.brown, 'right');
    });
    y += 80;
  }
  ctx.fillStyle = COLOR.line;
  ctx.fillRect(MARGIN, y, INNER, 2);
  y += 56;

  // Notes
  const paragraph = (string, color) => {
    for (const line of wrap(ctx, string, INNER, text(25))) {
      if (y > PAGE.height - 60) return;
      write(line, MARGIN, y, text(25), color);
      y += 34;
    }
    y += 10;
  };
  for (const { message, where } of listCautions(result, METRICS)) {
    paragraph(where.length ? `≈ ${message} Affects ${where.join(', ')}.` : message, COLOR.brown);
  }
  paragraph(
    'Angles: 180° is a straight joint. Shoulder tilt is positive when the tossing shoulder is higher. Trunk lean is ' +
      'positive toward the net. Heights are measured at the wrist, as a multiple of standing height.',
    COLOR.soft,
  );
  paragraph(
    'Estimated from 2D body tracking in one side-view video. The racket and ball are not tracked. ' +
      'Use it to compare serves filmed the same way, not as a laboratory measurement.',
    COLOR.soft,
  );
  return canvas;
}

/** Example: "0.73 s before contact". */
export function describeMoment(serve, markers, id) {
  const { times } = serve.clip;
  const seconds = (times[markers.contact] - times[markers[id]]) / serve.slowdown;
  if (id === 'contact') return `${((times[markers.contact] - times[0]) / serve.slowdown).toFixed(2)} s into the clip`;
  return `${Math.abs(seconds).toFixed(2)} s ${seconds >= 0 ? 'before' : 'after'} contact`;
}

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));

/** Shortens text with an ellipsis until it fits. */
function fit(ctx, string, width, font) {
  ctx.font = font;
  if (ctx.measureText(string).width <= width) return string;
  let short = string;
  while (short && ctx.measureText(`${short}…`).width > width) short = short.slice(0, -1);
  return `${short.trimEnd()}…`;
}

function wrap(ctx, string, width, font) {
  ctx.font = font;
  const lines = [''];
  for (const word of string.split(' ')) {
    const longer = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (ctx.measureText(longer).width <= width) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}
