import { useState } from "react";
import { tr } from "@/i18n/studioText";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogTitle, DialogHeader } from "@/components/ui/dialog";
import { API } from "@/api";
import type { EditTimelineReadout, EditTimelineSummary } from "@/types/edit-timeline";
import { TimelineSources } from "../canvas/edit/SourceInfo";
import { RenderDialog } from "../canvas/edit-render/RenderDialog";
import type { Studio } from "./studio";
import { errMsg } from "@/utils/async";

export function CutExport({ s }: { s: Studio }) {
  const [items, set] = useState<EditTimelineSummary[]>();
  const [selected, choose] = useState<EditTimelineReadout>();
  const [error, fail] = useState("");
  const [busy, start] = useState(false);
  async function load(id?: string) {
    start(true);
    fail("");
    try {
      if (id) choose(await API.getEditTimeline(s.project, id));
      else set((await API.listEditTimelines(s.project, s.plan.episode)).timelines);
    } catch (e) {
      fail(tr(errMsg(e)));
    } finally {
      start(false);
    }
  }
  return (
    <>
      <Button variant="outline" size="sm" disabled={busy} onClick={() => void load()}>
        {tr("导出剪辑方案")}
      </Button>
      {!items && error && <p role="alert">{error}</p>}
      <Dialog
        open={!!items && !selected}
        onOpenChange={(v) => {
          if (!v && !busy) set(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("选择剪辑方案")}</DialogTitle>
          </DialogHeader>
          <DialogBody spacing={2}>
            {items?.map((item) => (
              <Button
                key={item.id}
                variant="outline"
                disabled={busy}
                className="w-full justify-start"
                onClick={() => void load(item.id)}
              >
                {item.name === "Full cut" ? tr("完整版") : item.name} · {item.clip_count} {tr("段")}
              </Button>
            ))}
            {!items?.length && <p>{tr("还没有剪辑方案，可先单独导出或前往剪辑。")}</p>}
            {error && <p role="alert">{error}</p>}
          </DialogBody>
        </DialogContent>
      </Dialog>
      {selected && (
        <TimelineSources.Provider
          value={{ clips: selected.clips, episode: s.plan.episode, duration: selected.duration }}
        >
          <RenderDialog
            open
            onClose={() => {
              choose(undefined);
              set(undefined);
            }}
            projectName={s.project}
            timelineId={selected.timeline.id}
            timelineName={selected.timeline.name === "Full cut" ? tr("完整版") : selected.timeline.name}
            issues={selected.issues}
            narrationAvailable={false}
          />
        </TimelineSources.Provider>
      )}
    </>
  );
}
