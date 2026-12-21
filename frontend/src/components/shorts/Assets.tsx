import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PrepareMedia } from "./PrepareMedia";
import { tr } from "@/i18n/studioText";
import { useState } from "react";
import { library } from "./catalog";
import { Link } from "wouter";
import {
  Bookmark,
  Copy,
  Upload,
  UserRound,
  Package,
  Mountain,
  Boxes,
  FolderOpen,
  ArrowLeft,
  ArrowUp,
  X,
  Film,
  Music,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogHeader } from "@/components/ui/dialog";
import { errMsg } from "@/utils/async";
import { ImageIcon } from "lucide-react";
import {
  addReference,
  generalViews,
  api,
  order,
  slots,
  pictures,
  type Slot,
  viewLabel,
  type View,
  mediaName,
} from "./model";
import { Preview } from "./Preview";
import { useWorkspace } from "./StudioContext";
import { post, useLoad, type Studio } from "./studio";

export const assetTypes = [
  ["characters", "人物", UserRound],
  ["products", "商品与穿搭", Package],
  ["scenes", "场景", Mountain],
  ["props", "道具", Boxes],
  ["images", "图片", ImageIcon],
  ["videos", "视频", Film],
  ["audios", "音频", Music],
  ["media", "项目文件", FolderOpen],
] as const;
const labels = { ...slots, voice: "独立声线", motion: "动作片" };
type Kind = keyof typeof labels;
export function MediaField({ s, kind }: { s: Studio; kind: Kind }) {
  const { plan, desk, patch } = s;
  const video = kind === "motion",
    audio = kind === "voice";
  const path = (video || audio ? plan[kind] : plan.slots[kind]) || "";
  const filter = video ? /\.(mp4|mov|webm)$/i : audio ? /\.(mp3|wav|m4a)$/i : /\.(png|jpe?g|webp)$/i;
  const label = labels[kind];
  return (
    <div className="flex items-center gap-2">
      {!video && !audio && (
        <div className="flex size-12 shrink-0 overflow-hidden rounded-md border bg-muted">
          <Preview project={s.project} path={path} label={tr(label)} />
        </div>
      )}
      <label className="min-w-0 flex-1">
        {tr(label)}
        <NativeSelect
          className="st-field"
          title={path}
          value={path}
          disabled={!s.grid?.references}
          onChange={(e) =>
            patch(
              video || audio
                ? { [kind]: e.target.value }
                : { slots: { ...plan.slots, [kind]: e.target.value } },
            )
          }
        >
          <option value="">{tr("不使用")}</option>
          {path && !desk.media.includes(path) && (
            <option value={path}>
              {tr("缺失 ·")} {path}
            </option>
          )}
          {desk.media
            .filter((x) => filter.test(x))
            .map((x) => (
              <option key={x} value={x} title={x}>
                {mediaName(desk, x)}
              </option>
            ))}
        </NativeSelect>
      </label>
    </div>
  );
}

