import { FirstVideo } from "./FirstVideo";
import { CaptionTrack } from "./CaptionTrack";
import { DeliveryHistory } from "./Deliveries";
import { CutExport } from "./CutExport";
import { TakeStrip } from "./TakeStrip";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Link } from "wouter";
import { Preview } from "./Preview";
import { CharacterButton } from "./CharacterPicker";
import { Progress } from "@/components/ui/progress";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { Empty, EmptyHeader, EmptyDescription, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Badge } from "@/components/ui/badge";
import { FileVideo, Layers3, PenLine } from "lucide-react";
import { VersionTimeMachine } from "../canvas/timeline/VersionTimeMachine";
import { MediaFacts } from "./PrepareMedia";
import { useLoad } from "./studio";
import { tr } from "@/i18n/studioText";
import { useNowTick } from "@/hooks/useNowTick";
import { useState, useRef, useEffect, useEffectEvent, useLayoutEffect } from "react";
import {
  Film,
  Play,
  Pause,
  StepBack,
  StepForward,
  BookmarkPlus,
  Download,
  RefreshCw,
  Expand,
  Minimize,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { errMsg } from "@/utils/async";
import {
  home,
  api,
  generationPrompt,
  mediaName,
  pictures,
  type Desk,
  running,
  isAdopted,
  versionsFor,
  type Version,
} from "./model";
import { useReviewTrack } from "./useReviewTrack";
import { PreviewOptions, usePreviewOptions } from "./PreviewOptions";
import { media, post, type Studio } from "./studio";

export function Review({
  s,
  focus,
  toggle,
  docked,
  openList,
  writePrompt,
  edit,
}: {
  docked: boolean;
  writePrompt: () => void;
  openList: () => void;
  edit: (unit?: string, take?: string | null, library?: boolean) => void;
  s: Studio;
  focus: boolean;
  toggle: () => void;
}) {
  const { selected, plan, shot } = s;
  const importer = useRef<HTMLInputElement>(null);
  const refs = pictures(plan);
  const [picture, choosePicture] = useState("");
  const current = Math.max(
    0,
    refs.findIndex((r) => r.path === picture),
  );
  const vacant = !selected && !shot?.generated_assets?.video_clip && !plan.motion && plan.episode > 0;
  const versions = versionsFor(s.versions, plan);
  const pending = versions.find(running);
  const candidate = versions.find((v) => v.file);
  const chosenVersion = versions.find((v) => isAdopted(v, shot?.current_version));
  const readyToEdit = !!shot?.generated_assets?.video_clip;
  const freshCandidate =
    candidate &&
    candidate !== chosenVersion &&
    (!chosenVersion || versions.indexOf(candidate) < versions.indexOf(chosenVersion))
      ? candidate
      : undefined;
  const latestFailed = versions[0]?.status === "failed";
  const [pair, compare] = useState<{ a: string; b: string }>();
  const other =
    selected && pair?.a === selected.id ? versions.find((v) => v.id === pair?.b && v.file) : undefined;
  const [panel, setPanel] = useState<"versions" | "export" | null>(null);
  return (
    <main
      className="relative st-monitor flex min-h-0 min-w-0 flex-1 flex-col overflow-auto bg-background"
      aria-label={tr("视频预览")}
    >
      <div className="flex min-h-12 flex-wrap shrink-0 items-center gap-2 px-3 py-1">
        {!focus && !docked && s.multipart && (
          <Button variant="outline" size="sm" onClick={openList}>
            {tr("片段")}
          </Button>
        )}
        <h2 className="font-semibold">
          {selected
            ? tr("候选 V") + (versions.length - versions.findIndex((v) => v.id === selected.id))
            : s.multipart
              ? s.target
              : tr("作品预览")}
        </h2>
        <span className="truncate text-xs text-muted-foreground">
          {selected
            ? selected.plan.motion || other
              ? tr("并排审片")
              : tr("原始候选")
            : s.desk.aspect + " · " + tr(plan.scene)}
        </span>
        {selected && (
          <Button size="sm" variant="outline" onClick={() => s.select(undefined)}>
            {tr("返回预览")}
          </Button>
        )}
        {!focus && (!vacant || plan.unit) && plan.episode > 0 && (
          <div className="ml-auto flex flex-wrap items-center gap-1">
            {plan.unit && (
              <Button size="sm" variant="outline" onClick={() => setPanel("versions")}>
                <Layers3 /> {tr("生成版本 ·")} {versions.length}
              </Button>
            )}
            {plan.unit && !s.multipart && (
              <Button variant="outline" size="sm" onClick={() => s.choose(plan.episode)}>
                {tr("添加片段")}
              </Button>
            )}
            {!vacant && (
              <Button variant="outline" size="sm" onClick={() => importer.current?.click()}>
                <FileVideo />
                {tr("导入视频")}
              </Button>
            )}
            {selected?.file && !isAdopted(selected, shot?.current_version) && (
              <Button
                variant="outline"
                size="sm"
                disabled={s.dirty || !!s.busy}
                title={s.dirty ? tr("请先保存或放弃修改") : tr("使用原始生成版本，裁切和音轨选项仅用于导出")}
                onClick={() => void s.publish(new URLSearchParams({ intent: "use" }), selected)}
              >
                {tr("设为当前版本")}
              </Button>
            )}
            {selected?.file && (
              <Button variant="outline" size="sm" onClick={() => edit()}>
                <Film />
                {tr("用此版剪辑")}
              </Button>
            )}
            {(readyToEdit || candidate) && (
              <Button size="sm" onClick={() => setPanel("export")}>
                <Download /> {tr("导出")}
              </Button>
            )}
          </div>
        )}
        <FirstVideo
          reload={() => void s.reload()}
          current={{
            ref: importer,
            aspect: s.desk.aspect,
            fps: s.desk.cut_fps ?? 30,
            blocked: !!(s.unsafe || s.dirty || s.busy),
            add: (file) => void s.importClip(file, edit),
          }}
        />
        <Button
          variant="ghost"
          size="icon"
          className="shrink-0"
          aria-label={focus ? tr("退出专注") : tr("专注审片")}
          title={focus ? tr("退出专注") : tr("专注审片")}
          onClick={toggle}
        >
          {focus ? <Minimize /> : <Expand />}
        </Button>
      </div>
      {!selected &&
        (!vacant || refs.length > 0) &&
        (pending || readyToEdit || freshCandidate || latestFailed) && (
          <div className="st-take-status mx-3 mb-2 flex shrink-0 flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-xs">
            <div role="status" className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              {pending ? (
                <>
                  <span>
                    V{versions.length - versions.indexOf(pending)} ·{" "}
                    {tr(pending.started ? "生成中" : "排队中")} {pending.progress || 0}%
                  </span>
                  <Progress
                    className="min-w-16 flex-1"
                    aria-label={tr("生成进度")}
                    max={100}
                    value={pending.progress || 0}
                  />
                </>
              ) : latestFailed ? (
                <span className="text-destructive">{tr("本次生成失败")}</span>
              ) : freshCandidate ? (
                tr("待审片")
              ) : (
                <span>
                  {chosenVersion && "V" + (versions.length - versions.indexOf(chosenVersion)) + " · "}
                  {tr("已选用")}
                </span>
              )}
            </div>
            {freshCandidate && (
              <Button
                size="sm"
                variant={pending ? "outline" : "default"}
                onClick={() => s.select(freshCandidate)}
              >
                <Play />
                {tr("审看候选版本")} V{versions.length - versions.indexOf(freshCandidate)}
              </Button>
            )}
            {readyToEdit && (
              <Button size="sm" variant={freshCandidate ? "outline" : "default"} onClick={() => edit()}>
                {tr("前往剪辑")}
              </Button>
            )}
          </div>
        )}
      {selected && versions.some((v) => v.file && v.id !== selected.id) && (
        <div className="flex flex-wrap items-center gap-2 px-4 pb-2 text-xs">
          <label>
            {tr("对比版本")}{" "}
            <NativeSelect
              className="bg-background"
              value={other?.id || ""}
              onChange={(e) => compare({ a: selected.id, b: e.target.value })}
            >
              <option value="">{tr(selected.plan.motion ? "动作参考" : "不使用")}</option>
              {versions.map((v, i) =>
                v.file && v.id !== selected.id ? (
                  <option key={v.id} value={v.id}>
                    V{versions.length - i}
                  </option>
                ) : null,
              )}
            </NativeSelect>
          </label>
          {other && (
            <details>
              <summary>{tr("参数差异")}</summary>
              <VersionDiff before={other} after={selected} desk={s.desk} />
            </details>
          )}
        </div>
      )}
      {vacant ? (
        <div className="st-stage">
          {!refs.length && (pending || candidate || latestFailed) ? (
            <Empty className="relative">
              <EmptyHeader>
                <EmptyMedia className="size-14 bg-stage-ink/10 text-stage-ink">
                  <Film className="size-7" />
                </EmptyMedia>
                <EmptyTitle role="status" className="text-lg text-stage-ink">
                  {pending
                    ? tr(pending.started ? "生成中" : "排队中")
                    : latestFailed
                      ? tr("本次生成失败")
                      : tr("待审片")}
                </EmptyTitle>
                <EmptyDescription className="max-w-72 text-stage-ink/80">
                  {pending
                    ? tr("可以继续编辑，右上角可查看进度")
                    : latestFailed
                      ? tr("查看版本详情，调整后可再生成一版")
                      : tr("选择一个版本即可剪辑或导出")}
                </EmptyDescription>
              </EmptyHeader>
              {candidate && (
                <Button
                  className="bg-stage-ink text-stage hover:bg-stage-ink/90"
                  onClick={() => s.select(candidate)}
                >
                  <Play />
                  {tr("审看候选版本")} V{versions.length - versions.indexOf(candidate)}
                </Button>
              )}
              <Button
                variant="outline"
                className="bg-transparent text-stage-ink border-stage-ink/30 dark:bg-transparent"
                onClick={() => importer.current?.click()}
              >
                <FileVideo />
                {tr("导入已有视频")}
              </Button>
            </Empty>
          ) : refs.length ? (
            <section className="st-board" aria-label={tr("参考图预览")}>
              <div className="relative min-h-0 flex-1">
                <Preview project={s.project} path={refs[current].path} label={refs[current].purpose} />
                <span className="absolute top-3 left-3 rounded-md bg-black/70 px-2.5 py-1.5 text-xs text-white">
                  {tr("参考图预览")} · {tr("图 ")}
                  {current + 1} · {refs[current].purpose}
                </span>
              </div>
              <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 bg-black/25 p-2">
                {refs.map((ref, i) => (
                  <button
                    key={ref.path}
                    type="button"
                    className="grid size-11 place-items-center overflow-hidden rounded-md border border-white/20 bg-white/10 text-white hover:border-white/70 aria-pressed:ring-2 aria-pressed:ring-white"
                    aria-pressed={i === current}
                    aria-label={tr("图 ") + (i + 1) + " · " + ref.purpose}
                    onClick={() => choosePicture(ref.path)}
                  >
                    <Preview project={s.project} path={ref.path} />
                  </button>
                ))}
              </div>
              {!pending && !candidate && (
                <div className="flex shrink-0 flex-wrap items-center justify-center gap-2 border-t border-white/10 bg-black/25 p-2">
                  <Button
                    size="sm"
                    className="bg-stage-ink text-stage hover:bg-stage-ink/90"
                    onClick={writePrompt}
                  >
                    <PenLine />
                    {tr("写创作描述")}
                  </Button>
                  <CharacterButton stage />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="text-stage-ink hover:bg-stage-ink/10 hover:text-stage-ink"
                    aria-label={tr("导入已有视频")}
                    title={tr("导入已有视频")}
                    onClick={() => importer.current?.click()}
                  >
                    <FileVideo />
                  </Button>
                </div>
              )}
            </section>
          ) : (
            <>
              <div
                aria-hidden
                className="st-frame aspect-(--frame-aspect)"
                style={{ "--frame-aspect": s.desk.aspect.replace(":", "/") } as React.CSSProperties}
              />
              <Empty className="relative">
                <EmptyHeader>
                  <EmptyMedia className="size-14 bg-stage-ink/10 text-stage-ink shadow-lg">
                    <Film className="size-7" />
                  </EmptyMedia>
                  <EmptyTitle className="text-lg text-stage-ink">{tr("开始创作")}</EmptyTitle>
                  <EmptyDescription className="max-w-72 text-stage-ink/80">
                    {tr("写下创作描述生成视频，或导入已有视频")}
                  </EmptyDescription>
                </EmptyHeader>
                <div className="st-start">
                  <Button className="bg-stage-ink text-stage hover:bg-stage-ink/90" onClick={writePrompt}>
                    <PenLine />
                    {tr("写创作描述")}
                  </Button>
                  <Button
                    variant="ghost"
                    className="border-stage-ink/20 text-stage-ink hover:bg-stage-ink/10 hover:text-stage-ink"
                    onClick={() => importer.current?.click()}
                  >
                    <FileVideo />
                    {tr("导入已有视频")}
                  </Button>
                  <CharacterButton stage />
                </div>
              </Empty>
            </>
          )}
        </div>
      ) : (
        <Player
          other={other}
          s={s}
          key={JSON.stringify([
            s.project,
            plan.unit,
            plan.episode,
            selected?.id,
            other?.id,
            selected ? selected.plan.motion : plan.motion,
            shot?.generated_assets?.video_clip,
            shot?.current_version,
          ])}
        />
      )}
      {!focus && <TakeStrip s={s} />}
      <Dialog
        open={!!panel}
        onOpenChange={(open) => {
          if (!open) setPanel(null);
        }}
      >
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>
              {s.target} · {panel === "versions" ? tr("生成版本") : tr("导出")}
            </DialogTitle>
            <DialogDescription>
              {panel === "versions"
                ? tr("每次生成都会留在这里。选用与导入历史只记录剪辑素材的更换。")
                : tr("单独导出保留当前选用。导出剪辑方案将包含该方案的拼接、字幕与配乐。")}
            </DialogDescription>
          </DialogHeader>
          {panel === "versions" ? (
            <>
              <div>
                {plan.unit && (
                  <VersionTimeMachine
                    key={plan.unit}
                    projectName={s.project}
                    resourceType="reference_videos"
                    resourceId={plan.unit}
                    busy={s.dirty}
                    onRestore={async () => {
                      setPanel(null);
                      s.select(undefined);
                      await s.reload();
                    }}
                    historyLabel={tr("选用与导入历史")}
                  />
                )}
              </div>
              <DialogBody>
                <SaveAs s={s} />
                <VersionList s={s} after={() => setPanel(null)} />
              </DialogBody>
            </>
          ) : (
            panel === "export" && (
              <ExportPicker
                s={s}
                edit={() => {
                  setPanel(null);
                  edit(plan.unit, null, true);
                }}
              />
            )
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}
export function Player({ s, other }: { s: Studio; other?: Version }) {
  const { plan, shot, selected } = s;
  const source = selected ? selected.plan : plan;
  const path = selected?.file || shot?.generated_assets?.video_clip;
  const comparison = other?.file || source.motion;

  const a = useRef<HTMLVideoElement>(null),
    b = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0),
    [length, setLength] = useState(0);
  const [size, setSize] = useState("");
  const [view, setView] = useState("both");
  const [zoom, setZoom] = useState(false);
  const [focusPoint, setFocusPoint] = useState("50% 50%");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState("1"),
    [sound, setSound] = useState(comparison ? "ref" : "take");
  const options = usePreviewOptions();
  const showRef = !!comparison && (view !== "take" || sound === "ref");
  const showTake = view !== "ref" || sound === "take";
  const reference = useReviewTrack(s.project, showRef ? comparison : undefined, options.quality, options.full);
  const clip = useReviewTrack(s.project, showTake ? path : undefined, options.quality, options.full);
  const waiting = useRef(false);
  const [buffering, setBuffering] = useState(false);
  const stalls = useRef(0);
  const autoResume = useRef(false);
  const resumeAt = useRef(0);
  const operation = useRef(0);
  const [playError, setPlayError] = useState(false);
  const master = showRef && (!showTake || !path || !other) ? a : b;
  const fps =
    comparison && !other
      ? 24
      : selected?.measured_fps || selected?.plan.fps || (shot && s.desk.drafts[shot.unit_id]?.plan.fps) || 24;
  const ready = (!reference.path || reference.ready) && (!clip.path || clip.ready) && length > 0;
  const videos = () => [a.current, b.current].filter((v): v is HTMLVideoElement => !!v?.src);
  function stop() {
    autoResume.current = false;
    waiting.current = false;
    setBuffering(false);
    operation.current++;
    videos().forEach((v) => v.pause());
    setPlaying(false);
  }
  function seek(value: number) {
    if (!ready) return;
    stop();
    videos().forEach((v) => {
      if (Number.isFinite(v.duration)) v.currentTime = Math.min(v.duration, Math.max(0, value));
    });
    resumeAt.current = master.current?.currentTime || 0;
    setTime(resumeAt.current);
  }
  useLayoutEffect(() => {
    const elements = [a.current, b.current];
    const playback = operation;
    return () => {
      playback.current++;
      elements.forEach((v) => v?.pause());
    };
  }, [clip.url, reference.url]);
  useEffect(() => {
    for (const v of videos()) v.playbackRate = Number(speed);
  }, [speed, clip.url, reference.url]);
  useEffect(() => {
    const primary = master.current;
    const follower = master === a ? b.current : a.current;
    if (!playing || buffering || !primary || !follower) return;
    const rate = Number(speed);
    let frame = 0;
    function align() {
      if (!primary || !follower || waiting.current) return;
      if (!primary.paused && !follower.paused && !primary.seeking && !follower.seeking &&
          primary.currentTime < follower.duration) {
        const drift = primary.currentTime - follower.currentTime;
        if (Math.abs(drift) > 0.12) follower.currentTime = primary.currentTime;
        const correction = Math.abs(drift) > 0.04 && Math.abs(drift) <= 0.12 ? Math.sign(drift) * 0.05 : 0;
        const next = Math.max(0.25, rate * (1 + correction));
        if (follower.playbackRate !== next) follower.playbackRate = next;
      }
      frame = primary.requestVideoFrameCallback?.(align) ?? requestAnimationFrame(align);
    }
    align();
    return () => {
      if (primary.cancelVideoFrameCallback) primary.cancelVideoFrameCallback(frame);
      else cancelAnimationFrame(frame);
      follower.playbackRate = rate;
    };
  }, [playing, buffering, master, speed, reference.url, clip.url]);
  function hold() {
    if (!playing || waiting.current) return;
    waiting.current = true;
    setBuffering(true);
    operation.current++;
    videos().forEach(v => v.pause());
    if (++stalls.current >= 3 && options.choice === "auto" && options.quality === "720" && !options.full) {
      stop();
      autoResume.current = true;
      options.lower(true);
    }
  }
  const resumeAfterDowngrade = useEffectEvent(() => void start());
  useEffect(() => {
    if (!ready || !autoResume.current) return;
    autoResume.current = false;
    resumeAfterDowngrade();
  }, [ready]);
  function resume() {
    if (!waiting.current || !videos().every(v => v.readyState >= 3 || v.ended)) return;
    waiting.current = false;
    setBuffering(false);
    const position = master.current?.currentTime ?? 0;
    for (const v of videos()) {
      if (!v.ended && Math.abs(v.currentTime - position) > 0.04) v.currentTime = position;
    }
    void start();
  }
  async function play() {
    const v = master.current;
    if (!v || !ready) return;
    if (playing || !v.paused) return stop();
    if (v.ended) seek(0);
    else for (const track of videos()) {
      if (Math.abs(track.currentTime - v.currentTime) > 0.04) track.currentTime = Math.min(track.duration, v.currentTime);
    }
    await start();
  }
  async function start() {
    const current = operation.current;
    setPlayError(false);
    setPlaying(true);
    try {
      await Promise.all(videos().filter(x => !x.ended).map((x) => x.play()));
    } catch {
      // A seek, a second click, or a different clip supersedes pending play promises.
      // A rejection from a live request still needs an actionable error.
      if (current !== operation.current) return;
      stop();
      setPlayError(true);
    }
  }
  function video(ref: boolean) {
    const item = ref ? reference : clip;
    return (
      <div
        className="relative min-w-0 flex-1 overflow-hidden"
        hidden={view !== "both" && view !== (ref ? "ref" : "take")}
      >
        <video
          style={{ "--focus-point": focusPoint } as React.CSSProperties}
          data-zoom={zoom}
          onPointerDown={(e) => {
            if (!zoom) return;
            const box = e.currentTarget.parentElement!.getBoundingClientRect();
            setFocusPoint(
              ((e.clientX - box.left) / box.width) * 100 +
                "% " +
                ((e.clientY - box.top) / box.height) * 100 +
                "%",
            );
          }}
          ref={ref ? a : b}
          key={item.url}
          src={item.url}
          preload="auto"
          onLoadedData={() => item.loaded()}
          onWaiting={(e) => { if (!e.currentTarget.paused) hold(); }}
          onCanPlay={() => { item.loaded(); resume(); }}
          aria-label={ref ? (other ? tr("对比版本") : tr("动作参考")) : tr("作品画面")}
          muted={sound !== (ref ? "ref" : "take")}
          playsInline
          className="absolute inset-0 size-full origin-(--focus-point) object-contain data-[zoom=true]:scale-200 data-[zoom=true]:cursor-crosshair"
          onError={(event) => {
            if (item.url && event.currentTarget.getAttribute("src")) {
              stop();
              setView("both");
              item.fail();
            }
          }}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (resumeAt.current > 0) v.currentTime = Math.min(v.duration, resumeAt.current);
            if (v === master.current) setLength(v.duration);
            if (!ref) setSize(v.videoWidth + "×" + v.videoHeight + " · " + v.duration.toFixed(3) + " s");
          }}
          onTimeUpdate={(e) => {
            if (e.currentTarget === master.current) {
              resumeAt.current = e.currentTarget.currentTime;
              setTime(resumeAt.current);
            }
          }}
          onEnded={(e) => {
            if (e.currentTarget === master.current) stop();
          }}
        >
          <CaptionTrack kind="captions" src={item.captions} />
        </video>
        {!item.ready && (
          <div
            className="absolute inset-0 grid place-content-center justify-items-center gap-3 overflow-auto p-4 text-center text-sm text-stage-ink/80"
            role={item.problem ? "alert" : "status"}
          >
            <Film className="size-9 opacity-60" />
            {item.problem || item.status || (item.path ? tr("正在加载…") : tr("写下创作描述生成视频，或导入已有视频"))}
            {(item.slow || item.problem) && (
              <Button
                variant="secondary"
                onClick={() => {
                  stop();
                  setPlayError(false);
                  if ((ref ? a : b) === master) setLength(0);
                  if (!ref) setSize("");
                  item.retry();
                }}
              >
                <RefreshCw />
                {tr("重试")}
              </Button>
            )}
          </div>
        )}
        {comparison && (
          <span className="absolute top-2 left-2 rounded bg-black/60 px-2 py-1 text-xs text-white">
            {ref ? (other ? tr("对比版本") : tr("动作参考")) : tr("作品画面")}
          </span>
        )}
      </div>
    );
  }
  return (
    <div className="st-review-player">
      <div className="mx-3 flex min-h-52 min-w-0 flex-1 gap-1 overflow-hidden rounded-xl bg-stage">
        {showRef && video(true)}
        {showTake && video(false)}
      </div>
      {playError && (
        <p role="alert" className="px-3 text-sm text-destructive">
          {tr("播放未能开始，请再次播放或切换为静音。")}
        </p>
      )}
      <div className="min-w-0 space-y-1 px-3 py-1">
        <PreviewOptions options={options} change={stop} />
        {buffering && <span role="status">{tr("同步缓冲中…")}</span>}
        {comparison && path && (
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ["both", tr("并排审片")],
                ["ref", other ? tr("对比版本") : tr("动作参考")],
                ["take", tr("作品画面")],
              ] as const
            ).map(([id, label]) => (
              <Button
                key={id}
                size="xs"
                variant={view === id ? "secondary" : "ghost"}
                aria-pressed={view === id}
                onClick={() => {
                  stop();
                  setView(id);
                  if (id !== "both" && sound !== "none") setSound(id);
                  if (id === "ref" && a.current) setLength(a.current.duration);
                  if (id === "take" && b.current) setLength(b.current.duration);
                }}
              >
                {label}
              </Button>
            ))}
            <Button
              className="ml-auto"
              size="xs"
              variant="outline"
              aria-pressed={zoom}
              onClick={() => {
                setZoom(!zoom);
                setFocusPoint("50% 50%");
              }}
            >
              {zoom ? tr("还原画面") : "2×"}
            </Button>
            {zoom && <span className="text-xs text-muted-foreground">{tr("点按画面选择放大位置")}</span>}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-1 text-xs tabular-nums text-muted-foreground">
          <span>
            {time.toFixed(3)} / {length.toFixed(3)} s
          </span>
          <span>{size}</span>
        </div>
        <input
          aria-label={tr("同步定位")}
          type="range"
          className="block h-4 w-full accent-primary"
          disabled={!ready}
          min={0}
          max={length || 1}
          value={time}
          step={0.001}
          onChange={(e) => seek(Number(e.target.value))}
        />
        <div className="flex flex-wrap items-center justify-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            disabled={!ready}
            title={tr("上一帧")}
            aria-label={tr("上一帧")}
            onClick={() => seek(time - 1 / fps)}
          >
            <StepBack />
          </Button>
          <Button
            size="icon-round"
            disabled={!ready}
            title={playing ? tr("暂停") : tr("同步播放")}
            aria-label={playing ? tr("暂停") : tr("同步播放")}
            onClick={() => void play()}
          >
            {playing ? <Pause /> : <Play />}
          </Button>
          <Button
            size="icon"
            variant="ghost"
            disabled={!ready}
            title={tr("下一帧")}
            aria-label={tr("下一帧")}
            onClick={() => seek(time + 1 / fps)}
          >
            <StepForward />
          </Button>
          <NativeSelect
            className="bg-card text-xs"
            aria-label={tr("速度")}
            value={speed}
            onChange={(e) => setSpeed(e.target.value)}
          >
            <option value="1">{tr("原速")}</option>
            <option value=".5">{tr("半速")}</option>
            <option value=".25">{tr("¼ 速")}</option>
          </NativeSelect>
          <NativeSelect
            className="bg-card text-xs"
            aria-label={tr("监听")}
            value={sound}
            onChange={(e) => { stop(); setSound(e.target.value); }}
          >
            {comparison && <option value="ref">{tr(other ? "听对比版" : "听原声")}</option>}
            <option value="take">{tr("听候选")}</option>
            <option value="none">{tr("静音")}</option>
          </NativeSelect>
          <Button
            size="sm"
            variant="ghost"
            disabled={!ready}
            onClick={() => s.patch({ markers: [plan.markers, time.toFixed(3)].filter(Boolean).join(", ") })}
          >
            <BookmarkPlus />
            {tr("标记")}
          </Button>
        </div>
        <div className="relative flex max-h-16 flex-wrap gap-1 overflow-auto empty:hidden">
          {[...new Set([source.markers, plan.markers])]
            .flatMap((text) => text?.split(/[,，\n]/) || [])
            .map((m, i) =>
              parseFloat(m) >= 0 ? (
                <Button
                  key={i}
                  size="xs"
                  variant="secondary"
                  disabled={!ready}
                  onClick={() => seek(parseFloat(m))}
                >
                  {m}
                </Button>
              ) : null,
            )}
        </div>
      </div>
      {selected?.file && (
        <ReviewLog project={s.project} ticket={selected.id} path={selected.file} seek={seek} time={time} />
      )}
    </div>
  );
}
export function VersionList({ s, after }: { s: Studio; after: () => void }) {
  const list = s.versions.filter((v) => v.plan.episode === s.plan.episode && v.plan.unit === s.plan.unit);
  return (
    <div className="relative min-w-0 space-y-3 overflow-auto p-3">
      {!list.length && (
        <Empty outlined className="bg-muted/25">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="bg-primary/10 text-primary">
              <Layers3 />
            </EmptyMedia>
            <EmptyDescription>{tr("生成后可在这里比较版本。需要拼接时再添加片段。")}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      {list.map((v, i) => (
        <VersionRow key={v.id} s={s} v={v} number={list.length - i} after={after} />
      ))}
      <Button variant="ghost" size="sm" onClick={() => void s.run(tr("正在刷新…"), s.refresh)}>
        <RefreshCw />
        {tr("刷新")}
      </Button>
    </div>
  );
}
function RunningSeconds({ start }: { start: number }) {
  return <>{Math.round(useNowTick() / 1000 - start)}</>;
}
function VersionRow({ s, v, number, after }: { after?: () => void; s: Studio; v: Version; number: number }) {
  const current = s.shot?.current_version;
  const chosen = isAdopted(v, current);
  const state =
    v.status === "failed"
      ? tr("本次生成失败")
      : v.status === "cancelled" && v.phase !== "已停止"
        ? tr("已取消")
        : tr(v.phase);
  return (
    <div
      className={
        "mt-2 space-y-2 rounded-xl border p-3 text-xs leading-5 " +
        (s.selected?.id === v.id ? "border-primary/50 bg-primary/5" : "bg-card")
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <strong className={s.selected?.id === v.id ? "text-primary" : ""}>V{number}</strong>
        {chosen && (
          <Badge variant="secondary" className="bg-primary/10 text-primary">
            {tr("已选用")}
          </Badge>
        )}
        <span>
          {v.exports?.length ? tr("已导出") : chosen ? tr("剪辑素材") : state} {v.file && tr("· 候选")}{" "}
          {v.measured_size || v.plan.size} · {v.measured_fps || v.plan.fps} fps{" "}
          {v.duration ? tr(" · 片长 ") + v.duration.toFixed(3) + tr(" 秒") : ""}
          {(v.finished || running(v)) && (
            <>
              {" "}
              {tr("· 渲染耗时")}{" "}
              {v.finished ? (
                Math.round(v.finished - (v.started || v.created))
              ) : (
                <RunningSeconds start={v.started || v.created} />
              )}{" "}
              s
            </>
          )}
        </span>
        {running(v) && (
          <>
            <Progress aria-label={tr("生成进度")} max={100} value={v.progress || 0} />
            {v.progress || 0}%
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void s.run(tr("正在取消…"), async () => {
                  await post(api(s.project) + "/stop/" + v.id);
                  await s.refresh();
                })
              }
            >
              {v.started ? tr("请求停止接收") : tr("取消排队")}
            </Button>
            {v.started && (
              <span className="text-xs text-muted-foreground">{tr("停止接收不保证引擎停止计算。")}</span>
            )}
          </>
        )}
        {v.file && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              s.select(v);
              after?.();
            }}
          >
            {v.plan.motion ? tr("并排审片") : tr("查看候选")}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            if (!s.dirty || confirm(tr("载入历史参数会覆盖当前草稿，继续吗？"))) {
              s.select(undefined);
              s.patch(v.plan);
              after?.();
            }
          }}
        >
          {tr("载入参数")}
        </Button>
      </div>
      {v.error && <p className="break-words text-destructive">{tr(v.error)}</p>}
      <Downloads s={s} v={v} label={"V" + number} />
      <details>
        <summary className="cursor-pointer text-muted-foreground">{tr("任务与素材记录")}</summary>
        <div className="space-y-2 break-words py-2">
          {v.task && (
            <Link
              className="inline-flex rounded-md border px-3 py-1 hover:bg-muted"
              href={
                "/usage?" +
                new URLSearchParams({ panel: "queue", u_project: s.project, task: v.task }).toString()
              }
            >
              {tr("查看关联任务")}
            </Link>
          )}
          <p className="text-muted-foreground">{tr("最终生成提示词")}</p>
          <p className="whitespace-pre-wrap">{generationPrompt(v.plan, v.include_markers)}</p>
          <p>
            {v.plan.actor} · {v.plan.size} · {v.plan.frames} {tr("帧")} · {v.plan.fps} fps
          </p>
          {referenceList(v, s.desk).map((item, i) => (
            <p key={i}>{item}</p>
          ))}
          <details>
            <summary>{tr("查看完整请求参数")}</summary>
            <pre className="whitespace-pre-wrap break-all">{JSON.stringify(v, null, 2)}</pre>
          </details>
        </div>
      </details>
    </div>
  );
}
function download(s: Studio, path: string, suffix: string) {
  return s.run(tr("正在下载…"), async () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await media(s.project, path));
    a.download = s.target + "-" + suffix + "." + (path.split(".").pop() || "mp4");
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  });
}

