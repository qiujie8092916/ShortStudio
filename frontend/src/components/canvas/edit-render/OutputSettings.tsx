import { useHasUnsavedChanges } from "@/hooks/leave-guard-context";
import { tr } from "@/i18n/studioText";
import { useRef, useState } from "react";
import { API } from "@/api";
import type { ProjectData } from "@/types/project";
import { errMsg } from "@/utils/async";

export function OutputSettings({ name, data }: { name: string; data: ProjectData }) {
  const hasChanges = useHasUnsavedChanges();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const edge = data.cut_short_edge ?? 1080;
  const fps = data.cut_fps ?? 30;
  const field = "rounded-lg border bg-background px-3 py-2 text-sm";
  return (
    <>
      <button className={field} onClick={() => dialog.current?.showModal()}>
        {tr("导出规格 ·")} {edge}p / {fps} fps
      </button>
      <dialog
        ref={dialog}
        aria-label={tr("作品导出规格")}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        className="m-auto w-96 max-w-[94vw] rounded-xl border bg-card p-5 text-foreground backdrop:bg-black/50"
      >
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (hasChanges()) {
              setError(tr("先保存剪辑"));
              return;
            }
            const form = new FormData(event.currentTarget);
            setBusy(true);
            void (async () => {
            try {
              const output = {
                cut_short_edge: Number(form.get("edge")) as 720 | 1080,
                cut_fps: Number(form.get("fps")) as 24 | 25 | 30,
              };
              const result = await API.updateProject(name, output);
              if (
                result.project.cut_fps !== output.cut_fps ||
                result.project.cut_short_edge !== output.cut_short_edge
              )
                throw Error(tr("服务未保存规格，请检查版本"));
              window.location.reload();
            } catch (cause) {
              setError(errMsg(cause));
              setBusy(false);
            }
            })();
          }}
        >
          <strong>{tr("作品导出规格")}</strong>
          <p className="text-sm text-muted-foreground">
            {tr(
              "按作品画幅渲染所有时间线。低分辨率素材可能放大，帧率不同会转换。已导出的文件需重新渲染才会应用。",
            )}
          </p>
          <label className="grid gap-1">
            {tr("画面短边")}
            <select className={field} name="edge" defaultValue={edge}>
              <option value="720">720 px</option>
              <option value="1080">1080 px</option>
            </select>
          </label>
          <label className="grid gap-1">
            {tr("输出帧率")}
            <select className={field} name="fps" defaultValue={fps}>
              {[24, 25, 30].map((rate) => (
                <option key={rate} value={rate}>
                  {rate} fps
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs">
            {tr("保存会刷新页面，请先应用片段修改。请勿在渲染排队或执行中修改规格。")}
          </p>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>
              {tr("取消")}
            </button>
            <button className="rounded-lg bg-primary px-4 py-2 text-primary-foreground" disabled={busy}>
              {tr("保存并刷新")}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
