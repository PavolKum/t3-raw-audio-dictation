import { useSyncExternalStore } from "react";

export type VoiceCaptureMode = "txt" | "wav";

const STORAGE_KEY = "voice-dictation:mode";
const listeners = new Set<() => void>();

let currentMode: VoiceCaptureMode = readStoredMode();

function readStoredMode(): VoiceCaptureMode {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(STORAGE_KEY) === "wav"
      ? "wav"
      : "txt";
  } catch {
    return "txt";
  }
}

export function getVoiceCaptureMode(): VoiceCaptureMode {
  return currentMode;
}

export function setVoiceCaptureMode(next: VoiceCaptureMode): void {
  if (currentMode === next) return;
  currentMode = next;
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Ignore storage failures in restricted contexts.
  }
  for (const listener of listeners) listener();
}

export function toggleVoiceCaptureMode(): VoiceCaptureMode {
  const next: VoiceCaptureMode = currentMode === "wav" ? "txt" : "wav";
  setVoiceCaptureMode(next);
  return next;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useVoiceCaptureMode(): VoiceCaptureMode {
  return useSyncExternalStore(subscribe, getVoiceCaptureMode, () => "txt");
}
