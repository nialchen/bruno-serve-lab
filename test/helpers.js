// A stick figure that serves, so tests know the right answer in advance.

import { POINT as P } from '../src/points.js';

export const VIDEO_HEIGHT = 1000;
const GROUND = 900;

/** A pose from named points; everything else sits at the hips. */
export function makePose(points, visibility = 1) {
  const pose = Array.from({ length: 33 }, () => ({ x: 500, y: 640, visibility }));
  for (const [name, [x, y]] of Object.entries(points)) pose[P[name]] = { x, y, visibility };
  return pose;
}

// Hand-placed key poses of a right-hander serving to the right (up = smaller y).
// Times are seconds before contact. The front leg is the left one.
const KEY_POSES = [
  // Bouncing the ball: deeply bent on purpose, to try to fool the knee marker.
  { t: -3.2, hip: 660, shoulder: 520, tilt: 0, hitElbow: [470, 600], hitWrist: [500, 640], tossWrist: [560, 640], bend: 70 },
  { t: -2.4, hip: 640, shoulder: 490, tilt: 0, hitElbow: [470, 580], hitWrist: [500, 630], tossWrist: [560, 630], bend: 0 },
  { t: -1.5, hip: 640, shoulder: 490, tilt: 0, hitElbow: [440, 570], hitWrist: [420, 640], tossWrist: [560, 600], bend: 0 },
  // Trophy: racket elbow at its first peak.
  { t: -0.7, hip: 640, shoulder: 490, tilt: 30, hitElbow: [400, 490], hitWrist: [380, 400], tossWrist: [560, 300], bend: 10 },
  // Deepest knee bend: everything sinks.
  { t: -0.35, hip: 690, shoulder: 545, tilt: 40, hitElbow: [400, 570], hitWrist: [420, 480], tossWrist: [560, 340], bend: 60 },
  // Racket drop, then contact.
  { t: -0.15, hip: 640, shoulder: 490, tilt: 0, hitElbow: [440, 420], hitWrist: [420, 480], tossWrist: [600, 480], bend: 10 },
  { t: 0, hip: 620, shoulder: 470, tilt: -40, hitElbow: [530, 360], hitWrist: [560, 270], tossWrist: [560, 560], bend: 0 },
  { t: 0.15, hip: 630, shoulder: 490, tilt: -20, hitElbow: [600, 450], hitWrist: [690, 480], tossWrist: [540, 580], bend: 0 },
  { t: 0.6, hip: 660, shoulder: 530, tilt: 0, hitElbow: [600, 600], hitWrist: [600, 680], tossWrist: [540, 620], bend: 60 },
];

/**
 * Tracks of a full serve. Contact falls on the frame nearest to `contactAt`.
 * `hand: 'left'` swaps the labels, `direction: -1` mirrors the picture.
 */
export function makeServe({ fps = 60, hand = 'right', direction = 1 } = {}) {
  const contactAt = -KEY_POSES[0].t;
  const poses = [];
  for (let i = 0; i / fps <= contactAt + KEY_POSES.at(-1).t; i += 1) {
    const pose = poseAt(i / fps - contactAt);
    poses.push(orient(pose, hand, direction));
  }
  const frameAt = (secondsBeforeContact) => Math.round((contactAt - secondsBeforeContact) * fps);
  return { poses, trophy: frameAt(0.7), knee: frameAt(0.35), contact: frameAt(0) };
}

function poseAt(t) {
  const next = Math.max(1, KEY_POSES.findIndex((key) => key.t >= t));
  const [a, b] = [KEY_POSES[next - 1], KEY_POSES[next]];
  const share = Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t)));
  const mix = (p, q) => p + (q - p) * share;
  const mixPoint = (name) => [mix(a[name][0], b[name][0]), mix(a[name][1], b[name][1])];

  const hip = mix(a.hip, b.hip);
  const shoulder = mix(a.shoulder, b.shoulder);
  const slope = Math.tan((mix(a.tilt, b.tilt) * Math.PI) / 180) * 35;
  const bend = mix(a.bend, b.bend); // how far the knees push forward
  const hitWrist = mixPoint('hitWrist');
  return makePose({
    nose: [510, shoulder - 55], lEye: [505, shoulder - 58], rEye: [505, shoulder - 58],
    lEar: [490, shoulder - 55], rEar: [490, shoulder - 55],
    rShoulder: [465, shoulder + slope], lShoulder: [535, shoulder - slope],
    rElbow: mixPoint('hitElbow'), rWrist: hitWrist,
    lElbow: [548, (shoulder + mixPoint('tossWrist')[1]) / 2], lWrist: mixPoint('tossWrist'),
    rHip: [485, hip], lHip: [515, hip],
    rKnee: [470 + bend, (hip + GROUND) / 2], lKnee: [530 + bend, (hip + GROUND) / 2],
    rAnkle: [470, GROUND - 20], lAnkle: [530, GROUND - 20],
    rHeel: [462, GROUND], lHeel: [522, GROUND], rToe: [500, GROUND], lToe: [560, GROUND],
  });
}

function orient(pose, hand, direction) {
  const turned = pose.map((p) => ({ ...p, x: direction === 1 ? p.x : 1000 - p.x }));
  if (hand === 'right') return turned;
  const swapped = [...turned];
  for (const name of Object.keys(P)) {
    if (name.startsWith('l') && P[`r${name.slice(1)}`] !== undefined) {
      swapped[P[name]] = turned[P[`r${name.slice(1)}`]];
      swapped[P[`r${name.slice(1)}`]] = turned[P[name]];
    }
  }
  return swapped;
}
