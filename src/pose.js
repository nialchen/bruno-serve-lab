// Pose tracking with MediaPipe Pose Landmarker, running on this device.
//
// A pose is an array of 33 points { x, y, visibility } in video pixels, or
// null when no player was found. Pixels matter: MediaPipe reports x and y as
// fractions of the width and height, and angles measured on those would be
// wrong for any video that is not square.

import { PoseLandmarker } from '@mediapipe/tasks-vision';

const ASSETS = new URL('mediapipe/', document.baseURI).href;

// "heavy" is the slowest and most accurate of MediaPipe's three pose models.
// In our test clips the lighter "full" model lost the hitting arm in the
// motion blur just before contact, which is the moment that matters most.
const MODEL = 'pose_landmarker_heavy.task';

// How sure the model must be to keep following the player (default 0.5).
// Lower, because confidence dips during the swing and a dropped frame there
// is worse than a slightly uncertain one.
const MIN_CONFIDENCE = 0.2;

let modelBytes; // promise, so the model is only fetched once

/** Fetches the model. Called at startup so it is ready by the first upload. */
export function loadModel() {
  modelBytes ??= fetch(ASSETS + MODEL).then((response) => {
    if (!response.ok) throw new Error('The pose model could not be loaded. Reload the page to try again.');
    return response.arrayBuffer();
  });
  modelBytes.catch(() => (modelBytes = undefined));
  return modelBytes;
}

/** Creates a tracker, on the graphics card if possible, otherwise on the CPU. */
async function createLandmarker() {
  const bytes = await loadModel();
  const fileset = {
    wasmLoaderPath: `${ASSETS}vision_wasm_internal.js`,
    wasmBinaryPath: `${ASSETS}vision_wasm_internal.wasm`,
  };
  const options = (delegate) => ({
    baseOptions: { modelAssetBuffer: new Uint8Array(bytes), delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: MIN_CONFIDENCE,
    minPosePresenceConfidence: MIN_CONFIDENCE,
    minTrackingConfidence: MIN_CONFIDENCE,
  });
  try {
    return await PoseLandmarker.createFromOptions(fileset, options('GPU'));
  } catch (error) {
    console.warn('GPU pose tracking is unavailable, using the CPU instead.', error);
    return PoseLandmarker.createFromOptions(fileset, options('CPU'));
  }
}

/**
 * Pauses so the page can repaint and react. A message is used instead of
 * setTimeout because browsers slow timers down to one per second in
 * background tabs, which would stall tracking when the user looks elsewhere.
 */
function letBrowserWork() {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

/**
 * Tracks the player through every frame of a clip.
 * `onFrame(index, pose, canvas)` is called after each frame.
 */
export async function trackPoses(clip, { onFrame, signal } = {}) {
  // A new tracker per clip, so it never starts from the last clip's player.
  const landmarker = await createLandmarker();
  const poses = [];
  try {
    for await (const { index, canvas } of clip.frames()) {
      signal?.throwIfAborted();
      const result = landmarker.detectForVideo(canvas, (clip.times[index] - clip.times[0]) * 1000);
      const points = result.landmarks[0];
      const pose = points
        ? points.map((p) => ({ x: p.x * clip.width, y: p.y * clip.height, visibility: p.visibility }))
        : null;
      poses[index] = pose;
      onFrame?.(index, pose, canvas);
      await letBrowserWork();
    }
  } finally {
    landmarker.close();
  }
  while (poses.length < clip.times.length) poses.push(null);
  return poses;
}
