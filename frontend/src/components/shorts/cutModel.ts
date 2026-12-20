import type { EditClip, EditTimelineReadout } from "@/types/edit-timeline";
import { tr } from "@/i18n/studioText";
import { isAdopted, type Version } from "./model";

export type CutTarget = { episode: number; unit: string; take: string | null; label: string };
export function matches(clip: EditClip, target: CutTarget) {
  return clip.unit_id === target.unit && (clip.take ?? null) === target.take;
}
export function cutUrl(readout: EditTimelineReadout, clip?: EditClip) {
  const params = new URLSearchParams({ view: "edit", tl: readout.timeline.id });
  if (clip) params.set("t", String(clip.start));
  return "/episodes/" + readout.timeline.episode + "?" + params.toString();
}
export function nextName(name: string, names: string[]) {
  const base = name.trim().slice(0, 32);
  let result = base;
  for (let i = 2; names.includes(result); i++) result = base + " " + i;
  return result;
}
export function editScope(desk: { episodes: number[] }, count: number, hasUnit: boolean) {
  return count > 1 || (count === 1 && !hasUnit) || desk.episodes.length > 1;
}
export function takePath(take: string) {
  const [ticket, output] = take.split(":");
  return "source/shorts/" + (output ? "cut-" + output : ticket) + ".mp4";
}

export function sourceFor(versions: Version[], episode: number, clip: EditClip) {
  return versions.find(
    (v) =>
      v.plan.episode === episode &&
      v.plan.unit === clip.unit_id &&
      (clip.take ? clip.take.split(":")[0] === v.id : isAdopted(v, clip.video_version)),
  );
}

export function takeLabel(versions: Version[], episode: number, clip: EditClip) {
  const group = versions.filter((v) => v.plan.episode === episode && v.plan.unit === clip.unit_id);
  const source = sourceFor(group, episode, clip);
  if (!source) return "";
  const exported =
    source.exports?.findIndex((item) =>
      clip.take
        ? item.file === takePath(clip.take)
        : item.intent === "both" && item.version === clip.video_version,
    ) ?? -1;
  return (
    "V" +
    (group.length - group.indexOf(source)) +
    (exported < 0 ? "" : " · " + tr("导出") + " #" + (exported + 1))
  );
}
