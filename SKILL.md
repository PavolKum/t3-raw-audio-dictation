---
name: raw-audio-dictation
description: Wire raw .wav voice-note capture into a T3 Code fork or local Electron/web agent UI so audio-capable models perceive your voice directly instead of receiving lossy STT transcripts.
---

# Raw Audio Dictation Pattern (`.wav` Handoff)

## Problem

Voice dictation into coding agents usually runs through speech-to-text (Whisper or cloud STT), which compresses high-bandwidth spoken intent back into flat text — throwing away pauses, hesitations, emphasis, sarcasm, and pacing. Newer multimodal coding models can read raw `.wav` audio directly.

## Architecture: Local Path Reference vs Native Attachments

This pattern uses a **local file-path handoff** rather than native multimodal audio attachments:

```
Mic (AudioWorklet, 16 kHz mono Float32 PCM, ~100ms chunks)
  -> Record start: open VOICE_CLIP_DIR/<stamp>-<id>.wav on disk immediately (44-byte WAV header + fsync)
  -> Every ~100ms chunk: append 16-bit PCM directly to disk, patch RIFF/data sizes, fsync
       (so app glitches, accidental cancels, or power loss still leave a valid playable .wav)
  -> Stop + 300ms tail buffer (prevents clipping the last syllable)
  -> Finalize handle (never delete real audio on cancel)
  -> Insert into composer: "Listen to my voice note and respond: <path>.wav"
  -> Multimodal agent reads the local .wav file directly
```

Why this tradeoff works today:
- Zero changes to chat message schemas, attachment upload pipelines, or provider wire formats.
- Works immediately with any local agent harness whose file-read tool supports `.wav` audio.
- Keeps the mic UX identical to normal dictation, with a `TXT` / `WAV` toggle right next to the mic button.

What it is **not**:
- Not native audio attachment support (which upstream T3 Code or remote/hosted sessions need when the agent does not share your local filesystem).
- Requires a trusted local bridge (`ipcMain.handle` in Electron, or an authenticated localhost server route in browser-only setups).

## Implementation Steps (for an Agent Wiring This into a T3 Code Fork)

1. **Add a persisted `TXT` / `WAV` mode store**
   - See `examples/t3-web/voiceClipMode.ts`.
   - Keep `"txt"` as default when no raw-clip bridge is present so standard dictation stays untouched.

2. **Add a `TXT` / `WAV` pill next to the mic button**
   - See `examples/t3-web/ComposerVoiceToggle.tsx`.
   - Only render the toggle when `window.voiceBridge?.saveWav` (or your local server capability) is present.
   - Use `onPointerDown` / `onMouseDown` `preventDefault()` so clicking the pill does not steal focus from the prompt editor.

3. **Add a 300ms abort-safe tail buffer before stopping PCM capture**
   - See `examples/t3-web/tailBufferStop.ts`.
   - Users routinely hit Stop *while* finishing their last word, and AudioWorklet buffers add ~100–200ms of latency. Waiting 300ms (cancelable via `AbortSignal`) eliminates clipped endings.

4. **Branch the transcription step + skip STT warm-up in `WAV` mode**
   - When starting capture in `"wav"` mode, skip warming up Whisper/STT workers.
   - When finalizing PCM capture in `"wav"` mode, send the raw Float32 `ArrayBuffer` to `saveWav(pcm)` instead of `transcribe(pcm)`, and insert the returned prompt text into the composer.

5. **Encode and save 16 kHz mono 16-bit PCM `.wav` in the trusted local bridge**
   - See `src/wav.mjs` (Node ESM) or `examples/electron-bridge/dictation-ipc.cjs` + `dictation-preload.cjs` (Electron CJS).
   - Security checks to preserve:
     - Expose `contextBridge` only on the loopback main frame.
     - Verify `event.sender`, `event.senderFrame === event.sender.mainFrame`, and exact origin match in `ipcMain.handle`.
     - Validate `ArrayBuffer` alignment (`byteLength % 4 === 0`) and upper bound (e.g. 10 minutes max) and ignore accidental sub-25ms taps (`byteLength < 1600`).
   - Store clips in a configurable `VOICE_CLIP_DIR` (defaulting to a local temp or user-chosen directory) and prune periodically if you record heavily.

## Verification

1. Run `npm test` to validate the 16 kHz RIFF/WAVE encoder, clamping, filename generation, and min-length guard.
2. Run `npm run demo` to synthesize a clean test tone (`assets/demo-synthetic-chime.wav`), save a temp clip, and print the exact composer handoff string.
3. In your fork, test both modes:
   - `TXT` mode still transcribes normally.
   - `WAV` mode skips STT warm-up, keeps the last syllable (300ms tail), writes a playable `.wav`, and inserts the file-path prompt into the composer without auto-sending so you can attach screenshots or context before pressing Enter.
