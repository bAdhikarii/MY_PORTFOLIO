import { SoundscapeController } from '@engine/core/soundscape';
import { ViewportControlStore } from '@engine/core/viewport-controls';
import { createFlightAudio } from '@scenes/three-cirrus-flight/audio/flight-audio';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const engines = [
  { name: 'ambient', create: () => new SoundscapeController() },
  { name: 'flight', create: createFlightAudio },
];

it.each(engines)(
  'starts $name audio on entry and respects the mute toggle while blocked',
  async ({ create }) => {
    vi.stubGlobal('window', new EventTarget());
    const store = new ViewportControlStore();
    const sound = create();
    const unlock = vi.spyOn(sound, 'unlock');
    const unbind = store.registerSoundscape(sound);
    expect(store.state).toMatchObject({ hasSoundscape: true, soundMuted: false });
    expect(unlock).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event('pointerdown'));
    expect(unlock).toHaveBeenCalledOnce();
    store.registerCanvasProvider(() => window as unknown as HTMLCanvasElement);
    for (const type of ['pointerdown', 'touchend', 'keydown'])
      window.dispatchEvent(new Event(type));
    expect(unlock).toHaveBeenCalledTimes(4);
    await store.toggleSoundMuted();
    window.dispatchEvent(new Event('click'));
    expect(store.state.soundMuted).toBe(true);
    expect(unlock).toHaveBeenCalledTimes(4);

    await store.toggleSoundMuted();
    expect(store.state.soundMuted).toBe(false);
    vi.spyOn(sound, 'ready', 'get').mockReturnValue(true);
    unlock.mockClear();
    window.dispatchEvent(new Event('keydown'));
    expect(unlock).not.toHaveBeenCalled();
    unbind();
    sound.dispose();
  },
);

it.each(engines)(
  'does not start $name sources if muted during a pending resume',
  async ({ create }) => {
    const resume = Promise.withResolvers<void>();
    const userActivation = { hasBeenActive: false };
    const build = vi.fn();
    const AudioContext = vi.fn(
      class {
        state = 'suspended';
        resume = vi.fn(() => resume.promise);
        close = vi.fn(async () => {});
        createGain = build;
        createBuffer = build;
      },
    );
    vi.stubGlobal('navigator', { userActivation });
    vi.stubGlobal('window', Object.assign(new EventTarget(), { AudioContext }));
    const sound = create();
    const store = new ViewportControlStore();
    const unbind = store.registerSoundscape(sound);
    const ctx = AudioContext.mock.instances[0]!;
    expect(ctx.resume).not.toHaveBeenCalled();
    userActivation.hasBeenActive = true;
    window.dispatchEvent(new Event('keydown'));
    expect(ctx.resume).toHaveBeenCalledOnce();
    await store.toggleSoundMuted();
    ctx.state = 'running';
    resume.resolve();
    await resume.promise;
    await Promise.resolve();
    expect(build).not.toHaveBeenCalled();
    expect(store.state.soundMuted).toBe(true);
    unbind();
    sound.dispose();
    expect(ctx.close).toHaveBeenCalledOnce();
  },
);

it('transfers input retries to the active scene and detaches them on exit', () => {
  vi.stubGlobal('window', new EventTarget());
  const store = new ViewportControlStore();
  const first = new SoundscapeController();
  const second = createFlightAudio();
  const previous = vi.spyOn(first, 'unlock');
  const active = vi.spyOn(second, 'unlock');
  const leaveFirst = store.registerSoundscape(first);
  const leaveSecond = store.registerSoundscape(second);
  leaveFirst();
  window.dispatchEvent(new Event('click'));
  expect(previous).toHaveBeenCalledOnce();
  expect(active).toHaveBeenCalledTimes(2);
  leaveSecond();
  window.dispatchEvent(new Event('keydown'));
  expect(active).toHaveBeenCalledTimes(2);
  expect(store.state.hasSoundscape).toBe(false);
  first.dispose();
  second.dispose();
});
