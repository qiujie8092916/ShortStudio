import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogBody,
} from "@/components/ui/dialog";
import { Upload, X } from "lucide-react";
import { tr } from "@/i18n/studioText";
import { postFileUpload } from "@/api/transport";
import { errMsg } from "@/utils/async";
import { empty, kinds, library, type Entry, type Kind, type Directory } from "./catalog";
import { CatalogPreview } from "./CatalogPreview";
import type { View } from "./model";

export function CatalogEditor({
  dir,
  row,
  defaultPrivate = false,
  onCreate,
  kind,
  close,
}: {
  dir: Directory;
  row?: Entry;
  defaultPrivate?: boolean;
  onCreate: (id: string) => void;
  kind: Kind;
  close: () => void;
}) {
  const [d, set] = useState(row?.details || empty),
    [privateOnly, scope] = useState(defaultPrivate),
    [uploading, lock] = useState(false),
    [error, fail] = useState("");
  const person = kind === "character",
    fileKind = kind === "image" || kind === "audio" || kind === "video";
  const busy = dir.busy || uploading;
  const [dirty, mark] = useState(false);
  function dismiss() {
    if (!busy && (!dirty || confirm(tr("放弃未保存的修改？")))) close();
  }
  async function upload(files: File[], voice = false) {
    if (!files.length) return;
    lock(true);
    fail("");
    mark(true);
    try {
      for (const file of files) {
        const { path } = await postFileUpload<{ path: string }>(library + "/upload", file);
        set((prev) => {
          if (voice) return { ...prev, profile: { ...prev.profile, voice: path } };
          if (fileKind) return { ...prev, file: path, name: prev.name || file.name };
          const view: View = { path, kind: "face", angle: tr("正面") + " " + (prev.photos.length + 1) };
          return { ...prev, photos: person ? [...prev.photos, view] : [view] };
        });
      }
    } catch (e) {
      fail(tr(errMsg(e)));
    } finally {
      lock(false);
    }
  }
  const p = d.profile;
  function remove(view: View) {
    set({
      ...d,
      photos: d.photos.filter((v) => v !== view),
      profile: { ...p, face: p.face === view.path ? "" : p.face, body: p.body === view.path ? "" : p.body },
    });
    mark(true);
  }
  function change(i: number, patch: Partial<View>) {
    set({ ...d, photos: d.photos.map((v, j) => (j === i ? { ...v, ...patch } : v)) });
  }
  function fileButton(voice = false) {
    return (
      <label className="st-file-action inline-flex min-h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border bg-card px-3 text-sm hover:bg-muted focus-within:ring-2">
        <Upload size={15} />
        <span>{tr(voice ? "导入声线" : person ? "导入多张图片" : "导入文件")}</span>
        <input
          type="file"
          className="sr-only"
          multiple={person && !voice}
          accept={
            voice || kind === "audio"
              ? ".wav,.m4a,.mp3"
              : kind === "video"
                ? ".mp4,.mov,.webm"
                : ".jpg,.jpeg,.webp,.png"
          }
          onChange={(e) => {
            void upload(Array.from(e.target.files || []), voice);
            e.target.value = "";
          }}
        />
      </label>
    );
  }
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value) dismiss();
      }}
    >
      <DialogContent size="lg" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>
            {tr(row ? "编辑档案" : "新增资产")} · {tr(kinds[kind])}
          </DialogTitle>
        </DialogHeader>
        <DialogBody>
          <fieldset
            disabled={busy || !!row?.archived}
            className="@container st-fields min-w-0 space-y-4"
            onChange={() => mark(true)}
          >
            <label>
              {tr("名称")}
              <Input
                required
                maxLength={200}
                value={d.name}
                onChange={(e) => set({ ...d, name: e.target.value })}
              />
            </label>
            {!row && dir.project ? (
              <label>
                {tr("可见范围")}
                <NativeSelect
                  className="st-field"
                  value={privateOnly ? "private" : "global"}
                  onChange={(e) => scope(e.target.value === "private")}
                >
                  <option value="global">{tr("所有作品")}</option>
                  <option value="private">{tr("仅当前作品")}</option>
                </NativeSelect>
              </label>
            ) : (
              <p className="rounded-lg bg-muted p-3 text-sm">
                {tr(row?.scope ? "仅当前作品" : "共享档案")} ·{" "}
                {tr("保存后，关联作品下次使用该资产时会采用新档案。已有草稿和成片保持不变。")}
              </p>
            )}
            <label>
              {tr("描述")}
              <Textarea
                maxLength={8000}
                value={d.description}
                onChange={(e) => set({ ...d, description: e.target.value })}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              {fileButton()}
              {person && fileButton(true)}
              {uploading && <span role="status">{tr("处理中…")}</span>}
            </div>
            {d.file && (
              <div className="grid max-h-64 place-items-center overflow-hidden rounded-xl bg-muted">
                <CatalogPreview row={row} path={d.file} play />
              </div>
            )}
            {d.photos.map((v, i) => (
              <div key={v.path} className="flex items-center gap-3">
                <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted">
                  <CatalogPreview row={row} path={v.path} />
                </div>
                <div className="grid min-w-0 flex-1 gap-1 @md:grid-cols-2">
                  {person && (
                    <NativeSelect
                      className="st-field"
                      aria-label={tr("图片 ") + (i + 1) + tr(" 部位")}
                      value={v.kind}
                      onChange={(e) => change(i, { kind: e.target.value as View["kind"] })}
                    >
                      <option value="face">{tr("面部")}</option>
                      <option value="body">{tr("身形")}</option>
                    </NativeSelect>
                  )}
                  <Input
                    value={v.angle}
                    aria-label={tr("图片 ") + (i + 1) + tr(" 角度")}
                    maxLength={50}
                    onChange={(e) => change(i, { angle: e.target.value })}
                  />
                </div>
                <Button size="icon-sm" variant="ghost" aria-label={tr("移除")} onClick={() => remove(v)}>
                  <X />
                </Button>
              </div>
            ))}
            {person && (
              <>
                <h3 className="font-medium">{tr("人物档案与默认参考")}</h3>
                <div className="grid gap-3 @md:grid-cols-2">
                  {(["face", "body"] as const).map((k) => (
                    <label key={k} className="min-w-0">
                      {tr(k === "face" ? "默认面部" : "默认身形")}
                      <span className="mt-1 flex items-center gap-2">
                        <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-md bg-muted">
                          <CatalogPreview
                            row={row}
                            path={
                              p[k] ||
                              (k === "face" ? d.photos.find((v) => v.kind === "face")?.path : undefined)
                            }
                          />
                        </span>
                        <NativeSelect
                          className="st-field"
                          value={p[k] || ""}
                          onChange={(e) => set({ ...d, profile: { ...p, [k]: e.target.value } })}
                        >
                          <option value="">{tr(k === "face" ? "主图" : "不使用")}</option>
                          {d.photos
                            .filter((v) => v.kind === k || p[k] === v.path)
                            .map((v) => (
                              <option key={v.path} value={v.path}>
                                {v.angle}
                              </option>
                            ))}
                        </NativeSelect>
                      </span>
                    </label>
                  ))}
                  {(["identity", "personality", "style", "changes"] as const).map((k, i) => (
                    <label key={k}>
                      {tr(["稳定特征", "性格与生活方式", "造型偏好", "允许变化的特征"][i])}
                      <Textarea
                        value={p[k] || ""}
                        maxLength={1500}
                        onChange={(e) => set({ ...d, profile: { ...p, [k]: e.target.value } })}
                      />
                    </label>
                  ))}
                </div>
                {p.voice && (
                  <div className="flex items-center gap-2">
                    <CatalogPreview row={row} path={p.voice} play />
                    <Button
                      variant="outline"
                      onClick={() => {
                        mark(true);
                        set({ ...d, profile: { ...p, voice: "" } });
                      }}
                    >
                      {tr("移除")}
                    </Button>
                  </div>
                )}
              </>
            )}
          </fieldset>
        </DialogBody>
        {(error || dir.error) && (
          <p role="alert" className="px-5 pb-2 text-sm text-destructive">
            {error || dir.error}
          </p>
        )}
        <DialogFooter>
          {!row && dir.project && (
            <span role="status" className="mr-auto self-center text-xs text-muted-foreground">
              {tr(privateOnly ? "仅当前作品可见" : "保存后所有作品均可使用")}
            </span>
          )}
          <Button variant="ghost" disabled={busy} onClick={dismiss}>
            {tr("取消")}
          </Button>
          <Button
            disabled={
              busy ||
              !!row?.archived ||
              !d.name.trim() ||
              (fileKind && !d.file) ||
              d.photos.some((v) => !v.angle.trim())
            }
            onClick={() =>
              void dir.perform("save", row, { details: d, kind, private: privateOnly }, (entry) => {
                if (!row) onCreate(entry.id);
                close();
              })
            }
          >
            {tr("保存档案")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
