// Key-frame pictures: the video frame at one phase, cropped to the player with
// the skeleton on top. Used in the results table, compare mode and the report.

import { POINT } from './points.js';
import { drawSkeleton } from './skeleton.js';

export const KEYFRAME = { width: 540, height: 720 };

export async function renderKeyFrame(serve, frame, scale) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, KEYFRAME);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#E9E3DF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const still = await serve.clip.still(frame);
  const pose = serve.poses[frame];

  // Same size and same ground line for all three phases, so the pictures can
  // be compared directly. 1.75 body heights leaves room for racket and jump.
  const height = 1.75 * scale.standingHeight;
  const zoom = canvas.height / height;
  const width = canvas.width / zoom;
  const top = scale.groundY + 0.1 * scale.standingHeight - height;
  const centerX = pose ? (pose[POINT.lHip].x + pose[POINT.rHip].x) / 2 : serve.clip.width / 2;

  ctx.setTransform(zoom, 0, 0, zoom, -(centerX - width / 2) * zoom, -top * zoom);
  ctx.drawImage(still, 0, 0, serve.clip.width, serve.clip.height);
  drawSkeleton(ctx, pose, { unit: 1.5 / zoom, hand: serve.setup.hand });
  return canvas;
}
