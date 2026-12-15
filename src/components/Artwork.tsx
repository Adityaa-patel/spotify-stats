import { useEffect, useState } from "react";
import { artFor } from "../lib/palette";
import { initials } from "../lib/format";

interface ArtworkProps {
  src: string | null;
  alt: string;
  size: number;
  rounded?: "full" | "md";
  className?: string;
}

function isSafeImageUrl(src: string | null): boolean {
  if (!src) return false;
  if (src.startsWith("data:image/")) return true;
  try {
    return new URL(src).protocol === "https:";
  } catch {
    return false;
  }
}

export function Artwork({ src, alt, size, rounded = "md", className = "" }: ArtworkProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const resolved = !isSafeImageUrl(src) || failed ? artFor(alt) : (src as string);

  return (
    <img
      src={resolved}
      alt={alt}
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`shrink-0 object-cover ${rounded === "full" ? "rounded-full" : "rounded-lg"} ${className}`}
      style={{ width: size, height: size }}
      aria-hidden={alt === "" ? "true" : undefined}
      data-initials={initials(alt)}
    />
  );
}
