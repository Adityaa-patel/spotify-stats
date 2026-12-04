import type { CSSProperties } from "react";

/** Typed escape hatch for CSS custom properties in inline styles. */
export function vars(values: Record<string, string | number>): CSSProperties {
  return values as CSSProperties;
}
