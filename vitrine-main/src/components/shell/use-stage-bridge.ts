import type { SceneMeta } from '@app/scene-types';
import type { ViewportControlStore } from '@engine/core/viewport-controls';
import { type Dispatch, type SetStateAction, useCallback, useEffect, useState } from 'react';

declare global {
  interface Window {
    __STAGE__?: {
      sceneId: string;
      getCanvas: () => HTMLCanvasElement | null;
      getRenderer: () => unknown;
      setHudVisible: (visible: boolean) => void;
      setControlsOpen: (open: boolean) => void;
      setPaused: (paused: boolean) => void;
      setTimeScale: (scale: number) => void;
      setManualLoop: (enabled: boolean) => void;
      stepFrame: (dtSeconds?: number) => Promise<void>;
      reset: () => void;
      call: (action: string, ...args: unknown[]) => unknown;
      actions: () => string[];
    };
  }
}

interface UseStageBridgeOptions {
  meta: SceneMeta;
  viewportControls: ViewportControlStore;
  setHudVisible: Dispatch<SetStateAction<boolean>>;
  setControlsOpen: Dispatch<SetStateAction<boolean>>;
  setHintVisible: Dispatch<SetStateAction<boolean>>;
}

export function useStageBridge({
  meta,
  viewportControls,
  setHudVisible,
  setControlsOpen,
  setHintVisible,
}: UseStageBridgeOptions) {
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  useEffect(() => {
    document.title = `${meta.title} — ${meta.siteName ?? 'Vitrine'}`;
    return () => {
      document.title = 'Vitrine — Interactive WebGPU Works';
    };
  }, [meta.title, meta.siteName]);

  useEffect(() => {
    const timer = window.setTimeout(() => setHintVisible(false), 4000);
    const dismiss = () => setHintVisible(false);
    window.addEventListener('pointerdown', dismiss, { once: true });
    window.addEventListener('wheel', dismiss, { once: true, passive: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', dismiss);
      window.removeEventListener('wheel', dismiss);
    };
  }, [setHintVisible]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.code === 'Space' && !(target instanceof Element && target.closest('button, a'))) {
        event.preventDefault();
        viewportControls.togglePaused();
        return;
      }

      const key = event.key.toLowerCase();
      if (key === 'h') {
        setHudVisible((prev) => !prev);
      } else if (key === 'c') {
        setControlsOpen((prev) => !prev);
      } else if (key === 'r') {
        viewportControls.triggerSceneReset();
      } else if (key === 'f') {
        toggleFullscreen();
      } else if (key === 'm' && viewportControls.getSoundscape()) {
        void viewportControls.toggleSoundMuted();
      }
    };

    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [setControlsOpen, setHudVisible, toggleFullscreen, viewportControls]);

  useEffect(() => {
    window.__STAGE__ = {
      sceneId: meta.id,
      getCanvas: () => viewportControls.getCanvas(),
      getRenderer: () => viewportControls.getRenderer(),
      setHudVisible: (visible: boolean) => {
        setHudVisible(visible);
        if (!visible) setHintVisible(false);
      },
      setControlsOpen: (open: boolean) => setControlsOpen(open),
      setPaused: (paused: boolean) => viewportControls.setPaused(paused),
      setTimeScale: (scale: number) => viewportControls.setTimeScale(scale),
      setManualLoop: (enabled: boolean) => viewportControls.setManualLoop(enabled),
      stepFrame: (dtSeconds = 1 / 60) => viewportControls.stepFrame(dtSeconds),
      reset: () => viewportControls.triggerSceneReset(),
      call: (action: string, ...args: unknown[]) => {
        const fn = viewportControls.getDirectorActions()[action] as
          | ((...a: unknown[]) => unknown)
          | undefined;
        return fn ? fn(...args) : undefined;
      },
      actions: () => Object.keys(viewportControls.getDirectorActions()),
    };
    return () => {
      if (window.__STAGE__?.sceneId === meta.id) {
        delete window.__STAGE__;
      }
    };
  }, [meta.id, setControlsOpen, setHintVisible, setHudVisible, viewportControls]);

  return { isFullscreen, toggleFullscreen };
}
