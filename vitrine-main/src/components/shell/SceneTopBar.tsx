import { copyTextToClipboard } from '@app/clipboard';
import type { SceneMeta } from '@app/scene-types';
import type { ViewportControlState, ViewportControlStore } from '@engine/core/viewport-controls';
import { Button } from '@ui-sdk/react/button';
import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/react/popover';
import { Toolbar, ToolbarButton } from '@ui-sdk/react/toolbar';
import { ArrowLeft, Check, Copy, Info, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { type Ref, useCallback, useEffect, useRef, useState } from 'react';
import { SceneSwitcher } from '../SceneSwitcher';

interface SceneTopBarProps {
  meta: SceneMeta;
  accentColor: string;
  hudVisible: boolean;
  isCompact: boolean;
  controlsOpen: boolean;
  vpState: ViewportControlState;
  viewportControls: ViewportControlStore;
  onSelectScene: (id: string) => void;
  onGoHome: () => void;
  onToggleControls: () => void;
  onHudMount: Ref<HTMLDivElement>;
}

export function SceneTopBar({
  meta,
  accentColor,
  hudVisible,
  isCompact,
  controlsOpen,
  vpState,
  viewportControls,
  onSelectScene,
  onGoHome,
  onToggleControls,
  onHudMount,
}: SceneTopBarProps) {
  const [promptCopied, setPromptCopied] = useState(false);
  const promptCopyTimerRef = useRef<number | null>(null);

  const handleCopyPrompt = useCallback(async () => {
    if (!meta.prompt) return;
    const ok = await copyTextToClipboard(meta.prompt);
    if (!ok) return;
    setPromptCopied(true);
    if (promptCopyTimerRef.current !== null) {
      window.clearTimeout(promptCopyTimerRef.current);
    }
    promptCopyTimerRef.current = window.setTimeout(() => {
      setPromptCopied(false);
      promptCopyTimerRef.current = null;
    }, 1800);
  }, [meta.prompt]);

  useEffect(() => {
    return () => {
      if (promptCopyTimerRef.current !== null) {
        window.clearTimeout(promptCopyTimerRef.current);
      }
    };
  }, []);

  const sceneActions = hudVisible && onHudMount && (
    <div ref={onHudMount} className="pointer-events-auto shrink-0 empty:hidden" />
  );

  return (
    <header
      inert={!hudVisible}
      className={`flex min-w-0 flex-1 items-center justify-between gap-3 transition-opacity duration-200 ${
        hudVisible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <div className="pointer-events-auto flex h-11 w-full min-w-0 items-center justify-between gap-1 rounded-full border border-white/[0.12] bg-[#0b0e14]/76 px-1.5 shadow-[0_8px_28px_rgba(0,0,0,0.28)] backdrop-blur-sm md:h-10 md:w-auto md:justify-start md:gap-0.5 md:bg-[#0b0e14]/74">
        <div className="flex min-w-0 flex-1 items-center gap-0.5 max-md:@container md:flex-initial">
          <Button
            onClick={onGoHome}
            aria-label="Back to Vitrine gallery"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full text-[12px] font-medium text-[#c5cddb] transition-colors hover:bg-white/[0.1] hover:text-white md:h-auto md:w-auto md:px-2.5 md:py-1.5"
          >
            <ArrowLeft className="h-4 w-4 md:h-3.5 md:w-3.5" />
            <span className="hidden md:inline">Vitrine</span>
          </Button>

          <span className="select-none text-xs text-white/25 @max-[150px]:hidden">/</span>

          <SceneSwitcher
            currentMeta={meta}
            accentColor={accentColor}
            isCompact={isCompact}
            onSelectScene={onSelectScene}
            onGoHome={onGoHome}
          />
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {isCompact && sceneActions}
          {(meta.notes || meta.prompt) && (
            <Popover>
              <PopoverTrigger
                aria-label="Architecture notes and prompt"
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#a4aec0] transition-colors hover:bg-white/[0.1] hover:text-white data-open:bg-white/[0.12] data-open:text-white md:h-auto md:w-auto md:p-1.5"
              >
                <Info className="h-4 w-4 md:h-3.5 md:w-3.5" />
              </PopoverTrigger>
              <PopoverContent
                side="bottom"
                align={isCompact ? 'end' : 'start'}
                sideOffset={8}
                aria-label="Scene notes and prompt"
                className="z-50 w-[min(24rem,calc(100vw-1.5rem))] rounded-xl border border-white/[0.12] bg-[#0b0e14]/86 p-4 text-xs leading-relaxed text-[#c6cfde] shadow-[0_16px_44px_rgba(0,0,0,0.45)] backdrop-blur-xl backdrop-saturate-150"
              >
                <p className="font-semibold text-[#eef1f6]">{meta.title}</p>
                <p className="mt-1 text-[#b4becf]">{meta.subtitle}</p>
                {meta.prompt && (
                  <div className="mt-3 rounded-lg border border-white/[0.09] bg-white/[0.03] p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] tracking-[0.06em] text-[#8f99ab] uppercase">
                        Implementation prompt
                      </span>
                      <Button
                        onClick={() => void handleCopyPrompt()}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                          promptCopied
                            ? 'border-[#4fd19b]/40 bg-[#4fd19b]/15 text-[#4fd19b]'
                            : 'border-white/[0.12] bg-white/[0.05] text-[#d9e0ec] hover:bg-white/[0.12] hover:text-white'
                        }`}
                      >
                        {promptCopied ? (
                          <Check className="h-2.5 w-2.5" />
                        ) : (
                          <Copy className="h-2.5 w-2.5" />
                        )}
                        <span>{promptCopied ? 'Copied' : 'Copy prompt'}</span>
                      </Button>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-[1.55] text-[#aeb7c7]">
                      {meta.prompt}
                    </p>
                  </div>
                )}
                {!meta.prompt && meta.notes && (
                  <p className="mt-2.5 border-t border-white/[0.09] pt-2.5 text-[#9aa4b6]">
                    {meta.notes}
                  </p>
                )}
              </PopoverContent>
            </Popover>
          )}

          {isCompact && (
            <Toolbar
              aria-label="Mobile scene actions"
              className="flex shrink-0 items-center gap-0.5"
            >
              {vpState.hasSoundscape && (
                <ToolbarButton
                  onClick={() => void viewportControls.toggleSoundMuted()}
                  aria-label={vpState.soundMuted ? 'Unmute soundscape' : 'Mute soundscape'}
                  aria-pressed={!vpState.soundMuted}
                  className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-colors ${
                    vpState.soundMuted
                      ? 'text-[#a4aec0] hover:bg-white/[0.1] hover:text-white'
                      : 'text-white'
                  }`}
                  style={
                    !vpState.soundMuted
                      ? {
                          backgroundColor: `${accentColor}26`,
                          color: accentColor,
                        }
                      : undefined
                  }
                >
                  {vpState.soundMuted ? (
                    <VolumeX className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </ToolbarButton>
              )}

              <ToolbarButton
                onClick={onToggleControls}
                aria-label={controlsOpen ? 'Close controls drawer' : 'Open controls drawer'}
                aria-expanded={controlsOpen}
                className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition-colors ${
                  controlsOpen
                    ? 'text-white'
                    : 'text-[#cfd6e3] hover:bg-white/[0.1] hover:text-white'
                }`}
                style={
                  controlsOpen
                    ? {
                        backgroundColor: `${accentColor}2b`,
                        color: accentColor,
                      }
                    : undefined
                }
              >
                <SlidersHorizontal className="h-4 w-4" />
              </ToolbarButton>
            </Toolbar>
          )}
        </div>
      </div>
      {!isCompact && sceneActions}
    </header>
  );
}
