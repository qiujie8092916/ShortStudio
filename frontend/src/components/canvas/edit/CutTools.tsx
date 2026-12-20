import { createContext, useContext, useRef, useState } from "react";
import { Undo2, Redo2, Trash2, Scissors, Copy, Magnet, FolderOpen, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tr } from "@/i18n/studioText";
import { errMsg } from "@/utils/async";
import { post } from "@/components/shorts/studio";
import type { EditClip, EditTimelineReadout } from "@/types/edit-timeline";
export type Operation = Record<string, unknown>;
import type { AudioPlacement } from "./preview-tracks";
import { API } from "@/api";

export const timelineApi = (project: string, id: string) =>
  "/projects/" + encodeURIComponent(project) + "/edit-timelines/" + encodeURIComponent(id);

type History = { expected: number; undo: number[]; redo: number[] };
export function useCutTools(
  project: string,
  cut: EditTimelineReadout,
  selected: EditClip | undefined,
  time: number,
  pending: boolean,
  edited: () => void,
  select: (id: string) => void,
  audioUrl: (item: AudioPlacement) => string | null,
) {
  const [zoom, scale] = useState(1);
  const [snap, magnet] = useState(true);
  const [bin, toggle] = useState(false);
  const [history, update] = useState<History>({ expected: cut.revision, undo: [], redo: [] });
  const current =
    history.expected === cut.revision ? history : { expected: cut.revision, undo: [], redo: [] };
  const [error, fail] = useState("");
  const [busy, set] = useState(false);
  const lock = useRef(false);
  const disabled = pending || busy;
  const id = cut.timeline.id;
  async function submit(ops: Operation[], direction?: "undo" | "redo") {
    if (lock.current || pending) return false;
    lock.current = true;
    set(true);
    fail("");
    try {
      const rev = cut.revision;
      if (direction) {
        const dest = current[direction].at(-1);
        if (!dest) return false;
        const result = await post<{ revision: number }>(timelineApi(project, id) + "/restore", {
          revision: dest,
          expected_revision: rev,
        });
        update({
          expected: result.revision,
          undo: direction === "undo" ? current.undo.slice(0, -1) : [...current.undo, rev],
          redo: direction === "redo" ? current.redo.slice(0, -1) : [...current.redo, rev],
        });
      } else {
        await API.applyTimelineChanges(project, id, rev, ops);
        update({ expected: rev + 1, undo: [...current.undo, rev], redo: [] });
      }
      edited();
      return true;
    } catch (e) {
      fail(tr(errMsg(e)));
      return false;
    } finally {
      lock.current = false;
      set(false);
    }
  }
  function onFormSaved() {
    update({ expected: cut.revision + 1, undo: [...current.undo, cut.revision], redo: [] });
    edited();
  }
  function snapTo(value: number, radius: number) {
    const points = [
      0,
      cut.duration,
      ...cut.clips.map((x) => x.start),
      ...cut.bgm.flatMap((x) => [x.start, x.end]),
    ];
    if (!snap) return value;
    const nearest = points.reduce((best, p) => (Math.abs(value - p) < Math.abs(value - best) ? p : best));
    return Math.abs(nearest - value) < radius ? nearest : value;
  }
  function drop(e: React.DragEvent, anchor: string | null) {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    const text = e.dataTransfer.getData("application/x-studio-unit");
    if (text) {
      try {
        const info = JSON.parse(text) as { unit?: unknown; take?: unknown };
        if (typeof info.unit !== "string" || (info.take != null && typeof info.take !== "string")) {
          fail(tr("无法读取素材"));
          return;
        }
        void submit([{ op: "insert", unit_id: info.unit, take: info.take, after: anchor }]);
      } catch {
        fail(tr("无法读取素材"));
      }
      return;
    }
    const moving = e.dataTransfer.getData("application/x-studio-clip");
    if (moving && moving !== anchor && cut.clips.some((x) => x.id === moving))
      void submit([{ op: "move", clip: moving, after: anchor }]);
  }
  function menu(clip: EditClip) {
    if (disabled) return;
    select(clip.id);
    requestAnimationFrame(() => {
      const picker = document.querySelector<HTMLSelectElement>("[data-take-picker]");
      picker?.scrollIntoView({ block: "nearest" });
      picker?.focus();
      try {
        picker?.showPicker?.();
      } catch {
        /* Keyboard selection remains available. */
      }
    });
  }
  const [drag, report] = useState("");
  function trim(e: React.PointerEvent<HTMLElement>, clip: EditClip, edge: "left" | "right") {
    e.stopPropagation();
    e.preventDefault();
    if (disabled || !clip.source_duration || clip.status !== "ready") return;
    const width = e.currentTarget.parentElement!.getBoundingClientRect().width;
    const from = e.clientX;
    const valid = clip.trim?.basis_version === clip.video_version;
    const start = valid ? clip.trim!.source_in : 0,
      end = valid ? clip.trim!.source_out : clip.source_duration;
    const seconds = clip.duration / width;
    const range = (x: number) => {
      let d = (x - from) * seconds;
      const mark = clip.start + (edge === "right" ? clip.duration : 0);
      if (snap && Math.abs(mark + d - time) < seconds * 6) d = time - mark;
      const a = edge === "left" ? Math.max(0, Math.min(end - 0.1, start + d)) : start;
      const b = edge === "right" ? Math.min(clip.source_duration!, Math.max(start + 0.1, end + d)) : end;
      return { source_in: +a.toFixed(4), source_out: +b.toFixed(4) };
    };
    const move = (ev: PointerEvent) => {
      const r = range(ev.clientX);
      report(r.source_in.toFixed(2) + " – " + r.source_out.toFixed(2) + " s");
    };
    const clear = () => {
      report("");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", clear);
    };
    const finish = (ev: PointerEvent) => {
      clear();
      if (Math.abs(ev.clientX - from) < 3) return;
      const r = range(ev.clientX);
      if (clip.cues?.some((q) => q.end_ms > (r.source_out - r.source_in + clip.hold) * 1000)) {
        fail(tr("请先调整超出范围的字幕"));
        return;
      }
      void submit([{ op: "set_trim", clip: clip.id, trim: r }]);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", clear);
  }
  const target = cut.clips.find((c) => time >= c.start && time < c.start + c.duration);
  const canSplit =
    target &&
    target.status === "ready" &&
    time - target.start >= 0.1 &&
    target.start + target.duration - target.hold - time >= 0.1;
  const toolbar = (
    <div className="flex flex-wrap items-center gap-1 pb-1 text-xs">
      <Button size="sm" variant="outline" className="st-bin-trigger" onClick={() => toggle(!bin)}>
        <FolderOpen />
        {tr("素材")}
      </Button>
      <ToolAction title="撤销" icon={Undo2} run={() => void submit([], "undo")} off={disabled || !current.undo.length} />
      <ToolAction title="重做" icon={Redo2} run={() => void submit([], "redo")} off={disabled || !current.redo.length} />
      <span className="mx-1 h-4 border-l" />
      <ToolAction title="在播放位置分割" icon={Scissors} off={disabled || !canSplit} run={() => {
        if (target) void submit([{ op: "split", clip: target.id, offset: time - target.start }]);
      }} />
      <ToolAction title="复制片段" icon={Copy} off={disabled || !selected} run={() => {
        if (selected) void submit([{ op: "duplicate", clip: selected.id }]);
      }} />
      <ToolAction title="从方案移除" icon={Trash2} off={disabled || !selected || cut.clips.length < 2} run={() => {
        if (selected && confirm(tr("移除此处的片段及剪辑设置？作品和源视频会保留。"))) {
          void submit([{ op: "delete", clip: selected.id }]);
        }
      }} />
      <ToolAction title="吸附" icon={Magnet} run={() => magnet(!snap)} pressed={snap} />
      <span className="ml-auto tabular-nums">
        {drag || time.toFixed(2) + " / " + cut.duration.toFixed(2) + " s"}
      </span>
      <ToolAction title="缩小时间轴" icon={ZoomOut} run={() => scale(zoom / 2)} off={zoom <= 1} />
      <span>{zoom}×</span>
      <ToolAction title="放大时间轴" icon={ZoomIn} run={() => scale(zoom * 2)} off={zoom >= 16} />
      {error && (
        <p role="alert" className="basis-full text-destructive">
          {error}
        </p>
      )}
    </div>
  );
  return {
    audioUrl,
    toolbar,
    zoom,
    snapTo,
    drop,
    trim,
    disabled,
    submit,
    bin,
    toggle,
    menu,
    onFormSaved,
    cut,
  };
}
export const CutContext = createContext<ReturnType<typeof useCutTools> | null>(null);
export const useTools = () => useContext(CutContext);

function ToolAction({ title, icon: Icon, run, off, pressed }: {
  title: string;
  icon: typeof Copy;
  run: () => void;
  off?: boolean;
  pressed?: boolean;
}) {
  return (
    <Button type="button" variant={pressed ? "secondary" : "ghost"} size="icon-sm"
      title={tr(title)} aria-label={tr(title)} aria-pressed={pressed} disabled={off} onClick={run}>
      <Icon />
    </Button>
  );
}
