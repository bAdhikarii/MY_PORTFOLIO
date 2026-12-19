import type { InspectorExtensionSpec, RegisteredInspector } from '@engine/core/inspector';
import type { TelemetryStore } from '@engine/core/telemetry';
import type {
  DprMode,
  ViewportControlState,
  ViewportControlStore,
} from '@engine/core/viewport-controls';
import { Button } from '@ui-sdk/react/button';
import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from '@ui-sdk/react/scroll-area';
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';
import { Toggle, ToggleGroup } from '@ui-sdk/react/toggle';
import { Camera, EyeOff, Maximize2, Minimize2, Pause, Play, RotateCcw } from 'lucide-react';
import { ControlRenderer, FlatCollapsibleSection } from './InspectorPrimitives';
import { TelemetrySparkline } from './TelemetrySparkline';

const TIME_SCALES = [
  { value: '0.25', label: '0.25×' },
  { value: '0.5', label: '0.5×' },
  { value: '1', label: '1×' },
  { value: '2', label: '2×' },
] as const;

const DPR_MODES: readonly { value: DprMode; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: '1', label: '1×' },
  { value: '1.5', label: '1.5×' },
  { value: '2', label: '2×' },
];

interface InspectorTabsProps {
  resolvedTab: string;
  onTabChange: (tab: string) => void;
  hasSceneTab: boolean;
  customTabs: readonly InspectorExtensionSpec[];
  customSections: readonly InspectorExtensionSpec[];
  inspector: RegisteredInspector | null;
  vpState: ViewportControlState;
  viewportControls: ViewportControlStore;
  telemetry: TelemetryStore;
  accentColor: string;
  isCompact: boolean;
  isFullscreen: boolean;
  capturing: boolean;
  onCapture: () => void;
  onToggleOpen: () => void;
  onHideHud: () => void;
  onToggleFullscreen: () => void;
}

