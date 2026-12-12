export function Gem({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none" }}>
      <defs>
        <linearGradient id="gemA" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d6fbff" />
          <stop offset="0.5" stopColor="#5ee6ff" />
          <stop offset="1" stopColor="#2b8fe0" />
        </linearGradient>
      </defs>
      <path d="M12 2 20.5 9 12 22 3.5 9Z" fill="url(#gemA)" stroke="#0d4a7a" strokeWidth="1" strokeLinejoin="round" />
      <path d="M3.5 9h17M8 9l4-7 4 7-4 13Z" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth=".9" strokeLinejoin="round" />
    </svg>
  );
}

export const fmt = (n: number) => Math.floor(n).toLocaleString("ru-RU").replace(/ /g, " ");

/** Gains under 10 keep one decimal so a small but real prize never reads as 0. */
export const fmtGain = (n: number) => (n < 10 ? (Math.round(n * 10) / 10).toLocaleString("ru-RU") : fmt(n));
