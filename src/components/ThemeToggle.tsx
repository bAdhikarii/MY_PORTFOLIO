import { useId, useRef } from "react";

interface Props {
  dark: boolean;
  onToggle: (button: HTMLButtonElement | null) => void;
}

/**
 * Celestial Eclipse theme toggle:
 *  - Shows a crisp radiant Sun (with rotating rays) when in dark mode ("switch to light")
 *    OR wait: let's match standard mental model clearly!
 *    In dark mode we show the Crescent Moon + twinkling stars (representing current night sky),
 *    and on hover it peeks open slightly toward dawn; clicking morphs it seamlessly into
 *    a Radiant Sun with 8 fanned-out rays and warm solar amber glow.
 *  - In light mode we show the Radiant Sun, and on hover an eclipse shadow slightly leans in;
 *    clicking sweeps the mask cleanly across to carve the Crescent Moon + twinkling stars.
 *  - Paired with the full-viewport circular View Transition eclipse wave triggered from
 *    this button's exact center coordinates.
 */
const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

export default function ThemeToggle({ dark, onToggle }: Props) {
  const maskId = useId();
  const btnRef = useRef<HTMLButtonElement>(null);

  return (
    <button
      ref={btnRef}
      type="button"
      onClick={() => onToggle(btnRef.current)}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      aria-pressed={dark}
      data-cursor={dark ? "lights on" : "lights off"}
      data-theme-toggle=""
      data-mode={dark ? "dark" : "light"}
      className="theme-toggle group relative grid size-8 place-items-center rounded-md transition-transform duration-200 active:scale-[0.86]"
    >
      {/* Ambient hover halo (warm solar amber in light, cool moonlight indigo in dark) */}
      <span aria-hidden="true" className="theme-toggle-halo" />

      <svg
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="theme-orb relative size-[18px] overflow-visible"
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width="24" height="24" fill="white" />
            {/* Sliding eclipse disc positioned at center, shifted by CSS transform for crisp cross-browser morph */}
            <circle className="theme-mask-cut" cx="12" cy="12" r="6.6" fill="black" />
          </mask>
        </defs>

        {/* Sun rays (fan out in light mode, rotate & retract cleanly in dark mode) */}
        <g className="theme-rays" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round">
          {RAYS.map((deg) => (
            <line
              key={deg}
              x1="12"
              y1="1.8"
              x2="12"
              y2="3.9"
              className="theme-ray"
              style={{
                transformOrigin: "12px 12px",
                transform: `rotate(${deg}deg)`,
              }}
            />
          ))}
        </g>

        {/* Celestial core (full sun disc -> carved crescent moon via mask) */}
        <circle
          className="theme-core"
          cx="12"
          cy="12"
          r="6.8"
          fill="currentColor"
          mask={`url(#${maskId})`}
        />

        {/* Twinkling 4-point star sparkles nestled inside the crescent moon's curve */}
        <path
          className="theme-star theme-star-1"
          d="M17.6 5.2 L18.1 6.6 L19.5 7.1 L18.1 7.6 L17.6 9 L17.1 7.6 L15.7 7.1 L17.1 6.6 Z"
          fill="currentColor"
        />
        <path
          className="theme-star theme-star-2"
          d="M19.8 10.6 L20.1 11.4 L20.9 11.7 L20.1 12 L19.8 12.8 L19.5 12 L18.7 11.7 L19.5 11.4 Z"
          fill="currentColor"
        />
      </svg>
    </button>
  );
}
