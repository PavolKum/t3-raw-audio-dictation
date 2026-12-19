import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import {
  MIN_PCM_BYTES,
  SAMPLE_RATE,
  buildClipFilename,
  createWavStreamWriter,
  encodeWav16k,
  saveWavClip,
  synthesizeDemoChime,
} from "../src/wav.mjs";

test("encodeWav16k writes a valid 16 kHz mono 16-bit PCM RIFF/WAVE header", () => {
  const pcm = new Float32Array([-1, -0.5, 0, 0.5, 1, 2.5, -2.5, Number.NaN]);
  const wav = encodeWav16k(pcm);

  assert.equal(wav.byteLength, 44 + pcm.length * 2);
  assert.equal(wav.toString("ascii", 0, 4), "RIFF");
  assert.equal(wav.readUInt32LE(4), 36 + pcm.length * 2);
  assert.equal(wav.toString("ascii", 8, 12), "WAVE");
  assert.equal(wav.toString("ascii", 12, 16), "fmt ");
  assert.equal(wav.readUInt32LE(16), 16);
  assert.equal(wav.readUInt16LE(20), 1); // PCM
  assert.equal(wav.readUInt16LE(22), 1); // mono
  assert.equal(wav.readUInt32LE(24), SAMPLE_RATE);
  assert.equal(wav.readUInt32LE(28), SAMPLE_RATE * 2);
  assert.equal(wav.readUInt16LE(32), 2);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.toString("ascii", 36, 40), "data");
  assert.equal(wav.readUInt32LE(40), pcm.length * 2);

  // Verify clamping and NaN handling.
  assert.equal(wav.readInt16LE(44 + 0), -32768);
  assert.equal(wav.readInt16LE(44 + 4), 0);
  assert.equal(wav.readInt16LE(44 + 8), 32767);
  assert.equal(wav.readInt16LE(44 + 10), 32767); // clamped +2.5
  assert.equal(wav.readInt16LE(44 + 12), -32768); // clamped -2.5
  assert.equal(wav.readInt16LE(44 + 14), 0); // NaN -> silence
});

test("saveWavClip ignores sub-threshold accidental taps", () => {
  const tiny = new Float32Array(MIN_PCM_BYTES / 4 - 1);
  assert.equal(saveWavClip(tiny), null);
});

test("saveWavClip writes a valid synthetic clip and returns a clean prompt string", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-audio-test-"));
  try {
    const chime = synthesizeDemoChime(0.4);
    const saved = saveWavClip(chime, { dir, now: new Date(2026, 11, 19, 14, 5, 9) });
    assert.ok(saved);
    assert.ok(saved.filePath.startsWith(dir));
    assert.match(path.basename(saved.filePath), /^20261219-140509-[0-9a-f]{8}\.wav$/);
    assert.equal(saved.prompt, `Listen to my voice note and respond: ${saved.filePath}`);
    assert.equal(fs.statSync(saved.filePath).size, 44 + chime.length * 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("buildClipFilename formats timestamps deterministically", () => {
  const name = buildClipFilename(new Date(2026, 0, 2, 3, 4, 5));
  assert.match(name, /^20260102-030405-[0-9a-f]{8}\.wav$/);
});

test("createWavStreamWriter keeps a valid playable WAV on disk mid-stream and on cancel", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "raw-audio-stream-"));
  try {
    const writer = createWavStreamWriter({ dir });
    const chunkA = synthesizeDemoChime(0.2);
    const chunkB = synthesizeDemoChime(0.2);

    writer.append(chunkA);
    // Simulate a crash or power cut right after chunk A (before finish() is called):
    const midFile = fs.readFileSync(writer.filePath);
    assert.equal(midFile.toString("ascii", 0, 4), "RIFF");
    assert.equal(midFile.toString("ascii", 8, 12), "WAVE");
    assert.equal(midFile.readUInt32LE(4), 36 + chunkA.length * 2);
    assert.equal(midFile.readUInt32LE(40), chunkA.length * 2);
    assert.equal(midFile.byteLength, 44 + chunkA.length * 2);

    writer.append(chunkB);
    // Even if cancelled due to a UI glitch, the recorded audio stays on disk.
    const finished = writer.finish({ cancelled: true });
    assert.equal(finished.kept, true);
    assert.equal(finished.prompt, "");
    assert.equal(finished.dataBytes, (chunkA.length + chunkB.length) * 2);
    assert.equal(fs.statSync(finished.filePath).size, 44 + finished.dataBytes);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
