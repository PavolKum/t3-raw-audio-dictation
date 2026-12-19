import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { encodeWav16k, saveWavClip, synthesizeDemoChime } from "../src/wav.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assetPath = path.resolve(__dirname, "..", "assets", "demo-synthetic-chime.wav");

// 1. Synthesize a 0.8s 16 kHz mono chime (no real speech) and append 300ms of tail silence
//    to mirror the capture tail buffer that prevents clipping the last syllable.
const chime = synthesizeDemoChime(0.8);
const tailSamples = Math.round(16000 * 0.3);
const withTail = new Float32Array(chime.length + tailSamples);
withTail.set(chime, 0);

// 2. Refresh the checked-in synthetic demo clip when --write-asset is passed.
if (process.argv.includes("--write-asset")) {
  fs.mkdirSync(path.dirname(assetPath), { recursive: true });
  fs.writeFileSync(assetPath, encodeWav16k(withTail));
  console.log(`Wrote synthetic demo clip: ${assetPath}`);
}

// 3. Save a timestamped clip into a temporary folder and print the composer prompt handoff.
const result = saveWavClip(withTail);
if (!result) {
  throw new Error("Clip was shorter than MIN_PCM_BYTES");
}

const header = fs.readFileSync(result.filePath).subarray(0, 44);
console.log("Saved clip:", result.filePath);
console.log("WAV header:", header.toString("ascii", 0, 4), "/", header.toString("ascii", 8, 12));
console.log("Sample rate:", header.readUInt32LE(24), "Hz");
console.log("Total size:", result.bytes, "bytes");
console.log("Composer prompt inserted for the agent:");
console.log(" ", result.prompt);
