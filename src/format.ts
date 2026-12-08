const numberFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });

export const formatNumber = (value: number): string => numberFormat.format(value);

export function formatHours(milliseconds: number): string {
  const hours = milliseconds / 3_600_000;
  if (hours >= 1000) return `${Math.round(hours / 100) / 10}k h`;
  if (hours >= 100) return `${Math.round(hours)} h`;
  if (hours >= 10) return `${hours.toFixed(0)} h`;
  return `${hours.toFixed(1)} h`;
}

/** Discord embed colours, picked deterministically from the top artist. */
const COLOURS = [0xb7f0a1, 0x7aa2f7, 0xf4d35e, 0xf78c6b, 0xc099ff, 0x5fd3c4, 0xff9ecb];

export function colourFor(seed: string): number {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) | 0;
  }
  return COLOURS[Math.abs(hash) % COLOURS.length];
}

export function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export function discordRelative(timestamp: number): string {
  return `<t:${Math.floor(timestamp / 1000)}:R>`;
}

export function discordShortDate(timestamp: number): string {
  return `<t:${Math.floor(timestamp / 1000)}:d>`;
}

export function formatHour(hour: number): string {
  return new Intl.DateTimeFormat("en", { hour: "numeric" }).format(new Date(2024, 0, 1, hour));
}
