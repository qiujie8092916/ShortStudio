import { createContext, useContext } from "react";
import { Button } from "@/components/ui/button";
import { Bookmark } from "lucide-react";
import { tr } from "@/i18n/studioText";
import { useWorkspace } from "@/components/shorts/StudioContext";
import { api } from "@/components/shorts/model";
import { useLoad } from "@/components/shorts/studio";
import { useProjectsStore } from "@/stores/projects-store";
import { unitVideoPath } from "./timeline-view";
import type { EditClip } from "@/types/edit-timeline";

export const TimelineSources = createContext<{ clips: EditClip[]; episode: number; duration: number } | null>(
  null,
);

import { takeLabel, sourceFor, takePath } from "@/components/shorts/cutModel";
export function SourceNotes({
  clip,
  episode,
  seek,
  trimIgnored,
}: {
  clip: EditClip;
  episode: number;
  seek: (seconds: number) => void;
  trimIgnored: boolean;
}) {
  const studio = useWorkspace()?.studio;
  const source = studio && sourceFor(studio.versions, episode, clip);
  const notes = useLoad<{ text: string; seconds: number }[]>(
    source && studio ? api(studio.project) + "/notes/" + source.id : "",
    0,
  );
  if (!source) return null;
  if (notes.error) return <p className="text-xs text-destructive">{tr("无法加载审片标记")}</p>;
  if (!notes.data?.length) return null;
  const start = trimIgnored ? 0 : (clip.trim?.source_in ?? 0);
  const end = trimIgnored ? clip.source_duration : (clip.trim?.source_out ?? clip.source_duration);
  const processed = source.exports?.some((item) =>
    clip.take
      ? item.file === takePath(clip.take)
      : item.intent === "both" && item.version === clip.video_version,
  );
  return (
    <details className="mb-3 rounded-lg border bg-muted/40 p-2 text-xs">
      <summary className="cursor-pointer font-medium">
        <Bookmark className="mr-1 inline size-3.5" aria-hidden />
        {tr("原片审片标记")} · {notes.data.length}
      </summary>
      <ul className="mt-2 space-y-2">
        {notes.data.map((n, i) => {
          const outside = n.seconds < start || (end != null && n.seconds >= end);
          return (
            <li key={i} className="break-words">
              <Button
                size="xs"
                variant="outline"
                className="mr-2 font-mono"
                disabled={outside || processed}
                onClick={() => seek(clip.start + n.seconds - start)}
              >
                {n.seconds.toFixed(3)} s
              </Button>
              {n.text}
              {outside && !processed && (
                <span className="ml-1 text-muted-foreground">{tr("已在剪辑范围外")}</span>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

function ImportedSpec({
  target,
  project,
  unit,
  positions,
  edge,
  fps,
}: {
  project: string;
  unit: string;
  target: string;
  positions: number[];
  edge: number;
  fps: number;
}) {
  const { data, error } = useLoad<{ frames?: number; video_seconds?: number; size?: string; audio: boolean }>(
    api(project) + "/facts?summary_only=true&path=" + encodeURIComponent(unit),
  );
  const rate =
    data?.frames && data.video_seconds ? Number((data.frames / data.video_seconds).toFixed(3)) : undefined;
  if (!data && !error) return <p role="status">…</p>;
  if (!data?.size) return <p>{tr("部分素材缺少实测规格，请核对原片。")}</p>;
  const [width, height] = data.size.split("x").map(Number);
  const [outWidth, outHeight] = target.split("×").map(Number);
  return (
    <div className="text-xs text-muted-foreground">
      {Math.abs(width / height - outWidth / outHeight) > 0.005 && (
        <p className="text-warn">{tr("文件与画布比例不同，完整显示将留黑边。")}</p>
      )}
      <p>
        {tr("剪辑素材")} #{positions.join(", #")} · {data.size.replace("x", "×")}{" "}
        {rate && " · " + rate + " fps"} · {data.audio ? tr("音轨") : tr("静音")}
      </p>
      {Math.min(...data.size.split(/[x×]/i).map(Number)) < edge && (
        <p className="text-warn">{tr("素材将放大，原始细节不会增加。")}</p>
      )}
      {rate && Math.abs(rate - fps) > 0.001 && (
        <p className="text-warn">{tr("输出帧率与素材不同，将转换帧率。")}</p>
      )}
    </div>
  );
}

export function OutputSummary({ project }: { project: string }) {
  const timeline = useContext(TimelineSources);
  const studio = useWorkspace()?.studio;
  const data = useProjectsStore((s) => (s.currentProjectName === project ? s.currentProjectData : null));
  if (!timeline || !data || !studio || studio.project !== project) return null;
  const edge = data.cut_short_edge ?? 1080;
  const fps = data.cut_fps ?? 30;
  const ratio = data.aspect_ratio;
  const aspect =
    typeof ratio === "string"
      ? ratio
      : ratio && "reference_videos" in ratio && typeof ratio.reference_videos === "string"
        ? ratio.reference_videos
        : ["ad", "narration"].includes(data.content_mode ?? "narration")
          ? "9:16"
          : "16:9";
  const target =
    aspect === "9:16"
      ? edge + "×" + (edge * 16) / 9
      : aspect === "16:9"
        ? (edge * 16) / 9 + "×" + edge
        : tr("画面短边") + " " + edge + " px";
  const imported = new Map<string, number[]>();
  const specs = new Set<string>();
  let upscale = false,
    convert = false,
    unknown = false;
  for (const [index, clip] of timeline.clips.entries()) {
    function measure(path: string) {
      imported.set(path, [...(imported.get(path) ?? []), index + 1]);
    }
    const source = sourceFor(studio.versions, timeline.episode, clip);
    if (
      !source &&
      clip.status === "ready" &&
      studio.desk.shots.some(
        (shot) => shot.unit_id === clip.unit_id && shot.current_version === clip.video_version,
      )
    ) {
      measure(unitVideoPath(true, clip.unit_id));
      continue;
    }
    const processed = source?.exports?.find((item) =>
      clip.take
        ? item.file === takePath(clip.take)
        : item.intent === "both" && item.version === clip.video_version,
    );
    const size = processed ? processed.size : source?.measured_size;
    const rate = processed ? processed.fps : source?.measured_fps;
    if (!size || !rate) {
      const file = clip.take ? takePath(clip.take) : (processed?.file ?? source?.file);
      if (file) measure(file);
      else unknown = true;
      continue;
    }
    specs.add(size.replace(/x/i, "×") + " · " + rate + " fps");
    upscale ||= Math.min(...size.split(/[x×]/i).map(Number)) < edge;
    convert ||= Math.abs(rate - fps) > 0.001;
  }
  return (
    <section className="space-y-1 rounded-lg border bg-muted/40 p-3 text-sm">
      <strong>
        {tr("作品导出规格")} · {target} · {fps} fps · {timeline.duration.toFixed(3)} s
      </strong>
      <ol className="space-y-0.5 text-xs text-muted-foreground">
        {timeline.clips.map((clip, i) => {
          const index = studio.desk.shots
            .filter((item) => item.episode === timeline.episode)
            .findIndex((item) => item.unit_id === clip.unit_id);
          return (
            <li key={clip.id}>
              {i + 1}. {index < 0 ? clip.unit_id : tr("片段 ") + String(index + 1).padStart(2, "0")} ·{" "}
              {takeLabel(studio.versions, timeline.episode, clip) || tr("当前剪辑素材")} ·{" "}
              {clip.duration.toFixed(2)} s
            </li>
          );
        })}
      </ol>
      {[...imported].map(([unit, positions]) => (
        <ImportedSpec
          target={target}
          key={unit}
          positions={positions}
          project={project}
          unit={unit}
          edge={edge}
          fps={fps}
        />
      ))}
      {specs.size > 0 && (
        <p className="text-xs text-muted-foreground">
          {tr("剪辑素材")} · {[...specs].join(" / ")}
        </p>
      )}
      {upscale && <p className="text-xs text-warn">{tr("素材将放大，原始细节不会增加。")}</p>}
      {convert && <p className="text-xs text-warn">{tr("输出帧率与素材不同，将转换帧率。")}</p>}
      {unknown && <p className="text-xs text-muted-foreground">{tr("部分素材缺少实测规格，请核对原片。")}</p>}
    </section>
  );
}
