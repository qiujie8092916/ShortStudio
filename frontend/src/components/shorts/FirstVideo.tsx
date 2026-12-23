import { videoRate, outputRate } from "./videoRate";
import { useId, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { FileVideo, PlayCircle, Sparkles } from "lucide-react";
import { API } from "@/api";
import { API_BASE, throwIfNotOk, withAuth } from "@/api/transport";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { tr } from "@/i18n/studioText";
import type { EditTimelineReadout } from "@/types/edit-timeline";
import { errMsg } from "@/utils/async";
import { cutUrl } from "./cutModel";
import { home } from "./model";
import { createWork } from "./Projects";
import { clipAccept, inspectVideo, post, uploadClip } from "./studio";

type Source = Awaited<ReturnType<typeof inspectVideo>> & {
  fps?: number;
  file: File;
  title: string;
  preview: string;
  example: boolean;
};

export function FirstVideo({
  welcome,
  reload,
  current,
}: {
  welcome?: boolean;
  reload: () => void;
  current?: {
    ref: React.RefObject<HTMLInputElement | null>;
    aspect: string;
    fps: number;
    add: (file: File) => void;
    blocked: boolean;
  };
}) {
  const [, navigate] = useLocation();
  const local = useRef<HTMLInputElement>(null);
  const input = current?.ref ?? local;
  const id = useId();
  const [separate, split] = useState(false);
  const [source, choose] = useState<Source>();
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const [created, remember] = useState("");
  useEffect(
    () => () => {
      if (source) URL.revokeObjectURL(source.preview);
    },
    [source],
  );
  async function prepare(file?: File) {
    lock(true);
    fail("");
    remember("");
    split(false);
    try {
      const example = !file;
      if (!file) {
        const path = "/shorts/services/example";
        const response = await fetch(API_BASE + path, withAuth(path));
        await throwIfNotOk(response, tr("无法读取素材"));
        file = new File([await response.blob()], "ShortStudio.mp4", { type: "video/mp4" });
      }
      const props = await inspectVideo(file);
      choose({
        ...props,
        fps: await videoRate(file),
        file,
        example,
        title: example ? tr("示例作品") : file.name.replace(/\.[^.]+$/, "").slice(0, 60),
        preview: URL.createObjectURL(file),
      });
    } catch (e) {
      fail(errMsg(e));
    } finally {
      lock(false);
    }
  }
  async function start(form: FormData) {
    if (!source || busy || created) return;
    const title = (form.get("title") as string).trim();
    if (!title) {
      fail(tr("请填写作品名称"));
      return;
    }
    lock(true);
    fail("");
    try {
      const project = await createWork(title, form.get("ratio") === "16:9" ? "16:9" : "9:16");
      remember(project);
      const unit = await uploadClip(project, 1, source.file, source.seconds);
      await API.updateProject(project, {
        cut_short_edge: Number(form.get("edge")) as 720 | 1080,
        cut_fps: Number(form.get("fps")) as 24 | 25 | 30,
      });
      const cut = await post<EditTimelineReadout>(
        "/projects/" + encodeURIComponent(project) + "/episodes/1/clip-edits",
        { name: tr("默认剪辑方案"), unit: unit.unit_id, take: null },
      );
      navigate("~" + home(project) + cutUrl(cut));
    } catch (e) {
      fail(errMsg(e));
    } finally {
      lock(false);
    }
  }
  const upload = (
    <Button variant={welcome ? "default" : "outline"} disabled={busy} onClick={() => input.current?.click()}>
      <FileVideo />
      {tr("导入视频")}
    </Button>
  );
  return (
    <>
      <input
        aria-label={tr("导入视频")}
        hidden
        ref={input}
        type="file"
        accept={clipAccept}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void prepare(file);
        }}
      />
      {current ? null : welcome ? (
        <section className="mx-auto mt-[clamp(1.5rem,12dvh,9rem)] flex max-w-2xl flex-wrap items-center justify-center gap-3 rounded-2xl border bg-card px-5 py-12 text-center shadow-sm">
          <div className="mb-4 w-full">
            <FileVideo
              className="mx-auto mb-5 size-14 rounded-2xl bg-primary/10 p-3 text-primary"
              aria-hidden
            />
            <h2 className="text-xl font-semibold tracking-tight">{tr("开始第一条视频")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {tr("创建后可直接剪辑和导出，无需连接 AI。")}
            </p>
          </div>
          {upload}
          <Button variant="outline" onClick={() => void prepare()} disabled={busy}>
            <PlayCircle />
            {tr("打开示例")}
          </Button>
          <Button variant="outline" onClick={() => navigate("~/app/settings?section=default-models")}>
            <Sparkles />
            {tr("默认模型")}
          </Button>
        </section>
      ) : (
        upload
      )}
      {error && !source && <p role="alert">{error}</p>}
      <Dialog
        open={!!source}
        onOpenChange={(open) => {
          if (!open && !busy) {
            choose(undefined);
            fail("");
            if (created) reload();
          }
        }}
      >
        {source && (
          <DialogContent className="relative max-h-[92dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>
                {tr(current && !separate ? "导入视频" : source.example ? "示例作品" : "用自己的视频开始")}
              </DialogTitle>
            </DialogHeader>
            <video
              controls
              muted
              playsInline
              src={source.preview}
              className="h-48 w-full rounded-lg bg-black object-contain"
            />
            <p className="text-sm text-muted-foreground">
              {source.example ? tr("本地示例，无需下载或调用模型") : source.file.name} · {source.width}×
              {source.height} · {source.seconds.toFixed(2)}s ·{" "}
              {source.fps ? source.fps.toFixed(2) + " fps" : tr("帧率未知")}
            </p>
            <p className="text-xs text-muted-foreground">
              {tr("剪辑导出保留完整画面，画幅不同会补边，帧率不同会转换。")}
            </p>
            {current && !separate ? (
              <div className="grid gap-3">
                <p>
                  {tr("当前作品")} · {current.aspect} · {current.fps} fps
                </p>
                {current.blocked && <p role="alert">{tr("请先保存或放弃修改")}</p>}
                <Button
                  disabled={current.blocked}
                  onClick={() => {
                    choose(undefined);
                    current.add(source.file);
                  }}
                >
                  {tr("按作品规格加入并剪辑")}
                </Button>
                <Button disabled={current.blocked} variant="outline" onClick={() => split(true)}>
                  {tr("按素材新建作品")}
                </Button>
              </div>
            ) : (
              <form
                className="grid gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void start(new FormData(e.currentTarget));
                }}
              >
                <label>
                  {tr("作品名称")}
                  <Input name="title" required maxLength={60} defaultValue={source.title} />
                </label>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-2">
                  <label>
                    {tr("画幅")}
                    <NativeSelect name="ratio" defaultValue={source.width > source.height ? "16:9" : "9:16"}>
                      <option>9:16</option>
                      <option>16:9</option>
                    </NativeSelect>
                  </label>
                  <label>
                    {tr("导出规格 ·")}
                    <NativeSelect
                      name="edge"
                      defaultValue={Math.min(source.width, source.height) >= 1080 ? 1080 : 720}
                    >
                      <option value="720">720p</option>
                      <option value="1080">1080p</option>
                    </NativeSelect>
                  </label>
                  <label htmlFor={id}>
                    FPS
                    <NativeSelect id={id} name="fps" defaultValue={outputRate(source.fps)}>
                      <option>24</option>
                      <option>25</option>
                      <option>30</option>
                    </NativeSelect>
                  </label>
                </div>
                {error && <p role="alert">{error}</p>}
                {created && !busy ? (
                  <Link href={"~" + home(created)}>{tr("导入中断，可在新作品中重试。")}</Link>
                ) : (
                  <Button disabled={busy} type="submit">
                    {tr(busy ? "正在导入…" : "导入并剪辑")}
                  </Button>
                )}
              </form>
            )}
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