function ExportPicker({ s, edit }: { s: Studio; edit: () => void }) {
  const list = versionsFor(s.versions, s.plan);
  const source = s.shot?.generated_assets?.video_clip;
  const [id, choose] = useState(s.selected?.id ?? (source ? "" : list.find((v) => v.file)?.id));
  const v = list.find((item) => item.id === id);
  const label = "V" + (list.length - list.findIndex((item) => item.id === id));
  return (
    <DialogBody spacing={4}>
      <div className="flex flex-wrap items-center gap-2">
        <CutExport s={s} />
        <DeliveryHistory s={s} />
      </div>
      <label className="grid gap-2 text-sm">
        {tr("单独导出")}
        <NativeSelect className="w-full" value={id} onChange={(e) => choose(e.target.value)}>
          {source && <option value="">{tr("当前剪辑素材")}</option>}
          {list.map(
            (item, i) =>
              item.file && (
                <option key={item.id} value={item.id}>
                  V{list.length - i} · {item.duration?.toFixed(2)} s{" "}
                  {isAdopted(item, s.shot?.current_version) ? tr("已选用") : ""}
                </option>
              ),
          )}
        </NativeSelect>
      </label>
      {!id && source && (
        <Button disabled={!!s.busy} onClick={() => void download(s, source, tr("剪辑素材"))}>
          <Download />
          {tr("下载当前素材")}
        </Button>
      )}
      {v && (
        <>
          <Downloads s={s} v={v} label={label} />
          <Publish key={v.id} s={s} v={v} />
        </>
      )}
      {s.message && !s.busy && <p role="status">{s.message}</p>}
      {s.busy && <p role="status">{s.busy}</p>}
      {s.error && (
        <p className="text-destructive" role="alert">
          {s.error}
        </p>
      )}
      {s.desk.shots.some((item) => item.episode === s.plan.episode && item.generated_assets?.video_clip) && (
        <div className="border-t pt-3">
          <Button variant="outline" onClick={() => edit()}>
            <Film />
            {tr("前往剪辑导出整条作品")}
          </Button>
        </div>
      )}
    </DialogBody>
  );
}

