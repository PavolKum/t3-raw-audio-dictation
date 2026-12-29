# T3 Raw Audio · Full guide for agents and readers

[One-minute overview](README.md) · [Eight-card story](https://pavolkum.github.io/t3-raw-audio-dictation/)

## Audio handoff

The bridge captures local WAV audio. A file path alone does not establish that the agent read or understood the audio. Check the client’s actual input support before sending a recording. See the [complete technical reference](docs/TECHNICAL.md).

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
