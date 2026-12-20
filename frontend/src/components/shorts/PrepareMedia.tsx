import { CaptionTrack } from "./CaptionTrack";
import { NativeSelect } from "@/components/ui/native-select";
import { useRef, useState } from "react";
import { Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogTitle, DialogHeader } from "@/components/ui/dialog";
import { tr } from "@/i18n/studioText";
import { errMsg } from "@/utils/async";
import { api } from "./model";
import { useMedia, useLoad, post, type Studio } from "./studio";

type Facts = {
  seconds?: number;
  size?: string;
  frames?: number;
  audio: boolean;
  video_seconds?: number;
  audio_seconds?: number;
  bpm?: number;
  wave?: number[];
  beats?: number[];
};
export function MediaFacts({
  project,
  path,
  seek,
}: {
  project: string;
  path: string;
  seek?: (time: number) => void;
}) {
  const { data: f, error } = useLoad<Facts>(api(project) + "/facts?path=" + encodeURIComponent(path));
  if (!f) return <p role="status">{error || "…"}</p>;
  return (
    <section className="space-y-2 text-xs text-muted-foreground">
      <p>
        {[
          f.size,
          f.frames && f.frames + " f",
          f.video_seconds && f.video_seconds.toFixed(3) + " s",
          f.audio ? tr("音轨") + " " + (f.audio_seconds?.toFixed(3) ?? "–") + " s" : tr("静音"),
          f.bpm && "≈ " + f.bpm + " BPM",
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {f.audio_seconds && f.video_seconds && Math.abs(f.audio_seconds - f.video_seconds) > 0.1 ? (
        <p role="alert" className="text-destructive">
          {tr("音画时长差超过 0.1 秒")}
        </p>
      ) : null}
      {!!f.wave?.length && (
        <>
          <svg
            className="h-12 w-full rounded bg-muted text-primary"
            viewBox={"0 0 " + f.wave.length + " 100"}
            preserveAspectRatio="none"
            role="img"
            aria-label={tr("低频波形（前 5 分钟）")}
          >
            {f.wave.map((v, i) => (
              <rect
                key={i}
                fill="currentColor"
                x={i}
                width=".8"
                y={50 - 48 * v}
                height={Math.max(1, 96 * v)}
              />
            ))}
          </svg>
          {seek && (
            <details>
              <summary>{tr("建议拍点（前 5 分钟）")}</summary>
              <div className="relative flex max-h-24 flex-wrap gap-1 overflow-auto">
                {f.beats?.map((t) => (
                  <Button key={t} size="xs" variant="secondary" onClick={() => seek(t)}>
                    {t.toFixed(2)}
                  </Button>
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </section>
  );
}
export function PrepareMedia({ path, s }: { path: string; s: Studio }) {
  const [open, toggle] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => toggle(true)}>
        <Scissors />
        {tr("素材处理")}
      </Button>
      {open && <Selection path={path} s={s} close={() => toggle(false)} />}
    </>
  );
}
function Selection({ path, s, close }: { path: string; s: Studio; close: () => void }) {
  const video = /\.(mp4|mov|webm)$/i.test(path),
    audio = /\.(mp3|wav|m4a)$/i.test(path);
  const [mode, select] = useState(video ? "clip" : audio ? "audio" : "picture");
  const [start, set] = useState(0),
    [end, until] = useState(5),
    [ratio, crop] = useState("source"),
    [height, scale] = useState(0),
    [fps, rate] = useState(0);
  const [busy, lock] = useState(false),
    [error, fail] = useState(""),
    [result, save] = useState("");
  const el = useRef<HTMLVideoElement>(null);
  const source = useMedia(s.project, path),
    output = useMedia(s.project, result);
  const duration = mode === "clip" || mode === "audio";
  async function run() {
    lock(true);
    fail("");
    try {
      const r = await post<{ path: string }>(api(s.project) + "/prepare", {
        path,
        mode,
        start,
        seconds: duration ? end - start : 1,
        ratio,
        height,
        fps,
      });
      await s.reload();
      save(r.path);
      s.tell(tr("已另存为项目文件"));
    } catch (e) {
      fail(tr(errMsg(e)));
    } finally {
      lock(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) close();
      }}
    >
      <DialogContent size="lg" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{tr("素材处理")}</DialogTitle>
        </DialogHeader>
        <div className="relative st-fields max-h-[76dvh] space-y-3 overflow-auto p-5">
          {source.error && <p role="alert">{source.error}</p>}
          {audio || video ? (
            <video
              aria-label={path}
              className={audio ? "h-14 w-full" : "h-56 w-full rounded-lg bg-black"}
              ref={el}
              controls
              src={source.url}
              onLoadedMetadata={(e) => until(Math.min(e.currentTarget.duration, 300))}
            >
              <CaptionTrack kind="captions" src={source.captions} />
            </video>
          ) : (
            <img alt="" className="max-h-56 w-full object-contain" src={source.url} />
          )}
          {(audio || video) && (
            <MediaFacts
              path={path}
              project={s.project}
              seek={(n) => {
                if (el.current) el.current.currentTime = n;
                set(n);
              }}
            />
          )}
          <fieldset className="space-y-3" disabled={busy}>
            <div className="flex flex-wrap gap-2">
              {(video ? ["clip", "audio", "frame"] : audio ? ["audio"] : ["picture"]).map((m) => (
                <Button key={m} variant={mode === m ? "default" : "outline"} onClick={() => select(m)}>
                  {tr(
                    m === "audio"
                      ? "提取音频"
                      : m === "clip"
                        ? "截取视频"
                        : m === "frame"
                          ? "截取画面"
                          : "裁剪图片",
                  )}
                </Button>
              ))}
            </div>
            {(audio || video) && (
              <div className="grid grid-cols-2 gap-3">
                <label>
                  {tr("起点")} (s)
                  <Input
                    type="number"
                    min="0"
                    step=".001"
                    value={start}
                    onChange={(e) => set(Number(e.target.value))}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => set(Number(el.current?.currentTime.toFixed(3)))}
                  >
                    {tr("用播放位置")}
                  </Button>
                </label>
                {duration && (
                  <label>
                    {tr("终点")} (s)
                    <Input
                      type="number"
                      step=".001"
                      value={end}
                      onChange={(e) => until(Number(e.target.value))}
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => until(Number(el.current?.currentTime.toFixed(3)))}
                    >
                      {tr("用播放位置")}
                    </Button>
                  </label>
                )}
              </div>
            )}
            {mode !== "audio" && (
              <div className="flex flex-wrap gap-2">
                <label>
                  {tr("居中裁剪")}
                  <NativeSelect className="st-field" value={ratio} onChange={(e) => crop(e.target.value)}>
                    <option value="source">{tr("原始")}</option>
                    {["9/16", "16/9", "1/1"].map((r) => (
                      <option key={r} value={r}>
                        {r.replace("/", ":")}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <label>
                  {tr("高度")}
                  <NativeSelect
                    className="st-field"
                    value={height}
                    onChange={(e) => scale(Number(e.target.value))}
                  >
                    {[0, 480, 720, 1080].map((v) => (
                      <option key={v} value={v}>
                        {v || tr("原始")}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                {mode === "clip" && (
                  <label>
                    FPS
                    <NativeSelect
                      className="st-field"
                      value={fps}
                      onChange={(e) => rate(Number(e.target.value))}
                    >
                      {[0, 24, 25, 30].map((v) => (
                        <option key={v} value={v}>
                          {v || tr("原始")}
                        </option>
                      ))}
                    </NativeSelect>
                  </label>
                )}
              </div>
            )}
            {duration && <p className="text-xs">{(end - start).toFixed(3)} s / 300 s</p>}
            <Button
              disabled={start < 0 || (duration && (end <= start || end - start > 300))}
              onClick={() => void run()}
            >
              {tr(busy ? "处理中…" : "另存副本")}
            </Button>
          </fieldset>
          {error && <p role="alert">{error}</p>}
          {result && (
            <div className="space-y-2 rounded-xl border p-3">
              <p role="status" className="break-all text-xs">
                {tr("已另存为项目文件")} · {result.split("/").at(-1)}
              </p>
              {output.url &&
                (result.endsWith(".png") ? (
                  <img src={output.url} alt="" className="max-h-52" />
                ) : (
                  <video aria-label={result} src={output.url} controls className="max-h-52 w-full">
                    <CaptionTrack kind="captions" src={output.captions} />
                  </video>
                ))}
              <a className="text-primary underline" href={output.url} download={result.split("/").at(-1)}>
                {tr("下载")}
              </a>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
