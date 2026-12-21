// Reading a video file on the device.
//
// Mediabunny reads the MP4/MOV/WebM container and decodes frames with the
// browser's own WebCodecs decoder. We use it instead of seeking a <video>
// element because it gives the exact timestamp of every frame. Phones record
// at a variable frame rate, so "frame number / 60" would drift.

import { BlobSource, CanvasSink, EncodedPacketSink, Input, MATROSKA, MP4, QTFF, WEBM } from 'mediabunny';

// What phones and cameras record: MP4, MOV (QuickTime), WebM and MKV.
const FORMATS = [MP4, QTFF, WEBM, MATROSKA];

// Frames are shrunk to this size before pose tracking. The model works on a
// 256 px crop of the player, so 4K input only costs time.
const TRACKING_MAX_SIDE = 1280;

/** Opens a video file. Throws an Error with a user-readable message on failure. */
export async function openVideo(file) {
  const input = new Input({ source: new BlobSource(file), formats: FORMATS });

  if (!(await input.canRead())) {
    input.dispose();
    throw new Error('This file is not a video this app can read. Use an MP4, MOV or WebM file.');
  }
  const track = await input.getPrimaryVideoTrack();
  if (!track) {
    input.dispose();
    throw new Error('This file has no video track.');
  }
  if (!(await track.canDecode())) {
    const codec = await track.getCodec();
    input.dispose();
    throw new Error(
      `This browser cannot decode this video (${codec ?? 'unknown format'}). ` +
        'Try Chrome, Edge or Safari. On iPhone, Settings > Camera > Formats > Most Compatible records a format that works everywhere.',
    );
  }

  // Display size already includes the rotation phones store for portrait video.
  const width = await track.getDisplayWidth();
  const height = await track.getDisplayHeight();
  const times = await readFrameTimes(track);
  const lastGap = times.length > 1 ? times.at(-1) - times.at(-2) : 1 / 30;
  const duration = times.at(-1) - times[0] + lastGap;

  const shrink = Math.min(1, TRACKING_MAX_SIDE / Math.max(width, height));
  const trackingSink = new CanvasSink(track, {
    width: Math.round(width * shrink),
    height: Math.round(height * shrink),
    fit: 'fill',
    poolSize: 3,
  });
  const stillSink = new CanvasSink(track);

  return {
    file,
    url: URL.createObjectURL(file),
    width,
    height,
    times, // timestamp of every frame, in seconds
    duration,
    fps: times.length / duration,

    /** Yields every frame in order as { index, canvas }. The canvas is reused. */
    async *frames() {
      let index = 0;
      for await (const { canvas } of trackingSink.canvases()) {
        if (index >= times.length) return;
        yield { index, canvas };
        index += 1;
      }
    },

    /** Decodes one full-size frame, for key-frame pictures and the report. */
    async still(index) {
      const frame = await stillSink.getCanvas(times[index] + 1e-4);
      return frame.canvas;
    },

    close() {
      URL.revokeObjectURL(this.url);
      input.dispose();
    },
  };
}

/** Lists the timestamp of every frame, without decoding anything. */
async function readFrameTimes(track) {
  const times = [];
  const packets = new EncodedPacketSink(track).packets(undefined, undefined, { metadataOnly: true });
  for await (const packet of packets) {
    // Frames before zero are trimmed off by the file's edit list.
    if (packet.timestamp + packet.duration > 0) times.push(packet.timestamp);
  }
  if (times.length === 0) throw new Error('This video has no frames.');
  // Packets arrive in decoding order, which is not always display order.
  return times.sort((a, b) => a - b);
}

/** Index of the frame whose timestamp is closest to `time`. `times` is sorted. */
export function nearestFrame(times, time) {
  let low = 0;
  let high = times.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (times[middle] < time) low = middle + 1;
    else high = middle;
  }
  return low > 0 && time - times[low - 1] <= times[low] - time ? low - 1 : low;
}
