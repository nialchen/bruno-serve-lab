// Puts everything the pose model needs into public/mediapipe, so the finished
// site serves it itself and never contacts another host while in use.
//
//   - the MediaPipe WebAssembly runtime is copied from node_modules
//   - the pose model is downloaded once from Google's public model bucket
//
// Runs automatically before `npm run dev` and `npm run build`.

import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';

const OUT = new URL('../public/mediapipe/', import.meta.url);
const WASM = new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url);

const MODEL = {
  file: 'pose_landmarker_heavy.task',
  url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task',
  sha256: '64437af838a65d18e5ba7a0d39b465540069bc8aae8308de3e318aad31fcbc7b',
};

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

await mkdir(OUT, { recursive: true });

for (const file of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  await copyFile(new URL(file, WASM), new URL(file, OUT));
}

const modelPath = new URL(MODEL.file, OUT);
const existing = await readFile(modelPath).catch(() => null);

if (!existing || sha256(existing) !== MODEL.sha256) {
  console.log(`Downloading ${MODEL.file} (about 30 MB, first run only)`);
  const response = await fetch(MODEL.url);
  if (!response.ok) throw new Error(`Model download failed: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (sha256(bytes) !== MODEL.sha256) throw new Error('Model download is corrupt: checksum mismatch');
  await writeFile(modelPath, bytes);
}
