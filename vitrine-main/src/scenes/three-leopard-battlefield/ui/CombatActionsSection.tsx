import { Button } from '@ui-sdk/react/button';

export function CombatActionsSection({
  onFireMainGun,
  onTriggerAp,
  onTriggerBurst,
  onTriggerArtillery,
  onToggleBulletTime,
}: {
  onFireMainGun: () => void;
  onTriggerAp: () => void;
  onTriggerBurst: () => void;
  onTriggerArtillery: () => void;
  onToggleBulletTime: () => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-1.5 pt-1">
      <Button
        onClick={onFireMainGun}
        className="flex cursor-pointer items-center justify-between rounded-lg border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-200 transition-colors hover:border-amber-400/45 hover:bg-amber-500/20"
      >
        <span className="truncate">Fire 120mm L/55</span>
        <span className="font-mono text-[9.5px] text-amber-300/70">E</span>
      </Button>
      <Button
        onClick={onTriggerArtillery}
        className="flex cursor-pointer items-center justify-between rounded-lg border border-red-400/25 bg-red-500/10 px-2.5 py-1.5 text-[11px] font-medium text-red-200 transition-colors hover:border-red-400/45 hover:bg-red-500/20"
      >
        <span className="truncate">Artillery Blast</span>
        <span className="font-mono text-[9.5px] text-red-300/70">B</span>
      </Button>
      <Button
        onClick={onTriggerAp}
        className="flex cursor-pointer items-center justify-between rounded-lg border border-orange-400/25 bg-orange-500/10 px-2.5 py-1.5 text-[11px] font-medium text-orange-200 transition-colors hover:border-orange-400/45 hover:bg-orange-500/20"
      >
        <span className="truncate">Heavy AP Bounce</span>
        <span className="font-mono text-[9.5px] text-orange-300/70">Q</span>
      </Button>
      <Button
        onClick={onTriggerBurst}
        className="flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-[#cfd6e3] transition-colors hover:border-white/[0.18] hover:bg-white/[0.07] hover:text-white"
      >
        <span className="truncate">Tracer Salvo</span>
        <span className="font-mono text-[9.5px] text-[#6d7687]">×5</span>
      </Button>
      <Button
        onClick={onToggleBulletTime}
        className="col-span-2 flex cursor-pointer items-center justify-between rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-[#cfd6e3] transition-colors hover:border-white/[0.18] hover:bg-white/[0.07] hover:text-white"
      >
        <span className="truncate">Bullet-Time Freeze</span>
        <span className="font-mono text-[9.5px] text-[#6d7687]">SPACE</span>
      </Button>
    </div>
  );
}
