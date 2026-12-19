import { useIsCompactViewport } from '@app/use-media-query';
import { useInspectorState } from '@engine/core/inspector';
import { useSceneRuntime } from '@engine/core/SceneContext';
import { useViewportControls } from '@engine/core/viewport-controls';
import { Button } from '@ui-sdk/react/button';
import { Collapsible, CollapsiblePanel } from '@ui-sdk/react/collapsible';
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerHandle,
  DrawerTitle,
} from '@ui-sdk/react/drawer';
import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/react/popover';
import { Separator } from '@ui-sdk/react/separator';
import { Toolbar, ToolbarButton, ToolbarSeparator } from '@ui-sdk/react/toolbar';
import {
  ChevronDown,
  EyeOff,
  Keyboard,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { ShortcutRow } from './InspectorPrimitives';
import { InspectorTabs } from './InspectorTabs';

interface StudioInspectorProps {
  open: boolean;
  hudVisible: boolean;
  isFullscreen: boolean;
  onToggleOpen: () => void;
  onHideHud: () => void;
  onToggleFullscreen: () => void;
}

/**
 * Single continuous morphing Studio Inspector anchored permanently to top-3 right-3
 * on desktop, adapting to a bottom snap-point Drawer on compact viewports.
 */
export function StudioInspector({
  open,
  hudVisible,
  isFullscreen,
  onToggleOpen,
  onHideHud,
  onToggleFullscreen,
}: StudioInspectorProps) {
  const { meta, telemetry, viewportControls, inspectorStore } = useSceneRuntime();
  const { inspector } = useInspectorState(inspectorStore);
  const vpState = useViewportControls(viewportControls);

  const isCompact = useIsCompactViewport();
  const [activeTab, setActiveTab] = useState<string>('scene');
  const [capturing, setCapturing] = useState(false);

  const accentColor = meta.engine === 'three' ? '#5ca4ff' : '#f28c63';

  const customTabs = inspector?.extensions.filter((ext) => ext.placement === 'tab') ?? [];
  const customSections = inspector?.extensions.filter((ext) => ext.placement === 'section') ?? [];
  const hasSceneTab = Boolean(
    vpState.layerToggles.length > 0 ||
    (inspector && (inspector.sections.length > 0 || customSections.length > 0)),
  );

  const resolvedTab =
    activeTab === 'scene' && !hasSceneTab
      ? 'viewport'
      : activeTab !== 'scene' &&
          activeTab !== 'viewport' &&
          !customTabs.some((t) => t.id === activeTab)
        ? hasSceneTab
          ? 'scene'
          : 'viewport'
        : activeTab;

  const isModified = Boolean(inspector?.isAnyModified());

  const handleCapture = async () => {
    setCapturing(true);
    await viewportControls.captureSnapshot(meta.id);
    setCapturing(false);
  };

  const tabsBody = (
    <InspectorTabs
      resolvedTab={resolvedTab}
      onTabChange={setActiveTab}
      hasSceneTab={hasSceneTab}
      customTabs={customTabs}
      customSections={customSections}
      inspector={inspector}
      vpState={vpState}
      viewportControls={viewportControls}
      telemetry={telemetry}
      accentColor={accentColor}
      isCompact={isCompact}
      isFullscreen={isFullscreen}
      capturing={capturing}
      onCapture={() => void handleCapture()}
      onToggleOpen={onToggleOpen}
      onHideHud={onHideHud}
      onToggleFullscreen={onToggleFullscreen}
    />
  );

  if (isCompact) {
    return (
      <Drawer
        open={open && hudVisible}
        onOpenChange={(next) => {
          if (next !== open) onToggleOpen();
        }}
        side="bottom"
        snapPoints={['46%', '82%']}
        defaultSnapPoint="46%"
        modalAbove="46%"
        closeOnOutsidePress={false}
      >
        <DrawerBackdrop className="fixed inset-0 z-30 bg-black/45 transition-opacity duration-200 data-[interactive]:pointer-events-none data-[interactive]:opacity-0" />
        <DrawerContent
          aria-label="Studio Inspector"
          className="z-40 flex h-[82dvh] w-full flex-col overflow-hidden rounded-t-3xl border-x border-t border-white/[0.14] bg-[#0b0e14]/86 pb-[env(safe-area-inset-bottom)] text-[#eef1f6] shadow-[0_-16px_48px_rgba(0,0,0,0.58)] backdrop-blur-2xl backdrop-saturate-150 outline-none"
        >
          <DrawerHandle
            aria-label="Resize controls drawer"
            className="flex w-full shrink-0 cursor-grab items-center justify-center pt-2.5 pb-1.5 active:cursor-grabbing"
          >
            <span className="h-1 w-10 rounded-full bg-white/[0.24]" />
          </DrawerHandle>

          <div className="flex h-10 shrink-0 items-center justify-between gap-2 px-4 pb-1">
            <DrawerTitle className="flex min-w-0 items-center gap-2 text-[13px] font-semibold tracking-[-0.01em] text-[#eef1f6]">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: accentColor }}
              />
              <span className="truncate">{inspector?.title ?? meta.title}</span>
            </DrawerTitle>

            <div className="flex shrink-0 items-center gap-1">
              {isModified && (
                <Button
                  onClick={() => inspector?.resetAll()}
                  aria-label="Reset all parameters"
                  className="flex h-8 cursor-pointer items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 text-[11px] font-medium text-[#b8c1d1] transition-colors hover:bg-white/[0.09] hover:text-white"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset</span>
                </Button>
              )}

              <Button
                onClick={() => viewportControls.togglePaused()}
                aria-label={vpState.paused ? 'Resume simulation' : 'Pause simulation'}
                className={`flex h-8 w-8 cursor-pointer items-center justify-center rounded-full transition-colors ${
                  vpState.paused
                    ? 'bg-[#f0b857]/20 text-[#f5cb7a]'
                    : 'text-[#a4aec0] hover:bg-white/[0.1] hover:text-white'
                }`}
              >
                {vpState.paused ? (
                  <Play className="h-3.5 w-3.5" />
                ) : (
                  <Pause className="h-3.5 w-3.5" />
                )}
              </Button>

              <DrawerClose
                aria-label="Close controls"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#a4aec0] transition-colors hover:bg-white/[0.1] hover:text-white"
              >
                <X className="h-4 w-4" />
              </DrawerClose>
            </div>
          </div>

          {tabsBody}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <aside
      aria-label="Studio Inspector"
      className={`flex w-[304px] shrink-0 flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#0b0e14]/76 shadow-[0_12px_36px_rgba(0,0,0,0.32)] backdrop-blur-sm transition-opacity duration-200 ${
        hudVisible ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 px-3">
        <button
          type="button"
          onClick={onToggleOpen}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
        >
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: accentColor }}
          />
          <span className="truncate text-[12px] font-semibold tracking-[-0.01em] text-[#eef1f6]">
            {inspector?.title ?? meta.title}
          </span>
        </button>

        <Toolbar aria-label="Inspector toolbar" className="flex shrink-0 items-center gap-0.5">
          <ToolbarButton
            onClick={() => inspector?.resetAll()}
            disabled={!isModified}
            aria-label="Reset all parameters"
            className={`flex h-6 w-6 items-center justify-center rounded-md text-[#7c8596] transition-all duration-150 ${
              isModified
                ? 'cursor-pointer opacity-100 hover:bg-white/[0.07] hover:text-white'
                : 'pointer-events-none scale-90 opacity-0'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </ToolbarButton>

          {vpState.hasSoundscape && (
            <ToolbarButton
              onClick={() => void viewportControls.toggleSoundMuted()}
              aria-label={vpState.soundMuted ? 'Unmute soundscape' : 'Mute soundscape'}
              aria-pressed={!vpState.soundMuted}
              className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors ${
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
                <VolumeX className="h-3.5 w-3.5" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </ToolbarButton>
          )}

          <ToolbarButton
            onClick={() => viewportControls.togglePaused()}
            aria-label={vpState.paused ? 'Resume simulation' : 'Pause simulation'}
            className={`flex h-6 w-6 cursor-pointer items-center justify-center rounded-md transition-colors ${
              vpState.paused
                ? 'bg-[#f0b857]/20 text-[#f5cb7a]'
                : 'text-[#a4aec0] hover:bg-white/[0.1] hover:text-white'
            }`}
          >
            {vpState.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </ToolbarButton>

          <ToolbarButton
            onClick={onHideHud}
            aria-label="Hide HUD"
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#a4aec0] transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            <EyeOff className="h-3.5 w-3.5" />
          </ToolbarButton>

          <ToolbarButton
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Toggle fullscreen'}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#a4aec0] transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </ToolbarButton>

          <ToolbarSeparator className="mx-0.5 h-3.5 w-px bg-white/[0.12]" />

          <ToolbarButton
            onClick={onToggleOpen}
            aria-label={open ? 'Collapse Inspector' : 'Expand Inspector'}
            aria-expanded={open}
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-[#c5cddb] transition-colors hover:bg-white/[0.1] hover:text-white"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-250 ease-[cubic-bezier(0.45,0,0.1,1)] ${
                open ? 'rotate-180' : 'rotate-0'
              }`}
            />
          </ToolbarButton>
        </Toolbar>
      </div>

      <Collapsible open={open} onOpenChange={(next) => next !== open && onToggleOpen()}>
        <CollapsiblePanel>
          <div className="flex max-h-[calc(100dvh-4.25rem)] flex-col">
            {tabsBody}

            <Separator className="h-px bg-white/[0.07]" />
            <div className="flex h-8 shrink-0 items-center justify-between px-3.5 text-[10px] text-[#606878]">
              <span>Shift fine · 2× reset</span>
              <Popover>
                <PopoverTrigger className="flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[#7e8798] transition-colors hover:bg-white/[0.06] hover:text-[#dce2ec]">
                  <Keyboard className="h-3 w-3" />
                  <span>Shortcuts</span>
                </PopoverTrigger>
                <PopoverContent
                  side="top"
                  align="end"
                  sideOffset={8}
                  aria-label="Keyboard shortcuts"
                  className="z-50 w-[236px] rounded-xl border border-white/[0.1] bg-[#0b0d12]/96 p-3 text-[11px] text-[#9aa4b4] shadow-[0_24px_56px_rgba(0,0,0,0.78)] backdrop-blur-2xl"
                >
                  <div className="mb-2 font-medium text-[#eef1f6]">Keyboard shortcuts</div>
                  <div className="space-y-1.5">
                    <ShortcutRow label="Pause / Resume clock" keys="Space" />
                    <ShortcutRow label="Reset camera & scene" keys="R" />
                    <ShortcutRow label="Camera shots (in scene)" keys="1 – 4" />
                    <ShortcutRow label="Fold / Expand Inspector" keys="C" />
                    <ShortcutRow label="Hide / Show HUD" keys="H" />
                    <ShortcutRow label="Toggle Fullscreen" keys="F" />
                    {vpState.hasSoundscape && <ShortcutRow label="Mute / Unmute audio" keys="M" />}
                    <ShortcutRow label="Fine slider scrub" keys="Shift + Drag" />
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>
        </CollapsiblePanel>
      </Collapsible>
    </aside>
  );
}
