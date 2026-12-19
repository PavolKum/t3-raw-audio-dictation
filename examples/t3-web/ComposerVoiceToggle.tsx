/**
 * Reference minimal TXT / WAV toggle paired next to a chat composer mic button.
 * Adapt button primitives to match your UI library (e.g. Base UI / shadcn in T3 Code).
 */
import { toggleVoiceCaptureMode, useVoiceCaptureMode } from "./voiceClipMode";

declare global {
  interface Window {
    voiceBridge?: {
      saveWav(pcm: ArrayBuffer): Promise<string>;
    };
  }
}

export function ComposerVoiceModeToggle({ disabled }: { disabled?: boolean }) {
  const mode = useVoiceCaptureMode();
  const supported = typeof window !== "undefined" && Boolean(window.voiceBridge?.saveWav);
  if (!supported) return null;

  const isWav = mode === "wav";
  return (
    <button
      type="button"
      aria-pressed={isWav}
      aria-label={
        isWav
          ? "Voice mode: raw WAV clip (click to switch to text dictation)"
          : "Voice mode: text dictation (click to switch to raw WAV clip)"
      }
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => toggleVoiceCaptureMode()}
      title={isWav ? "Raw .wav voice clip mode" : "Text transcription mode"}
    >
      {isWav ? "WAV" : "TXT"}
    </button>
  );
}
