import { Button } from '@ui-sdk/react/button';
import { PORTAL_SHOTS } from '../config/shots';

export function PortalNavigationSection({ onShot }: { onShot: (shotId: number) => void }) {
  return (
    <div className="space-y-2.5 pt-1">
      <div className="grid grid-cols-2 gap-1.5">
        {PORTAL_SHOTS.map((shot) => (
          <Button
            key={shot.id}
            onClick={() => onShot(shot.id)}
            className="flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-[#cfd6e3] transition-colors hover:border-white/[0.18] hover:bg-white/[0.07] hover:text-white"
          >
            <span className="truncate">{shot.label}</span>
            <span className="font-mono text-[9.5px] text-[#6d7687]">{shot.id}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}
