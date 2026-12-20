import type { PlacedSubtitle } from "./preview-tracks";

function timestamp(seconds: number): string {
  const ms = Math.round(seconds * 1000);
  const fields = [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60];
  return fields.map((n) => String(n).padStart(2, "0")).join(":") + "," + String(ms % 1000).padStart(3, "0");
}

export function subrip(cues: readonly PlacedSubtitle[]): string {
  return cues
    .map(({ start, end, text }, i) =>
      [
        String(i + 1),
        timestamp(start) + " --> " + timestamp(end),
        text.trim().replace(/\r?\n(?:\s*\r?\n)+/g, "\n"),
        "",
      ].join("\r\n"),
    )
    .join("\r\n");
}

export function downloadSubtitles(cues: readonly PlacedSubtitle[], name: string) {
  const url = URL.createObjectURL(new Blob([subrip(cues)], { type: "application/x-subrip;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name + ".srt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
