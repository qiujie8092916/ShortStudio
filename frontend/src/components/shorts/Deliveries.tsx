import { CaptionTrack } from "./CaptionTrack";
import { useState } from "react";
import { History, Download, Play } from "lucide-react";
import { tr } from "@/i18n/studioText";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "./model";
import { media, useLoad, useMedia, type Studio } from "./studio";
import { takeLabel } from "./cutModel";
import type { EditClip } from "@/types/edit-timeline";
import { errMsg } from "@/utils/async";

type Delivery = {
  file: string;
  kind: "clip" | "cut";
  bytes: number;
  at: number;
  name?: string;
  unit?: string;
  number?: number;
  version: number;
  revision?: number;
  timeline?: string;
  current?: boolean;
  size?: string;
  seconds?: number;
  music?: boolean;
  original?: boolean;
  subtitles?: boolean;
  fps?: number;
  clips?: EditClip[];
  episode?: number;
};
import { PreviewOptions, usePreviewOptions } from "./PreviewOptions";

export function DeliveryHistory({ s, small = false }: { s: Studio; small?: boolean }) {
  const [open, set] = useState(false);
  return (
    <>
      <Button
        size={small ? "icon-sm" : "sm"}
        variant="ghost"
        aria-label={tr("导出记录")}
        title={tr("导出记录")}
        onClick={() => set(true)}
      >
        <History />
        {!small && tr("导出记录")}
      </Button>
      <Dialog open={open} onOpenChange={set}>
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>{tr("导出记录")}</DialogTitle>
          </DialogHeader>
          {open && (
            <DialogBody>
              <Records s={s} />
            </DialogBody>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
function Records({ s }: { s: Studio }) {
  const { data, error } = useLoad<Delivery[]>(api(s.project) + "/deliveries");
  const [selected, set] = useState("");
  const [failure, fail] = useState("");
  const [active, start] = useState("");
  const options = usePreviewOptions();
  const preview = useMedia(s.project, selected || undefined, 0, options.quality, options.full);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p>{tr("正在加载…")}</p>;
  if (!data.length) return <p>{tr("暂无导出记录")}</p>;
  const label = (unit?: string) => {
    const i = s.desk.shots.findIndex((x) => x.unit_id === unit);
    return i < 0 ? unit : tr("片段 ") + String(i + 1).padStart(2, "0");
  };
  async function download(row: Delivery, name: string) {
    fail("");
    start(row.file);
    try {
      const file = await media(s.project, row.file);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file);
      a.download = name + ".mp4";
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch (e) {
      fail(tr(errMsg(e)));
    } finally {
      start("");
    }
  }
  return (
    <div className="space-y-3 text-sm">
      <p>
        {tr("成片合计")} · {data.length} · {(data.reduce((sum, r) => sum + r.bytes, 0) / 1048576).toFixed(1)}{" "}
        MiB
      </p>
      {failure && <p role="alert">{failure}</p>}
      {data.map((row) => {
        const name =
          (row.kind === "cut"
            ? row.name === "Full cut"
              ? tr("完整版")
              : row.name
            : label(row.unit) + " · V" + row.number) +
          " · #" +
          row.version;
        return (
          <section key={row.file} className="space-y-1.5 rounded-lg border p-3">
            <strong className="break-words">{name}</strong>
            <p className="text-xs text-muted-foreground">
              {new Date(row.at * 1000).toLocaleString()} · {(row.bytes / 1048576).toFixed(1)} MiB ·{" "}
              {[
                row.size?.replace("x", "×"),
                row.fps && row.fps + " fps",
                row.seconds && row.seconds.toFixed(3) + " s",
                row.original && tr("原声"),
                row.music && tr("配乐"),
                row.subtitles && tr("字幕"),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {row.kind === "cut" && (
              <p className="text-xs">
                {row.revision
                  ? (row.current ? tr("当前剪辑修订") : tr("历史成片")) + " #" + row.revision
                  : tr("早期成片，未记录剪辑修订")}{" "}
                {row.clips
                  ?.map((c) => [label(c.unit_id), takeLabel(s.versions, row.episode!, c)].join(" "))
                  .join(" → ")}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => set(selected === row.file ? "" : row.file)}>
                <Play />
                {selected === row.file ? tr("收起") : tr("预览")}
              </Button>
              <Button size="sm" disabled={!!active} onClick={() => void download(row, name)}>
                <Download />
                {active === row.file ? tr("正在下载…") : tr("下载")}
              </Button>
              {!s.dirty && !s.unsafe && row.timeline && row.episode && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    location.assign(
                      "/app" + api(s.project) + "/episodes/" + row.episode + "?view=edit&tl=" + row.timeline,
                    )
                  }
                >
                  {tr("查看剪辑方案")}
                </Button>
              )}
            </div>
            {selected === row.file && <PreviewOptions options={options} />}
            {selected === row.file && preview.status && <p role="status">{preview.status}</p>}
            {selected === row.file &&
              (preview.error ? (
                <p role="alert">{preview.error}</p>
              ) : (
                <video aria-label={row.name || row.file} controls className="max-h-[40dvh] w-full bg-black" src={preview.url}>
                  <CaptionTrack kind="captions" src={preview.captions} />
                </video>
              ))}
          </section>
        );
      })}
    </div>
  );
}
