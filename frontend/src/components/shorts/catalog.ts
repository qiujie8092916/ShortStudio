import { post, useLoad } from "./studio";
import { useWorkspace } from "./StudioContext";
import { useProjectsStore } from "@/stores/projects-store";
import { tr } from "@/i18n/studioText";
import { addReference, withActor, type Profile, type View, type Slot } from "./model";
import { useState } from "react";
import { errMsg } from "@/utils/async";

export const kinds = {
  character: "人物",
  product: "商品与穿搭",
  scene: "场景",
  prop: "道具",
  image: "图片",
  video: "视频",
  audio: "音频",
} as const;
export type Kind = keyof typeof kinds;
export type Details = {
  name: string;
  description: string;
  photos: View[];
  profile: Partial<Profile>;
  file: string;
};
export type Entry = {
  id: string;
  scope: string;
  kind: Kind;
  origin: string;
  members: Record<string, string>;
  works: string[];
  version: string;
  archived: boolean;
  merged?: string;
  details: Details;
};
export const empty = (): Details => ({ name: "", description: "", photos: [], profile: {}, file: "" });
export const library = "/shorts/library";
export function cover(d: Details) {
  return d.profile.face || d.photos.find((p) => p.kind === "face")?.path || d.photos[0]?.path || d.file;
}
export function similar(a: Entry, b: Entry) {
  return (
    a.id !== b.id &&
    !a.archived &&
    !b.archived &&
    a.scope === b.scope &&
    a.kind === b.kind &&
    a.details.name.normalize("NFKC").trim().toLowerCase() ===
      b.details.name.normalize("NFKC").trim().toLowerCase()
  );
}
export function searchEntries(rows: Entry[], kind: Kind, query: string, project: string) {
  const q = query.toLowerCase().trim();
  return rows
    .filter(
      (a) =>
        a.kind === kind &&
        [a.details.name, a.details.description].some((s) => s.toLowerCase().includes(q)),
    )
    .sort(
      (a, b) =>
        Number(!!b.members[project]) - Number(!!a.members[project]) ||
        a.details.name.localeCompare(b.details.name),
    );
}
export function useDirectory(enabled = true) {
  const ctx = useWorkspace(),
    project = ctx?.studio.project || "";
  const [epoch, reload] = useState(0),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const load = useLoad<{ items: Entry[]; unavailable: string[] }>(
    enabled ? library + "/index?project=" + encodeURIComponent(project) : "",
    epoch,
  );
  async function perform(
    action: string,
    row?: Entry,
    params: Record<string, unknown> = {},
    onSuccess?: (v: Entry) => void,
  ) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      const result = await post<Entry>(library + "/change", {
        action,
        project,
        id: row?.id,
        version: row?.version,
        ...params,
      });
      reload((n) => n + 1);
      if (ctx) {
        const s = ctx.studio;
        const desk = await s.reload();
        if (result.members[project]) await useProjectsStore.getState().refreshProject(project, { onError: (error) => s.tell(errMsg(error)) });
        if (action === "use") {
          const name = result.members[project];
          if (!s.grid?.references) s.tell(tr("已添加到作品，请切换到支持参考图的引擎"));
          else if (result.kind === "character") {
            const p = withActor(s.plan, name, desk.actors[name]);
            if (!ctx.useAsset({ actor: name, slots: p.slots, extra_views: p.extra_views, voice: p.voice }))
              throw Error(tr("无法应用，请检查引擎和参考图"));
            if (!p.slots.body && !p.slots.face) s.tell(tr("已选择角色，请在资产页补充参考图"));
          } else {
            const file =
              result.kind === "image" || result.kind === "audio" || result.kind === "video"
                ? name
                : result.details.photos[0]?.path;
            if (!file) s.tell(tr("已添加到作品"));
            else {
              const slot: Slot = result.kind === "product" ? "outfit" : "setting";
              if (
                !ctx.useAsset(
                  result.kind === "video"
                    ? { motion: file }
                    : result.kind === "audio"
                      ? { voice: file, audio: "generate" }
                      : result.kind === "image"
                        ? addReference(s.plan, file)
                        : { slots: { ...s.plan.slots, [slot]: file } },
                )
              )
                throw Error(tr("无法应用，请检查引擎和参考图"));
            }
          }
        }
      }
      onSuccess?.(result);
    } catch (e) {
      fail(tr(errMsg(e)));
    } finally {
      lock(false);
    }
  }
  return {
    project,
    ctx,
    items: load.data?.items ?? [],
    missing: load.data?.unavailable.length,
    loading: !load.data && !load.error,
    error: error || load.error,
    busy,
    perform,
    retry: () => {
      fail("");
      reload((n) => n + 1);
    },
  };
}
export type Directory = ReturnType<typeof useDirectory>;
