import { useMediaQuery } from '@app/use-media-query';
import { Button } from '@ui-sdk/react/button';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@ui-sdk/react/popover';
import { Camera, Check, ChevronDown } from 'lucide-react';
import { cameraMenu } from '../config/shots';

interface CameraSwitcherProps {
  active: number | null;
  onSelect: (number: number) => void;
}

const primary = cameraMenu.filter((view) => !view.detail);
const details = cameraMenu.filter((view) => view.detail);
const segment =
  'flex h-8 cursor-pointer items-center justify-center gap-2 rounded-full px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-white hover:bg-white/10 hover:text-white aria-pressed:bg-[#e4edf7] aria-pressed:text-[#151b23]';
const keycap =
  'inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[5px] border border-current/25 font-mono text-[10px] font-medium opacity-80';

export function CameraSwitcher({ active, onSelect }: CameraSwitcherProps) {
  const compact = useMediaQuery('(max-width: 1023px)');
  const current = cameraMenu.find((view) => view.number === active);
  const triggerTitle = compact
    ? (current?.title ?? 'Views')
    : current?.detail
      ? current.title
      : 'Details';

  return (
    <fieldset
      aria-label="Camera views"
      className="flex items-center gap-0.5 rounded-full text-[#d6dce8] md:border md:border-white/[0.12] md:bg-[#0b0e14]/76 md:p-1 md:shadow-[0_8px_28px_rgba(0,0,0,0.28)] md:backdrop-blur-sm"
    >
      {!compact && (
        <>
          {primary.map(({ title, shortcut, number }) => (
            <Button
              key={number}
              className={segment}
              aria-keyshortcuts={shortcut}
              aria-pressed={active === number}
              onClick={() => onSelect(number)}
            >
              {title}
              <kbd aria-hidden className={keycap}>
                {shortcut}
              </kbd>
            </Button>
          ))}
          <span className="mx-1 h-4 w-px bg-white/20" />
        </>
      )}
      <Popover key={active}>
        <PopoverTrigger
          aria-label={`Switch camera view, currently ${current?.title ?? 'Custom'}`}
          className={`${segment} group w-9 data-open:bg-white/10 max-md:h-9 min-[480px]:w-[9.5rem] ${current?.detail ? 'bg-white/15 text-white' : ''}`}
        >
          <Camera aria-hidden className="size-4 shrink-0" />
          <span className="hidden flex-1 truncate min-[480px]:block">{triggerTitle}</span>
          <ChevronDown
            aria-hidden
            className="hidden size-3.5 shrink-0 transition-transform group-data-open:rotate-180 min-[480px]:block"
          />
        </PopoverTrigger>
        <PopoverContent
          align="end"
          side="bottom"
          sideOffset={13}
          collisionPadding={12}
          aria-label="Choose camera view"
          className="z-40 grid max-h-[calc(100dvh-6rem)] w-[calc(100vw-24px)] grid-cols-2 gap-1 overflow-y-auto rounded-2xl border border-white/[0.14] bg-[#0b0e14]/90 p-1.5 text-[#dce3ef] shadow-[0_16px_44px_rgba(0,0,0,0.42)] backdrop-blur-xl min-[480px]:w-[336px]"
        >
          {(compact ? cameraMenu : details).map(({ title, number, shortcut }) => (
            <PopoverClose
              key={number}
              className="flex h-11 cursor-pointer items-center gap-2 rounded-[10px] px-2 text-left text-xs font-medium transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-1 focus-visible:outline-white aria-pressed:bg-white/15 aria-pressed:text-white max-[360px]:gap-1 max-[360px]:px-1.5 md:h-9"
              aria-keyshortcuts={shortcut}
              aria-pressed={active === number}
              onClick={() => onSelect(number)}
            >
              <kbd aria-hidden className={keycap}>
                {shortcut}
              </kbd>
              {title}
              {active === number && <Check aria-hidden className="ml-auto size-3 shrink-0" />}
            </PopoverClose>
          ))}
        </PopoverContent>
      </Popover>
    </fieldset>
  );
}
