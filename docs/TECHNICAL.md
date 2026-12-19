# Technical Architecture & Reference Guide

This document holds the full architecture, security boundaries, repo layout, and configuration details moved out of the top-level [`README.md`](../README.md).

> **Note:** This is a practical local hack that works today — there will be cleaner ways to do it once native audio attachments land upstream.

---

## End-to-End Pipeline

```text
Mic (AudioWorklet, 16 kHz mono Float32 PCM, ~100ms chunks)
  -> Record start: open VOICE_CLIP_DIR/<timestamp>-<id>.wav immediately on disk
  -> Every ~100ms: append 16-bit PCM, patch WAV header lengths, fsync (crash/power-cut safe)
  -> Stop / Send + 300ms tail buffer (so the last word isn't clipped)
  -> Insert into composer: "Listen to my voice note and respond: <path>.wav"
  -> Audio-capable local agent reads the .wav directly
```

### Why crash-safe streaming directly to disk matters

Braindumps take mental energy and are painful to lose if the UI glitches, reloads, or cancels mid-sentence. Flushing each 100 ms chunk with updated RIFF/data header sizes and `fs.fsyncSync` means even a hard crash, cancel, or power cut leaves a valid, playable `.wav` on disk up to the last fraction of a second. Empty sub-25 ms stubs (`< 800` bytes) are cleaned up; real speech is never deleted.

### Intentional boundaries

1. **Custom local bridge:** In the reference fork this hooks into a small Electron preload + `ipcMain` handler (`examples/electron-bridge/`), not upstream T3 Code's `apps/desktop` or server API. If you run T3 in a regular browser without Electron, swap the IPC handler for a localhost-only `POST` route on the local server using the same `src/wav.mjs` encoder.
2. **Local path reference, not native attachments:** Instead of changing message schemas or uploading audio blobs as multimodal attachments, the composer receives a text prompt pointing to the local `.wav` file. That means it only works with **local** agent runtimes whose file-reading tool supports audio files (e.g., Gemini / Codex / Claude harnesses with native audio file perception).

---

## Quickstart (zero dependencies, Node 20+)

Run the unit tests:

```bash
npm test
```

Run the synthetic demo (generates a clean 440 Hz -> 659 Hz chime with a 300 ms tail — no real voice recording — saves a `.wav` to your temp directory, verifies the RIFF header, and prints the composer prompt):

```bash
npm run demo
```

A pre-generated synthetic sample lives at [`assets/demo-synthetic-chime.wav`](../assets/demo-synthetic-chime.wav).

---

## Using this repo as an agent skill

[`SKILL.md`](../SKILL.md) packages the full pattern as a self-contained agent skill. Point your coding agent at this repo and ask it to wire the pattern into your own T3 Code fork or local Electron/web chat UI, adapting the reference files to your app's bridge and UI components.

---

## Repo layout

| Path | What it is |
| --- | --- |
| [`SKILL.md`](../SKILL.md) | Step-by-step agent skill for wiring raw `.wav` dictation into a fork or local UI |
| [`src/wav.mjs`](../src/wav.mjs) | Zero-dep 16 kHz mono Float32 PCM -> 16-bit RIFF/WAV encoder + crash-safe `fsync` stream writer |
| [`examples/demo.mjs`](../examples/demo.mjs) | Runnable end-to-end synthetic demo |
| [`examples/electron-bridge/`](../examples/electron-bridge/) | Reference Electron `ipcMain` handler (origin/frame checks + size caps) and `contextBridge` preload |
| [`examples/t3-web/`](../examples/t3-web/) | Reference `TXT`/`WAV` mode store, 300 ms abort-safe tail buffer, and composer toggle |
| [`assets/demo-synthetic-chime.wav`](../assets/demo-synthetic-chime.wav) | Checked-in synthetic 16 kHz mono `.wav` clip (no speech) |
| [`tests/wav.test.mjs`](../tests/wav.test.mjs) | `node:test` verification suite |

---

## Configuration

Set `VOICE_CLIP_DIR` to control where `.wav` clips are written (defaults to `<os.tmpdir()>/t3-voice-clips`). Clips are uncompressed 16 kHz mono 16-bit PCM (~32 KB/s, ~1.9 MB/min), so clear old clips periodically if you dictate heavily.
