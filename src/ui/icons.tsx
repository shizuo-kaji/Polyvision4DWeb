const PATHS = {
  chevron: 'M9 6l6 6-6 6',
  play: 'M8 5.5v13l11-6.5z',
  pause: 'M8 5h3v14H8zM13 5h3v14h-3z',
  reset: 'M4 12a8 8 0 1 0 2.34-5.66M4 4v4h4',
  dice: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8.5 8.5h.01M15.5 15.5h.01M12 12h.01M15.5 8.5h.01M8.5 15.5h.01',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  link: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
  vr: 'M3 8h18v9h-5l-2-3h-4l-2 3H3zM7.5 12.5h.01M16.5 12.5h.01',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01',
  library: 'M4 5h4v14H4zM10 5h4v14h-4zM16.5 5.5l3.5 1-3 13-3.5-1z',
  sliders: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  focus: 'M3 4h12v16H3zM17 4h4v4.5h-4zM17 10h4v4h-4zM17 15.5h4V20h-4z',
  diamond: 'M12 3.5l3 3-3 3-3-3zM5.5 9l3 3-3 3-3-3zM18.5 9l3 3-3 3-3-3zM12 14.5l3 3-3 3-3-3z',
  upload: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4',
  x: 'M6 6l12 12M18 6L6 18',
  mirror: 'M12 3v18M9 7L4 12l5 5zM15 7l5 5-5 5z',
  flask: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3M7.5 15h9',
  cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
  download: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
  timer: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 9v4l2.5 2M9.5 2.5h5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  hand: 'M8 12V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v7c0 4-2.5 7-6.5 7S5 17 4 14l-1-3a1.5 1.5 0 0 1 2.8-1L8 13',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4',
  slice: 'M3 12h18M7 5h10l-2 4H9zM9 15h6l2 4H7z',
  surface: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 3v9m8-4.5L12 12m-8-4.5L12 12',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, className = '', size = 18 }: { name: IconName; className?: string; size?: number }) {
  const filled = name === 'play' || name === 'pause';
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The Polyvision mark: four overlapping projections of a tesseract-like diamond. */
export function Logo({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="logo">
      <defs>
        <linearGradient id="pvg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff5c6c" />
          <stop offset="0.35" stopColor="#ffc74d" />
          <stop offset="0.65" stopColor="#6cf28c" />
          <stop offset="1" stopColor="#5c9eff" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#pvg)" strokeWidth="2" strokeLinejoin="round">
        <path d="M16 3l6 6-6 6-6-6z" />
        <path d="M7 12l6 6-6 6-6-6z" opacity=".85" />
        <path d="M25 12l6 6-6 6-6-6z" opacity=".85" />
        <path d="M16 18l6 6-6 6-6-6z" opacity=".7" />
      </g>
    </svg>
  );
}