export function InspectorTabs({
  resolvedTab,
  onTabChange,
  hasSceneTab,
  customTabs,
  customSections,
  inspector,
  vpState,
  viewportControls,
  telemetry,
  accentColor,
  isCompact,
  isFullscreen,
  capturing,
  onCapture,
  onToggleOpen,
  onHideHud,
  onToggleFullscreen,
}: InspectorTabsProps) {
  return (
    <Tabs
      value={resolvedTab}
      onValueChange={(next) => {
        if (next) onTabChange(next);
      }}
      className="flex min-h-0 flex-1 flex-col"
    >
      <TabsList
        aria-label="Inspector sections"
        className="flex shrink-0 items-center gap-1 border-y border-white/[0.07] px-4 md:px-3.5"
      >
        {hasSceneTab && (
          <TabsTab
            value="scene"
            className="cursor-pointer px-2.5 py-2.5 text-[12px] font-medium text-[#7e8798] transition-colors hover:text-[#cfd6e3] data-selected:text-white md:px-2 md:py-2 md:text-[11.5px]"
          >
            Scene
          </TabsTab>
        )}
        <TabsTab
          value="viewport"
          className="cursor-pointer px-2.5 py-2.5 text-[12px] font-medium text-[#7e8798] transition-colors hover:text-[#cfd6e3] data-selected:text-white md:px-2 md:py-2 md:text-[11.5px]"
        >
          Viewport
        </TabsTab>
        {customTabs.map((tab) => (
          <TabsTab
            key={tab.id}
            value={tab.id}
            className="cursor-pointer truncate px-2.5 py-2.5 text-[12px] font-medium text-[#7e8798] transition-colors hover:text-[#cfd6e3] data-selected:text-white md:px-2 md:py-2 md:text-[11.5px]"
          >
            {tab.title}
          </TabsTab>
        ))}
        <TabsIndicator style={{ backgroundColor: accentColor }} />
      </TabsList>

      <ScrollArea className="relative min-h-0 flex-1">
        <ScrollAreaViewport
          className={
            isCompact
              ? 'h-full max-h-[calc(82dvh-7.5rem)] w-full'
              : 'max-h-[calc(100dvh-9.25rem)] w-full'
          }
        >
          <ScrollAreaContent className="px-4 py-2.5 md:px-3.5 md:py-2">
            {hasSceneTab && (
              <TabsPanel value="scene" className="divide-y divide-white/[0.06] outline-none">
                {vpState.layerToggles.length > 0 && (
                  <div className="py-2.5">
                    <div className="mb-2 text-[11px] font-medium text-[#6f7889]">Layers</div>
                    <fieldset
                      aria-label="Scene layer visibility"
                      className="m-0 flex flex-wrap gap-2 border-0 p-0 md:gap-1.5"
                    >
                      {vpState.layerToggles.map((layer) => (
                        <Button
                          key={layer.id}
                          onClick={() => viewportControls.toggleLayer(layer.id)}
                          aria-pressed={layer.visible}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-all duration-150 md:px-2.5 md:py-1 md:text-[11px] ${
                            layer.visible
                              ? 'text-white'
                              : 'border-white/[0.07] bg-white/[0.025] text-[#838d9f] hover:border-white/[0.15] hover:text-[#cfd6e3]'
                          }`}
                          style={
                            layer.visible
                              ? {
                                  borderColor: `${accentColor}77`,
                                  backgroundColor: `${accentColor}1e`,
                                }
                              : undefined
                          }
                        >
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full transition-colors"
                            style={{
                              backgroundColor: layer.visible
                                ? accentColor
                                : 'rgba(255,255,255,0.22)',
                            }}
                          />
                          <span>{layer.label}</span>
                        </Button>
                      ))}
                    </fieldset>
                  </div>
                )}

                {isCompact &&
                  customSections.map((ext) => (
                    <FlatCollapsibleSection
                      key={ext.id}
                      title={ext.title}
                      defaultOpen={ext.defaultOpen ?? true}
                      modified={false}
                    >
                      {ext.render()}
                    </FlatCollapsibleSection>
                  ))}

                {inspector && inspector.presets.length > 0 && (
                  <div className="py-2.5">
                    <div className="mb-2 text-[11px] font-medium text-[#6f7889]">Presets</div>
                    <ToggleGroup
                      value={(() => {
                        const id = inspector.activePresetId();
                        return id ? [id] : [];
                      })()}
                      onValueChange={(nextIds) => {
                        const nextId = nextIds[0];
                        const target = inspector.presets.find((p) => p.id === nextId);
                        if (target) inspector.applyPreset(target);
                      }}
                      aria-label="Scene presets"
                      className="grid grid-cols-2 gap-2 md:gap-1.5"
                    >
                      {inspector.presets.map((preset) => {
                        const active = inspector.activePresetId() === preset.id;
                        return (
                          <Toggle
                            key={preset.id}
                            value={preset.id}
                            className="cursor-pointer truncate rounded-lg border border-white/[0.07] bg-white/[0.025] px-3 py-2 text-left text-[12px] font-medium text-[#9aa4b4] transition-all duration-150 hover:border-white/[0.15] hover:text-[#eef1f6] data-pressed:text-white md:px-2.5 md:py-1.5 md:text-[11px]"
                            style={
                              active
                                ? {
                                    borderColor: `${accentColor}77`,
                                    backgroundColor: `${accentColor}1e`,
                                  }
                                : undefined
                            }
                          >
                            {preset.label}
                          </Toggle>
                        );
                      })}
                    </ToggleGroup>
                  </div>
                )}

                {inspector?.sections.map((section) => (
                  <FlatCollapsibleSection
                    key={section.id}
                    title={section.title}
                    defaultOpen={section.defaultOpen ?? true}
                    modified={inspector.isSectionModified(section.id)}
                    onReset={() => inspector.resetSection(section.id)}
                  >
                    {section.controls.map((control, idx) => (
                      <ControlRenderer
                        key={control.type === 'action' ? control.id : `${control.key}-${idx}`}
                        control={control}
                        inspector={inspector}
                        accentColor={accentColor}
                      />
                    ))}
                  </FlatCollapsibleSection>
                ))}

                {!isCompact &&
                  customSections.map((ext) => (
                    <FlatCollapsibleSection
                      key={ext.id}
                      title={ext.title}
                      defaultOpen={ext.defaultOpen ?? true}
                      modified={false}
                    >
                      {ext.render()}
                    </FlatCollapsibleSection>
                  ))}
              </TabsPanel>
            )}

            <TabsPanel value="viewport" className="divide-y divide-white/[0.06] outline-none">
              <div className="py-2.5">
                <TelemetrySparkline store={telemetry} accentColor={accentColor} />
              </div>

              <FlatCollapsibleSection
                title="Simulation Clock"
                defaultOpen
                modified={vpState.paused || vpState.timeScale !== 1}
                onReset={() => {
                  viewportControls.setPaused(false);
                  viewportControls.setTimeScale(1);
                }}
              >
                <div className="space-y-2.5 pt-1">
                  <div className="grid grid-cols-2 gap-1.5">
                    <Button
                      onClick={() => viewportControls.togglePaused()}
                      className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.04] px-2.5 py-2 text-[12px] font-medium text-[#eef1f6] transition-colors hover:bg-white/[0.08] md:py-1.5 md:text-[11.5px]"
                    >
                      {vpState.paused ? (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          <span>Resume</span>
                        </>
                      ) : (
                        <>
                          <Pause className="h-3.5 w-3.5" />
                          <span>Pause</span>
                        </>
                      )}
                    </Button>

                    <Button
                      onClick={() => viewportControls.triggerSceneReset()}
                      className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.03] px-2.5 py-2 text-[12px] font-medium text-[#b2bccd] transition-colors hover:bg-white/[0.08] hover:text-white md:py-1.5 md:text-[11.5px]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Reset</span>
                    </Button>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#848e9f]">
                      <span>Time scale</span>
                      <span className="font-mono text-[#dce2ec]">{vpState.timeScale}×</span>
                    </div>
                    <SegmentedControl
                      value={String(vpState.timeScale)}
                      onValueChange={(next) => {
                        if (next) viewportControls.setTimeScale(Number(next));
                      }}
                      aria-label="Simulation time scale"
                      className="grid w-full grid-cols-4 rounded-lg border border-white/[0.07] bg-black/40 p-0.5"
                    >
                      <SegmentedControlIndicator className="rounded-[6px] bg-white/[0.13]" />
                      {TIME_SCALES.map((item) => (
                        <SegmentedControlItem
                          key={item.value}
                          value={item.value}
                          className="relative z-10 cursor-pointer rounded-[6px] py-1.5 text-center font-mono text-[11px] text-[#7e8798] transition-colors hover:text-[#cfd6e3] data-checked:text-white md:py-1 md:text-[10.5px]"
                        >
                          {item.label}
                        </SegmentedControlItem>
                      ))}
                    </SegmentedControl>
                  </div>
                </div>
              </FlatCollapsibleSection>

              <FlatCollapsibleSection
                title="Output"
                defaultOpen
                modified={vpState.dprMode !== 'auto'}
                onReset={() => viewportControls.setDprMode('auto')}
              >
                <div className="space-y-2.5 pt-1">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#848e9f]">
                      <span>Pixel ratio (DPR)</span>
                      <span className="font-mono text-[#dce2ec]">{vpState.dprMode}</span>
                    </div>
                    <SegmentedControl
                      value={vpState.dprMode}
                      onValueChange={(next) => {
                        if (next) viewportControls.setDprMode(next as DprMode);
                      }}
                      aria-label="Device pixel ratio"
                      className="grid w-full grid-cols-4 rounded-lg border border-white/[0.07] bg-black/40 p-0.5"
                    >
                      <SegmentedControlIndicator className="rounded-[6px] bg-white/[0.13]" />
                      {DPR_MODES.map((item) => (
                        <SegmentedControlItem
                          key={item.value}
                          value={item.value}
                          className="relative z-10 cursor-pointer rounded-[6px] py-1.5 text-center font-mono text-[11px] text-[#7e8798] transition-colors hover:text-[#cfd6e3] data-checked:text-white md:py-1 md:text-[10.5px]"
                        >
                          {item.label}
                        </SegmentedControlItem>
                      ))}
                    </SegmentedControl>
                  </div>

                  <Button
                    onClick={onCapture}
                    disabled={capturing}
                    className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-white/[0.09] bg-white/[0.03] px-3 py-2.5 text-[12px] font-medium text-[#dce2ec] transition-colors hover:border-white/[0.16] hover:bg-white/[0.07] disabled:opacity-50 md:px-2.5 md:py-2 md:text-[11.5px]"
                  >
                    <span className="flex items-center gap-2">
                      <Camera className="h-3.5 w-3.5 text-[#8f98a8]" />
                      <span>{capturing ? 'Capturing...' : 'Capture PNG frame'}</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#6d7687]">PNG</span>
                  </Button>

                  {isCompact && (
                    <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                      <Button
                        onClick={() => {
                          onToggleOpen();
                          onHideHud();
                        }}
                        className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.03] px-2.5 py-2 text-[12px] font-medium text-[#b2bccd] transition-colors hover:bg-white/[0.08] hover:text-white"
                      >
                        <EyeOff className="h-3.5 w-3.5" />
                        <span>Hide HUD</span>
                      </Button>

                      <Button
                        onClick={onToggleFullscreen}
                        className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.09] bg-white/[0.03] px-2.5 py-2 text-[12px] font-medium text-[#b2bccd] transition-colors hover:bg-white/[0.08] hover:text-white"
                      >
                        {isFullscreen ? (
                          <>
                            <Minimize2 className="h-3.5 w-3.5" />
                            <span>Exit full</span>
                          </>
                        ) : (
                          <>
                            <Maximize2 className="h-3.5 w-3.5" />
                            <span>Fullscreen</span>
                          </>
                        )}
                      </Button>
                    </div>
                  )}
                </div>
              </FlatCollapsibleSection>
            </TabsPanel>

            {customTabs.map((tab) => (
              <TabsPanel key={tab.id} value={tab.id} className="py-3 outline-none">
                {tab.render()}
              </TabsPanel>
            ))}
          </ScrollAreaContent>
        </ScrollAreaViewport>
        <ScrollAreaScrollbar
          orientation="vertical"
          className="flex w-1.5 touch-none select-none p-[1px]"
        >
          <ScrollAreaThumb className="relative flex-1 rounded-full bg-white/[0.15] transition-colors hover:bg-white/[0.28]" />
        </ScrollAreaScrollbar>
      </ScrollArea>
    </Tabs>
  );
}
