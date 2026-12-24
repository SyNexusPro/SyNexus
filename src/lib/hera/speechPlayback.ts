/** Playback is idle only when no buffers remain and the audio clock has passed the queue. */
export function speechPlaybackIdle(input: {
  sourceCount: number;
  nextTime: number;
  currentTime: number;
  clockSlackSec?: number;
}): boolean {
  const slack = input.clockSlackSec ?? 0.05;
  if (input.sourceCount > 0) return false;
  return input.nextTime <= input.currentTime + slack;
}

/** If the audio clock stalls, speaking must still clear instead of hanging. */
export function speechPlaybackTimedOut(input: {
  startedAtMs: number;
  nowMs: number;
  remainingMs: number;
  graceMs?: number;
}): boolean {
  const grace = input.graceMs ?? 1500;
  return input.nowMs - input.startedAtMs > Math.max(0, input.remainingMs) + grace;
}
