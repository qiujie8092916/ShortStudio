import { Textarea } from "@/components/ui/textarea";
import { useWorkspace } from "@/components/shorts/StudioContext";
import { takeLabel } from "@/components/shorts/cutModel";
import { NativeSelect } from "@/components/ui/native-select";
import { itemsOf } from "./timeline-view";
import { CueEditor, validTrack, type Track } from "./CueEditor";
import { tr } from "@/i18n/studioText";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLeaveGuard } from "@/components/shared/edit-unit/LeaveGuard";
import { API } from "@/api";
import { Button } from "@/components/ui/button";
import type { EditClip, EditTimelineReadout, ProjectBgm } from "@/types/edit-timeline";
import { errMsg } from "@/utils/async";

const bgmLabels = {
  start: "时间线起点 (s)",
  volume: "音量 (%)",
  source_in: "素材入点 (s)",
  source_out: "素材出点 (s)",
  fade_in: "淡入 (s)",
  fade_out: "淡出 (s)",
} as const;
type Change = Record<string, unknown>;
const field = "mt-1 w-full min-w-0 rounded border border-border bg-background p-1.5 text-foreground";

interface Props {
  project: string;
  clip: EditClip;
  timeline: EditTimelineReadout;
  onEdited: () => void;
  onPending: (value: boolean) => void;
  onDiscard: () => void;
}

