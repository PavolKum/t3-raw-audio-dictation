"use strict";

/**
 * Reference Electron preload script exposing `window.voiceBridge.saveWav(pcm)`
 * strictly to the local loopback main frame.
 */

const { contextBridge, ipcRenderer } = require("electron");

if (
  process.isMainFrame &&
  location.protocol === "http:" &&
  (location.hostname === "127.0.0.1" || location.hostname === "localhost")
) {
  contextBridge.exposeInMainWorld("voiceBridge", {
    /** Start a crash-safe streaming .wav file immediately on record start. */
    wavStart: () => ipcRenderer.invoke("dictation:wavStart"),
    /** Append a 16 kHz mono Float32 PCM chunk (flushed + fsync'd to disk). */
    wavAppend: (sessionId, pcm) => ipcRenderer.invoke("dictation:wavAppend", sessionId, pcm),
    /** Finalize a streaming .wav file (keeps recorded audio even when cancelled). */
    wavFinish: (sessionId, options) => ipcRenderer.invoke("dictation:wavFinish", sessionId, options),
    /** One-shot fallback for saving a complete PCM ArrayBuffer at once. */
    saveWav: (pcm) => ipcRenderer.invoke("dictation:saveWav", pcm),
  });
}
