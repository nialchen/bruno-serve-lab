// The timeline under the video: one small chart per phase, each showing the
// signal that phase is read from, with its marker sitting on the curve.
//
//   racket elbow height   highest before the swing -> trophy
//   knee angle            lowest                   -> deepest knee bend
//   hitting wrist height  highest                  -> contact
//   eye height            tallest while standing   -> the ruler for heights
//
// Seeing the curve makes a wrong marker obvious, and shows where to drag it.

const SVG = 'http://www.w3.org/2000/svg';

const LANES = [
  { id: 'trophy', name: 'Trophy', signal: 'Racket elbow height', unit: '×', digits: 2 },
  { id: 'knee', name: 'Knee bend', signal: 'Knee angle, both legs', unit: '°', digits: 0 },
  { id: 'contact', name: 'Contact', signal: 'Hitting wrist height', unit: '×', digits: 2 },
  { id: 'standing', name: 'Standing', signal: 'Eye height, sets the scale', unit: '×', digits: 2 },
];

export class Timeline {
  /**
   * @param on.scrub(frame)       the user points at a frame
   * @param on.move(id, frame)    the user moves a marker
   * @param on.reset(id)          the user returns a marker to its detected spot
   */
  constructor(root, on) {
    this.root = root;
    this.on = on;
    this.count = 0;
    this.frame = 0;
    this.lanes = LANES.map((lane) => this.#buildLane(lane));
  }

  /** `series` maps each lane id to an array with one value per frame. */
  setData(series) {
    this.count = series.trophy.length;
    for (const lane of this.lanes) {
      const values = series[lane.id];
      const low = Math.min(...values);
      const range = Math.max(...values) - low || 1;
      lane.values = values;
      lane.depth = values.map((value) => 1 - (value - low) / range); // 0 top, 1 bottom
      lane.path.setAttribute('d', linePath(lane.depth));
    }
    this.setFrame(Math.min(this.frame, this.count - 1));
  }

  /** `manual` is the set of marker ids the user has moved. */
  setMarkers(markers, manual) {
    for (const lane of this.lanes) {
      const frame = markers[lane.id];
      lane.frame = frame;
      lane.marker.style.left = `${this.#percent(frame)}%`;
      lane.dot.style.setProperty('--depth', lane.depth[frame]);
      lane.marker.setAttribute('aria-valuemax', this.count);
      lane.marker.setAttribute('aria-valuenow', frame + 1);
      lane.marker.setAttribute('aria-valuetext', `Frame ${frame + 1}`);
      lane.reset.hidden = !manual.has(lane.id);
    }
  }

  setFrame(frame) {
    this.frame = frame;
    for (const lane of this.lanes) lane.playhead.style.left = `${this.#percent(frame)}%`;
    this.#showValues(frame);
  }

  #showValues(frame) {
    for (const { value, values, unit, digits } of this.lanes) {
      value.textContent = values ? values[frame].toFixed(digits) + unit : '';
    }
  }

  #percent(frame) {
    return this.count > 1 ? (frame / (this.count - 1)) * 100 : 0;
  }

  #frameAt(lane, event) {
    const box = lane.track.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    return Math.round(share * (this.count - 1));
  }

  #buildLane({ id, name, signal, unit, digits }) {
    const row = document.createElement('div');
    row.className = `lane lane-${id}`;
    row.innerHTML = `
      <div class="lane-label"><strong>${name}</strong> <span>${signal}</span></div>
      <div class="lane-track">
        <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true"></svg>
        <div class="lane-hover" hidden></div>
        <div class="lane-playhead"></div>
        <div class="marker" role="slider" tabindex="0" aria-valuemin="1" aria-label="${name} marker">
          <span class="marker-dot"></span>
        </div>
      </div>
      <output class="lane-value"></output>
      <div class="lane-actions">
        <button type="button" class="small set" title="Move the ${name.toLowerCase()} marker to the frame on screen">Set here</button>
        <button type="button" class="small reset" title="Go back to the detected frame" hidden>Undo</button>
      </div>`;
    const path = document.createElementNS(SVG, 'path');
    row.querySelector('svg').append(path);
    this.root.append(row);

    const lane = {
      id, unit, digits, path,
      frame: 0,
      track: row.querySelector('.lane-track'),
      marker: row.querySelector('.marker'),
      dot: row.querySelector('.marker-dot'),
      hover: row.querySelector('.lane-hover'),
      playhead: row.querySelector('.lane-playhead'),
      value: row.querySelector('.lane-value'),
      reset: row.querySelector('.reset'),
    };
    this.#listen(lane);
    row.querySelector('.set').addEventListener('click', () => this.on.move(id, this.frame));
    lane.reset.addEventListener('click', () => this.on.reset(id));
    return lane;
  }

  /** Press on the chart to scrub, press on a marker to move it. */
  #listen(lane) {
    const { track, marker, hover } = lane;
    let dragging = null; // null | 'marker' | 'playhead'

    track.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !this.count) return;
      dragging = event.target.closest('.marker') ? 'marker' : 'playhead';
      track.setPointerCapture(event.pointerId);
      hover.hidden = true;
      if (dragging === 'marker') marker.focus({ preventScroll: true });
      else this.on.scrub(this.#frameAt(lane, event));
      event.preventDefault();
    });
    track.addEventListener('pointermove', (event) => {
      if (!this.count) return;
      const frame = this.#frameAt(lane, event);
      if (dragging === 'marker') {
        if (frame !== lane.frame) this.on.move(lane.id, frame);
      } else if (dragging === 'playhead') {
        this.on.scrub(frame);
      } else if (event.pointerType === 'mouse') {
        // Hovering previews the values without moving the video.
        hover.hidden = false;
        hover.style.left = `${this.#percent(frame)}%`;
        this.#showValues(frame);
      }
    });
    track.addEventListener('pointerleave', () => {
      hover.hidden = true;
      this.#showValues(this.frame);
    });
    for (const end of ['pointerup', 'pointercancel']) track.addEventListener(end, () => (dragging = null));

    marker.addEventListener('keydown', (event) => {
      const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 }[event.key];
      if (!step) return;
      event.preventDefault();
      event.stopPropagation(); // the panel uses arrow keys to step the video
      this.on.move(lane.id, Math.min(this.count - 1, Math.max(0, lane.frame + step)));
    });
  }
}

/** Turns depths (0 top, 1 bottom) into a line across the 1000 x 100 drawing area. */
function linePath(depths) {
  const stepX = 1000 / Math.max(1, depths.length - 1);
  return depths.map((depth, i) => `${i ? 'L' : 'M'}${(i * stepX).toFixed(1)} ${(depth * 100).toFixed(1)}`).join('');
}
