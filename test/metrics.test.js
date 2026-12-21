import assert from 'node:assert/strict';
import { test } from 'node:test';

import { METRICS, formatMetric, jointAngle, measurePose, measureScale, shoulderTilt, trunkLean } from '../src/metrics.js';
import { makePose } from './helpers.js';

const near = (actual, expected, tolerance = 0.01) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test('joint angle: straight, right angle, and independent of direction', () => {
  const at = (x, y) => ({ x, y });
  near(jointAngle(at(0, 0), at(0, 10), at(0, 20)), 180);
  near(jointAngle(at(0, 0), at(0, 10), at(10, 10)), 90);
  near(jointAngle(at(0, 0), at(0, 10), at(-10, 10)), 90);
  near(jointAngle(at(-10, 1), at(0, 0), at(-10, -1)), 11.42);
});

test('trunk lean is positive toward the net, whichever way the serve goes', () => {
  const leaningRight = makePose({ lHip: [500, 600], rHip: [500, 600], lShoulder: [600, 500], rShoulder: [600, 500] });
  near(trunkLean(leaningRight, 1), 45);
  near(trunkLean(leaningRight, -1), -45);
});

test('shoulder tilt is positive when the tossing shoulder is higher', () => {
  const leftHigher = makePose({ lShoulder: [540, 400], rShoulder: [500, 440] });
  near(shoulderTilt(leftHigher, 'right'), 45); // a right-hander tosses with the left
  near(shoulderTilt(leftHigher, 'left'), -45);
  const mirrored = makePose({ lShoulder: [460, 400], rShoulder: [500, 440] });
  near(shoulderTilt(mirrored, 'right'), 45);
});

// Someone standing straight: eyes at 93.6% of a 500 px body, feet at y = 900.
const standing = {
  lEye: [505, 432], rEye: [505, 432], lEar: [495, 432], rEar: [495, 432], nose: [510, 435],
  lShoulder: [540, 490], rShoulder: [460, 490], lHip: [520, 640], rHip: [480, 640],
  lKnee: [520, 760], rKnee: [480, 760], lAnkle: [520, 880], rAnkle: [480, 880],
  lHeel: [515, 900], rHeel: [475, 900], lToe: [550, 898], rToe: [510, 898],
};

test('wrist height is measured in standing heights from the ground', () => {
  const reaching = makePose({ ...standing, rElbow: [460, 370], rWrist: [460, 300] });
  const scale = measureScale([reaching, reaching, reaching], 1);
  near(scale.standingHeight, 500);
  near(scale.groundY, 900);
  const result = measurePose(reaching, { hand: 'right', direction: 1 }, scale);
  near(result.wristHeight.value, 1.2);
  near(result.elbow.value, 180);
  near(result.frontKnee.value, 180);
  for (const { id } of METRICS) assert.equal(result[id].caution, null, id);
});

test('front leg is the tossing side', () => {
  const pose = makePose({ ...standing, lKnee: [580, 760] }); // left knee bent
  const scale = measureScale([pose], 0);
  const bent = (hand, metric) => measurePose(pose, { hand, direction: 1 }, scale)[metric].value < 140;
  assert.ok(bent('right', 'frontKnee') && !bent('right', 'backKnee'));
  assert.ok(bent('left', 'backKnee') && !bent('left', 'frontKnee'));
});

test('hidden joints and turned shoulders are flagged', () => {
  const pose = makePose(standing);
  const scale = measureScale([pose], 0);
  pose[16] = { ...pose[16], visibility: 0.2 }; // right wrist
  const right = measurePose(pose, { hand: 'right', direction: 1 }, scale);
  assert.match(right.elbow.caution, /hidden/);
  assert.match(right.wristHeight.caution, /hidden/);
  assert.equal(right.frontKnee.caution, null);

  const turned = makePose({ ...standing, lShoulder: [510, 450], rShoulder: [490, 520] });
  assert.match(measurePose(turned, { hand: 'right', direction: 1 }, scale).shoulderTilt.caution, /turned/);
});

test('a frame without a player gives no numbers', () => {
  assert.equal(measurePose(null, { hand: 'right', direction: 1 }, {}), null);
});

test('formatting', () => {
  const [knee] = METRICS;
  assert.equal(formatMetric(knee, 141.6), '142°');
  assert.equal(formatMetric(knee, -0.2), '0°');
  assert.equal(formatMetric(knee, -12.3), '−12°');
  assert.equal(formatMetric(knee, undefined), '–');
});
