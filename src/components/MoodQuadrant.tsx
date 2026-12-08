import type { MoodPoint } from "../lib/analyze";

interface MoodQuadrantProps {
  points: MoodPoint[];
  accent: string;
}

const QUADRANTS = [
  { label: "Euphoric", x: 74, y: 18 },
  { label: "Intense", x: 74, y: 82 },
  { label: "Chill", x: 26, y: 18 },
  { label: "Melancholy", x: 26, y: 82 },
];

export function MoodQuadrant({ points, accent }: MoodQuadrantProps) {
  return (
    <div className="relative">
      <svg
        viewBox="0 0 100 100"
        className="aspect-square w-full"
        role="img"
        aria-label={`Mood map of ${points.length} tracks by valence and energy`}
      >
        <rect x="0" y="0" width="100" height="100" fill="none" />
        <line x1="50" y1="4" x2="50" y2="96" stroke="#26262e" strokeWidth="0.4" />
        <line x1="4" y1="50" x2="96" y2="50" stroke="#26262e" strokeWidth="0.4" />

        {QUADRANTS.map((quadrant) => (
          <text
            key={quadrant.label}
            x={quadrant.x}
            y={quadrant.y}
            textAnchor="middle"
            fill="#5f5e6a"
            fontSize="3.1"
            fontFamily="IBM Plex Mono"
          >
            {quadrant.label}
          </text>
        ))}

        {points.map((point) => (
          <circle
            key={point.id}
            cx={point.x}
            cy={100 - point.y}
            r={point.size / 10}
            fill={accent}
            fillOpacity={0.55}
            stroke={accent}
            strokeOpacity={0.9}
            strokeWidth="0.25"
          >
            <title>{`${point.name} by ${point.artist}`}</title>
          </circle>
        ))}

        <text x="2" y="99" fill="#5f5e6a" fontSize="2.6" fontFamily="IBM Plex Mono">
          calm
        </text>
        <text x="91" y="99" fill="#5f5e6a" fontSize="2.6" fontFamily="IBM Plex Mono">
          upbeat
        </text>
      </svg>
      <div className="mt-3 flex justify-between font-mono text-[10px] uppercase tracking-[0.12em] text-dim">
        <span>low energy</span>
        <span>high energy</span>
      </div>
    </div>
  );
}
