import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { analyzeServe, measureServe } from '../src/analysis.js';
import { fillGaps, smooth } from '../src/phases.js';
import { POINT as P } from '../src/points.js';
import { untangle } from '../src/untangle.js';
import { VIDEO_HEIGHT, makeServe } from './helpers.js';

const asClip = (poses, fps) => ({ fps, height: VIDEO_HEIGHT, width: 1000, times: poses.map((_, i) => i / fps) });

function assertClose(detected, expected, fps, seconds = 0.05) {
  for (const id of ['trophy', 'knee', 'contact']) {
    const off = Math.abs(detected[id] - expected[id]) / fps;
    assert.ok(off <= seconds, `${id}: frame ${detected[id]}, expected ${expected[id]}`);
  }
}

for (const fps of [30, 60, 240]) {
  for (const hand of ['right', 'left']) {
    for (const direction of [1, -1]) {
      test(`finds every phase: ${fps} fps, ${hand}-hander, direction ${direction}`, () => {
        const { poses, ...expected } = makeServe({ fps, hand, direction });
        const serve = analyzeServe(asClip(poses, fps), poses);
        assert.deepEqual(serve.setup, { hand, direction });
        assertClose(serve.detected, expected, fps);
      });
    }
  }
}

test('slow motion: same frames, times converted back to real time', () => {
  // Recorded at 240 fps but saved to play at 30 fps, as phones do.
  const { poses, ...expected } = makeServe({ fps: 240 });
  const serve = analyzeServe(asClip(poses, 30), poses, { slowdown: 8 });
  assertClose(serve.detected, expected, 240);
  const { trophyToContact } = measureServe(serve, serve.detected);
  assert.ok(Math.abs(trophyToContact - 0.7) < 0.05, `${trophyToContact} s`);
});

test('missing frames and one-frame glitches do not move the markers', () => {
  const { poses, ...expected } = makeServe({ fps: 60 });
  for (const i of [20, 21, expected.contact - 6, expected.knee + 3]) poses[i] = null;
  const glitch = 40;
  poses[glitch] = poses[glitch].map((p) => ({ ...p }));
  poses[glitch][P.rWrist].y = 5; // jumps to the top of the picture
  assertClose(analyzeServe(asClip(poses, 60), poses).detected, expected, 60);
});

test('untangle undoes short left/right mix-ups and leaves good tracks alone', () => {
  const { poses } = makeServe({ fps: 60 });
  assert.deepEqual(untangle(poses), poses);

  const mixedUp = poses.map((pose) => [...pose]);
  for (const i of [100, 101, 102, 130, 185]) {
    for (const [l, r] of [[P.lShoulder, P.rShoulder], [P.lElbow, P.rElbow], [P.lWrist, P.rWrist]]) {
      [mixedUp[i][l], mixedUp[i][r]] = [mixedUp[i][r], mixedUp[i][l]];
    }
  }
  assert.deepEqual(untangle(mixedUp), poses);
});

test('fillGaps draws a straight line across missing frames', () => {
  assert.deepEqual(fillGaps([null, 2, null, null, 8, null]), [2, 2, 4, 6, 8, 8]);
  assert.deepEqual(fillGaps([null, null]), [0, 0]);
});

test('smooth removes a single spike', () => {
  assert.deepEqual(smooth([1, 1, 1, 50, 1, 1, 1], 60), [1, 1, 1, 1, 1, 1, 1]);
});

// Real serves, tracked by the app. The expected frames were picked by eye from
// the video, not from the app's own output. See fixtures/README.md.
const fixtures = JSON.parse(readFileSync(new URL('./fixtures/real-serves.json', import.meta.url)));
for (const fixture of fixtures) {
  test(`real serve: ${fixture.name}`, () => {
    const poses = untangle(
      fixture.poses.map((pose) => {
        if (!pose) return null;
        const full = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }));
        fixture.points.forEach((point, i) => {
          const [x, y, visibility] = pose[i];
          full[point] = { x, y, visibility };
        });
        return full;
      }),
    );
    const clip = { fps: 30, width: fixture.width, height: fixture.height, times: poses.map((_, i) => i / 30) };
    const { setup, detected } = analyzeServe(clip, poses);
    assert.deepEqual(setup, { hand: fixture.hand, direction: fixture.direction });
    assert.ok(Math.abs(detected.contact - fixture.contact) <= 1, `contact ${detected.contact}, by eye ${fixture.contact}`);
    assert.ok(Math.abs(detected.knee - fixture.knee) <= 3, `knee ${detected.knee}, by eye ${fixture.knee}`);
  });
}
