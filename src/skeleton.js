// Draws a pose on a canvas whose coordinates are video pixels.

import { jointAngle, roles } from './metrics.js';
import { POINT as P } from './points.js';

const BROWN = '#4E3629';
const RED = '#C00404';
const WHITE = '#FFFFFF';

const BODY = [
  [P.lShoulder, P.rShoulder], [P.lHip, P.rHip],
  [P.lShoulder, P.lHip], [P.rShoulder, P.rHip],
  [P.lHip, P.lKnee], [P.lKnee, P.lAnkle], [P.lAnkle, P.lHeel], [P.lHeel, P.lToe], [P.lAnkle, P.lToe],
  [P.rHip, P.rKnee], [P.rKnee, P.rAnkle], [P.rAnkle, P.rHeel], [P.rHeel, P.rToe], [P.rAnkle, P.rToe],
];
const ARM = {
  left: [[P.lShoulder, P.lElbow], [P.lElbow, P.lWrist]],
  right: [[P.rShoulder, P.rElbow], [P.rElbow, P.rWrist]],
};

/**
 * @param unit  size of one screen pixel in video pixels, so lines keep the
 *              same thickness whatever the video resolution
 * @param hand  'left' | 'right' | null: the hitting arm, drawn in red
 */
export function drawSkeleton(ctx, pose, { unit = 1, hand = null } = {}) {
  if (!pose) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const white = [...BODY];
  const red = [];
  for (const side of ['left', 'right']) (side === hand ? red : white).push(...ARM[side]);

  // Each line gets an outline in the opposite tone, so it reads on any court.
  strokeBones(ctx, pose, white, BROWN, 6 * unit);
  strokeBones(ctx, pose, white, WHITE, 3 * unit);
  strokeBones(ctx, pose, red, WHITE, 7 * unit);
  strokeBones(ctx, pose, red, RED, 4 * unit);

  drawHead(ctx, pose, unit);
  ctx.restore();
}

function strokeBones(ctx, pose, bones, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const [a, b] of bones) {
    ctx.moveTo(pose[a].x, pose[a].y);
    ctx.lineTo(pose[b].x, pose[b].y);
  }
  ctx.stroke();
}

function drawHead(ctx, pose, unit) {
  const x = (pose[P.lEar].x + pose[P.rEar].x) / 2;
  const y = (pose[P.lEar].y + pose[P.rEar].y) / 2;
  ctx.beginPath();
  ctx.arc(x, y, 4 * unit, 0, 2 * Math.PI);
  ctx.fillStyle = WHITE;
  ctx.strokeStyle = BROWN;
  ctx.lineWidth = 1.5 * unit;
  ctx.fill();
  ctx.stroke();
}

/** Writes the knee and hitting-elbow angles next to the joints. */
export function drawAngles(ctx, pose, { unit = 1, setup }) {
  if (!pose) return;
  const r = roles(pose, setup.hand);
  // Tags sit on the outer side of each joint: front knee toward the net, back
  // knee away from it, elbow away from the shoulder.
  const elbowSide = Math.sign(r.hitElbow.x - r.hitShoulder.x) || 1;
  drawTag(ctx, r.frontKnee, setup.direction, jointAngle(r.frontHip, r.frontKnee, r.frontAnkle), unit);
  drawTag(ctx, r.backKnee, -setup.direction, jointAngle(r.backHip, r.backKnee, r.backAnkle), unit);
  drawTag(ctx, r.hitElbow, elbowSide, jointAngle(r.hitShoulder, r.hitElbow, r.hitWrist), unit);
}

function drawTag(ctx, joint, side, degrees, unit) {
  const label = `${Math.round(degrees)}°`;
  ctx.save();
  ctx.font = `600 ${16 * unit}px "Barlow Condensed", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const width = ctx.measureText(label).width + 10 * unit;
  const height = 21 * unit;
  const x = joint.x + side * (12 * unit + width / 2);
  ctx.fillStyle = BROWN;
  ctx.beginPath();
  ctx.roundRect(x - width / 2, joint.y - height / 2, width, height, 4 * unit);
  ctx.fill();
  ctx.fillStyle = WHITE;
  ctx.fillText(label, x, joint.y + unit);
  ctx.restore();
}