function Publish({ s, v }: { s: Studio; v: Version }) {
  const last = v.exports?.at(-1);
  const [crop, setCrop] = useState(last?.crop ?? false);
  const [trim, setTrim] = useState(!v.plan.motion && v.frames > v.plan.frames && !!last?.trim);
  const [original, setOriginal] = useState(!!v.plan.motion && (last?.original ?? v.plan.audio === "forced"));
  const [approved, approve] = useState(false);
  const length = original
    ? last?.original && last.seconds
      ? last.seconds.toFixed(3) + tr(" 秒")
      : tr("以动作片时长为准")
    : trim
      ? (v.plan.frames / v.plan.fps).toFixed(3) + tr(" 秒")
      : v.duration?.toFixed(3) + tr(" 秒");
  const [w, h] = (v.measured_size || v.plan.size).split("x").map(Number);
  const size = crop
    ? [Math.floor(Math.min(w, (h * 9) / 16) / 2) * 2, Math.floor(Math.min(h, (w * 16) / 9) / 2) * 2]
    : [w, h];
  return (
    <form
      className="flex shrink-0 flex-wrap items-center gap-3 border-t p-3 text-xs"
      onSubmit={(e) => {
        e.preventDefault();
        if (!approved) return;
        void s.publish(
          new URLSearchParams({
            intent: "export",
            crop: String(crop),
            original: String(original),
            trim: String(trim),
          }),
          v,
        );
      }}
    >
      {v.frames < v.plan.frames && !v.plan.motion && (
        <p className="w-full text-warn">{tr("实际帧数少于请求，请检查片尾。")}</p>
      )}
      {v.frames > v.plan.frames && !v.plan.motion && (
        <p className="w-full text-warn">
          {tr("多出帧数")} · {v.frames - v.plan.frames} /{" "}
          {((v.frames - v.plan.frames) / (v.measured_fps || v.plan.fps)).toFixed(3)} s ·{" "}
          {tr("要将裁尾用于剪辑，请勾选裁尾，再另存并选用处理版。")}
        </p>
      )}
      <p className="w-full">
        {tr("请求")} {v.plan.frames} {tr("帧 · 实际")} {v.frames} {tr("帧 ·")} {v.duration?.toFixed(3)}{" "}
        {tr("s · 生成")} {w}×{h} {tr("→ 预计导出")} {size.join("×")} · {length}
        {last && " · " + tr("已导出") + " × " + v.exports?.length}
      </p>
      <label>
        <input
          type="checkbox"
          checked={crop}
          onChange={(e) => {
            setCrop(e.target.checked);
            approve(false);
          }}
        />{" "}
        {tr("居中裁成 9∶16")}
      </label>
      {v.plan.motion ? (
        <label>
          <input
            name="original"
            type="checkbox"
            checked={original}
            onChange={(e) => {
              setOriginal(e.target.checked);
              approve(false);
            }}
          />{" "}
          {tr("沿用动作片原声和时长")}
        </label>
      ) : (
        v.frames > v.plan.frames && (
          <label>
            <input
              name="trim"
              type="checkbox"
              checked={trim}
              onChange={(e) => {
                setTrim(e.target.checked);
                approve(false);
              }}
            />{" "}
            {tr("裁去多余片尾")}
          </label>
        )
      )}
      <label>
        <input required type="checkbox" checked={approved} onChange={(e) => approve(e.target.checked)} />{" "}
        {tr("已核对画面与声音")}
      </label>
      {(original || trim || crop) && (
        <Button
          type="button"
          disabled={s.dirty || !approved || !!s.busy}
          variant="secondary"
          onClick={() =>
            void s.publish(
              new URLSearchParams({
                intent: "both",
                crop: String(crop),
                original: String(original),
                trim: String(trim),
              }),
              v,
            )
          }
        >
          {tr("另存并选用处理版")}
        </Button>
      )}
      <Button type="submit" disabled={s.dirty || !approved || !!s.busy}>
        {s.dirty ? tr("请先保存或放弃修改") : s.multipart ? tr("导出此片段") : tr("导出视频")}
      </Button>
    </form>
  );
}

