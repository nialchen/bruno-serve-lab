// Ties detection and measurement together for one serve.
//
//   poses --analyzeServe()--> signals + detected markers
//   markers (detected or moved by the user) --measureServe()--> numbers

import { measurePose, measureScale } from './metrics.js';
import { PHASES, detectDirection, detectHand, detectPhases, findStandingFrame, serveSignals } from './phases.js';

/**
 * @param options.hand       'right' | 'left', or undefined to detect it
 * @param options.direction  1 | -1, or undefined to detect it
 * @param options.slowdown   how many times slower than real life the video plays
 */
export function analyzeServe(clip, poses, { hand, direction, slowdown = 1 } = {}) {
  const fps = clip.fps * slowdown;
  hand ??= detectHand(poses, clip.height, fps);
  const signals = serveSignals(poses, hand, clip.height, fps);
  const phases = detectPhases(signals, fps);
  direction ??= detectDirection(poses, hand, phases.contact, fps);
  const standing = findStandingFrame(poses, phases.knee, fps);
  return { clip, poses, slowdown, setup: { hand, direction }, signals, detected: { ...phases, standing } };
}

/** `markers` holds a frame number for trophy, knee, contact and standing. */
export function measureServe(serve, markers) {
  const { clip, poses, setup, slowdown } = serve;
  const scale = measureScale(poses, markers.standing);
  const phases = Object.fromEntries(PHASES.map(({ id }) => [id, measurePose(poses[markers[id]], setup, scale)]));
  return {
    scale,
    phases,
    contactHeight: phases.contact?.wristHeight ?? null,
    trophyToContact: (clip.times[markers.contact] - clip.times[markers.trophy]) / slowdown,
  };
}

/** Every reason to doubt a number, as { message, where: ['Shoulder tilt at contact', ...] }. */
export function listCautions(result, metrics) {
  const byMessage = new Map();
  for (const phase of PHASES) {
    const values = result.phases[phase.id];
    if (!values) {
      byMessage.set(`No player was found at ${phase.name.toLowerCase()}. Move that marker by a frame or two.`, []);
      continue;
    }
    for (const metric of metrics) {
      const { caution } = values[metric.id];
      if (!caution) continue;
      if (!byMessage.has(caution)) byMessage.set(caution, []);
      byMessage.get(caution).push(`${metric.name.toLowerCase()} at ${phase.short}`);
    }
  }
  return [...byMessage].map(([message, where]) => ({ message, where }));
}
