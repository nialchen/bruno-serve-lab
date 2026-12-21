// Turns a pose into the numbers a coach reads. Pure geometry, no browser code.
//
// Coordinates are video pixels: x grows to the right, y grows DOWN.
//
// `setup` describes the serve:
//   hand       'right' | 'left', the hitting hand
//   direction  1 if the player serves toward the right of the picture, -1 if left
//
// `scale` comes from measureScale() and turns pixels into body heights.

import { POINT } from './points.js';

const DEGREES = 180 / Math.PI;

// Eye level as a share of standing height (Drillis & Contini body segment
// data, as used in Winter's Biomechanics). MediaPipe has no point for the top
// of the head, so standing height is worked out from the eyes.
const EYE_LEVEL = 0.936;

// Below this MediaPipe visibility score, a point is likely hidden or guessed.
const MIN_VISIBILITY = 0.5;

/**
 * Every metric in display order. `notable` is the gap that compare mode
 * highlights. The values come from the spread between four back-to-back serves
 * by one player in our test clips, so smaller gaps are likely noise.
 */
export const METRICS = [
  {
    id: 'frontKnee', name: 'Front knee angle', unit: '°', digits: 0, notable: 10,
    about: 'Bend of the leg nearer the net. 180° is straight, smaller is a deeper bend.',
  },
  {
    id: 'backKnee', name: 'Back knee angle', unit: '°', digits: 0, notable: 10,
    about: 'Bend of the leg farther from the net, on the racket side.',
  },
  {
    id: 'elbow', name: 'Hitting elbow angle', unit: '°', digits: 0, notable: 20,
    about: 'Shoulder to elbow to wrist on the racket arm. 180° is a fully straight arm.',
  },
  {
    id: 'shoulderTilt', name: 'Shoulder tilt', unit: '°', digits: 0, notable: 10,
    about: 'Slope of the line between the shoulders. Positive means the tossing shoulder is higher, negative means the hitting shoulder is higher.',
  },
  {
    id: 'trunkLean', name: 'Trunk lean', unit: '°', digits: 0, notable: 8,
    about: 'Lean of the hip-to-shoulder line from vertical. Positive is toward the net, negative is away from it.',
  },
  {
    id: 'wristHeight', name: 'Hitting wrist height', unit: '×', digits: 2, notable: 0.08,
    about: 'Height of the hitting wrist above the ground, as a multiple of standing height. At contact this is the contact height.',
  },
];

/** Gap in trophy-to-contact time that compare mode highlights, in seconds. */
export const NOTABLE_SECONDS = 0.2;

/** The points of interest, named by their role in the serve. */
export function roles(pose, hand) {
  const [hit, toss] = hand === 'right' ? ['r', 'l'] : ['l', 'r'];
  const point = (side, joint) => pose[POINT[side + joint]];
  return {
    hitShoulder: point(hit, 'Shoulder'), hitElbow: point(hit, 'Elbow'), hitWrist: point(hit, 'Wrist'),
    tossShoulder: point(toss, 'Shoulder'), tossWrist: point(toss, 'Wrist'),
    // Players serve side-on: the leg nearer the net is on the tossing side.
    frontHip: point(toss, 'Hip'), frontKnee: point(toss, 'Knee'), frontAnkle: point(toss, 'Ankle'),
    backHip: point(hit, 'Hip'), backKnee: point(hit, 'Knee'), backAnkle: point(hit, 'Ankle'),
  };
}

/** Angle at joint `b` between the segments to `a` and `c`. 180 is straight. */
export function jointAngle(a, b, c) {
  const angle = Math.abs(Math.atan2(a.y - b.y, a.x - b.x) - Math.atan2(c.y - b.y, c.x - b.x)) * DEGREES;
  return angle > 180 ? 360 - angle : angle;
}

/** Lean of the hip-to-shoulder line from vertical. Positive is toward the net. */
export function trunkLean(pose, direction) {
  const hips = midpoint(pose[POINT.lHip], pose[POINT.rHip]);
  const shoulders = midpoint(pose[POINT.lShoulder], pose[POINT.rShoulder]);
  return Math.atan2((shoulders.x - hips.x) * direction, hips.y - shoulders.y) * DEGREES;
}

