# t3-raw-audio-dictation

**Stop compressing your voice down to flat text.**  
A zero-dependency skill + reference bridge for wiring **crash-safe raw `.wav` dictation** into a [T3 Code](https://github.com/pingdotgg/t3code) fork (or any local Electron/web agent UI), so native audio models actually *hear* your pauses, emphasis, language switches, and background context.

![Live Demo: Raw WAV dictation separating 3 simultaneous audio layers](assets/demo-live.gif)

*One mic recording, three simultaneous layers (my voice + a tech walkthrough video + background music) — separated cleanly with zero Whisper. ([Download MP4 with audio](assets/demo-live.mp4))*

---

## How it works

![Stock STT vs Raw WAV Pipeline](assets/pipeline-comparison.svg)

---

## Why it feels different

![Signal Retention: Stock Whisper vs Raw WAV](assets/signal-retention.svg)

| | Stock STT (`TXT`) | Raw `.wav` Direct (`WAV`) |
| --- | --- | --- |
| **Bandwidth** | Flat text only | Full prosody, hesitation, emphasis, laughter |
| **Background audio** | Bleeds TV/music into your prompt | Separates your voice from background speech/music |
| **Multilingual** | English Whisper chokes on switches | Seamless mid-sentence language switching |
| **Crash safety** | In-memory buffer lost on glitch | Streams 100 ms chunks straight to `fsync`'d `.wav` on disk |
| **Tail clipping** | Often clips the final syllable | Built-in **300 ms post-stop tail buffer** |

---

## Try it in 10 seconds

```bash
npm test      # zero-dep Node 20+ WAV encoder + crash-safe stream tests
npm run demo  # generates a synthetic chime .wav and prints the composer handoff
```

Or hand this repo directly to your coding agent — [`SKILL.md`](SKILL.md) has the complete step-by-step recipe to wire the `TXT` / `WAV` toggle and streaming Electron/localhost bridge into your own fork.

---

## Deep Dive

- **Architecture, security boundaries, repo layout & config:** [`docs/TECHNICAL.md`](docs/TECHNICAL.md)
- **Self-contained agent skill:** [`SKILL.md`](SKILL.md)
- **License:** [MIT](LICENSE)
