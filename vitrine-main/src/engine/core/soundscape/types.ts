export type AmbientLayerType =
  | 'winterWind'
  | 'rainHiss'
  | 'riverLap'
  | 'oceanLap'
  | 'fireCrackle'
  | 'urbanHum'
  | 'autumnWind';

export type SoundEffectType =
  | 'woodenCreak'
  | 'waterPlop'
  | 'heronSwoosh'
  | 'metallicRicochet'
  | 'cannonBoom'
  | 'artilleryThud'
  | 'shrineChime'
  | 'fireCrack';

export interface AmbientLayerOptions {
  /** Initial linear gain `0..1` (default `0.35`). */
  gain?: number;
  /** Stereo pan `-1..1` (default `0`). */
  pan?: number;
  /** Optional filter center/cutoff frequency override in Hz. */
  filterHz?: number;
}

export interface AudioLoopOptions {
  /** Initial linear gain `0..1` (default `0.5`). */
  gain?: number;
  /** Whether the audio buffer loops continuously (default `true`). */
  loop?: boolean;
  /** Stereo pan `-1..1` (default `0`). */
  pan?: number;
}

export interface SoundEffectOptions {
  /** Linear gain `0..1` (default `0.6`). */
  gain?: number;
  /** Pitch multiplier (default `1.0`). */
  pitch?: number;
  /** Stereo pan `-1..1` (default `0`). */
  pan?: number;
}

export interface SoundscapeSnapshot {
  readonly muted: boolean;
  readonly ready: boolean;
  readonly volume: number;
}

export type NoiseColor = 'white' | 'pink' | 'brown';

export interface ActiveLayerHandle {
  readonly id: string;
  gainNode: GainNode | null;
  targetGain: number;
  lastGainUpdateAt?: number;
  stop: () => void;
}

export interface PendingAmbientSpec {
  readonly kind: 'procedural';
  readonly id: string;
  readonly type: AmbientLayerType;
  readonly options: AmbientLayerOptions;
}

export interface PendingAudioLoopSpec {
  readonly kind: 'file';
  readonly id: string;
  readonly url: string;
  readonly options: AudioLoopOptions;
}

export type PendingLayerSpec = PendingAmbientSpec | PendingAudioLoopSpec;

export interface PannedOutput {
  readonly input: AudioNode;
  disconnect: () => void;
}
