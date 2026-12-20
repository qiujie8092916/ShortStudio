import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { tr } from "@/i18n/studioText";
import { useState } from "react";
import { Images, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogHeader, DialogTitle, DialogContent } from "@/components/ui/dialog";
import { postFileUpload } from "@/api/transport";
import { errMsg } from "@/utils/async";
import { api, viewLabel, type View, type Actor, type Profile } from "./model";
import { post, type Studio } from "./studio";
import { Preview } from "./Preview";

export function actorPictures(actor: Actor): View[] {
  const views: View[] = [];
  if (actor.character_sheet) views.push({ path: actor.character_sheet, kind: "face", angle: "主图" });
  for (const [name, variant] of Object.entries(actor.derivatives ?? {})) {
    if (variant.character_sheet) views.push({ path: variant.character_sheet, kind: "body", angle: name });
  }
  if (actor.reference_image) views.push({ path: actor.reference_image, kind: "face", angle: "原图" });
  const unique = new Map<string, View>();
  for (const v of [...views, ...(actor.studio_views ?? [])]) if (!unique.has(v.path)) unique.set(v.path, v);
  return [...unique.values()];
}
export function portraitCover(actor: Actor | undefined, photos: View[], hasSheet: boolean) {
  const face = actor?.studio_profile?.face;
  return photos.find((v) => v.path === face)?.path ?? (hasSheet ? undefined : photos[0]?.path);
}

