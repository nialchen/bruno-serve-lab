// One serve on the page: upload, video with skeleton, timeline and numbers.
// Compare mode shows two of these side by side.

import { analyzeServe, listCautions, measureServe } from './analysis.js';
import { renderKeyFrame } from './keyframe.js';
import { METRICS, formatMetric, posture } from './metrics.js';
import { PHASES, fillGaps } from './phases.js';
import { Player } from './player.js';
import { trackPoses } from './pose.js';
import { describeMoment, saveReport } from './report.js';
import { drawAngles, drawSkeleton } from './skeleton.js';
import { Timeline } from './timeline.js';
import { untangle } from './untangle.js';
import { openVideo } from './video.js';

const LONG_CLIP_SECONDS = 12;

// Two panels must not fight over the graphics card, so tracking takes turns.
let trackingQueue = Promise.resolve();

export class ServePanel {
  /** `onChange()` runs whenever this panel's numbers or key frames change. */
  constructor(slot, onChange) {
    this.slot = slot;
    this.onChange = onChange;
    this.root = document.querySelector('#panel-template').content.cloneNode(true).firstElementChild;
    this.root.setAttribute('aria-label', `Serve ${slot}`);
    this.canvas = this.$('.stage canvas');
    this.keyFrames = {}; // phase id -> picture
    this.manual = new Set(); // ids of markers the user has moved

    this.player = new Player(this.$('video'), (index) => this.#showFrame(index));
    this.timeline = new Timeline(this.$('.timeline'), {
      scrub: (frame) => this.player.goTo(frame),
      move: (id, frame) => this.#moveMarker(id, frame),
      reset: (id) => this.#resetMarker(id),
    });
    this.#buildTable();
    this.#listen();
    new ResizeObserver(() => this.#drawOverlay()).observe(this.canvas);
  }

  $(selector) {
    return this.root.querySelector(selector);
  }

  get name() {
    return this.$('.name').value.trim() || `Serve ${this.slot}`;
  }

  /** True once there are numbers to show, compare or export. */
  get ready() {
    return Boolean(this.result);
  }

  /** Shows a phase in the video. */
  showPhase(id) {
    if (this.ready) this.player.goTo(this.markers[id]);
  }

  // --- Loading --------------------------------------------------------------

  async open(file) {
    this.abort?.abort();
    this.abort = new AbortController();
    const { signal } = this.abort;
    this.#clear();
    this.#setState('loading');
    this.#setProgress('Opening the video…', 0);
    try {
      const clip = await openVideo(file);
      if (signal.aborted) return clip.close();
      this.clip = clip;
      this.$('.stage').style.setProperty('--ratio', clip.width / clip.height);
      this.$('.name').value = file.name.replace(/\.[^.]+$/, '');
      await this.player.load(clip);
      signal.throwIfAborted();

      const turn = trackingQueue.then(() => this.#track(clip, signal));
      trackingQueue = turn.catch(() => {});
      const poses = await turn;
      signal.throwIfAborted();
      if (poses.filter(Boolean).length < poses.length * 0.3) {
        throw new Error(
          'No player was found in most of this video. Film closer, with the whole body in view and good light.',
        );
      }
      this.poses = untangle(poses);
      this.#setState('ready');
      this.#analyze();
    } catch (error) {
      if (signal.aborted) return; // another video took over
      console.error(error);
      this.#clear();
      this.#setState('empty');
      this.$('.error').textContent = error.message;
    }
  }

  async #track(clip, signal) {
    signal.throwIfAborted();
    this.#setState('tracking');
    this.#setProgress('Loading the pose model…', 0);
    const total = clip.times.length;
    const advice = clip.duration > LONG_CLIP_SECONDS ? ' Trimming the video to one serve makes this faster.' : '';
    let started;
    return trackPoses(clip, {
      signal,
      onFrame: (index, pose, picture) => {
        started ??= performance.now();
        const done = index + 1;
        const secondsLeft = (((performance.now() - started) / done) * (total - done)) / 1000;
        const left = done > 10 ? `, about ${Math.max(1, Math.round(secondsLeft))} s left` : '';
        this.#setProgress(`Tracking the player: frame ${done} of ${total}${left}.${advice}`, done / total);
        this.#paint((ctx, unit) => {
          ctx.drawImage(picture, 0, 0, clip.width, clip.height);
          drawSkeleton(ctx, pose, { unit });
        });
      },
    });
  }

