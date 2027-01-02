/** Brand icons that are not available in react-icons (or were drawn custom on the original site). */

type IconProps = { className?: string };

export function TwitterIcon({ className }: IconProps) {
  // The "X" logo used on the original site
  return (
    <svg viewBox="0 0 128 128" fill="currentColor" className={className} aria-hidden="true">
      <path d="M75.916 54.2 122.542 0h-11.05L71.008 47.06 38.672 0H1.376l48.898 71.164L1.376 128h11.05L55.18 78.303 89.328 128h37.296L75.913 54.2ZM60.782 71.79l-4.955-7.086-39.42-56.386h16.972L65.19 53.824l4.954 7.086 41.353 59.15h-16.97L60.782 71.793Z" />
    </svg>
  );
}

export function LinkedInIcon({ className }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
      <rect width="4" height="12" x="2" y="9" />
      <circle cx="4" cy="4" r="2" />
    </svg>
  );
}

/** Consica Labs mark (three-part "C" glyph), traced from badhikari.com.np */
export function ConsicaMark({ className }: IconProps) {
  return (
    <svg viewBox="0 0 150 150" fill="currentColor" aria-hidden="true" className={className}>
      <path d="m83.4 148.9c-5.8 0.4-9.3 0.1-9.4 0.1-39.8-1.1-71.2-33-71.2-73.5 0-39.7 33-74.6 74.2-74.3 2 0 3.9 0.1 5.9 0.3l0.5 0.1v31.8c-2.1-0.3-4.3-0.5-6.8-0.5-21.6 0-42.4 16.9-42.4 42.6 0 21.2 16.7 42.2 42.2 42.2h71v31.3h-64v-0.1z" />
      <path d="m90 1.6v59.9c0 19.6 15.2 43.1 43.7 43.1h13.6v-29.4h-13.2c-8.2 0-14-6-14-13.3v-60.3h-30.1z" />
      <path d="m83.4 54.5c-1.8-0.6-3.7-1.1-6.8-1.1-10.7 0-21.3 8.6-21.3 21.8 0 9.2 7.1 21 21.3 21 8.1 0 12.6-3.5 15.9-6.6-4.8-6.7-9.1-15.5-9.1-27.2v-7.9z" />
    </svg>
  );
}

/** Hand-drawn "Hi!" scribble (same style as the original site's annotation) */
export function HireScribble({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 60 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* H */}
      <path d="M3.5 3 2.5 21M12.5 2.5 11 20.5M3 12.5 11.8 11" />
      {/* i */}
      <path d="M19 3 17.8 20.5" />
      <path d="M18.5 3.5 18.3 5.5" />
      {/* ! */}
      <path d="M26 3.5 25.5 14" />
      <path d="M25.2 18.5 25 20.5" />
    </svg>
  );
}

/** Original hand-drawn arrow that points at the hire-me scribble */
export function HireArrow({ className }: IconProps) {
  return (
    <svg
      viewBox="0 0 50 54"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M48 51C27 45 9 30 7 4M1.5 13 7 3.5 13 11.5" />
    </svg>
  );
}
