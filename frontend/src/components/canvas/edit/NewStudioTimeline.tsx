import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { post } from "@/components/shorts/studio";
import { timelineApi } from "./CutTools";
import { API } from "@/api";
import { useWorkspace } from "@/components/shorts/StudioContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { tr } from "@/i18n/studioText";
import { errMsg } from "@/utils/async";
import type { EditTimelineReadout } from "@/types/edit-timeline";

type Props = {
  projectName: string;
  episode: number;
  onCreated: (result: EditTimelineReadout) => void;
  current?: { id: string; revision: number };
  empty?: boolean;
};

export function NewStudioTimeline({ projectName, episode, onCreated, empty, current }: Props) {
  const studio = useWorkspace()?.studio;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selection, select] = useState<string[]>([]);
  const [copy, duplicate] = useState(false);
  const [name, rename] = useState("");
  if (!studio || studio.project !== projectName) return null;
  const clips = studio.desk.shots
    .filter((shot) => shot.episode === episode)
    .map((shot, index) => ({ ...shot, label: tr("片段 ") + String(index + 1).padStart(2, "0") }))
    .filter((shot) => shot.generated_assets?.video_clip);
  if ((!clips.length && !current) || (empty && clips.length === 1)) return null;

  function start() {
    const active = clips.find((shot) => shot.unit_id === studio?.shot?.unit_id);
    select(active ? [active.unit_id] : []);
    duplicate(!clips.length);
    rename("");
    setError("");
    setOpen(true);
  }
  async function create(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || (!copy && !selection.length) || busy) return;
    setBusy(true);
    setError("");
    try {
      const created =
        copy && current
          ? await post<EditTimelineReadout>(timelineApi(projectName, current.id) + "/copy", {
              name: name.trim(),
              revision: current.revision,
            })
          : await API.createEditTimeline(projectName, episode, name.trim(), true, selection);
      setOpen(false);
      onCreated(created);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        aria-label={tr("新建剪辑方案")}
        title={tr("新建剪辑方案")}
        onClick={start}
      >
        <Plus />
        {tr("新建剪辑方案")}
      </Button>
      <Dialog
        open={open}
        onOpenChange={(value) => {
          if (!busy) setOpen(value);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("新建剪辑方案")}</DialogTitle>
            <DialogDescription>{tr("按作品顺序加入所选视频，已有方案保持不变。")}</DialogDescription>
          </DialogHeader>
          <form className="flex min-h-0 flex-col" onSubmit={(event) => void create(event)}>
            <DialogBody spacing={3}>
              {current && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={copy}
                    disabled={!clips.length}
                    onChange={(e) => duplicate(e.target.checked)}
                  />
                  {tr("复制当前方案，保留剪点、字幕和配乐")}
                </label>
              )}
              <label className="grid gap-2 text-sm">
                {tr("方案名称")}
                <Input
                  required
                  maxLength={40}
                  value={name}
                  disabled={busy}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <fieldset hidden={copy} disabled={busy} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span>
                    {tr("已选择")} {selection.length} / {clips.length}
                  </span>
                  <Button
                    variant="ghost"
                    size="xs"
                    type="button"
                    onClick={() =>
                      select(selection.length === clips.length ? [] : clips.map((shot) => shot.unit_id))
                    }
                  >
                    {selection.length === clips.length ? tr("取消全选") : tr("全选")}
                  </Button>
                </div>
                <div className="relative max-h-[38dvh] divide-y overflow-y-auto rounded-lg border">
                  {!copy &&
                    clips.map((shot) => (
                      <label
                        key={shot.unit_id}
                        className="flex cursor-pointer items-center gap-3 p-3 text-sm hover:bg-muted"
                      >
                        <input
                          type="checkbox"
                          checked={selection.includes(shot.unit_id)}
                          onChange={(e) =>
                            select(
                              e.target.checked
                                ? [...selection, shot.unit_id]
                                : selection.filter((id) => id !== shot.unit_id),
                            )
                          }
                        />
                        <span className="shrink-0 font-medium">{shot.label}</span>
                        <span className="truncate text-muted-foreground" title={shot.text}>
                          {shot.text}
                        </span>
                      </label>
                    ))}
                </div>
              </fieldset>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
                {tr("取消")}
              </Button>
              <Button type="submit" disabled={busy || !name.trim() || (!copy && !selection.length)}>
                {tr("创建方案")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
