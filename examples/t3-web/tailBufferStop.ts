/**
 * Keep capturing briefly after the user hits Stop so the final syllable is not
 * clipped by click-timing or AudioWorklet buffer latency.
 */
export async function waitTailBuffer(ms = 300, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return false;
  await new Promise<void>((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
  return !signal?.aborted;
}

/**
 * Example handoff inside a browser PCM capture pipeline (such as T3 Code's
 * `browserPcmCapture.ts`):
 *
 *   // 1. Inside stopCapture(signal):
 *   const ok = await waitTailBuffer(300, signal);
 *   if (!ok) { cleanupCapture(); return; }
 *
 *   // 2. Inside transcribe(pcm, { signal }):
 *   if (getVoiceCaptureMode() === "wav" && window.voiceBridge?.saveWav) {
 *     return await window.voiceBridge.saveWav(pcm);
 *   }
 *   return await runNormalTranscription(pcm);
 *
 *   // 3. Skip STT worker warm-up when starting in "wav" mode.
 */
