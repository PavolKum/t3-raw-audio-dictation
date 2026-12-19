"use strict";

/**
 * Reference Electron main-process IPC handler for raw .wav voice-clip capture.
 *
 * This mirrors the custom Electron dictation bridge used in a local T3 Code fork.
 * It validates the calling frame/origin, enforces size & alignment bounds on the
 * Float32 PCM payload, writes a 16 kHz mono 16-bit PCM .wav file locally, and
 * returns a prompt string pointing the multimodal agent at the saved file path.
 *
 * Note: This is a local path-reference handoff, NOT native multimodal attachment
 * plumbing. It assumes the agent runtime can read local audio files on disk.
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const SAMPLE_RATE = 16000;
const MIN_PCM_BYTES = 1600;
const MAX_PCM_BYTES = SAMPLE_RATE * 600 * 4; // 10 minutes of 16 kHz Float32 mono

function encodeWav16k(pcm) {
  const floats = new Float32Array(pcm);
  const dataBytes = floats.length * 2;
  const buf = Buffer.allocUnsafe(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < floats.length; i++) {
    const s = Math.max(-1, Math.min(1, floats[i]));
    buf.writeInt16LE(s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), 44 + i * 2);
  }
  return buf;
}

function saveWavClip(pcm, clipDir) {
  if (pcm.byteLength < MIN_PCM_BYTES) return "";
  const dir =
    clipDir || process.env.VOICE_CLIP_DIR || path.join(os.tmpdir(), "t3-voice-clips");
  fs.mkdirSync(dir, { recursive: true });
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const id = crypto.randomBytes(4).toString("hex");
  const filePath = path.join(dir, `${stamp}-${id}.wav`);
  fs.writeFileSync(filePath, encodeWav16k(pcm));
  return `Listen to my voice note and respond: ${filePath}`;
}

/**
 * Register the `dictation:saveWav` handler on Electron's ipcMain.
 * @param {{ ipcMain: any, origin: string, getWindow: () => any, clipDir?: string }} opts
 */
function installRawWavBridge({ ipcMain, origin, getWindow, clipDir }) {
  const isSameOrigin = (url) => URL.canParse(url) && new URL(url).origin === origin;
  const isTrustedSender = (wc) =>
    Boolean(wc) &&
    wc === getWindow()?.webContents &&
    !wc.isDestroyed() &&
    isSameOrigin(wc.getURL());

  ipcMain.handle("dictation:saveWav", (event, pcm) => {
    if (
      !isTrustedSender(event.sender) ||
      event.senderFrame !== event.sender.mainFrame ||
      !isSameOrigin(event.senderFrame.url)
    ) {
      throw new Error("Untrusted dictation caller");
    }
    if (
      !(pcm instanceof ArrayBuffer) ||
      !pcm.byteLength ||
      pcm.byteLength % 4 !== 0 ||
      pcm.byteLength > MAX_PCM_BYTES
    ) {
      throw new Error("Expected up to 10 minutes of 16 kHz Float32 PCM audio");
    }
    return saveWavClip(pcm, clipDir);
  });
}

module.exports = { encodeWav16k, saveWavClip, installRawWavBridge };