function ReviewLog({
  project,
  ticket,
  path,
  seek,
  time,
}: {
  project: string;
  ticket: string;
  path: string;
  seek: (n: number) => void;
  time: number;
}) {
  const endpoint = api(project) + "/notes/" + ticket;
  const [open, toggle] = useState(false),
    [text, type] = useState(""),
    [rev, bump] = useState(0),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  const notes = useLoad<{ text: string; seconds: number }[]>(open ? endpoint : "", rev);
  async function save() {
    lock(true);
    fail("");
    try {
      await post(endpoint, { text, seconds: time });
      type("");
      bump((n) => n + 1);
    } catch (e) {
      fail(errMsg(e));
    } finally {
      lock(false);
    }
  }
  return (
    <details className="st-review-notes mx-3 mb-2 text-xs" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary className="cursor-pointer text-muted-foreground">{tr("审片备注与媒体检查")}</summary>
      {open && (
        <div className="relative mt-2 max-h-52 space-y-2 overflow-auto rounded-lg border p-3">
          <p>{tr("未连接视觉审片模型，以下为媒体技术检查。")}</p>
          <MediaFacts project={project} path={path} seek={seek} />
          <div className="flex gap-2">
            <Input
              className="min-w-0 flex-1"
              placeholder={tr("记录当前画面的问题")}
              maxLength={500}
              value={text}
              onChange={(e) => type(e.target.value)}
            />
            <Button disabled={busy || !text.trim()} size="sm" onClick={() => void save()}>
              {tr("标记")} {time.toFixed(2)} s
            </Button>
          </div>
          {(error || notes.error) && <p role="alert">{error || notes.error}</p>}
          {notes.data?.map((n, i) => (
            <button
              key={i}
              className="block text-left break-words text-primary hover:underline"
              onClick={() => seek(n.seconds)}
            >
              {n.seconds.toFixed(3)} s · {n.text}
            </button>
          ))}
        </div>
      )}
    </details>
  );
}

