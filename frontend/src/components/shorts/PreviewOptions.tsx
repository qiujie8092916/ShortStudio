import { useState } from "react";
import { tr } from "@/i18n/studioText";

export function localHost(host: string) {
  return /^(localhost|\[::1\]|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(host);
}

export function usePreviewOptions() {
  const [choice, choose] = useState("auto");
  const [full, buffer] = useState(false);
  const [weak, lower] = useState(false);
  const connection = (navigator as Navigator & { connection?: { downlink?: number; saveData?: boolean } }).connection;
  const automatic = localHost(location.hostname) ? "original" :
    weak || connection?.saveData || (connection?.downlink ?? Infinity) < 5 ? "540" : "720";
  const quality = choice === "auto" ? automatic : choice;
  return { choice, choose, full, buffer, quality, lower };
}

export function PreviewOptions({ options: o, change }: { options: ReturnType<typeof usePreviewOptions>; change?: () => void }) {
  const label = o.quality === "original" ? tr("原画") : o.quality + "p";
  return <div className="flex flex-wrap items-center justify-center gap-3 text-xs">
    <select aria-label={tr("预览画质")} className="rounded border bg-card px-1 py-1" value={o.choice}
      onChange={e => { change?.(); o.choose(e.target.value); }}>
      <option value="auto">{tr("自动")} · {label}</option>
      <option value="original">{tr("原画")}</option>
      <option value="720">{tr("高清")} 720p</option>
      <option value="540">{tr("流畅")} 540p</option>
    </select>
    <label className="flex items-center gap-1">
      <input type="checkbox" checked={o.full} onChange={e => { change?.(); o.buffer(e.target.checked); }} />
      {tr("完整加载后播放")}
    </label>
  </div>;
}
