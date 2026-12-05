import { hashString } from "./format";

interface Palette {
  from: string;
  to: string;
  accent: string;
  soft: string;
}

export function paletteFor(seed: string): Palette {
  const hash = hashString(seed);
  const hue = hash % 360;
  const drift = 28 + (hash % 50);
  return {
    from: `hsl(${hue} 72% 58%)`,
    to: `hsl(${(hue + drift) % 360} 64% 26%)`,
    accent: `hsl(${hue} 82% 74%)`,
    soft: `hsl(${hue} 60% 90%)`,
  };
}

/**
 * Demo album art is generated, not fetched. Deterministic for a given seed so
 * the same track always looks the same, and no external image can break.
 */
export function artFor(seed: string): string {
  const palette = paletteFor(seed);
  const hash = hashString(seed);
  const cx = 80 + (hash % 140);
  const cy = 90 + ((hash >> 7) % 130);
  const radius = 52 + ((hash >> 3) % 46);
  const bandY = 40 + ((hash >> 5) % 200);
  const dotX = 30 + ((hash >> 9) % 230);
  const dotY = 30 + ((hash >> 11) % 230);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="${palette.from}"/>
        <stop offset="1" stop-color="${palette.to}"/>
      </linearGradient>
    </defs>
    <rect width="300" height="300" fill="url(#g)"/>
    <circle cx="${cx}" cy="${cy}" r="${radius}" fill="rgba(8,8,11,0.28)"/>
    <circle cx="${cx}" cy="${cy}" r="${Math.max(6, radius - 34)}" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1.5"/>
    <rect x="0" y="${bandY}" width="300" height="16" fill="rgba(255,255,255,0.10)"/>
    <circle cx="${dotX}" cy="${dotY}" r="4" fill="rgba(255,255,255,0.6)"/>
    <path d="M0 250 L300 190 L300 300 L0 300 Z" fill="rgba(8,8,11,0.25)"/>
  </svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function accentFor(seed: string): string {
  return paletteFor(seed).accent;
}
