// Video playback that always knows which frame is on screen.

import { nearestFrame } from './video.js';

export class Player {
  /** `onFrame(index)` runs every time a new frame is actually displayed. */
  constructor(video, onFrame) {
    this.video = video;
    this.onFrame = onFrame;
    this.index = 0;
    this.clip = null;
    this.offset = 0; // <video> clock minus file clock
    this.target = null; // last frame asked for, null once playback takes over
    this.sought = null; // frame the <video> was last sent to

    video.addEventListener('seeked', () => {
      // Newer requests may have come in while this seek was running.
      if (this.target !== null && this.target !== this.sought) this.#seekToTarget();
    });
    video.addEventListener('play', () => (this.target = null));
    // Reports the exact timestamp of each displayed frame. This is what keeps
    // the skeleton in step with the picture during playback and scrubbing.
    const report = (_now, { mediaTime }) => {
      if (this.clip) {
        this.index = nearestFrame(this.clip.times, mediaTime - this.offset);
        this.onFrame(this.index);
      }
      video.requestVideoFrameCallback(report);
    };
    video.requestVideoFrameCallback(report);
  }

  async load(clip) {
    this.clip = null;
    this.target = null;
    const { video } = this;
    const firstFrame = new Promise((resolve, reject) => {
      video.requestVideoFrameCallback((_now, { mediaTime }) => resolve(mediaTime));
      video.addEventListener('error', () => reject(new Error('This browser cannot play this video.')), { once: true });
      // Some browsers show no frame until asked for one.
      video.addEventListener('loadeddata', () => (video.currentTime = 0), { once: true });
      setTimeout(() => resolve(clip.times[0]), 4000);
    });
    video.src = clip.url;
    // Browsers may start the clock at zero even if the first frame does not.
    this.offset = (await firstFrame) - clip.times[0];
    this.clip = clip;
    this.index = 0;
    this.onFrame(0);
  }

  unload() {
    this.clip = null;
    this.target = null;
    this.index = 0;
    this.video.pause();
    this.video.removeAttribute('src');
    this.video.load();
  }

  /** Playback speed. Kept as the default too, because loading resets it. */
  setRate(rate) {
    this.video.defaultPlaybackRate = rate;
    this.video.playbackRate = rate;
  }

  get playing() {
    return !this.video.paused && !this.video.ended;
  }

  toggle() {
    if (this.playing) this.video.pause();
    else this.video.play();
  }

  /** Counts from the last requested frame, so quick key presses all register. */
  step(frames) {
    this.goTo((this.target ?? this.index) + frames);
  }

  /** Shows a frame. While dragging, frames we cannot keep up with are skipped. */
  goTo(index) {
    if (!this.clip) return;
    this.video.pause();
    this.target = Math.min(Math.max(index, 0), this.clip.times.length - 1);
    if (!this.video.seeking) this.#seekToTarget();
  }

  #seekToTarget() {
    this.sought = this.target;
    const { times } = this.clip;
    const start = times[this.target];
    const end = times[this.target + 1] ?? start + 1 / 60;
    // Aim for the middle of the frame, so rounding cannot land on a neighbour.
    this.video.currentTime = (start + end) / 2 + this.offset;
  }
}