  #clear() {
    this.player.unload();
    this.clip?.close();
    this.clip = this.poses = this.serve = this.markers = this.result = null;
    this.keyFrames = {};
    this.manual.clear();
    this.$('.error').textContent = '';
    this.onChange();
  }

  /** 'empty' | 'loading' | 'tracking' | 'ready'. The stylesheet does the rest. */
  #setState(state) {
    this.root.dataset.state = state;
  }

  #setProgress(message, share) {
    this.$('.progress-text').textContent = message;
    this.$('progress').value = share;
  }

  // --- Analysis -------------------------------------------------------------

  /** Detects everything again, e.g. after the hitting hand was corrected. */
  #analyze() {
    const chosen = (name) => this.$(`[name=${name}]`).value;
    this.serve = analyzeServe(this.clip, this.poses, {
      hand: chosen('hand') || undefined,
      direction: Number(chosen('direction')) || undefined,
      slowdown: Number(chosen('slowdown')),
    });
    const { hand, direction } = this.serve.setup;
    const label = (name, detected) => {
      this.$(`[name=${name}] option`).textContent = chosen(name) ? 'Detect' : `${detected} (detected)`;
    };
    label('hand', hand === 'right' ? 'Right' : 'Left');
    label('direction', direction === 1 ? 'To the right' : 'To the left');

    // Markers the user placed by hand stay where they are.
    const placed = [...this.manual].map((id) => [id, this.markers[id]]);
    this.markers = { ...this.serve.detected, ...Object.fromEntries(placed) };
    this.#measure();
    this.player.goTo(this.markers.contact);
  }

  #moveMarker(id, frame) {
    this.markers[id] = frame;
    this.manual.add(id);
    this.#measure();
    this.player.goTo(frame);
  }

  #resetMarker(id) {
    this.markers[id] = this.serve.detected[id];
    this.manual.delete(id);
    this.#measure();
    this.player.goTo(this.markers[id]);
  }

  /** Recomputes every number from the current markers and shows them. */
  #measure() {
    const { serve, markers, clip } = this;
    this.result = measureServe(serve, markers);
    const { groundY, standingHeight } = this.result.scale;
    const inBodyHeights = (signal) => signal.map((h) => (h - (clip.height - groundY)) / standingHeight);
    this.timeline.setData({
      trophy: inBodyHeights(serve.signals.elbow),
      knee: serve.signals.knee,
      contact: inBodyHeights(serve.signals.wrist),
      standing: fillGaps(serve.poses.map((pose) => (pose ? posture(pose).eyeHeight / standingHeight : null))),
    });
    this.timeline.setMarkers(markers, this.manual);
    this.#fillTable();
    this.#drawOverlay();
    this.onChange();
    clearTimeout(this.keyFrameTimer);
    this.keyFrameTimer = setTimeout(() => this.#updateKeyFrames().catch(console.error), 150);
  }

  /** Decodes the three phase pictures. Runs shortly after the last change. */
  async #updateKeyFrames() {
    const { serve, markers, result } = this;
    if (!result) return;
    const pictures = {};
    // Stop early if a marker moves or another video is opened in the meantime.
    const outdated = () => this.result !== result;
    for (const { id } of PHASES) {
      try {
        pictures[id] = await renderKeyFrame(serve, markers[id], result.scale);
      } catch (error) {
        if (!outdated()) throw error;
      }
      if (outdated()) return;
    }
    this.keyFrames = pictures;
    for (const { id } of PHASES) this.$(`[data-phase=${id}] .keyframe`).replaceChildren(pictures[id]);
    this.onChange();
  }

  // --- Display --------------------------------------------------------------

  #showFrame(index) {
    const { times } = this.clip;
    const seconds = (times[index] - times[0]) / (this.serve?.slowdown ?? 1);
    this.$('.scrub').max = times.length - 1;
    this.$('.scrub').value = index;
    this.$('.readout').textContent = `Frame ${index + 1} of ${times.length}, ${seconds.toFixed(3)} s`;
    this.timeline.setFrame(index);
    this.#drawOverlay();
  }

  #drawOverlay() {
    if (this.root.dataset.state !== 'ready' || !this.serve) return;
    const { setup, poses } = this.serve;
    const pose = poses[this.player.index];
    this.#paint((ctx, unit) => {
      drawSkeleton(ctx, pose, { unit, hand: setup.hand });
      if (this.$('.show-angles').checked) drawAngles(ctx, pose, { unit, setup });
    });
  }

  /** Runs `draw(ctx, unit)` on a cleared overlay, in video pixel coordinates. */
  #paint(draw) {
    const { canvas, clip } = this;
    const density = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * density));
    canvas.height = Math.max(1, Math.round(canvas.clientHeight * density));
    const zoom = canvas.width / clip.width;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(zoom, 0, 0, zoom, 0, 0);
    draw(ctx, density / zoom);
  }

  #buildTable() {
    this.$('.results thead tr').insertAdjacentHTML(
      'beforeend',
      PHASES.map(
        ({ id, name }) => `
        <th scope="col" data-phase="${id}">
          <button type="button" class="phase" title="Show this frame in the video">
            <span class="keyframe"></span>
            <span class="phase-name">${name}</span>
            <span class="phase-time"></span>
          </button>
        </th>`,
      ).join(''),
    );
    const cells = PHASES.map(({ id }) => `<td data-cell="${id}"></td>`).join('');
    this.$('.results tbody').innerHTML = METRICS.map(
      ({ id, name }) => `<tr data-metric="${id}"><th scope="row">${name}</th>${cells}</tr>`,
    ).join('');
  }

  #fillTable() {
    const { result, serve, markers } = this;
    this.$('.stat-time').textContent = `${result.trophyToContact.toFixed(2)} s`;
    this.$('.stat-height').textContent = result.contactHeight ? `${result.contactHeight.value.toFixed(2)}×` : '–';
    for (const { id } of PHASES) {
      this.$(`[data-phase=${id}] .phase-time`).textContent = describeMoment(serve, markers, id);
      for (const metric of METRICS) {
        const cell = result.phases[id]?.[metric.id];
        const td = this.$(`[data-metric=${metric.id}] [data-cell=${id}]`);
        td.textContent = (cell?.caution ? '≈ ' : '') + formatMetric(metric, cell?.value);
        td.classList.toggle('uncertain', Boolean(cell?.caution));
      }
    }
    this.$('.cautions').replaceChildren(
      ...listCautions(result, METRICS).map(({ message, where }) => {
        const item = document.createElement('li');
        item.textContent = where.length ? `≈ ${message} Affects ${where.join(', ')}.` : message;
        return item;
      }),
    );
  }

  // --- Controls -------------------------------------------------------------

  #listen() {
    const { root, player } = this;
    const on = (selector, event, run) => this.$(selector).addEventListener(event, run);

    for (const input of root.querySelectorAll('input[type=file]')) {
      input.addEventListener('change', () => {
        if (input.files[0]) this.open(input.files[0]);
        input.value = ''; // so the same file can be chosen again
      });
    }
    // A video can be dropped anywhere on the panel.
    root.addEventListener('dragover', (event) => {
      event.preventDefault();
      root.classList.add('dropping');
    });
    root.addEventListener('dragleave', (event) => {
      if (!root.contains(event.relatedTarget)) root.classList.remove('dropping');
    });
    root.addEventListener('drop', (event) => {
      event.preventDefault();
      root.classList.remove('dropping');
      if (event.dataTransfer.files[0]) this.open(event.dataTransfer.files[0]);
    });

    on('.play', 'click', () => player.toggle());
    on('.back', 'click', () => player.step(-1));
    on('.forward', 'click', () => player.step(1));
    on('.scrub', 'input', (event) => player.goTo(Number(event.target.value)));
    on('.rate', 'change', (event) => player.setRate(Number(event.target.value)));
    on('.show-angles', 'change', () => this.#drawOverlay());
    on('.name', 'input', () => this.onChange());
    for (const event of ['play', 'pause', 'ended']) {
      on('video', event, () => (this.$('.play').textContent = player.playing ? 'Pause' : 'Play'));
    }
    for (const name of ['hand', 'direction', 'slowdown']) on(`[name=${name}]`, 'change', () => this.#analyze());
    for (const { id } of PHASES) on(`[data-phase=${id}] .phase`, 'click', () => this.showPhase(id));

    // Arrow keys step through frames, space plays. Controls keep their own keys.
    root.addEventListener('keydown', (event) => {
      if (!this.ready || event.target.closest('input, select, button')) return;
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (step) player.step(step * (event.shiftKey ? 10 : 1));
      else if (event.key === ' ') player.toggle();
      else return;
      event.preventDefault();
    });

    for (const button of root.querySelectorAll('[data-export]')) {
      button.addEventListener('click', () => this.#export(button));
    }
  }

  async #export(button) {
    const message = this.$('.export-error');
    message.textContent = '';
    button.disabled = true;
    try {
      // Export what is on screen, even if a marker moved a moment ago.
      clearTimeout(this.keyFrameTimer);
      await this.#updateKeyFrames();
      await saveReport(button.dataset.export, this);
    } catch (error) {
      console.error(error);
      message.textContent = 'The report could not be created. Try again.';
    } finally {
      button.disabled = false;
    }
  }
}