/** Tilt of the shoulder line from level. Positive when the tossing shoulder is higher. */
export function shoulderTilt(pose, hand) {
  const { hitShoulder, tossShoulder } = roles(pose, hand);
  return Math.atan2(hitShoulder.y - tossShoulder.y, Math.abs(hitShoulder.x - tossShoulder.x)) * DEGREES;
}

/**
 * All metrics for one frame, as { id: { value, caution } }.
 * `caution` is null, or a sentence saying why the number may be off.
 */
export function measurePose(pose, setup, scale) {
  if (!pose) return null;
  const r = roles(pose, setup.hand);
  const hidden = (...points) =>
    points.some((p) => p.visibility < MIN_VISIBILITY) ? 'A joint is hidden or blurred in this frame.' : null;
  // As the chest turns toward the net, a side camera sees the shoulders almost
  // in line with each other. They then look far steeper than they really are.
  const turned =
    Math.abs(r.hitShoulder.x - r.tossShoulder.x) < 0.5 * scale.shoulderLength
      ? 'The shoulders have turned toward the net, so a side camera exaggerates their tilt.'
      : null;

  return {
    frontKnee: {
      value: jointAngle(r.frontHip, r.frontKnee, r.frontAnkle),
      caution: hidden(r.frontHip, r.frontKnee, r.frontAnkle),
    },
    backKnee: {
      value: jointAngle(r.backHip, r.backKnee, r.backAnkle),
      caution: hidden(r.backHip, r.backKnee, r.backAnkle),
    },
    elbow: {
      value: jointAngle(r.hitShoulder, r.hitElbow, r.hitWrist),
      caution: hidden(r.hitShoulder, r.hitElbow, r.hitWrist),
    },
    shoulderTilt: {
      value: shoulderTilt(pose, setup.hand),
      caution: hidden(r.hitShoulder, r.tossShoulder) ?? turned,
    },
    trunkLean: {
      value: trunkLean(pose, setup.direction),
      caution: hidden(r.hitShoulder, r.tossShoulder, r.frontHip, r.backHip),
    },
    wristHeight: {
      value: (scale.groundY - r.hitWrist.y) / scale.standingHeight,
      caution: hidden(r.hitWrist),
    },
  };
}

/** Typical shoulder-to-hip length in a clip: a handy ruler that ignores posture. */
export function trunkLength(poses) {
  return median(
    poses
      .filter(Boolean)
      .map((p) => Math.hypot(p[POINT.lShoulder].x - p[POINT.lHip].x, p[POINT.lShoulder].y - p[POINT.lHip].y)),
  );
}

/** Height of the eyes above the feet, and where the ground is, in one frame. */
export function posture(pose) {
  const lowest = (a, b) => Math.max(pose[a].y, pose[b].y);
  const groundY = (lowest(POINT.lHeel, POINT.lToe) + lowest(POINT.rHeel, POINT.rToe)) / 2;
  const eyeY = (pose[POINT.lEye].y + pose[POINT.rEye].y) / 2;
  return { groundY, eyeHeight: groundY - eyeY };
}

/**
 * Pixel scale of the clip, read from the frames around `standingFrame`, where
 * the player stands tallest with both feet down. The camera must not move.
 */
export function measureScale(poses, standingFrame) {
  const nearby = poses.slice(Math.max(0, standingFrame - 2), standingFrame + 3).filter(Boolean).map(posture);
  const shoulderLengths = poses
    .filter(Boolean)
    .map((p) => Math.hypot(p[POINT.lShoulder].x - p[POINT.rShoulder].x, p[POINT.lShoulder].y - p[POINT.rShoulder].y));
  return {
    groundY: median(nearby.map((p) => p.groundY)),
    standingHeight: median(nearby.map((p) => p.eyeHeight)) / EYE_LEVEL,
    shoulderLength: quantile(shoulderLengths, 0.9), // close to its true length
  };
}

export function formatMetric(metric, value) {
  if (value === null || value === undefined || Number.isNaN(value)) return '–';
  const rounded = value.toFixed(metric.digits);
  // Avoid printing "-0".
  return (Number(rounded) === 0 ? (0).toFixed(metric.digits) : rounded.replace('-', '−')) + metric.unit;
}

export function median(values) {
  return quantile(values, 0.5);
}

export function quantile(values, q) {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const at = (sorted.length - 1) * q;
  const low = Math.floor(at);
  return sorted[low] + (sorted[Math.ceil(at)] - sorted[low]) * (at - low);
}

const midpoint = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
