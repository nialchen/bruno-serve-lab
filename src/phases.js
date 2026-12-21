// Finds the key moments of a serve from joint positions over time.
//
// The order of events used here:
//   1. the tossing hand rises past its shoulder and peaks
//   2. the racket elbow rises to a first peak            -> TROPHY
//   3. the knees load, which lowers the whole body       -> DEEPEST KNEE BEND
//   4. legs and arm drive up, the hitting wrist peaks    -> CONTACT
//
// Contact is found first because it is the clearest event. The others are
// searched for backwards from it. That way ball bounces before the serve and
// the landing after it cannot be mistaken for a phase.

import { jointAngle, median, posture, roles, trunkLength } from './metrics.js';
import { POINT } from './points.js';

/** The three phases, in the order they are shown. */
export const PHASES = [
  { id: 'trophy', name: 'Trophy position', short: 'trophy' },
  { id: 'knee', name: 'Deepest knee bend', short: 'knee bend' },
  { id: 'contact', name: 'Contact', short: 'contact' },
];

// The toss and swing always fit in this many seconds before contact.
const SERVE_SECONDS = 2.5;

/**
 * The three signals the phases are read from, one value per frame.
 * Heights are in pixels, counted upward from the bottom of the picture.
 */
export function serveSignals(poses, hand, videoHeight, fps) {
  const perFrame = (read) => smooth(fillGaps(poses.map((pose) => (pose ? read(roles(pose, hand)) : null))), fps);
  return {
    wrist: perFrame((r) => videoHeight - r.hitWrist.y),
    elbow: perFrame((r) => videoHeight - r.hitElbow.y),
    tossWrist: perFrame((r) => videoHeight - r.tossWrist.y),
    tossShoulder: perFrame((r) => videoHeight - r.tossShoulder.y),
    knee: perFrame(
      (r) => (jointAngle(r.frontHip, r.frontKnee, r.frontAnkle) + jointAngle(r.backHip, r.backKnee, r.backAnkle)) / 2,
    ),
    trunk: trunkLength(poses),
  };
}

/** Returns frame numbers { trophy, knee, contact }. `fps` is in real time. */
export function detectPhases(signals, fps) {
  const contact = findContact(signals.wrist, signals.tossWrist, signals.trunk);
  const earliest = Math.max(0, contact - Math.round(SERVE_SECONDS * fps));

  // The toss: from the tossing wrist passing its shoulder, to its highest point.
  const tossPeak = highest(signals.tossWrist, earliest, contact);
  let tossStart = tossPeak;
  while (tossStart > earliest && signals.tossWrist[tossStart - 1] > signals.tossShoulder[tossStart - 1]) tossStart -= 1;

  // The elbow is higher still at contact, so "highest" only makes sense before
  // the swing. The swing starts where the elbow is lowest after the toss peak.
  const swingStart = lowest(signals.elbow, tossPeak, contact);
  const trophy = highest(signals.elbow, tossStart, swingStart);

  // Knees are often bent while bouncing the ball or starting the toss, so only
  // look once the player is loading for the jump.
  const knee = lowest(signals.knee, Math.min(trophy, tossPeak), contact);

  return { trophy, knee, contact };
}

/**
 * Contact is where the hitting wrist is highest, counting only frames where it
 * is well above the tossing wrist. By contact the tossing arm has come down.
 * Without that rule, a hitting arm hidden behind the body can win early,
 * because the tracker then draws both wrists on the raised tossing arm.
 */
function findContact(hitWrist, tossWrist, trunk) {
  const clear = hitWrist.map((height, i) => (height - tossWrist[i] > 0.5 * trunk ? height : -Infinity));
  const best = highest(clear, 0, clear.length - 1);
  return clear[best] === -Infinity ? highest(hitWrist, 0, hitWrist.length - 1) : best;
}

/**
 * Which hand holds the racket. Both hands go overhead in a serve, equally fast,
 * but always in the same order: tossing hand first, hitting hand second. So
 * when the hitting hand peaks, the other one was high just before, not after.
 */
export function detectHand(poses, videoHeight, fps) {
  const { wrist: right, tossWrist: left, trunk } = serveSignals(poses, 'right', videoHeight, fps);
  const reach = Math.round(SERVE_SECONDS * fps);
  const hitsLast = (wrist, other) => {
    const peak = findContact(wrist, other, trunk);
    const before = other[highest(other, Math.max(0, peak - reach), peak)];
    const after = other[highest(other, peak, Math.min(wrist.length - 1, peak + reach))];
    return before - after;
  };
  return hitsLast(left, right) > hitsLast(right, left) ? 'left' : 'right';
}

/**
 * Which way the player serves in the picture: 1 right, -1 left. Read from two
 * things that always point at the net: the hitting hand sweeping through
 * contact, and the player's nose (ahead of the ears) before the swing.
 */
export function detectDirection(poses, hand, contact, fps) {
  const wristX = smooth(fillGaps(poses.map((pose) => (pose ? roles(pose, hand).hitWrist.x : null))), fps);
  const reach = Math.max(1, Math.round(0.1 * fps));
  const sweep = wristX[Math.min(wristX.length - 1, contact + reach)] - wristX[Math.max(0, contact - reach)];

  const beforeSwing = poses.slice(Math.max(0, contact - Math.round(SERVE_SECONDS * fps)), contact + 1).filter(Boolean);
  const gaze = median(beforeSwing.map((p) => p[POINT.nose].x - (p[POINT.lEar].x + p[POINT.rEar].x) / 2));

  // A nose is only a few pixels ahead of the ears, hence the larger weight.
  return sweep + 4 * gaze < 0 ? -1 : 1;
}

/** The frame before the knee bend where the player stands tallest. */
export function findStandingFrame(poses, kneeFrame, fps) {
  const heights = smooth(fillGaps(poses.map((pose) => (pose ? posture(pose).eyeHeight : null))), fps);
  return highest(heights, 0, kneeFrame);
}

// --- Signal helpers -------------------------------------------------------

export function highest(values, from, to) {
  let best = from;
  for (let i = from; i <= to; i += 1) if (values[i] > values[best]) best = i;
  return best;
}

export function lowest(values, from, to) {
  let best = from;
  for (let i = from; i <= to; i += 1) if (values[i] < values[best]) best = i;
  return best;
}

/** Fills frames where no player was found with a straight line between neighbours. */
export function fillGaps(values) {
  const known = values.flatMap((value, i) => (value === null ? [] : [i]));
  if (known.length === 0) return values.map(() => 0);
  return values.map((value, i) => {
    if (value !== null) return value;
    const after = known.find((k) => k > i);
    const before = known.findLast((k) => k < i);
    if (before === undefined) return values[after];
    if (after === undefined) return values[before];
    return values[before] + ((values[after] - values[before]) * (i - before)) / (after - before);
  });
}

/**
 * Removes single-frame glitches (running median) and jitter (running mean).
 * The window is about 1/20 s, short enough to keep the peak at contact sharp.
 */
export function smooth(values, fps) {
  const reach = Math.max(1, Math.round(0.02 * fps));
  const around = (list, i) => list.slice(Math.max(0, i - reach), i + reach + 1);
  const steady = values.map((_, i) => median(around(values, i)));
  return steady.map((_, i) => {
    const near = around(steady, i);
    return near.reduce((sum, v) => sum + v, 0) / near.length;
  });
}
