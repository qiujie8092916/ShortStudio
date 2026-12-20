import { useRef, useState } from "react";
import { useTools, type Operation } from "./CutTools";
import { X, Plus, Upload, Music, Image, Video, Library } from "lucide-react";
import { tr, clipName } from "@/i18n/studioText";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { useWorkspace } from "@/components/shorts/StudioContext";
import { api, mediaName } from "@/components/shorts/model";
import { post, useLoad } from "@/components/shorts/studio";
import { library, type Entry } from "@/components/shorts/catalog";
import { VideoPoster } from "@/components/shorts/TakeStrip";
import { postFileUpload } from "@/api/transport";
import { errMsg } from "@/utils/async";
import type { EditTimelineReadout } from "@/types/edit-timeline";

export type Commit = (ops: Operation[]) => Promise<boolean>;
type FileItem = { path: string; label: string; library_id?: string };
const image = /\.(png|webp|jpe?g)$/i;
const audio = /\.(mp3|wav|m4a)$/i;
const movie = /\.(mp4|webm|mov)$/i;
export function MediaBin({
  timeline,
  commit,
  disabled,
  at,
}: {
  timeline: EditTimelineReadout;
  commit: Commit;
  disabled: boolean;
  at: number;
}) {
  const s = useWorkspace()?.studio;
  const [tab, select] = useState("clips");
  const [seconds, duration] = useState("3");
  const [busy, start] = useState(false);
  const [error, fail] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [query, search] = useState("");
  const { data, error: libraryError } = useLoad<{ items: Entry[] }>(
    s && tab === "library" ? library + "/index?project=" + encodeURIComponent(s.project) : "",
  );
  const tools = useTools();
  if (!s) return null;
  const studio = s;
  const episode = timeline.timeline.episode;
  const shots = s.desk.shots.filter((x) => x.episode === episode);
  const included = new Set(timeline.clips.map((c) => c.unit_id));
  const after = timeline.clips.at(-1)?.id ?? null;
  const files: FileItem[] =
    tab === "library"
      ? (data?.items ?? [])
          .filter((x) => !x.archived)
          .flatMap((x) =>
            x.details.file
              ? [{ path: x.details.file, label: x.details.name, library_id: x.id }]
              : x.details.photos.map((photo) => ({
                  path: photo.path,
                  label: x.details.name + " · " + photo.angle,
                  library_id: x.id,
                })),
          )
      : s.desk.media
          .filter(
            (p) =>
              (tab === "image" ? image : tab === "audio" ? audio : movie).test(p) &&
              !p.startsWith("reference_videos/"),
          )
          .map((path) => ({ path, label: mediaName(studio.desk, path) }));
  async function add(file?: FileItem, upload?: File) {
    if (busy || disabled) return;
    start(true);
    fail("");
    try {
      const endpoint = api(studio.project);
      const item = upload
        ? { ...(await postFileUpload<{ path: string }>(endpoint + "/import", upload)), label: upload.name }
        : file!;
      const result = await post<{ unit?: string; music?: { id: string; duration_us: number } }>(
        endpoint + "/cut-media",
        {
          ...item,
          label: item.label.slice(0, 100),
          episode,
          duration: image.test(item.path) ? Number(seconds) : 3,
        },
      );
      if (result.music) {
        const begin = Math.max(0, Math.min(at, timeline.duration - 0.1));
        if (upload) await studio.reload();
        await commit([
          {
            op: "insert_bgm",
            bgm_id: result.music.id,
            start: begin,
            source_out: Math.min(timeline.duration - begin, result.music.duration_us / 1e6),
            volume: 0.5,
            fade_in: 0,
            fade_out: 0,
          },
        ]);
      } else if (result.unit) {
        await studio.reload();
        await commit([{ op: "insert", unit_id: result.unit, after }]);
        select("clips");
      }
    } catch (e) {
      fail(tr(errMsg(e)));
    } finally {
      start(false);
    }
  }
  return (
    <aside className="st-bin flex min-h-0 min-w-0 flex-col rounded-lg border bg-card p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <strong className="text-sm">{tr("项目素材")}</strong>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || disabled}
          onClick={() => input.current?.click()}
        >
          <Upload />
          {tr("导入")}
        </Button>
        <Button
          className="st-bin-trigger"
          size="icon-sm"
          variant="ghost"
          aria-label={tr("关闭")}
          onClick={() => tools?.toggle(false)}
        >
          <X />
        </Button>
      </div>
      <input
        hidden
        ref={input}
        type="file"
        accept=".mp4,.mov,.webm,.png,.jpg,.jpeg,.webp,.mp3,.wav,.m4a"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void add(undefined, file);
        }}
      />
      <div className="my-2 flex flex-wrap gap-1">
        {(
          [
            ["clips", "片段", Video],
            ["video", "视频", Video],
            ["image", "图片", Image],
            ["audio", "音频", Music],
            ["library", "资产库", Library],
          ] as const
        ).map(([id, name, Icon]) => (
          <Button
            key={id}
            size="xs"
            aria-pressed={tab === id}
            variant={tab === id ? "secondary" : "ghost"}
            onClick={() => {
              select(id);
              search("");
              fail("");
            }}
          >
            <Icon />
            {tr(name)}
          </Button>
        ))}
      </div>
      {["image", "library"].includes(tab) && (
        <label className="mb-2 flex items-center gap-2">
          {tr("静帧时长（秒）")}
          <Input
            className="w-20"
            min={0.5}
            max={60}
            step={0.5}
            type="number"
            value={seconds}
            onChange={(e) => duration(e.target.value)}
          />
        </label>
      )}
      {tab !== "clips" && (
        <Input
          className="mb-2"
          placeholder={tr("搜索素材")}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      <p className="mb-2 text-muted-foreground">
        {busy
          ? tr("正在导入…")
          : tab === "audio"
            ? tr("音频从播放位置加入配乐轨。")
            : tab === "clips"
              ? tr("点加号追加到末尾，或拖到时间轴。")
              : tr("添加到时间轴")}
      </p>
      {(error || libraryError) && (
        <p role="alert" className="text-destructive">
          {error || libraryError}
        </p>
      )}
      <div className="relative min-h-0 flex-1 space-y-2 overflow-y-auto">
        {tab === "clips"
          ? shots.map((shot, i) => (
              <BinClip
                key={shot.unit_id}
                index={i}
                unit={shot.unit_id}
                path={shot.generated_assets?.video_clip}
                included={included.has(shot.unit_id)}
                disabled={disabled || busy}
                commit={commit}
                after={after}
                episode={episode}
              />
            ))
          : files
              .filter((x) => x.label.toLowerCase().includes(query.toLowerCase()))
              .map((item) => (
                <div
                  className="flex items-center gap-2 rounded-md border px-2 py-1"
                  key={(item.library_id || "") + item.path}
                >
                  {audio.test(item.path) ? (
                    <Music className="size-4 shrink-0" />
                  ) : image.test(item.path) ? (
                    <Image className="size-4 shrink-0" />
                  ) : (
                    <Video className="size-4 shrink-0" />
                  )}
                  <span className="min-w-0 flex-1 truncate" title={item.label}>
                    {item.label}
                  </span>
                  <Button
                    size="icon-sm"
                    variant="outline"
                    aria-label={tr("添加到时间轴") + " " + item.label}
                    disabled={busy || disabled}
                    onClick={() => void add(item)}
                  >
                    <Plus />
                  </Button>
                </div>
              ))}
        {tab !== "clips" && !files.some((x) => x.label.toLowerCase().includes(query.toLowerCase())) && (
          <p className="text-muted-foreground">
            {tab === "library" && !data && !libraryError ? tr("正在加载…") : tr("暂无素材")}
          </p>
        )}
      </div>
    </aside>
  );
}
function BinClip({
  unit,
  path,
  index,
  episode,
  included,
  disabled,
  after,
  commit,
}: {
  unit: string;
  path?: string;
  index: number;
  episode: number;
  included: boolean;
  disabled: boolean;
  after: string | null;
  commit: Commit;
}) {
  const s = useWorkspace()!.studio;
  const versions = s.versions.filter((v) => v.plan.unit === unit && v.plan.episode === episode);
  const [chosen, set] = useState<string>();
  const take = chosen ?? (path ? "" : (versions.find((v) => v.file)?.id ?? ""));
  const source = take ? versions.find((x) => x.id === take)?.file : path;
  const title = clipName(index + 1);
  return (
    <div
      className="rounded-lg border p-2"
      draggable={!!source && !disabled}
      onDragStart={(e) =>
        e.dataTransfer.setData("application/x-studio-unit", JSON.stringify({ unit, take: take || null }))
      }
    >
      <div className="flex items-center gap-2">
        {source && (
          <div className="h-12 w-12 shrink-0">
            <VideoPoster project={s.project} path={source} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <strong>{title}</strong>
          <p className="text-muted-foreground">
            {included ? tr("已加入") : source ? tr("可添加") : tr("草稿 · 尚无视频")}
          </p>
        </div>
        <Button
          size="icon-sm"
          variant="outline"
          title={tr("添加到时间轴")}
          aria-label={tr("添加到时间轴") + " " + title}
          disabled={disabled || !source}
          onClick={() => void commit([{ op: "insert", unit_id: unit, take: take || null, after }])}
        >
          <Plus />
        </Button>
      </div>
      {versions.some((v) => v.file) && (
        <NativeSelect
          className="mt-1 text-xs"
          aria-label={title + " " + tr("生成版本")}
          value={take}
          onChange={(e) => set(e.target.value)}
        >
          {path && <option value="">{tr("当前剪辑素材")}</option>}
          {versions.map(
            (v, i) =>
              v.file && (
                <option key={v.id} value={v.id}>
                  V{versions.length - i} · {v.duration?.toFixed(2)} s
                </option>
              ),
          )}
        </NativeSelect>
      )}
    </div>
  );
}
