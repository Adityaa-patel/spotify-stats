export interface CardArtist {
  name: string;
  plays?: number;
}

export interface CardData {
  user: string;
  rangeLabel: string;
  mode: "demo" | "live";
  paletteFrom: string;
  paletteTo: string;
  accent: string;
  artists: CardArtist[];
  track: string;
  trackArtist: string;
  genre: string;
  age: number;
  obscurity: number;
  obscurityLabel: string;
  energy: number;
  danceability: number;
  valence: number;
  tempo: number;
}

export type CardStyle = "sleeve" | "receipt";

const INK = "#08080b";
const PAPER = "#f3eee2";
const MUTED = "rgba(243, 238, 226, 0.55)";

function wrap(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 3
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines;
}

function dashedLine(ctx: CanvasRenderingContext2D, x: number, y: number, width: number): void {
  ctx.save();
  ctx.setLineDash([4, 6]);
  ctx.strokeStyle = "rgba(18, 16, 12, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + width, y);
  ctx.stroke();
  ctx.restore();
}

function drawSleeve(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, data: CardData): void {
  const width = 1080;
  const height = 1080;
  canvas.width = width;
  canvas.height = height;

  ctx.fillStyle = INK;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(820, 240, 40, 820, 240, 620);
  glow.addColorStop(0, data.paletteFrom);
  glow.addColorStop(1, "rgba(8,8,11,0)");
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = 1;

  // Vinyl.
  const cx = 760;
  const cy = 540;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 340, 0, Math.PI * 2);
  ctx.fillStyle = "#0d0d12";
  ctx.fill();
  for (let radius = 330; radius > 120; radius -= 13) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(243, 238, 226, 0.045)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 118, 0, Math.PI * 2);
  ctx.fillStyle = data.paletteFrom;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 10, 0, Math.PI * 2);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.restore();

  const left = 88;
  ctx.fillStyle = MUTED;
  ctx.font = '500 17px "IBM Plex Mono", monospace';
  ctx.fillText("SPOTIFY-STATS / LISTENING REPORT", left, 96);

  ctx.fillStyle = PAPER;
  ctx.font = '400 78px "Instrument Serif", Georgia, serif';
  const nameLines = wrap(ctx, data.user, 320, 2);
  nameLines.forEach((line, index) => ctx.fillText(line, left, 220 + index * 82));

  ctx.fillStyle = data.accent;
  ctx.font = '500 19px "IBM Plex Mono", monospace';
  ctx.fillText(data.rangeLabel.toUpperCase(), left, 220 + nameLines.length * 82 + 12);

  ctx.fillStyle = MUTED;
  ctx.font = '500 13px "IBM Plex Mono", monospace';
  ctx.fillText("TOP ARTISTS", left, 470);

  ctx.fillStyle = PAPER;
  ctx.font = '400 27px "Inter", system-ui, sans-serif';
  data.artists.slice(0, 5).forEach((artist, index) => {
    const y = 512 + index * 44;
    ctx.fillStyle = data.accent;
    ctx.font = '500 14px "IBM Plex Mono", monospace';
    ctx.fillText(String(index + 1).padStart(2, "0"), left, y);
    ctx.fillStyle = PAPER;
    ctx.font = '400 27px "Inter", system-ui, sans-serif';
    ctx.fillText(wrap(ctx, artist.name, 260, 1)[0] ?? artist.name, left + 44, y);
  });

  ctx.fillStyle = MUTED;
  ctx.font = '500 13px "IBM Plex Mono", monospace';
  ctx.fillText("ON REPEAT", left, 790);

  ctx.fillStyle = PAPER;
  ctx.font = '400 36px "Instrument Serif", Georgia, serif';
  const trackLines = wrap(ctx, data.track, 320, 2);
  trackLines.forEach((line, index) => ctx.fillText(line, left, 832 + index * 40));

  ctx.fillStyle = MUTED;
  ctx.font = '400 18px "Inter", system-ui, sans-serif';
  ctx.fillText(`by ${data.trackArtist}`, left, 832 + trackLines.length * 40 + 22);

  // Bottom stats.
  const stats = [
    ["AGE", String(data.age)],
    ["OBSCURITY", String(Math.round(data.obscurity))],
    ["GENRE", data.genre],
  ] as const;
  stats.forEach(([label, value], index) => {
    const x = left + index * 190;
    ctx.fillStyle = MUTED;
    ctx.font = '500 12px "IBM Plex Mono", monospace';
    ctx.fillText(label, x, 984);
    ctx.fillStyle = PAPER;
    ctx.font = '500 30px "Inter", system-ui, sans-serif';
    ctx.fillText(wrap(ctx, value, 160, 1)[0] ?? value, x, 1020);
  });

  ctx.fillStyle = "rgba(243, 238, 226, 0.3)";
  ctx.font = '500 12px "IBM Plex Mono", monospace';
  ctx.fillText("made with spotify-stats", width - 240, height - 44);
}