export function ClipControls({
  project,
  clip,
  timeline,
  onEdited,
  onPending,
  onDiscard,
  onMusic,
}: Props & { onMusic: (id: string) => void }) {
  const { t } = useTranslation("dashboard");

  const [cues, setCues] = useState<Track>(clip.cues ?? []);
  const [tracks, setTracks] = useState<ProjectBgm[] | null>(null);
  const [gain, setGain] = useState(25);
  const [transition, setTransition] = useState(clip.transition_to_next?.type ?? "");
  const index = timeline.clips.findIndex((x) => x.id === clip.id);
  const next = timeline.clips[index + 1];
  const full = clip.source_duration ?? clip.duration;
  const start = clip.trim?.source_in ?? 0;
  const end = clip.trim?.source_out ?? full;

  const { commit, busy, error, setError } = useTimelineCommit({ project, timeline, onEdited });
  async function music() {
    setError("");
    try {
      setTracks((await API.listTimelineMusic(project)).bgm);
    } catch (cause) {
      setError(errMsg(cause));
    }
  }

  const form = useTimelineForm(
    { onPending, onDiscard },
    busy,
    transition !== (clip.transition_to_next?.type ?? "") ||
      JSON.stringify(cues) !== JSON.stringify(clip.cues ?? []),
    async (element) => {
      const form = new FormData(element);
      const num = (name: string) => Number(form.get(name));
      const a = num("start"),
        b = num("end"),
        volume = num("gain") / 100;
      if (b <= a || b > full) return setError(t("cut_invalid"));
      const changes: Change[] = [];
      if (a !== start || b !== end)
        changes.push({
          op: "set_trim",
          clip: clip.id,
          trim: a === 0 && b === full ? null : { source_in: a, source_out: b },
        });
      const rawCaption = form.get("caption");
    const caption = typeof rawCaption === "string" ? rawCaption.trim() : "";
      if (!validTrack(cues, b - a + num("hold"))) return setError(tr("字幕时间无效"));
      if (caption !== (clip.caption ?? "") || JSON.stringify(cues) !== JSON.stringify(clip.cues ?? []))
        changes.push({
          op: "set_caption",
          clip: clip.id,
          caption: cues.length ? null : caption || null,
          ...(cues.length ? { cues } : {}),
        });
      if (num("hold") !== clip.hold) changes.push({ op: "set_hold", clip: clip.id, hold: num("hold") });
      if (volume !== clip.source_volume) changes.push({ op: "set_volume", clip: clip.id, volume });
      if (
        next &&
        (transition !== (clip.transition_to_next?.type ?? "") ||
          (transition && num("seconds") !== clip.transition_to_next?.duration))
      ) {
        changes.push({
          op: "set_transition",
          clip: clip.id,
          transition: transition ? { type: transition, duration: num("seconds") } : null,
        });
      }
      if (!changes.length) return setError(t("cut_unchanged"));
      return commit(changes);
    },
  );
  return (
    <fieldset disabled={busy} className="mb-4 grid min-w-0 gap-2 border-b border-border pb-4 text-xs">
      <strong>{t("cut_controls")}</strong>
      <div className="flex flex-wrap gap-1">
        <Button
          size="sm"
          variant="outline"
          disabled={!index || form.dirty}
          onClick={() =>
            void commit([{ op: "move", clip: clip.id, after: timeline.clips[index - 2]?.id ?? null }])
          }
        >
          {t("cut_earlier")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!next || form.dirty}
          onClick={() => void commit([{ op: "move", clip: clip.id, after: next.id }])}
        >
          {t("cut_later")}
        </Button>
      </div>
      <form className="grid grid-cols-2 gap-2" {...form.props}>
        <label>
          {t("cut_start")}
          <input
            className={field}
            type="number"
            name="start"
            required
            step="any"
            min={0}
            max={full}
            defaultValue={start}
          />
        </label>
        <label>
          {t("cut_end")}
          <input
            className={field}
            type="number"
            name="end"
            required
            step="any"
            min={0}
            max={full}
            defaultValue={end}
          />
        </label>
        <label>
          {tr("尾帧定格（秒）")}
          <input
            className={field}
            type="number"
            name="hold"
            required
            step="any"
            min={0}
            max={10}
            defaultValue={clip.hold}
          />
        </label>
        <label>
          {t("cut_gain")}
          <input
            className={field}
            type="number"
            name="gain"
            required
            step="any"
            min={0}
            max={100}
            defaultValue={clip.source_volume * 100}
          />
        </label>
        <label className="col-span-2">
          {tr("片段字幕")}
          <Textarea
            name="caption"
            disabled={!!cues.length}
            maxLength={180}
            className="mt-1 min-w-0 border-border bg-background text-foreground"
            defaultValue={clip.caption ?? ""}
            placeholder={tr("覆盖本段字幕，留空使用原字幕")}
          />
        </label>
        <CueEditor items={cues} change={setCues} seconds={clip.duration} fail={setError} />
        {next && (
          <>
            <label>
              {t("cut_transition")}
              <select className={field} value={transition} onChange={(e) => setTransition(e.target.value)}>
                <option value="">{t("cut_hard")}</option>
                <option value="dissolve">{t("cut_blend")}</option>
                <option value="fade_black">{t("cut_black")}</option>
                <option value="fade_white">{t("cut_white")}</option>
                {transition && !["dissolve", "fade_black", "fade_white"].includes(transition) && (
                  <option value={transition}>{transition}</option>
                )}
              </select>
            </label>
            <label>
              {t("cut_seconds")}
              <input
                className={field}
                disabled={!transition}
                type="number"
                required
                name="seconds"
                min={0.1}
                max={2}
                step="any"
                defaultValue={clip.transition_to_next?.duration ?? 0.3}
              />
            </label>
          </>
        )}
        <Button className="col-span-2" size="sm" type="submit">
          {t("cut_apply")}
        </Button>
        {form.dirty && (
          <Button className="col-span-2" size="sm" type="button" variant="outline" onClick={onDiscard}>
            {tr("放弃修改")}
          </Button>
        )}
      </form>
      <Button size="sm" disabled={form.dirty} variant="outline" onClick={() => void music()}>
        {t("cut_music")}
      </Button>
      {tracks && (
        <div className="grid gap-1">
          <label>
            BGM %
            <input
              className={field}
              type="number"
              min={0}
              max={100}
              value={gain}
              onChange={(e) => setGain(Math.max(0, Math.min(100, Number(e.target.value))))}
            />
          </label>
          {!tracks.length && <p>{t("edit_view_bgm_track_empty")}</p>}
          {tracks.map((track) => (
            <Button
              key={track.id}
              disabled={form.dirty}
              className="justify-start truncate"
              size="sm"
              variant="outline"
              onClick={() =>
                void commit([
                  {
                    op: "insert_bgm",
                    bgm_id: track.id,
                    start: clip.start,
                    source_out: Math.min(track.duration, timeline.duration - clip.start),
                    volume: gain / 100,
                    fade_in: 0,
                    fade_out: 0,
                  },
                ])
              }
            >
              + {track.name}
            </Button>
          ))}
          {timeline.bgm.map((track) => (
            <Button
              key={track.id}
              size="sm"
              variant="outline"
              disabled={form.dirty}
              onClick={() => onMusic("bgm-" + track.id)}
              className="justify-start"
            >
              <span className="truncate">
                {tr("配乐 ·")} {track.name ?? track.bgm_id} · {track.start}s
              </span>
            </Button>
          ))}
        </div>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {tr(error)}
        </p>
      )}
    </fieldset>
  );
}

