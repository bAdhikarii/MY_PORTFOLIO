import type { CockpitToastEvent } from '../types';

export interface CockpitToastProps {
  toast: CockpitToastEvent;
  raised: boolean;
}

export function CockpitToast({ toast, raised }: CockpitToastProps) {
  return (
    <output
      aria-live="polite"
      className={`pointer-events-none fixed left-1/2 z-30 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-white/[0.14] bg-[#070d16]/82 px-3.5 py-1.5 text-[11.5px] font-medium text-[#edf2fa] shadow-lg backdrop-blur-md transition-[bottom] duration-200 ${
        raised ? 'bottom-[10.75rem]' : 'bottom-16'
      }`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
      <span className="font-mono text-[10.5px] text-sky-300">{toast.tag}</span>
      <span>{toast.label}</span>
      {toast.detail && <span className="font-mono text-[10px] text-[#8d99ad]">{toast.detail}</span>}
    </output>
  );
}
