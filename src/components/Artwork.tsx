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

export function Artwork({ src, alt, size, rounded = "md", className = "" }: ArtworkProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const resolved = !src || failed ? artFor(alt) : src;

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
