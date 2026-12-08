import type { Range } from "../types";

const numberFormat = new Intl.NumberFormat("en", { maximumFractionDigits: 0 });
const compactFormat = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

export const formatNumber = (value: number): string => numberFormat.format(value);
export const formatCompact = (value: number): string => compactFormat.format(value);

export const clamp = (value: number, min = 0, max = 1): number =>
  Math.min(max, Math.max(min, value));

export const percent = (value: number): string => `${Math.round(value * 100)}%`;

export const RANGE_LABEL: Record<Range, string> = {
  short_term: "Last 4 weeks",
  medium_term: "Last 6 months",
  long_term: "All time",
};

export const RANGE_SHORT: Record<Range, string> = {
  short_term: "4 weeks",
  medium_term: "6 months",
  long_term: "All time",
};

export const RANGES: Range[] = ["short_term", "medium_term", "long_term"];

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function yearOf(value: string | null | undefined): number | null {
  if (!value) return null;
  const year = Number.parseInt(value.slice(0, 4), 10);
  return Number.isFinite(year) ? year : null;
}

export function formatHour(hour: number): string {
  const date = new Date(2024, 0, 1, hour, 0, 0);
  return new Intl.DateTimeFormat("en", { hour: "numeric" }).format(date);
}

export function formatFollowerCount(value: number): string {
  return value > 0 ? formatCompact(value) : "n/a";
}

export function formatListeningTime(milliseconds: number): string {
  const hours = milliseconds / 3_600_000;
  if (hours >= 100) return `${Math.round(hours)} h`;
  if (hours >= 10) return `${hours.toFixed(0)} h`;
  return `${hours.toFixed(1)} h`;
}

/** Deterministic string hash used for art gradients and accents. */
export function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
