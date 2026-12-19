# t3-raw-audio-dictation

A minimal **skill + reference implementation** for wiring raw `.wav` voice-note dictation into a [T3 Code](https://github.com/pingdotgg/t3code) fork (or any local Electron/web agent UI), so audio-capable models perceive your voice directly instead of receiving flattened speech-to-text transcripts.

> **Note:** This is a practical local hack that works today — I'm sure there are cleaner ways to do it, especially once native audio attachments land upstream.

## Why raw `.wav` instead of STT?

Standard voice dictation compresses a high-bandwidth spoken idea back down to plain text before the model ever sees it. Passing raw audio lets multimodal models pick up pauses, hesitations, emphasis, and self-corrections that transcription strips out.

## How it works (local path handoff vs native attachments)

```
Mic (AudioWorklet, 16 kHz mono Float32 PCM, ~100ms chunks)
  -> Record start: open VOICE_CLIP_DIR/<timestamp>-<id>.wav immediately on disk
  -> Every ~100ms: append 16-bit PCM, patch WAV header lengths, fsync (crash/power-cut safe)
  -> Stop + 300ms tail buffer (so the last word isn't clipped)
  -> Insert into composer: "Listen to my voice note and respond: <path>.wav"
  -> Audio-capable local agent reads the .wav directly
```

Why streaming directly to disk matters: braindumps take mental energy and are painful to lose if the UI glitches, reloads, or cancels mid-sentence. Flushing each 100ms chunk with updated WAV header sizes and `fsync` means even a hard crash or power cut leaves a valid, playable `.wav` up to the last fraction of a second.

Two intentional boundaries to understand up front:

1. **Custom local bridge:** In my fork this hooks into a small Electron preload + `ipcMain` handler (`examples/electron-bridge/`), not upstream T3 Code's `apps/desktop` or server API. If you run T3 in a regular browser without Electron, you can swap the IPC handler for a localhost-only `POST` route on the local server using the same `src/wav.mjs` encoder.
2. **Local path reference, not native attachments:** Instead of changing message schemas or uploading audio blobs as multimodal attachments, the composer simply receives a text prompt pointing to the local `.wav` file. That means it only works with **local** agent runtimes whose file-reading tool supports audio files (e.g. Gemini / Codex / Claude harnesses with audio file perception).

## Quickstart (zero dependencies, Node 20+)

Run the unit tests:

```bash
npm test
```

Run the synthetic demo (generates a clean 440 Hz -> 659 Hz chime with a 300ms tail — no real voice recording — saves a `.wav` to your temp directory, verifies the RIFF header, and prints the composer prompt):

```bash
npm run demo
```

A pre-generated synthetic sample lives at [`assets/demo-synthetic-chime.wav`](assets/demo-synthetic-chime.wav).

## Using this repo as an agent skill

[`SKILL.md`](SKILL.md) packages the full pattern as a self-contained agent skill. Point your coding agent at this repo and ask it to wire the pattern into your own T3 Code fork or local Electron/web chat UI, adapting the reference files to your app's bridge and UI components.

## Repo layout

| Path | What it is |
| --- | --- |
| [`SKILL.md`](SKILL.md) | Step-by-step agent skill for wiring raw `.wav` dictation into a fork or local UI |
| [`src/wav.mjs`](src/wav.mjs) | Zero-dep 16 kHz mono Float32 PCM -> 16-bit RIFF/WAV encoder + clip saver |
| [`examples/demo.mjs`](examples/demo.mjs) | Runnable end-to-end synthetic demo |
| [`examples/electron-bridge/`](examples/electron-bridge/) | Reference Electron `ipcMain` handler (origin/frame checks + size caps) and `contextBridge` preload |
| [`examples/t3-web/`](examples/t3-web/) | Reference `TXT`/`WAV` mode store, 300ms abort-safe tail buffer, and composer toggle |
| [`assets/demo-synthetic-chime.wav`](assets/demo-synthetic-chime.wav) | Checked-in synthetic 16 kHz mono `.wav` clip (no speech) |
| [`tests/wav.test.mjs`](tests/wav.test.mjs) | `node:test` verification suite |

## Configuration

Set `VOICE_CLIP_DIR` to control where `.wav` clips are written (defaults to `<os.tmpdir()>/t3-voice-clips`). Clips are uncompressed 16 kHz mono 16-bit PCM (~32 KB/s, ~1.9 MB/min), so clear old clips periodically if you dictate heavily.

## License

MIT
