// Starts the page: two serve panels (the second only shows in compare mode)
// and the switch between modes.

import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';

import { renderComparison } from './compare.js';
import { METRICS } from './metrics.js';
import { ServePanel } from './panel.js';
import { loadModel } from './pose.js';

// Missing in old browsers, and VideoDecoder also on pages opened over plain http.
const supported = 'VideoDecoder' in window && 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
document.querySelector('#unsupported').hidden = supported;

const panels = supported ? ['A', 'B'].map((slot) => new ServePanel(slot, update)) : [];
document.querySelector('#panels').append(...panels.map((panel) => panel.root));

document.querySelector('#metric-help').innerHTML = METRICS.map(
  ({ name, about }) => `<div><dt>${name}</dt><dd>${about}</dd></div>`,
).join('');

for (const option of document.querySelectorAll('[name=mode]')) option.addEventListener('change', update);

function update() {
  const comparing = document.querySelector('[name=mode]:checked').value === 'compare';
  document.body.classList.toggle('comparing', comparing);
  if (comparing && supported) renderComparison(document.querySelector('#comparison-body'), ...panels);
}

update();

// Fetch the pose model now, so the first upload does not have to wait for it.
// If this fails, the upload tries again and reports the problem.
if (supported) loadModel().catch(() => {});