export function ManagePortraits({ s, name }: { s: Studio; name: string }) {
  const [open, setOpen] = useState(false);
  const actor = s.desk.actors[name];
  if (!actor) return null;
  return (
    <>
      <Button className="relative w-full" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Images />
        {tr("管理参考图 ·")} {actorPictures(actor).length}
      </Button>
      {open && <PortraitEditor s={s} name={name} actor={actor} close={() => setOpen(false)} />}
    </>
  );
}
function PortraitEditor({
  s,
  name,
  actor,
  close,
}: {
  s: Studio;
  name: string;
  actor: Actor;
  close: () => void;
}) {
  const base = actor.studio_profile ?? {
    face: "",
    body: "",
    identity: "",
    personality: "",
    style: "",
    changes: "",
  };
  const [profile, update] = useState<Profile>(base);
  const [revision] = useState(actor.studio_revision ?? 0);
  const voice = profile.voice ?? actor.reference_audio ?? "";
  const [previous] = useState(actor.studio_views ?? []);
  const [views, setViews] = useState(previous);
  const [selected, choose] = useState("");
  const [kind, category] = useState<"face" | "body">("face");
  const [angle, describe] = useState(() => tr("正面"));
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const fixed = actorPictures({ ...actor, studio_views: [] });
  const taken = new Set([...fixed, ...views].map((v) => v.path));
  const changed =
    JSON.stringify(profile) !== JSON.stringify(base) || JSON.stringify(previous) !== JSON.stringify(views);
  const endpoint = api(s.project);
  function dismiss() {
    if (!busy && (!changed || confirm(tr("放弃尚未保存的人物参考图修改？已导入的文件仍在作品中。")))) close();
  }
  function add(paths: string[]) {
    setViews((old) => [
      ...old,
      ...paths.map((path, i) => ({ path, kind, angle: paths.length > 1 ? angle + " " + (i + 1) : angle })),
    ]);
    choose("");
  }
  async function upload(files: File[]) {
    if (!files.length) return;
    if (files.length + views.length > 60) {
      fail(tr("每个人物最多添加 60 张补充参考图"));
      return;
    }
    setBusy(true);
    fail("");
    const added: string[] = [];
    try {
      for (const file of files) {
        const result = await postFileUpload<{ path: string }>(endpoint + "/import", file);
        added.push(result.path);
      }
    } catch (e) {
      fail(tr(errMsg(e)));
    } finally {
      if (added.length) add(added);
      setBusy(false);
    }
  }
  async function save() {
    setBusy(true);
    fail("");
    try {
      await post(endpoint + "/character-views", { actor: name, previous, views, profile, revision }, "PUT");
      await s.reload();
      s.tell(tr("人物参考图已保存"));
      close();
    } catch (e) {
      fail(tr(errMsg(e)));
      setBusy(false);
    }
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
            {name} {tr("· 人物参考图")}
          </DialogTitle>
        </DialogHeader>
        <div className="relative min-h-0 overflow-y-auto px-5 py-4">
          <fieldset disabled={busy} className="@container st-fields min-w-0 space-y-4">
            {actor.studio_group && (
              <p className="rounded-lg bg-muted p-3 text-sm">
                <strong>{tr("共享档案")}</strong> ·{" "}
                {tr("保存后，关联作品下次使用该角色时会采用新档案。已有草稿和成片保持不变。")}
              </p>
            )}
            <details className="rounded-xl border p-3">
              <summary className="cursor-pointer font-medium">{tr("人物档案与默认参考")}</summary>
              <div className="mt-3 grid gap-3 @md:grid-cols-2">
                {(["face", "body"] as const).map((k) => (
                  <label key={k} className="min-w-0">
                    {tr(k === "face" ? "默认面部" : "默认身形")}
                    <span className="mt-1 flex min-w-0 items-center gap-2">
                      <span className="size-12 shrink-0 overflow-hidden rounded-md border bg-muted">
                        <Preview
                          project={s.project}
                          path={
                            profile[k] ||
                            (k === "face" ? actor.character_sheet || actor.reference_image : undefined)
                          }
                        />
                      </span>
                      <NativeSelect
                        className="st-field min-w-0 flex-1"
                        value={profile[k]}
                        onChange={(e) => update({ ...profile, [k]: e.target.value })}
                      >
                        <option value="">{tr(k === "face" ? "主图" : "不使用")}</option>
                        {[...fixed, ...views.filter((v) => v.kind === k)].map((v) => (
                          <option value={v.path} key={v.path}>
                            {viewLabel(v)} · {v.path.split("/").at(-1)}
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
                      className="st-field"
                      maxLength={1500}
                      value={profile[k]}
                      onChange={(e) => update({ ...profile, [k]: e.target.value })}
                    />
                  </label>
                ))}
              </div>
              <label className="mt-3 block">
                {tr("默认声线")}
                <NativeSelect
                  className="st-field"
                  value={voice}
                  onChange={(e) => update({ ...profile, voice: e.target.value })}
                >
                  <option value="">{tr("不使用")}</option>
                  {s.desk.media
                    .filter((path) => /\.(wav|mp3|m4a)$/i.test(path))
                    .map((path) => (
                      <option key={path} value={path}>
                        {path.split("/").at(-1)}
                      </option>
                    ))}
                </NativeSelect>
              </label>
              {voice && <Preview project={s.project} path={voice} audio label={tr("独立声线")} />}
            </details>
            <p className="text-xs text-muted-foreground">
              {tr(
                "主图和已有外观沿用人物档案。可按面部或身形补充多个角度，保存后在人物卡片中按需勾选。移除关联会保留原文件。",
              )}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {fixed.map((v) => (
                <figure key={v.path}>
                  <div className="h-24 overflow-hidden rounded-md bg-muted">
                    <Preview project={s.project} path={v.path} label={viewLabel(v)} />
                  </div>
                  <figcaption className="break-all text-xs">{viewLabel(v)}</figcaption>
                </figure>
              ))}
            </div>
            <div className="space-y-3 rounded-lg border p-3">
              <div className="grid grid-cols-2 gap-2">
                <label>
                  {tr("参考部位")}
                  <NativeSelect
                    className="st-field"
                    value={kind}
                    onChange={(e) => category(e.target.value === "face" ? "face" : "body")}
                  >
                    <option value="face">{tr("面部")}</option>
                    <option value="body">{tr("身形")}</option>
                  </NativeSelect>
                </label>
                <label>
                  {tr("角度或备注")}
                  <Input
                    className="st-field"
                    value={angle}
                    maxLength={50}
                    list="studio-angles"
                    onChange={(e) => describe(e.target.value)}
                  />
                </label>
                <datalist id="studio-angles">
                  {[
                    tr("正面"),
                    tr("左侧"),
                    tr("右侧"),
                    tr("背面"),
                    tr("四分之三侧面"),
                    tr("全身"),
                    tr("半身"),
                  ].map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
              </div>
              <label className="st-file-action relative flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed py-3 hover:bg-muted focus-within:ring-2">
                <Upload size={16} />
                <span>{tr("导入多张图片")}</span>
                <input
                  className="sr-only"
                  type="file"
                  disabled={!angle.trim() || views.length >= 60}
                  multiple
                  accept=".jpg,.jpeg,.png,.webp"
                  onChange={(e) => {
                    void upload(Array.from(e.target.files ?? []));
                    e.target.value = "";
                  }}
                />
              </label>
              <div className="flex items-center gap-2">
                <NativeSelect
                  aria-label={tr("选择项目图片")}
                  className="st-field flex-1"
                  value={selected}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">{tr("或选择项目已有图片")}</option>
                  {s.desk.media
                    .filter((path) => /\.(png|jpe?g|webp)$/i.test(path) && !taken.has(path))
                    .map((path) => (
                      <option key={path}>{path}</option>
                    ))}
                </NativeSelect>
                <Button
                  variant="secondary"
                  disabled={!angle.trim() || !selected || views.length >= 60}
                  onClick={() => add([selected])}
                >
                  {tr("添加")}
                </Button>
              </div>
              {selected && (
                <div className="h-28">
                  <Preview project={s.project} path={selected} label={tr("待添加图片")} />
                </div>
              )}
            </div>
            {views.map((v, i) => (
              <div key={v.path} className="flex items-center gap-2">
                <div className="h-20 w-16 shrink-0 overflow-hidden rounded-md bg-muted">
                  <Preview project={s.project} path={v.path} label={viewLabel(v)} />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <NativeSelect
                    aria-label={tr("图片 ") + (i + 1) + tr(" 部位")}
                    className="st-field"
                    value={v.kind}
                    onChange={(e) =>
                      setViews(
                        views.map((item) =>
                          item === v ? { ...v, kind: e.target.value === "face" ? "face" : "body" } : item,
                        ),
                      )
                    }
                  >
                    <option value="face">{tr("面部")}</option>
                    <option value="body">{tr("身形")}</option>
                  </NativeSelect>
                  <Input
                    aria-label={tr("图片 ") + (i + 1) + tr(" 角度")}
                    className="st-field"
                    maxLength={60}
                    value={v.angle}
                    onChange={(e) =>
                      setViews(views.map((item) => (item === v ? { ...v, angle: e.target.value } : item)))
                    }
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={tr("移除关联 ") + viewLabel(v)}
                  onClick={() => setViews(views.filter((item) => item !== v))}
                >
                  <X />
                </Button>
              </div>
            ))}
          </fieldset>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t p-3">
          {error && (
            <p className="w-full text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          <Button disabled={busy} variant="ghost" onClick={dismiss}>
            {tr("取消")}
          </Button>
          <Button disabled={busy || !changed || views.some((v) => !v.angle.trim())} onClick={() => void save()}>
            {busy ? tr("处理中…") : tr("保存人物参考图")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
