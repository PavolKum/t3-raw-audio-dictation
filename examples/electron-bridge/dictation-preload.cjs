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
    /** Save a 16 kHz mono Float32 PCM ArrayBuffer as a .wav file and return the prompt text. */
    saveWav: (pcm) => ipcRenderer.invoke("dictation:saveWav", pcm),
  });
}
