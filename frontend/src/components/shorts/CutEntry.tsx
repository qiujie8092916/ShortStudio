import { useRef, useState } from "react";
import { API } from "@/api";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { errMsg } from "@/utils/async";
import { tr } from "@/i18n/studioText";
import type { EditClip, EditTimelineReadout as Cut } from "@/types/edit-timeline";
import { post, type Studio } from "./studio";
import { cutUrl, matches, nextName, takeLabel, type CutTarget } from "./cutModel";
import { versionsFor } from "./model";

export function useCutEntry(s: Studio, navigate: (to: string) => void) {
  const [picker, set] = useState<{ target: CutTarget; cuts: Cut[]; error?: string }>();
  const [busy, lock] = useState(false);
  const guard = useRef(false);
  function open(cut: Cut, clip?: EditClip) {
    set(undefined);
    navigate(cutUrl(cut, clip));
  }
  async function run(action: () => Promise<void>) {
    if (guard.current) return;
    guard.current = true;
    lock(true);
    s.fail("");
    try {
      await action();
    } catch (e) {
      const error = tr(errMsg(e));
      s.fail(error);
      set((old) => (old ? { ...old, error } : old));
    } finally {
      guard.current = false;
      lock(false);
    }
  }
  async function create(target: CutTarget, names: string[], source?: Cut, clip?: EditClip) {
    const label = source ? source.timeline.name.slice(0, 22) + " · " + tr("副本") : target.label;
    const cut = await post<Cut>(
      "/projects/" + encodeURIComponent(s.project) + "/episodes/" + target.episode + "/clip-edits",
      {
        name: nextName(label, names),
        unit: target.unit,
        take: target.take,
        source_id: source?.timeline.id,
        source_revision: source?.revision,
        occurrence: clip?.id,
      },
    );
    open(cut, clip ? cut.clips.find((c) => c.id === clip.id) : cut.clips[0]);
  }
  function edit(unit = s.plan.unit, take: string | null = s.selected?.id ?? null, library = false) {
    if (s.dirty || s.unsafe) {
      s.fail(tr("请先保存或放弃修改"));
      return;
    }
    const episode = s.plan.episode;
    const list = versionsFor(s.versions, s.plan);
    const ix = list.findIndex((v) => v.id === take?.split(":")[0]);
    const label =
      (unit === s.plan.unit ? s.target : tr("默认剪辑方案")) + (ix >= 0 ? " · V" + (list.length - ix) : "");
    const target = { episode, unit: unit ?? "", take, label };
    return run(async () => {
      const { timelines } = await API.listEditTimelines(s.project, episode);
      if (library && timelines.length === 1) {
        navigate("/episodes/" + episode + "?view=edit&tl=" + timelines[0].id);
        return;
      }
      if (library && timelines.length > 1) {
        set({
          target: { ...target, unit: "" },
          cuts: await Promise.all(timelines.map((item) => API.getEditTimeline(s.project, item.id))),
        });
        return;
      }
      if (!unit || (!take && unit === s.plan.unit && !s.shot?.generated_assets?.video_clip)) {
        navigate("/episodes/" + episode + "?view=edit");
        return;
      }
      const cuts = await Promise.all(timelines.map((item) => API.getEditTimeline(s.project, item.id)));
      const associated = cuts.filter((c) => c.clips.some((item) => item.unit_id === unit));
      const same = associated.filter((c) => c.clips.length === 1 && matches(c.clips[0], target));
      if (same.length === 1) {
        open(same[0], same[0].clips[0]);
        return;
      }
      if (!associated.length) {
        await create(
          target,
          timelines.map((x) => x.name),
        );
        return;
      }
      set({ target, cuts });
    });
  }
  const target = picker?.target;
  const dialog = (
    <Dialog
      open={!!picker}
      onOpenChange={(next) => {
        if (!next && !busy) set(undefined);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{target?.unit ? tr("用此版剪辑") + " · " + target.label : tr("剪辑方案")}</DialogTitle>
          <DialogDescription>
            {target?.unit
              ? tr("继续已有剪辑，或新建副本。原方案不会被替换。")
              : tr("选择要继续的剪辑。每套方案单独保存。")}
          </DialogDescription>
        </DialogHeader>
        {target && picker && (
          <DialogBody spacing={3}>
            {target.unit && (
              <Button
                disabled={busy}
                onClick={() =>
                  void run(() =>
                    create(
                      target,
                      picker.cuts.map((x) => x.timeline.name),
                    ),
                  )
                }
              >
                {tr("仅剪此段")}
              </Button>
            )}
            {picker.cuts.map((cut) => {
              const clips = cut.clips.filter((c) => c.unit_id === target.unit);
              if (target.unit && !clips.length) return null;
              return (
                <section className="grid gap-2 rounded-lg border p-3" key={cut.timeline.id}>
                  <strong>
                    {cut.timeline.name === "Full cut" ? tr("完整版") : cut.timeline.name} · {cut.clips.length}{" "}
                    {tr("段")} · {cut.duration.toFixed(2)} s
                  </strong>
                  {!target.unit && (
                    <Button disabled={busy} variant="outline" onClick={() => open(cut)}>
                      {tr("继续剪辑")}
                    </Button>
                  )}
                  {clips.map((clip) => (
                    <div key={clip.id} className="flex flex-wrap items-center justify-between gap-1 text-sm">
                      <span>
                        #{cut.clips.indexOf(clip) + 1} · {clip.start.toFixed(2)} s ·{" "}
                        {takeLabel(s.versions, target.episode, clip) || tr("当前剪辑素材")}
                      </span>
                      {matches(clip, target) ? (
                        <Button disabled={busy} onClick={() => open(cut, clip)}>
                          {tr("继续剪辑")}
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void run(() =>
                              create(
                                target,
                                picker.cuts.map((x) => x.timeline.name),
                                cut,
                                clip,
                              ),
                            )
                          }
                        >
                          {tr("复制方案换版")}
                        </Button>
                      )}
                    </div>
                  ))}
                </section>
              );
            })}
            {picker.error && (
              <p role="alert" className="text-destructive">
                {picker.error}
              </p>
            )}
          </DialogBody>
        )}
      </DialogContent>
    </Dialog>
  );
  return { edit, dialog, busy };
}
