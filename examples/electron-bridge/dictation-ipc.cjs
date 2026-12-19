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
const MAX_WAV_DATA_BYTES = MAX_PCM_BYTES / 2;

function buildWavHeader(dataBytes) {
  const buf = Buffer.allocUnsafe(44);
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
  return buf;
}

function encodePcmInt16(pcm) {
  const floats = new Float32Array(pcm);
  const out = Buffer.allocUnsafe(floats.length * 2);
  for (let i = 0; i < floats.length; i++) {
    const raw = floats[i];
    const s = Number.isFinite(raw) ? Math.max(-1, Math.min(1, raw)) : 0;
    const sample = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
    out.writeInt16LE(Math.max(-32768, Math.min(32767, sample)), i * 2);
  }
  return out;
}

function encodeWav16k(pcm) {
  const data = encodePcmInt16(pcm);
  return Buffer.concat([buildWavHeader(data.byteLength), data]);
}

function nextClipPath(clipDir) {
  const dir =
    clipDir || process.env.VOICE_CLIP_DIR || path.join(os.tmpdir(), "t3-voice-clips");
  fs.mkdirSync(dir, { recursive: true });
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const id = crypto.randomBytes(4).toString("hex");
  return path.join(dir, `${stamp}-${id}.wav`);
}

function patchWavSizes(fd, dataBytes) {
  const sizeBuf = Buffer.allocUnsafe(4);
  sizeBuf.writeUInt32LE(36 + dataBytes, 0);
  fs.writeSync(fd, sizeBuf, 0, 4, 4);
  sizeBuf.writeUInt32LE(dataBytes, 0);
  fs.writeSync(fd, sizeBuf, 0, 4, 40);
}

/**
 * Crash-safe streaming WAV writer: opens the file on record start, flushes and
 * fsyncs every incoming PCM chunk with updated RIFF/data sizes, and never deletes
 * real recorded audio on cancel.
 */
function createWavStreamWriter(clipDir) {
  const filePath = nextClipPath(clipDir);
  const fd = fs.openSync(filePath, "w+");
  let dataBytes = 0;
  let closed = false;
  fs.writeSync(fd, buildWavHeader(0), 0, 44, 0);
  fs.fsyncSync(fd);
  return {
    filePath,
    append(pcm) {
      if (closed) return dataBytes;
      const chunk = encodePcmInt16(pcm);
      if (dataBytes + chunk.byteLength > MAX_WAV_DATA_BYTES) {
        throw new Error("Expected up to 10 minutes of 16 kHz Float32 PCM audio");
      }
      fs.writeSync(fd, chunk, 0, chunk.byteLength, 44 + dataBytes);
      dataBytes += chunk.byteLength;
      patchWavSizes(fd, dataBytes);
      fs.fsyncSync(fd);
      return dataBytes;
    },
    finish({ cancelled = false, discard = false } = {}) {
      if (!closed) {
        closed = true;
        try {
          patchWavSizes(fd, dataBytes);
          fs.fsyncSync(fd);
        } finally {
          fs.closeSync(fd);
        }
      }
      if (dataBytes < MIN_PCM_BYTES / 2 || discard) {
        try {
          fs.unlinkSync(filePath);
        } catch {}
        return { filePath, dataBytes, kept: false, prompt: "" };
      }
      return {
        filePath,
        dataBytes,
        kept: true,
        prompt: cancelled ? "" : `Listen to my voice note and respond: ${filePath}`,
      };
    },
  };
}

function saveWavClip(pcm, clipDir) {
  if (pcm.byteLength < MIN_PCM_BYTES) return "";
  const filePath = nextClipPath(clipDir);
  fs.writeFileSync(filePath, encodeWav16k(pcm));
  return `Listen to my voice note and respond: ${filePath}`;
}

/**
 * Register streaming (`wavStart`/`wavAppend`/`wavFinish`) and one-shot (`saveWav`)
 * handlers on Electron's ipcMain.
 * @param {{ ipcMain: any, app?: any, origin: string, getWindow: () => any, clipDir?: string }} opts
 */
function installRawWavBridge({ ipcMain, app, origin, getWindow, clipDir }) {
  const activeStreams = new Map();
  const isSameOrigin = (url) => URL.canParse(url) && new URL(url).origin === origin;
  const isTrustedSender = (wc) =>
    Boolean(wc) &&
    wc === getWindow()?.webContents &&
    !wc.isDestroyed() &&
    isSameOrigin(wc.getURL());

  function assertTrusted(event) {
    if (
      !isTrustedSender(event.sender) ||
      event.senderFrame !== event.sender.mainFrame ||
      !isSameOrigin(event.senderFrame.url)
    ) {
      throw new Error("Untrusted dictation caller");
    }
  }
  function assertPcm(pcm) {
    if (
      !(pcm instanceof ArrayBuffer) ||
      !pcm.byteLength ||
      pcm.byteLength % 4 !== 0 ||
      pcm.byteLength > MAX_PCM_BYTES
    ) {
      throw new Error("Expected up to 10 minutes of 16 kHz Float32 PCM audio");
    }
  }

  ipcMain.handle("dictation:wavStart", (event) => {
    assertTrusted(event);
    const sessionId = crypto.randomBytes(8).toString("hex");
    const writer = createWavStreamWriter(clipDir);
    activeStreams.set(sessionId, writer);
    return { sessionId, filePath: writer.filePath };
  });
  ipcMain.handle("dictation:wavAppend", (event, sessionId, pcm) => {
    assertTrusted(event);
    assertPcm(pcm);
    const writer = activeStreams.get(sessionId);
    if (!writer) return { dataBytes: 0 };
    return { dataBytes: writer.append(pcm) };
  });
  ipcMain.handle("dictation:wavFinish", (event, sessionId, options) => {
    assertTrusted(event);
    const writer = activeStreams.get(sessionId);
    if (!writer) return { filePath: "", dataBytes: 0, kept: false, prompt: "" };
    activeStreams.delete(sessionId);
    return writer.finish(options);
  });
  ipcMain.handle("dictation:saveWav", (event, pcm) => {
    assertTrusted(event);
    assertPcm(pcm);
    return saveWavClip(pcm, clipDir);
  });

  app?.on?.("before-quit", () => {
    for (const [id, writer] of activeStreams) {
      activeStreams.delete(id);
      try {
        writer.finish({ cancelled: true });
      } catch {}
    }
  });
}

module.exports = { encodeWav16k, saveWavClip, createWavStreamWriter, installRawWavBridge };