export function BgmControls({
  project,
  timeline,
  track,
  onEdited,
  onPending,
  onDiscard,
}: Omit<Props, "clip"> & { track: EditTimelineReadout["bgm"][number] }) {
  const { commit, busy, error, setError } = useTimelineCommit({ project, timeline, onEdited });

  const form = useTimelineForm({ onPending, onDiscard }, busy, false, async (element) => {
    const data = new FormData(element);
    const settings = Object.fromEntries(
      Object.entries(bgmLabels).map(([key]) => [key, Number(data.get(key))]),
    );
    if (
      settings.source_in >= settings.source_out ||
      settings.fade_in + settings.fade_out > settings.source_out - settings.source_in + 1e-6
    ) {
      return setError(tr("请核对配乐入出点与淡入淡出时长"));
    }
    return commit([{ op: "set_bgm", clip: track.id, ...settings, volume: settings.volume / 100 }]);
  });
  return (
    <fieldset disabled={busy} className="mb-3 grid min-w-0 gap-2 text-xs">
      <strong className="break-all">
        {tr("配乐 ·")} {track.name ?? track.bgm_id}
      </strong>
      <form className="grid grid-cols-2 gap-2" {...form.props}>
        {(Object.keys(bgmLabels) as (keyof typeof bgmLabels)[]).map((key) => (
          <label key={key}>
            {tr(bgmLabels[key])}
            <input
              className={field}
              type="number"
              name={key}
              min={0}
              step="any"
              required
              max={key === "volume" ? 100 : undefined}
              defaultValue={track[key] * (key === "volume" ? 100 : 1)}
            />
          </label>
        ))}
        {track.start + track.source_out - track.source_in > timeline.duration + 0.0005 && (
          <p className="col-span-2 text-muted-foreground">{tr("超出时间线时会截断，并在末尾自动淡出。")}</p>
        )}
        <Button type="submit" size="sm">
          {tr("应用配乐")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={form.dirty}
          onClick={() => void commit([{ op: "delete_bgm", clip: track.id }])}
        >
          {tr("移除配乐")}
        </Button>
        {form.dirty && (
          <Button className="col-span-2" size="sm" type="button" variant="outline" onClick={onDiscard}>
            {tr("放弃修改")}
          </Button>
        )}
      </form>
      {error && (
        <p role="alert" className="text-destructive">
          {tr(error)}
        </p>
      )}
    </fieldset>
  );
}

function useTimelineCommit({
  project,
  timeline,
  onEdited,
}: Pick<Props, "project" | "timeline" | "onEdited">) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return { busy, error, setError, commit };
  async function commit(changes: Change[]) {
    if (busy || !changes.length) return false;
    setBusy(true);
    setError("");
    try {
      await API.applyTimelineChanges(project, timeline.timeline.id, timeline.revision, changes);
      onEdited();
      return true;
    } catch (cause) {
      setError(errMsg(cause));
      return false;
    } finally {
      setBusy(false);
    }
  }
}

function useTimelineForm(
  { onPending, onDiscard }: Pick<Props, "onPending" | "onDiscard">,
  busy: boolean,
  changed: boolean,
  apply: (element: HTMLFormElement) => Promise<boolean | void>,
) {
  const ref = useRef<HTMLFormElement>(null);
  const [modified, setModified] = useState(false);
  const dirty = changed || modified;
  useLayoutEffect(() => {
    onPending(dirty || busy);
    return () => onPending(false);
  }, [onPending, dirty, busy]);
  const save = async () => {
    const element = ref.current;
    if (!element || busy || !element.reportValidity()) return false;
    return (await apply(element)) === true;
  };
  useLeaveGuard({ scope: "timeline", dirty, saving: busy, save, discard: onDiscard, title: tr("剪辑修改") });
  return {
    dirty,
    props: {
      ref,
      onChange: (event: React.FormEvent<HTMLFormElement>) => {
        const fields = event.currentTarget.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
          "input[name],textarea[name]",
        );
        setModified(
          Array.from(fields).some((input) => !input.disabled && input.value !== input.defaultValue),
        );
      },
      onSubmit: (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        void save();
      },
    },
  };
}

