import { tr } from "@/i18n/studioText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { EditClip } from "@/types/edit-timeline";
export type Track = NonNullable<EditClip["cues"]>;
export function parseTrack(value: string): Track {
  const time = (s: string) => {
    const match = /^(\d{1,2}):([0-5]\d):([0-5]\d)[,.](\d{3})$/.exec(s);
    if (!match) throw Error(tr("字幕时间无效"));
    const [, h, m, t, ms] = match.map(Number);
    return ((h * 60 + m) * 60 + t) * 1000 + ms;
  };
  const blocks = value
    .trim()
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/);
  if (blocks.length > 300) throw Error(tr("每段最多 300 条字幕"));
  return blocks.map((block) => {
    const rows = block.split("\n");
    if (/^\d+$/.test(rows[0])) rows.shift();
    const [a, b] = rows.shift()!.split(/\s+-->\s+/);
    return { start_ms: time(a), end_ms: time(b), text: rows.join("\n").trim() };
  });
}
export function validTrack(items: Track, seconds: number) {
  return (
    items.length <= 300 &&
    items.every(
      (v, i) =>
        Number.isSafeInteger(v.start_ms) &&
        Number.isSafeInteger(v.end_ms) &&
        v.start_ms >= (items[i - 1]?.end_ms ?? 0) &&
        v.end_ms > v.start_ms &&
        v.end_ms <= Math.round(seconds * 1000) &&
        v.text.trim().length > 0 &&
        v.text.length <= 180,
    )
  );
}
export function CueEditor({
  items,
  change,
  seconds,
  fail,
}: {
  items: Track;
  change: (items: Track) => void;
  seconds: number;
  fail: (msg: string) => void;
}) {
  const last = items.at(-1)?.end_ms ?? 0,
    limit = Math.round(seconds * 1000);
  const update = (index: number, patch: Partial<Track[number]>) =>
    change(items.map((v, i) => (i === index ? { ...v, ...patch } : v)));
  async function read(file: File) {
    try {
      if (file.size > 1024 * 1024) throw Error(tr("字幕文件过大"));
      const next = parseTrack(await file.text());
      if (!validTrack(next, seconds)) throw Error(tr("字幕时间无效"));
      if (!items.length || confirm(tr("替换本段分时字幕？"))) {
        change(next);
        fail("");
      }
    } catch (e) {
      fail((e as Error).message);
    }
  }
  return (
    <div className="col-span-2 space-y-2">
      <p className="text-xs text-muted-foreground">{tr("未连接本地语音识别，可手动添加或导入字幕。")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span>
          {tr("分时字幕")} · {items.length}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={items.length >= 300 || last >= limit}
          onClick={() =>
            change([...items, { start_ms: last, end_ms: Math.min(last + 1500, limit), text: "" }])
          }
        >
          {tr("添加字幕")}
        </Button>
        <label className="cursor-pointer rounded-md border px-2 py-1.5">
          {tr("导入 SRT")}
          <input
            type="file"
            accept=".srt"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void read(f);
            }}
          />
        </label>
      </div>
      {!!items.length && (
        <p className="text-muted-foreground">
          {tr("时间从片段开头算起，单位为秒。分时字幕会替代整段字幕。")}
        </p>
      )}
      {items.map((c, i) => (
        <div key={i} className="space-y-1 rounded-lg border p-2">
          <div className="flex items-center gap-1">
            {(["start_ms", "end_ms"] as const).map((k) => (
              <Input
                key={k}
                type="number"
                min={0}
                max={seconds}
                step=".001"
                aria-label={tr(k === "start_ms" ? "起点" : "终点") + " " + (i + 1)}
                value={Number.isNaN(c[k]) ? "" : c[k] / 1000}
                onChange={(e) => update(i, { [k]: Math.round(e.target.valueAsNumber * 1000) })}
              />
            ))}
            <Button
              type="button"
              size="xs"
              variant="ghost"
              aria-label={tr("移除字幕") + " " + (i + 1)}
              onClick={() => change(items.filter((_, n) => n !== i))}
            >
              ×
            </Button>
          </div>
          <Textarea
            aria-label={tr("分时字幕") + " " + (i + 1)}
            value={c.text}
            required
            maxLength={180}
            onChange={(e) => update(i, { text: e.target.value })}
          />
        </div>
      ))}
    </div>
  );
}