function drawReceipt(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, data: CardData): void {
  const width = 720;
  const height = 1280;
  canvas.width = width;
  canvas.height = height;

  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, width, height);

  const left = 64;
  const right = width - 64;
  let y = 92;

  ctx.fillStyle = "#12100c";
  ctx.textAlign = "center";
  ctx.font = '500 22px "IBM Plex Mono", monospace';
  ctx.fillText("SPOTIFY-STATS", width / 2, y);
  y += 30;
  ctx.font = '400 13px "IBM Plex Mono", monospace';
  ctx.fillText("LISTENING RECEIPT / " + data.rangeLabel.toUpperCase(), width / 2, y);
  y += 34;
  dashedLine(ctx, left, y, right - left);
  y += 36;

  ctx.textAlign = "left";
  ctx.font = '500 26px "Inter", system-ui, sans-serif';
  ctx.fillText(data.user, left, y);
  y += 24;
  ctx.fillStyle = "rgba(18,16,12,0.55)";
  ctx.font = '400 12px "IBM Plex Mono", monospace';
  ctx.fillText(
    new Intl.DateTimeFormat("en", { year: "numeric", month: "2-digit", day: "2-digit" })
      .format(new Date())
      .replace(/\//g, "."),
    left,
    y
  );
  y += 38;
  dashedLine(ctx, left, y, right - left);
  y += 40;

  ctx.fillStyle = "#12100c";
  ctx.font = '500 12px "IBM Plex Mono", monospace';
  ctx.fillText("TOP ARTISTS", left, y);
  y += 32;

  data.artists.slice(0, 6).forEach((artist, index) => {
    ctx.font = '400 20px "Inter", system-ui, sans-serif';
    const name = wrap(ctx, artist.name, 400, 1)[0] ?? artist.name;
    ctx.fillText(name, left, y);
    if (typeof artist.plays === "number") {
      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(18,16,12,0.5)";
      ctx.font = '400 12px "IBM Plex Mono", monospace';
      ctx.fillText(`${artist.plays}`, right, y);
      ctx.textAlign = "left";
      ctx.fillStyle = "#12100c";
    }
    y += 30;
    if (index === 2) {
      dashedLine(ctx, left, y, right - left);
      y += 28;
    }
  });

  y += 12;
  dashedLine(ctx, left, y, right - left);
  y += 40;

  const rows: Array<[string, string]> = [
    ["TOP GENRE", data.genre],
    ["LISTENING AGE", `${data.age}`],
    ["OBSCURITY", `${Math.round(data.obscurity)} / 100`],
    ["TAG", data.obscurityLabel],
    ["ENERGY", `${Math.round(data.energy * 100)}%`],
    ["DANCE", `${Math.round(data.danceability * 100)}%`],
    ["MOOD", `${Math.round(data.valence * 100)}%`],
    ["TEMPO", `${Math.round(data.tempo)} BPM`],
  ];

  ctx.font = '400 12px "IBM Plex Mono", monospace';
  rows.forEach(([label, value]) => {
    ctx.fillStyle = "rgba(18,16,12,0.55)";
    ctx.fillText(label, left, y);
    ctx.fillStyle = "#12100c";
    ctx.textAlign = "right";
    ctx.fillText(value, right, y);
    ctx.textAlign = "left";
    y += 28;
  });

  y += 6;
  dashedLine(ctx, left, y, right - left);
  y += 34;

  ctx.fillStyle = "#12100c";
  ctx.font = '400 14px "Inter", system-ui, sans-serif';
  const trackLines = wrap(ctx, `“${data.track}” by ${data.trackArtist}`, right - left, 2);
  trackLines.forEach((line) => {
    ctx.fillText(line, left, y);
    y += 22;
  });

  y = height - 190;
  dashedLine(ctx, left, y, right - left);
  y += 40;
  ctx.textAlign = "center";
  ctx.font = '500 14px "IBM Plex Mono", monospace';
  ctx.fillText("THANK YOU FOR LISTENING", width / 2, y);
  y += 22;
  ctx.fillStyle = "rgba(18,16,12,0.45)";
  ctx.font = '400 11px "IBM Plex Mono", monospace';
  ctx.fillText("spotify-stats / " + (data.mode === "demo" ? "SAMPLE DATA" : "LIVE DATA"), width / 2, y);

  // Barcode.
  ctx.fillStyle = "#12100c";
  const barTop = height - 96;
  let seed = 7;
  for (let x = left + 30; x < right - 30; x += 5) {
    seed = (seed * 73 + 41) % 100;
    if (seed > 42) {
      const barWidth = seed > 78 ? 3 : 1.5;
      ctx.fillRect(x, barTop, barWidth, 42);
    }
  }
  ctx.textAlign = "left";
}

export function drawCard(canvas: HTMLCanvasElement, data: CardData, style: CardStyle): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (style === "receipt") drawReceipt(ctx, canvas, data);
  else drawSleeve(ctx, canvas, data);
}

export function downloadCard(canvas: HTMLCanvasElement, style: CardStyle): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `spotify-stats-${style}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "image/png");
}
