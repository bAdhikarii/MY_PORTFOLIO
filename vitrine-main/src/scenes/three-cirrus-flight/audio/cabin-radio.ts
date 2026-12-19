import { getRadioStation } from '../config/radio.catalog';
import type { RadioPlaybackState, RadioStationId, RadioStatus } from '../types';

export interface CabinRadioController {
  setRadioStation(id: RadioStationId): void;
  setRadioVolume(volume: number): void;
  getRadioState(): RadioStatus;
}

export interface CabinRadioInternal extends CabinRadioController {
  syncMuteAndPlayback(muted: boolean): void;
  dispose(): void;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function createCabinRadio(
  getMuted: () => boolean,
  onStateChange: () => void,
): CabinRadioInternal {
  let disposed = false;
  let radioElement: HTMLAudioElement | null = null;
  let radioStationId: RadioStationId = 'off';
  let radioVolume = 0.55;
  let radioState: RadioPlaybackState = 'off';
  let radioRequestToken = 0;

  function handleRadioPlaying(): void {
    if (disposed || radioStationId === 'off') return;
    if (radioState !== 'playing') {
      radioState = 'playing';
      onStateChange();
    }
  }

  function handleRadioWaiting(): void {
    if (disposed || radioStationId === 'off') return;
    if (radioState !== 'connecting') {
      radioState = 'connecting';
      onStateChange();
    }
  }

  function handleRadioError(): void {
    if (disposed || radioStationId === 'off') return;
    if (radioState !== 'error') {
      radioState = 'error';
      onStateChange();
    }
  }

  function ensureRadioElement(): HTMLAudioElement | null {
    if (disposed || typeof Audio === 'undefined') return null;
    if (radioElement) return radioElement;
    const el = new Audio();
    el.preload = 'none';
    el.volume = clamp(radioVolume, 0, 1);
    el.muted = getMuted();
    el.addEventListener('playing', handleRadioPlaying);
    el.addEventListener('canplay', handleRadioPlaying);
    el.addEventListener('waiting', handleRadioWaiting);
    el.addEventListener('stalled', handleRadioWaiting);
    el.addEventListener('error', handleRadioError);
    radioElement = el;
    return el;
  }

  function stopRadioStream(): void {
    radioRequestToken += 1;
    if (radioElement) {
      try {
        radioElement.pause();
        radioElement.removeAttribute('src');
        radioElement.load();
      } catch {
        // Ignore media teardown errors
      }
    }
    radioState = 'off';
  }

  function syncMuteAndPlayback(muted: boolean): void {
    if (!radioElement) return;
    radioElement.muted = muted;
    radioElement.volume = clamp(radioVolume, 0, 1);
    if (!muted && radioStationId !== 'off' && radioElement.paused) {
      const token = radioRequestToken;
      void radioElement.play().catch(() => {
        if (!disposed && token === radioRequestToken && radioStationId !== 'off') {
          radioState = 'connecting';
          onStateChange();
        }
      });
    }
  }

  function setRadioStation(id: RadioStationId): void {
    if (disposed) return;
    const station = getRadioStation(id);
    if (station.id === 'off' || !station.streamUrl) {
      radioStationId = 'off';
      stopRadioStream();
      onStateChange();
      return;
    }

    const sameStation = radioStationId === station.id;
    radioStationId = station.id;
    const el = ensureRadioElement();
    if (!el) {
      radioState = 'error';
      onStateChange();
      return;
    }

    radioRequestToken += 1;
    const token = radioRequestToken;
    el.muted = getMuted();
    el.volume = clamp(radioVolume, 0, 1);

    if (!sameStation || el.src !== station.streamUrl) {
      radioState = 'connecting';
      try {
        el.pause();
        el.src = station.streamUrl;
        el.load();
      } catch {
        radioState = 'error';
        onStateChange();
        return;
      }
    }

    onStateChange();

    void el.play().then(
      () => {
        if (disposed || token !== radioRequestToken || radioStationId === 'off') return;
        if (radioState !== 'playing') {
          radioState = 'playing';
          onStateChange();
        }
      },
      () => {
        if (disposed || token !== radioRequestToken || radioStationId === 'off') return;
        radioState = el.error ? 'error' : 'connecting';
        onStateChange();
      },
    );
  }

  function setRadioVolume(volume: number): void {
    if (disposed) return;
    radioVolume = clamp(volume, 0, 1);
    if (radioElement) {
      radioElement.volume = radioVolume;
    }
    onStateChange();
  }

  function getRadioState(): RadioStatus {
    return {
      stationId: radioStationId,
      volume: radioVolume,
      state: radioState,
    };
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    if (radioElement) {
      radioElement.removeEventListener('playing', handleRadioPlaying);
      radioElement.removeEventListener('canplay', handleRadioPlaying);
      radioElement.removeEventListener('waiting', handleRadioWaiting);
      radioElement.removeEventListener('stalled', handleRadioWaiting);
      radioElement.removeEventListener('error', handleRadioError);
      stopRadioStream();
      radioElement = null;
    }
    radioStationId = 'off';
    radioState = 'off';
  }

  return {
    setRadioStation,
    setRadioVolume,
    getRadioState,
    syncMuteAndPlayback,
    dispose,
  };
}