function referenceList(v: Version, desk: Desk) {
  const p = v.plan;
  const ordered = pictures({ ...p, slots: p.slots ?? {} });
  return [
    ...(p.images ?? []).map(
      (path, i) =>
        tr("图 ") +
        (i + 1) +
        " · " +
        (ordered.find((x) => x.path === path)?.purpose ?? "") +
        " · " +
        mediaName(desk, path),
    ),
    p.motion && tr("动作片") + " · " + mediaName(desk, p.motion),
    p.voice && tr("独立声线") + " · " + mediaName(desk, p.voice),
  ].filter(Boolean);
}

function VersionDiff({ before, after, desk }: { before: Version; after: Version; desk: Desk }) {
  const fields = (v: Version) => {
    const p = v.plan;
    return [
      [tr("最终生成提示词"), generationPrompt(p, v.include_markers)],
      [tr("时间点与动作"), p.markers],
      [tr("本次将时间点与动作加入提示词"), v.include_markers ? "✓" : "—"],
      [tr("来源"), p.source],
      [tr("角色"), p.actor],
      [tr("场景"), p.scene],
      [tr("参考素材"), referenceList(v, desk).join("\n")],
      [
        tr("音轨"),
        ({ forced: tr("锁定原声"), generate: tr("生成声音"), none: tr("静音") } as Record<string, string>)[
          p.audio
        ] ?? p.audio,
      ],
      [tr("引擎"), p.engine],
      [tr("生成尺寸"), p.size],
      [tr("帧"), p.frames],
      ["fps", p.fps],
      [tr("种子"), p.seed],
      [tr("步数"), p.steps],
      ["CFG", p.cfg],
      [tr("实际尺寸"), v.measured_size],
      ["fps · " + tr("视频"), v.measured_fps],
      [tr("视频") + " · s", v.duration],
    ] as const;
  };
  const a = fields(before);
  const rows = fields(after).flatMap(([label, value], i) =>
    a[i][1] === value ? [] : [{ label, left: a[i][1], right: value }],
  );
  return (
    <div className="relative max-h-40 max-w-full overflow-auto py-1">
      {!rows.length && tr("两版参数相同")}
      {rows.map(({ label, left, right }) => (
        <div key={label} className="whitespace-pre-wrap break-all border-t py-1">
          <strong>{label}</strong>
          <p>
            {left === "" || left == null ? "—" : left} → {right === "" || right == null ? "—" : right}
          </p>
        </div>
      ))}
    </div>
  );
}

