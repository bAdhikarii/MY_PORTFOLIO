import { useId } from 'react';

export interface AttitudeIndicatorProps {
  rollDeg: number;
  pitchDeg: number;
  size?: number;
  showTicks?: boolean;
}

export function AttitudeIndicator({
  rollDeg,
  pitchDeg,
  size = 26,
  showTicks = false,
}: AttitudeIndicatorProps) {
  const clipId = useId();
  const clampedRoll = Math.max(-45, Math.min(45, rollDeg));
  const pitchShift = Math.max(-6, Math.min(6, pitchDeg * 0.45));

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 26 26"
      aria-hidden="true"
      className="shrink-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]"
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="13" cy="13" r="11.2" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <g
          transform={`rotate(${-clampedRoll.toFixed(1)} 13 13) translate(0 ${pitchShift.toFixed(1)})`}
        >
          <rect x="-8" y="-12" width="42" height="25" fill="#144f96" />
          <rect x="-8" y="13" width="42" height="25" fill="#593a1d" />
          <line x1="-6" y1="13" x2="32" y2="13" stroke="#e2eeff" strokeWidth="1.2" />
          {showTicks && (
            <>
              <line x1="9.5" y1="8.5" x2="16.5" y2="8.5" stroke="#cfe4ff" strokeWidth="0.85" />
              <line x1="10.5" y1="17.5" x2="15.5" y2="17.5" stroke="#e6d3bd" strokeWidth="0.85" />
            </>
          )}
        </g>
      </g>
      <path
        d="M5.5 13h4.2M16.3 13h4.2M10.2 14.5L13 12.2l2.8 2.3"
        fill="none"
        stroke="#ffd426"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx="13"
        cy="13"
        r="11.2"
        fill="none"
        stroke="rgba(226,238,255,0.28)"
        strokeWidth="1"
      />
    </svg>
  );
}
