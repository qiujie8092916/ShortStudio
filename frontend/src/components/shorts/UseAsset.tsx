import { tr } from "@/i18n/studioText";
import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { GalleryAsset } from "../canvas/lorebook/gallery-model";
import { useWorkspace } from "./StudioContext";
import { actorPictures } from "./Portraits";
import { Preview } from "./Preview";
import { generalViews, viewLabel, withActor, type Actor, type Plan, type View } from "./model";

export function actorSelection(plan: Plan, name: string, actor: Actor, chosen: View[]): Partial<Plan> {
  const current = withActor(plan, name, actor);
  const body = (
    chosen.find((v) => v.path === actor.studio_profile?.body) ??
    chosen.find(
      (v) =>
        v.kind === "body" && Object.values(actor.derivatives ?? {}).some((d) => d.character_sheet === v.path),
    )
  )?.path;
  const face = (
    chosen.find((v) => v.path === actor.studio_profile?.face) ??
    chosen.find((v) => v.kind === "face" && v.path === actor.character_sheet)
  )?.path;
  return {
    actor: name,
    voice: name === plan.actor ? plan.voice : current.voice,
    slots: { ...plan.slots, face: face || "", body: body || "" },
    extra_views: [...chosen.filter((v) => v.path !== body && v.path !== face), ...generalViews(plan)],
  };
}
export function UseAsset({ asset }: { asset: GalleryAsset }) {
  const { studio: s, useAsset: applyAsset } = useWorkspace()!;
  const { plan, desk } = s;
  const actor = asset.type === "character" ? desk.actors[asset.name] : undefined;
  const views = actor ? actorPictures(actor).filter((v) => desk.media.includes(v.path)) : [];
  const primary = actor ? withActor(plan, asset.name, actor) : null;
  const previous =
    actor && plan.actor === asset.name
      ? [plan.slots.body, plan.slots.face, ...(plan.extra_views ?? []).map((v) => v.path)]
      : [];
  const matched = previous.flatMap((path) => views.filter((v) => v.path === path));
  const fallback = views.filter((v) => v.path === primary?.slots.face || v.path === primary?.slots.body);
  const [selected, toggle] = useState<string[]>();
  const paths =
    selected ??
    (matched.length ? matched : fallback.length ? fallback : views.slice(0, 1)).map((v) => v.path);
  const picked = paths.flatMap((path) => views.filter((v) => v.path === path));
  const path = asset.sheetPath;
  const role = asset.type === "product" ? "outfit" : "setting";
  const ready = actor ? picked.length > 0 : !!path && desk.media.includes(path);
  const over =
    actor &&
    picked.length + generalViews(plan).length + Number(!!plan.slots.outfit) + Number(!!plan.slots.setting) >
      6;
  return (
    <div className="relative mt-auto space-y-2 pt-2">
      {actor && views.length > 0 && (
        <>
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{tr("勾选本次使用的参考图")}</span>
            <span>
              {picked.length} {tr("张")}
            </span>
          </div>
          <div className="relative grid max-h-48 grid-cols-3 gap-1.5 overflow-auto">
            {views.map((v) => {
              const on = paths.includes(v.path);
              return (
                <button
                  type="button"
                  key={v.path}
                  aria-label={viewLabel(v)}
                  title={viewLabel(v)}
                  aria-pressed={on}
                  className="relative min-w-0 rounded-lg border bg-muted p-1 aria-pressed:border-primary aria-pressed:bg-primary/10"
                  onClick={() => toggle(on ? paths.filter((p) => p !== v.path) : [...paths, v.path])}
                >
                  <div className="h-14">
                    <Preview project={s.project} path={v.path} />
                  </div>
                  {on && (
                    <Check
                      size={16}
                      className="absolute right-0.5 top-0.5 rounded-full bg-primary p-0.5 text-primary-foreground"
                    />
                  )}
                  <span className="block truncate text-xs">
                    {v.kind === "body" ? tr("身形") : tr("面部")} · {tr(v.angle)}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
      <Button
        type="button"
        size="sm"
        className="w-full"
        disabled={!ready || !s.grid?.references || !!over}
        onClick={() =>
          applyAsset(
            actor
              ? actorSelection(plan, asset.name, actor, picked)
              : { slots: { ...plan.slots, [role]: path || "" } },
          )
        }
      >
        {over
          ? tr("最多选择 6 张图")
          : ready
            ? s.applyLabel
            : views.length
              ? tr("请勾选图片")
              : tr("请先添加图片")}
      </Button>
    </div>
  );
}
