// Repairs left/right mix-ups.
//
// Seen from the side, one arm or leg often hides the other, and the tracker
// then swaps their labels for a few frames. The body cannot do that: a wrist
// does not trade places with the other wrist in 1/60 s. So for every frame we
// decide "keep" or "swap", choosing the sequence with the least total cost:
//
//   - joints that jump between frames cost their travel distance
//   - swapping costs a little by itself, since the tracker is usually right
//
// Two choices per frame, each depending only on the frame before, is a small
// shortest-path problem (the Viterbi algorithm).

import { trunkLength } from './metrics.js';
import { POINT as P } from './points.js';

const ARMS = [[P.lShoulder, P.rShoulder], [P.lElbow, P.rElbow], [P.lWrist, P.rWrist], [17, 18], [19, 20], [21, 22]];
const LEGS = [[P.lKnee, P.rKnee], [P.lAnkle, P.rAnkle], [P.lHeel, P.rHeel], [P.lToe, P.rToe]];

// Cost of overruling the tracker for one frame, in trunk lengths per joint.
const SWAP_COST = 0.06;

/** Returns a copy of the poses with arms and legs relabelled where needed. */
export function untangle(poses) {
  const swapCost = SWAP_COST * trunkLength(poses);

  const result = poses.map((pose) => pose && [...pose]);
  for (const limb of [ARMS, LEGS]) {
    chooseSwaps(poses, limb, swapCost * limb.length).forEach((swapped, i) => {
      if (!swapped) return;
      for (const [l, r] of limb) [result[i][l], result[i][r]] = [poses[i][r], poses[i][l]];
    });
  }
  return result;
}

/** For each frame: true if this limb's left and right should trade places. */
function chooseSwaps(poses, limb, swapCost) {
  const frames = poses.flatMap((pose, i) => (pose ? [i] : []));
  const travel = (from, to, crossed) =>
    limb.reduce((sum, [l, r]) => {
      const [toL, toR] = crossed ? [to[r], to[l]] : [to[l], to[r]];
      return sum + Math.hypot(toL.x - from[l].x, toL.y - from[l].y) + Math.hypot(toR.x - from[r].x, toR.y - from[r].y);
    }, 0);

  // cost[s] is the cheapest total so far that ends in state s (0 keep, 1 swap).
  let cost = [0, swapCost];
  const cameFrom = []; // cameFrom[k][s] is the best state before s
  for (let k = 1; k < frames.length; k += 1) {
    const from = poses[frames[k - 1]];
    const to = poses[frames[k]];
    // Going from one state to the same state keeps the labels' relation as is.
    const same = travel(from, to, false);
    const cross = travel(from, to, true);
    const choices = [
      [cost[0] + same, cost[1] + cross],
      [cost[0] + cross + swapCost, cost[1] + same + swapCost],
    ];
    cameFrom[k] = choices.map(([viaKeep, viaSwap]) => (viaKeep <= viaSwap ? 0 : 1));
    cost = choices.map((pair) => Math.min(...pair));
  }

  const swapped = poses.map(() => false);
  let state = cost[0] <= cost[1] ? 0 : 1;
  for (let k = frames.length - 1; k >= 0; k -= 1) {
    swapped[frames[k]] = state === 1;
    if (k > 0) state = cameFrom[k][state];
  }
  return swapped;
}