export function TimelineMembership({
  script,
  selectClip,
  pending,
  clip,
  ...props
}: Pick<Props, "project" | "timeline" | "onEdited"> & {
  script: unknown;
  selectClip: (item: EditClip) => void;
  pending: boolean;
  clip?: EditClip;
}) {
  const { commit, busy, error } = useTimelineCommit(props);
  const clips = props.timeline.clips;

  const all = itemsOf(script);
  const label = (unit: string) =>
    tr("片段 ") + String(all.findIndex((item) => item.id === unit) + 1).padStart(2, "0");

  const disabled = busy || pending;

  return (
    <div className="mb-3 space-y-3 text-xs">
      <label className="grid gap-1.5 font-medium">
        {tr("方案中的片段")} · {clips.length}
        <NativeSelect
          value={clip?.id ?? ""}
          disabled={disabled}
          onChange={(e) => {
            const item = clips.find((c) => c.id === e.target.value);
            if (item) selectClip(item);
          }}
        >
          <option value="" disabled>
            {tr("选择片段进行剪辑")}
          </option>
          {clips.map((item, i) => (
            <option key={item.id} value={item.id}>
              {i + 1}. {label(item.unit_id)} · {item.start.toFixed(2)} s
            </option>
          ))}
        </NativeSelect>
      </label>
      {clip && (
        <ClipTake
          episode={props.timeline.timeline.episode}
          key={clip.id}
          clip={clip}
          disabled={disabled}
          apply={(take) => commit([{ op: "set_take", clip: clip.id, take }])}
        />
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {tr(error)}
        </p>
      )}
    </div>
  );
}

function ClipTake({
  clip,
  episode,
  disabled,
  apply,
}: {
  clip: EditClip;
  episode: number;
  disabled: boolean;
  apply: (take: string | null) => Promise<boolean>;
}) {
  const studio = useWorkspace()?.studio;
  const [choice, choose] = useState(clip.take ?? "");
  if (!studio) return null;
  const versions = studio.versions.filter((v) => v.plan.episode === episode && v.plan.unit === clip.unit_id);
  const current = studio.desk.shots.find(
    (s) => s.episode === episode && s.unit_id === clip.unit_id,
  )?.current_version;
  const active = takeLabel(versions, episode, { ...clip, take: null, video_version: current ?? null });
  const options = versions.flatMap((v, i) => {
    const name = "V" + (versions.length - i);
    const result = v.file
      ? [{ id: v.id, label: name + " · " + tr("原始候选") + " · " + v.duration?.toFixed(2) + " s" }]
      : [];
    v.exports?.forEach((x, j) => {
      const match = /^source\/shorts\/cut-([0-9a-f]{32})\.mp4$/.exec(x.file);
      if (match)
        result.push({
          id: v.id + ":" + match[1],
          label:
            name +
            " · " +
            tr("导出") +
            " #" +
            (j + 1) +
            " · " +
            (x.seconds?.toFixed(2) ?? "–") +
            " s" +
            (x.original ? " · " + tr("原声") : ""),
        });
    });
    return result;
  });
  if (!options.length && !clip.take)
    return (
      <p className="text-muted-foreground">
        {tr("当前剪辑素材")} · {tr("暂无生成版本")}
      </p>
    );
  return (
    <section className="grid gap-1.5 rounded-lg border bg-muted/20 p-2">
      <label className="grid gap-1.5 font-medium">
        {tr("片段版本")}
        <NativeSelect
          data-take-picker
          disabled={disabled}
          value={choice}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">
            {tr("跟随创作页选用")} {active && "· " + active}
          </option>
          {clip.take && !options.some((x) => x.id === clip.take) && (
            <option disabled value={clip.take}>
              {tr("该版本不可用，请刷新后重新选择。")}
            </option>
          )}
          {options.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </NativeSelect>
      </label>
      <p className="text-muted-foreground">{tr("仅替换当前方案的这一段，保留剪点和字幕。")}</p>
      {choice !== (clip.take ?? "") && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={disabled} onClick={() => void apply(choice || null)}>
            {tr("应用版本")}
          </Button>
          <Button size="sm" variant="ghost" disabled={disabled} onClick={() => choose(clip.take ?? "")}>
            {tr("取消")}
          </Button>
        </div>
      )}
    </section>
  );
}
