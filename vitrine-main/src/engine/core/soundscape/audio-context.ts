export function createAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return AudioCtor ? new AudioCtor() : null;
}

/** A suspended context can leave resume() pending indefinitely before the first gesture. */
export async function startAudioContext(ctx: AudioContext): Promise<boolean> {
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
    if (navigator.userActivation?.hasBeenActive === false) return false;
    await ctx.resume();
  }
  return ctx.state === 'running';
}