function Downloads({ s, v, label }: { s: Studio; v: Version; label: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {v.exports
        ?.slice()
        .reverse()
        .map((x, i) => (
          <Button
            key={x.file}
            variant="outline"
            className="h-auto max-w-full whitespace-normal"
            size="xs"
            onClick={() => void download(s, x.file, label + "-" + (v.exports!.length - i))}
          >
            <Download />
            {tr("下载")} {label} · {tr("导出")} #{v.exports!.length - i} ·{" "}
            {x.seconds
              ? x.seconds.toFixed(3) + " s · " + x.size + (x.fps ? " · " + x.fps + " fps" : "")
              : new Date(x.at * 1000).toLocaleString()}
          </Button>
        ))}
    </div>
  );
}

function SaveAs({ s }: { s: Studio }) {
  const [name, rename] = useState("");
  const [busy, start] = useState(false);
  const [error, fail] = useState("");
  if (!s.shot) return null;
  async function save() {
    if (busy || !name.trim() || s.dirty) return;
    start(true);
    fail("");
    try {
      const result = await post<{ name: string }>(api(s.project) + "/save-clip-as", {
        title: name.trim(),
        episode: s.plan.episode,
        unit: s.plan.unit,
      });
      location.assign(home(result.name));
    } catch (e) {
      fail(tr(errMsg(e)));
      start(false);
    }
  }
  return (
    <details className="rounded-lg border p-3 text-sm">
      <summary className="cursor-pointer font-medium">{tr("片段另存为作品")}</summary>
      <p className="my-2 text-xs text-muted-foreground">
        {tr("复制本段素材、参数、已有视频、审片和单段成片。原作品保留，历史费用不重复计算。")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Input
          className="min-w-36 flex-1"
          aria-label={tr("作品名称")}
          placeholder={tr("作品名称")}
          maxLength={80}
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
        <Button disabled={busy || !!s.busy || s.dirty || !name.trim()} onClick={() => void save()}>
          {busy ? tr("正在复制…") : tr("另存并打开")}
        </Button>
      </div>
      {(error || s.dirty) && <p role="alert">{error || tr("请先保存或放弃修改")}</p>}
    </details>
  );
}