type Preset = {
  extra_views?: View[];
  id: string;
  name: string;
  notes: string;
  slots: Partial<Record<Slot | "voice", string>>;
};
function Presets({ s, creating, close }: { s: Studio; creating: boolean; close: () => void }) {
  const workspace = useWorkspace();
  const [origin, setOrigin] = useState(s.project);
  const [name, setName] = useState(s.plan.actor);
  const [notes, setNotes] = useState("");
  const person = s.desk.actors[s.plan.actor];
  const profile = person?.studio_profile;
  const bio = [
    person?.description,
    person?.voice_style,
    profile?.identity,
    profile?.personality,
    profile?.style,
    profile?.changes,
  ]
    .filter(Boolean)
    .join("\n");
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const list = useLoad<Preset[]>(creating ? "" : api(origin) + "/reference-sets");
  const local = Object.fromEntries(
    Object.entries({ ...s.plan.slots, voice: s.plan.voice }).filter(([, path]) => path),
  );
  const current = list.data?.[index];
  const chosen: Preset["slots"] = creating ? local : current?.slots || {};
  const entries = Object.entries(chosen);
  const extra = (creating ? s.plan.extra_views : current?.extra_views) ?? [];
  const count = entries.length + extra.length;
  async function confirmSet() {
    const endpoint = api(s.project) + "/reference-sets";
    setBusy(true);
    try {
      if (creating) {
        if (notes.length > 1500) throw Error(tr("说明最多 1500 字"));
        await post(endpoint, { name: name.trim(), notes, slots: local, extra_views: extra });
        s.tell(tr("已收藏 ") + name);
      } else if (current) {
        const item = await post<Preset>(
          endpoint + "/" + current.id + "/reuse?source=" + encodeURIComponent(origin),
        );
        await s.reload();
        const { voice = "", ...slots } = item.slots;
        if (
          !workspace?.useAsset({
            actor: "",
            slots,
            extra_views: item.extra_views ?? [],
            voice,
            prompt: [s.plan.prompt, item.notes].filter(Boolean).join("\n"),
          })
        ) {
          setBusy(false);
          setError(tr("无法应用，请检查引擎和参考图"));
          return;
        }
        s.tell(tr("已应用 ") + item.name + tr("，请核对图片和声音"));
      }
      close();
    } catch (e) {
      setError(tr(errMsg(e)));
      setBusy(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{creating ? tr("收藏参考组合") : tr("复用参考组合")}</DialogTitle>
        </DialogHeader>
        <div className="relative min-h-0 overflow-y-auto p-5">
          <fieldset disabled={busy} className="st-fields min-w-0 space-y-3">
            {creating ? (
              <>
                <label>
                  {tr("组合名称")}
                  <Input
                    className="st-field"
                    maxLength={60}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                {bio && (
                  <Button
                    variant="outline"
                    type="button"
                    onClick={() => setNotes([notes, bio].filter(Boolean).join("\n"))}
                  >
                    {tr("附上人物档案文字")}
                  </Button>
                )}
                {notes.length > 1500 && <p role="alert">{tr("说明最多 1500 字")}</p>}
                <label>
                  {tr("使用说明或人物设定")}
                  <Textarea
                    className="st-field"
                    maxLength={1500}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <>
                <label>
                  {tr("来源作品")}
                  <NativeSelect
                    className="st-field"
                    value={origin}
                    onChange={(e) => {
                      setOrigin(e.target.value);
                      setIndex(0);
                    }}
                  >
                    {s.info.projects.map((p) => (
                      <option key={p.name} value={p.name}>
                        {p.title}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <label>
                  {tr("已收藏组合")}
                  <NativeSelect
                    className="st-field"
                    value={index}
                    onChange={(e) => setIndex(Number(e.target.value))}
                  >
                    {list.data?.map((p, i) => (
                      <option key={p.id} value={i}>
                        {p.name}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <p>{current?.notes}</p>
              </>
            )}
            <p className="text-muted-foreground">
              {count
                ? creating
                  ? tr("素材将复制到本作品的参考库")
                  : tr("复制素材并替换当前参考，说明会附加到指令，保存后写入作品。")
                : creating
                  ? tr("请先选择参考素材")
                  : list.data
                    ? tr("此作品没有收藏组合")
                    : tr("正在读取…")}
            </p>
            {entries.map(([k, path]) => (
              <div className="flex items-center gap-3" key={k}>
                {tr(labels[k as Kind])}
                <div className={k === "voice" ? "flex-1" : "size-24"}>
                  <Preview project={origin} path={path} audio={k === "voice"} label={tr(labels[k as Kind])} />
                </div>
              </div>
            ))}
            {extra.map((v) => (
              <div key={v.path} className="flex items-center gap-3">
                {viewLabel(v)}
                <div className="size-24">
                  <Preview project={origin} path={v.path} label={viewLabel(v)} />
                </div>
              </div>
            ))}
            {(error || list.error) && <p role="alert">{error || list.error}</p>}
            <Button
              disabled={!count || (creating ? !name.trim() : !s.grid?.references)}
              onClick={() => void confirmSet()}
            >
              {creating ? tr("确认收藏") : tr("复制并应用")}
            </Button>
          </fieldset>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AssetNavigation({ path }: { path: string }) {
  const ctx = useWorkspace()!;
  const { studio: s } = ctx;
  const [mode, setMode] = useState<"save" | "use">();
  return (
    <>
      <div className="st-asset-actions flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2">
        <Button size="sm" variant="outline" onClick={ctx.back}>
          <ArrowLeft />
          {ctx.backLabel}
        </Button>
        <span className="mr-auto text-xs text-muted-foreground">
          {s.target} · {pictures(s.plan).length}
          {tr("/6 图")}
        </span>
        <Button
          size="sm"
          variant="ghost"
          aria-label={tr("收藏组合")}
          title={tr("收藏组合")}
          onClick={() => setMode("save")}
        >
          <Bookmark />
          <span>{tr("收藏组合")}</span>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label={tr("复用组合")}
          title={tr("复用组合")}
          onClick={() => setMode("use")}
        >
          <Copy />
          <span>{tr("复用组合")}</span>
        </Button>
      </div>
      <nav
        aria-label={tr("资产分类")}
        className="relative st-asset-tabs flex shrink-0 gap-1 overflow-auto border-b p-2 text-sm"
      >
        {assetTypes.map(([key, label, Icon]) =>
          key === "products" && !s.desk.single ? null : (
            <Link
              key={key}
              href={"/" + key}
              replace
              aria-current={path === "/" + key ? "page" : undefined}
              className="flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 hover:bg-muted aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary"
            >
              <Icon size={16} />
              {tr(label)}
            </Link>
          ),
        )}
      </nav>
      {path === "/props" && (
        <p className="border-b px-4 py-2 text-xs text-muted-foreground">
          {tr("跨片段保持外观一致的物件，如手包、杯子或乐器。与场景共用一个参考位。")}
        </p>
      )}
      {!s.grid?.references && (
        <p className="p-2 text-xs">
          {tr(s.grid ? "当前引擎仅支持文本，切换引擎后可用于创作。" : "未连接视频引擎，仍可整理和复用素材。")}
        </p>
      )}
      {mode && <Presets s={s} creating={mode === "save"} close={() => setMode(undefined)} />}
    </>
  );
}

export function FileCard({ path }: { path: string }) {
  const { studio: s, useAsset: applyAsset } = useWorkspace()!;
  const [shared, mark] = useState(false);
  const [slot, choose] = useState<Slot | "other">("other");
  const audio = /\.(wav|mp3|m4a)$/i.test(path),
    video = /\.(mp4|mov|webm)$/i.test(path);
  const selected = audio
    ? s.plan.voice === path
    : video
      ? s.plan.motion === path
      : pictures(s.plan).some((x) => x.path === path);
  return (
    <article className="flex min-w-0 flex-col gap-2 rounded-xl border bg-card p-3">
      <div className="flex h-28 items-center justify-center rounded-lg bg-muted">
        {audio ? <Music /> : video ? <Film /> : <Preview project={s.project} path={path} label={path} />}
      </div>
      <span className="truncate text-xs" title={path}>
        {mediaName(s.desk, path)}
      </span>
      <PrepareMedia path={path} s={s} />
      {audio || video ? (
        <span className="flex h-9 items-center text-sm">{audio ? tr("独立声线") : tr("动作参考视频")}</span>
      ) : (
        <NativeSelect
          className="st-field"
          aria-label={tr("图片用途")}
          value={slot}
          onChange={(e) => choose(e.target.value as Slot | "other")}
        >
          <option value="other">{tr("通用参考")}</option>
          {order.map((k) => (
            <option value={k} key={k}>
              {tr(slots[k])}
            </option>
          ))}
        </NativeSelect>
      )}
      <Button
        size="sm"
        disabled={!s.grid?.references || selected}
        onClick={() =>
          applyAsset(
            audio
              ? { voice: path, audio: "generate" }
              : video
                ? { motion: path }
                : slot === "other"
                  ? addReference(s.plan, path)
                  : { slots: { ...s.plan.slots, [slot]: path } },
          )
        }
      >
        {selected ? tr("已选用") : s.applyLabel}
      </Button>
      <Button
        variant="outline"
        size="sm"
        disabled={shared}
        onClick={() => {
          if (confirm(tr("允许所有作品使用这份档案及关联素材？")))
            void s.run(tr("处理中…"), async () => {
              await post(library + "/change", {
                action: "save",
                kind: audio ? "audio" : video ? "video" : "image",
                project: s.project,
                path,
                details: { name: mediaName(s.desk, path).slice(0, 200), file: path },
              });
              mark(true);
            });
        }}
      >
        {tr(shared ? "已加入资产库" : "加入全局资产库")}
      </Button>
    </article>
  );
}
export function ProjectFiles() {
  const { studio: s } = useWorkspace()!;
  const [query, search] = useState("");
  const [recent, add] = useState("");
  const [limit, more] = useState(12);
  const files = s.desk.media
    .filter((f) => f.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => Number(b === recent) - Number(a === recent));
  return (
    <main className="relative min-h-0 flex-1 overflow-auto p-4">
      <div className="mb-4 flex flex-wrap gap-2">
        <Input
          className="st-field min-w-0 flex-1"
          type="search"
          placeholder={tr("搜索文件名")}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <label className="st-file-action relative inline-flex cursor-pointer items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground focus-within:ring-2">
          <Upload size={16} />
          <span>{tr("导入文件")}</span>
          <input
            type="file"
            accept="image/*,video/*,audio/*"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file)
                void s.upload(file, (path) => {
                  add(path);
                  search("");
                });
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {!files.length && (
        <p className="p-6 text-sm text-muted-foreground">
          {query ? tr("未找到文件") : tr("导入图片、视频或音频，再选择用途。")}
        </p>
      )}
      <div className="grid auto-rows-fr grid-cols-[repeat(auto-fill,minmax(min(100%,180px),1fr))] gap-3">
        {files.slice(0, limit).map((f) => (
          <FileCard key={f} path={f} />
        ))}
      </div>
      {limit < files.length && (
        <Button className="my-3" variant="outline" onClick={() => more(limit + 12)}>
          {tr("显示更多文件")}
        </Button>
      )}
    </main>
  );
}

export function ShotReferences({ s, openAssets }: { s: Studio; openAssets: () => void }) {
  const { plan, patch } = s;
  const extra = plan.extra_views ?? [];
  const roles = order.filter((k) => plan.slots[k]);
  const entries = pictures(plan);
  function remove(i: number) {
    if (i >= roles.length) patch({ extra_views: extra.filter((_, index) => index !== i - roles.length) });
    else patch({ slots: { ...plan.slots, [roles[i]]: "" } });
  }
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs text-muted-foreground">
          {tr("参考图")} · {entries.length}/6
          {plan.motion && <span className="block">{tr("已选动作片")}</span>}
          {plan.voice && <span className="block">{tr("已选声线")}</span>}
        </span>
        <Button size="sm" variant="outline" onClick={openAssets}>
          {tr("从资产库选择")}
        </Button>
      </div>
      {plan.actor && (
        <div className="flex items-center justify-between text-sm">
          <span className="truncate">
            {tr("人物 ·")} {plan.actor}
          </span>
          <Button
            size="xs"
            variant="ghost"
            onClick={() =>
              patch({
                actor: "",
                slots: { ...plan.slots, body: "", face: "" },
                extra_views: generalViews(plan),
                voice: "",
              })
            }
          >
            {tr("移除人物")}
          </Button>
        </div>
      )}
      {entries.map((v, i) => (
        <div key={i} className="flex items-center gap-2 text-xs">
          <div className="size-10 shrink-0 overflow-hidden rounded border">
            <Preview project={s.project} path={v.path} />
          </div>
          <span className="min-w-0 flex-1 break-words">
            {tr("图")} {i + 1} · {v.label}
          </span>
          {i > roles.length && (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={tr("前移 ") + v.label}
              onClick={() => {
                const index = i - roles.length;
                const next = [...extra];
                next.splice(index - 1, 0, ...next.splice(index, 1));
                patch({ extra_views: next });
              }}
            >
              <ArrowUp />
            </Button>
          )}
          <Button variant="ghost" size="icon-sm" aria-label={tr("移除 ") + v.label} onClick={() => remove(i)}>
            <X />
          </Button>
        </div>
      ))}
      <details>
        <summary>{tr("来源链接")}</summary>
        <Input
          type="url"
          className="st-field"
          maxLength={2000}
          value={plan.source}
          placeholder={tr("商品或原片出处")}
          onChange={(e) => patch({ source: e.target.value })}
        />
      </details>
    </section>
  );
}
