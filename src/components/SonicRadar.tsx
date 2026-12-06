import {
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import type { SonicProfile } from "../lib/analyze";

interface SonicRadarProps {
  profile: SonicProfile;
  accent: string;
}

export function SonicRadar({ profile, accent }: SonicRadarProps) {
  return (
    <div
      className="h-[260px] w-full sm:h-[300px]"
      role="img"
      aria-label={`Sonic radar: energy ${Math.round(profile.energy * 100)} percent, danceability ${Math.round(
        profile.danceability * 100
      )} percent, mood ${Math.round(profile.valence * 100)} percent, acousticness ${Math.round(
        profile.acousticness * 100
      )} percent, average tempo ${Math.round(profile.tempo)} BPM`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart data={profile.radar} outerRadius="72%">
          <PolarGrid stroke="#26262e" />
          <PolarAngleAxis
            dataKey="axis"
            tick={{ fill: "#8f8d99", fontSize: 11, fontFamily: "IBM Plex Mono" }}
          />
          <Radar
            dataKey="value"
            stroke={accent}
            strokeWidth={1.5}
            fill={accent}
            fillOpacity={0.18}
            isAnimationActive
          />
          <Tooltip
            contentStyle={{
              background: "#101014",
              border: "1px solid #26262e",
              borderRadius: 12,
              fontSize: 12,
            }}
            itemStyle={{ color: "#f3eee2" }}
            labelStyle={{ color: "#8f8d99" }}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}
