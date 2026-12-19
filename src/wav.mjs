import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const SAMPLE_RATE = 16000;
export const CHANNELS = 1;
export const BITS_PER_SAMPLE = 16;
export const BYTES_PER_FLOAT32 = 4;
/** Ignore accidental sub-25ms taps (400 samples * 4 bytes). */
export const MIN_PCM_BYTES = 1600;
/** Cap at 10 minutes of 16 kHz mono Float32 PCM. */
export const MAX_PCM_BYTES = SAMPLE_RATE * 600 * BYTES_PER_FLOAT32;

/**
 * Validate raw Float32 PCM input received over IPC or from an AudioWorklet.
 * @param {ArrayBuffer | ArrayBufferView} pcm
 */
export function validatePcmInput(pcm) {
  const byteLength = pcm?.byteLength;
  if (
    !(pcm instanceof ArrayBuffer || ArrayBuffer.isView(pcm)) ||
    !byteLength ||
    byteLength % BYTES_PER_FLOAT32 !== 0 ||
    byteLength > MAX_PCM_BYTES
  ) {
    throw new RangeError(
      `Expected Float32 PCM buffer aligned to 4 bytes and <= ${MAX_PCM_BYTES} bytes.`,
    );
  }
}

/**
 * Encode 16 kHz mono Float32 PCM into a standard 16-bit signed PCM RIFF/WAV buffer.
 * @param {ArrayBuffer | Float32Array} pcm
 * @returns {Buffer}
 */
export function encodeWav16k(pcm) {
  validatePcmInput(pcm);
  const floats =
    pcm instanceof Float32Array
      ? pcm
      : new Float32Array(
          pcm instanceof ArrayBuffer ? pcm : pcm.buffer,
          pcm instanceof ArrayBuffer ? 0 : pcm.byteOffset,
          pcm.byteLength / BYTES_PER_FLOAT32,
        );
  const dataBytes = floats.length * 2;
  const buf = Buffer.allocUnsafe(44 + dataBytes);

  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); // PCM subchunk size
  buf.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  buf.writeUInt16LE(CHANNELS, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * CHANNELS * (BITS_PER_SAMPLE / 8), 28); // ByteRate
  buf.writeUInt16LE(CHANNELS * (BITS_PER_SAMPLE / 8), 32); // BlockAlign
  buf.writeUInt16LE(BITS_PER_SAMPLE, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < floats.length; i++) {
    const raw = floats[i];
    const clamped = Number.isFinite(raw) ? Math.max(-1, Math.min(1, raw)) : 0;
    const sample = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, sample)), 44 + i * 2);
  }
  return buf;
}

/**
 * Format a compact local timestamp + random suffix: YYYYMMDD-HHMMSS-xxxxxxxx.wav
 * @param {Date} [now]
 */
export function buildClipFilename(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    "-",
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join("");
  const id = crypto.randomBytes(4).toString("hex");
  return `${stamp}-${id}.wav`;
}

/**
 * Save a 16 kHz mono Float32 PCM buffer as a local .wav clip and return the
 * prompt text inserted into the chat composer.
 *
 * @param {ArrayBuffer | Float32Array} pcm
 * @param {{
 *   dir?: string,
 *   promptPrefix?: string,
 *   now?: Date,
 * }} [options]
 * @returns {{ filePath: string, prompt: string, bytes: number } | null}
 */
export function saveWavClip(pcm, options = {}) {
  validatePcmInput(pcm);
  if (pcm.byteLength < MIN_PCM_BYTES) return null;

  const dir =
    options.dir ||
    process.env.VOICE_CLIP_DIR ||
    path.join(os.tmpdir(), "t3-voice-clips");
  fs.mkdirSync(dir, { recursive: true });

  const filePath = path.join(dir, buildClipFilename(options.now));
  const wav = encodeWav16k(pcm);
  fs.writeFileSync(filePath, wav);

  const prefix = options.promptPrefix ?? "Listen to my voice note and respond:";
  return {
    filePath,
    prompt: `${prefix} ${filePath}`,
    bytes: wav.byteLength,
  };
}

/**
 * Synthesize a short, pleasant two-tone chime at 16 kHz mono Float32 PCM for
 * testing and demos without recording real speech.
 * @param {number} [durationSeconds]
 * @returns {Float32Array}
 */
export function synthesizeDemoChime(durationSeconds = 0.8) {
  const totalSamples = Math.round(SAMPLE_RATE * durationSeconds);
  const out = new Float32Array(totalSamples);
  const split = Math.floor(totalSamples * 0.45);

  for (let i = 0; i < totalSamples; i++) {
    const t = i / SAMPLE_RATE;
    const freq = i < split ? 440 : 659.25; // A4 -> E5
    const localT = i < split ? t : (i - split) / SAMPLE_RATE;
    const attack = Math.min(1, localT / 0.015);
    const decay = Math.exp(-localT * 5.5);
    out[i] = 0.28 * attack * decay * Math.sin(2 * Math.PI * freq * t);
  }
  return out;
}
