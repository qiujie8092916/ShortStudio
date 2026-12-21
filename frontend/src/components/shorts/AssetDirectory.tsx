import { FileCard } from "./Assets";
import { mediaName } from "./model";
import { useListChoice } from "./location";
import { CategoryCard, CategoryLayout, useOrganizer } from "./CategoryControls";
import { useCategories } from "./categories";
import { Segmented } from "@/components/shared/Segmented";
import { useState } from "react";
import { useSearch, Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogBody,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Archive,
  ArrowUpRight,
  Check,
  FolderOpen,
  Globe,
  LockKeyhole,
  Plus,
  Search,
  Settings2,
} from "lucide-react";
import { tr } from "@/i18n/studioText";
import { CatalogEditor } from "./CatalogEditor";
import { CatalogPreview } from "./CatalogPreview";
import { CharacterButton } from "./CharacterPicker";
import {
  cover,
  kinds,
  searchEntries,
  similar,
  useDirectory,
  type Kind,
  type Entry,
  type Directory,
} from "./catalog";
import { UseAsset } from "./UseAsset";

export function LibraryPage() {
  const tab = new URLSearchParams(useSearch()).get("tab") || "character";
  const kind = Object.hasOwn(kinds, tab) ? (tab as Kind) : "character";
  return (
    <>
      <nav
        className="relative st-asset-tabs flex shrink-0 gap-1 overflow-x-auto border-b px-4 py-2"
        aria-label={tr("资产分类")}
      >
        {Object.entries(kinds).map(([key, label]) => (
          <Link
            key={key}
            className="shrink-0 rounded-lg px-3 py-2 text-sm hover:bg-muted aria-[current=page]:bg-muted aria-[current=page]:font-semibold"
            href={"~/app/assets?tab=" + key}
            replace
            aria-current={key === kind ? "page" : undefined}
          >
            {tr(label)}
          </Link>
        ))}
      </nav>
      <AssetDirectory key={kind} kind={kind} />
    </>
  );
}

function Compare({ dir, a, b, close }: { dir: Directory; a: Entry; b: Entry; close: () => void }) {
  const [choice, pick] = useState<Entry>();
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !dir.busy) close();
      }}
    >
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{tr("对比同名资产")}</DialogTitle>
        </DialogHeader>
        <DialogBody spacing={4}>
          <p className="text-sm text-muted-foreground">
            {tr("选择保留的主档案。关联作品下次使用时采用主档案，原档案和草稿保留。")}
          </p>
          <div className="grid gap-3 @md:grid-cols-2">
            {[a, b].map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => pick(row)}
                aria-pressed={choice === row}
                className="min-w-0 space-y-2 rounded-xl border p-3 text-left text-sm aria-pressed:border-primary aria-pressed:bg-primary/5"
              >
                <div className="grid h-36 place-items-center overflow-hidden rounded-lg bg-muted">
                  <CatalogPreview row={row} path={cover(row.details)} />
                </div>
                <strong className="flex items-center gap-2 break-all">
                  {row.details.name}
                  {choice === row && <Check size={16} />}
                </strong>
                <p>{row.works.join(" · ") || tr("资产库")}</p>
                <p className="whitespace-pre-line break-words text-muted-foreground">
                  {[
                    row.details.description,
                    ...(["identity", "personality", "style", "changes"] as const).map(
                      (k) => row.details.profile[k],
                    ),
                  ]
                    .filter(Boolean)
                    .join("\n")}
                </p>
                <span className="flex flex-wrap gap-1">
                  {row.details.photos.map((photo) => (
                    <span
                      className="grid size-12 place-items-center overflow-hidden rounded bg-muted"
                      key={photo.path}
                    >
                      <CatalogPreview row={row} path={photo.path} />
                    </span>
                  ))}
                </span>
              </button>
            ))}
          </div>
          {dir.error && (
            <p role="alert" className="text-destructive">
              {dir.error}
            </p>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            {tr("取消")}
          </Button>
          <Button
            disabled={!choice || dir.busy}
            onClick={() => {
              const other = choice === a ? b : a;
              if (choice && confirm(tr("确认合并这些档案？")))
                void dir.perform("merge", choice, { other: other.id, other_version: other.version }, close);
            }}
          >
            {tr("确认合并")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AssetDirectory({ kind, advanced }: { kind: Kind; advanced?: () => void }) {
  const dir = useDirectory();
  const [q, search] = useState(""),
    [scope, select] = useListChoice<string>(
      "scope",
      "all",
      dir.project ? ["all", "archive", "local"] : ["all", "archive"],
    ),
    [editor, edit] = useState<Entry | "new">(),
    [pair, compare] = useState<[Entry, Entry]>(),
    [limit, more] = useState(24);
  const { project, ctx } = dir;
  const all = dir.items.filter((a) => a.kind === kind);
  const results = searchEntries(all, kind, q, project).filter((a) =>
    scope === "archive" ? a.archived : !a.archived && (scope === "all" || !!a.members[project]),
  );
  const desk = ctx?.studio.desk;
  const fileTypes: Partial<Record<Kind, RegExp>> = {
    video: /\.(mp4|mov|webm|m4v)$/i,
    image: /\.(png|jpe?g|webp)$/i,
    audio: /\.(mp3|wav|m4a)$/i,
  };
  const localFiles =
    desk && project && scope !== "archive"
      ? desk.media.filter(
          (path) =>
            !path.startsWith("source/shorts/library/") &&
            fileTypes[kind]?.test(path) &&
            mediaName(desk, path).toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()),
        )
      : [];
  const categories = useCategories(
    kind,
    [...results.map((a) => a.id), ...localFiles.map((path) => "file:" + path)],
    true,
  );
  const rows = results.filter((a) => categories.matches(a.id));
  const privateFiles = categories.selected ? [] : localFiles;
  const tools = useOrganizer(
    categories,
    rows.map((a) => a.id),
  );
  return (
    <main className="relative st-directory min-h-0 flex-1 overflow-auto">
      <div className="st-page-heading">
        <h1>
          {tr(project ? kinds[kind] : "资产库")} <span>{rows.length + privateFiles.length}</span>
        </h1>
        <div className="flex flex-wrap gap-2">
          {project && kind === "character" && <CharacterButton />}
          {advanced && (
            <Button
              variant="outline"
              aria-label={tr("作品高级工具")}
              title={tr("作品高级工具")}
              size="icon"
              onClick={advanced}
            >
              <Settings2 />
            </Button>
          )}
          <Button onClick={() => edit("new")}>
            <Plus />
            {tr(kind === "character" ? "添加角色" : "新增资产")}
          </Button>
        </div>
      </div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Segmented
          label={tr("资产范围")}
          value={scope}
          onChange={select}
          items={[
            ["all", tr("所有资产")],
            ...(project ? [["local", tr("当前作品")] as const] : []),
            ["archive", tr("归档")],
          ]}
        />
        <div className="relative ml-auto w-full max-w-xs">
          <Search size={15} className="absolute top-2.5 left-3 text-muted-foreground" />
          <Input
            type="search"
            aria-label={tr("搜索资产名称或描述")}
            placeholder={tr("搜索资产名称或描述")}
            inset="start"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </div>
      </div>
      {dir.error && (
        <div role="alert" className="mb-3 text-destructive">
          {dir.error}{" "}
          <Button variant="ghost" onClick={dir.retry}>
            {tr("重试")}
          </Button>
        </div>
      )}
      {!!dir.missing && <p role="alert">{tr("无法读取部分作品")}</p>}
      <CategoryLayout tools={tools}>
        {dir.loading ? (
          <p role="status">{tr("正在读取资产…")}</p>
        ) : !rows.length && !privateFiles.length ? (
          <div className="st-empty">
            <FolderOpen />
            <strong>
              {tr(categories.selected ? "分类中暂无匹配内容" : q ? "未找到匹配资产" : "暂无资产")}
            </strong>
            <span>{tr("在上方添加资产，选择后可用于创作。")}</span>
          </div>
        ) : null}
        {privateFiles.length > 0 && (
          <section className="mb-5">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-medium">
              <LockKeyhole size={14} />
              {tr("项目文件")} · {tr("仅当前作品")}
            </h2>
            <div className="st-collection">
              {privateFiles.slice(0, limit).map((path) => (
                <FileCard key={path} path={path} />
              ))}
            </div>
            {privateFiles.length > limit && (
              <Button variant="outline" onClick={() => more(limit + 24)}>
                {tr("加载更多")}
              </Button>
            )}
          </section>
        )}
        <div className="st-collection">
          {rows.slice(0, limit).map((a) => {
            const local = a.members[project],
              d = a.details;
            const matches = all.filter((b) => similar(a, b));
            const attached = !!local && a.kind === "character" && !!ctx?.studio.desk.actors[local];
            const Icon = a.scope ? LockKeyhole : Globe;
            return (
              <CategoryCard tools={tools} id={a.id} key={a.id} name={d.name}>
                <button
                  type="button"
                  className="st-cover"
                  onClick={() => edit(a)}
                  aria-label={tr("查看档案") + " " + d.name}
                >
                  <CatalogPreview row={a} path={cover(d)} alt={d.name} />
                </button>
                <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
                  <div className="flex items-center gap-2">
                    <h2 className="min-w-0 flex-1 truncate font-semibold" title={d.name}>
                      {d.name}
                    </h2>
                    {!a.archived && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={tr("归档") + " " + d.name}
                        title={tr("归档")}
                        disabled={dir.busy}
                        onClick={() => {
                          if (confirm(tr("归档后将不再供新作品选用，已有引用不变。")))
                            void dir.perform("archive", a);
                        }}
                      >
                        <Archive />
                      </Button>
                    )}
                  </div>
                  <p
                    title={a.works.join(" · ")}
                    className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground"
                  >
                    <Icon size={13} />
                    <span className="truncate">
                      {a.scope ? tr("仅当前作品") : a.works.join(" · ") || tr("所有作品")}
                    </span>
                  </p>
                  {d.description && (
                    <p className="line-clamp-2 break-words text-xs text-muted-foreground">{d.description}</p>
                  )}
                  <div className="mt-auto grid min-w-0 gap-2">
                    {matches.map((m) => (
                      <Button key={m.id} size="sm" variant="secondary" onClick={() => compare([a, m])}>
                        {tr("对比同名资产")}
                      </Button>
                    ))}
                    {a.merged ? (
                      <span>{tr("已合并 · 保留原档案")}</span>
                    ) : a.archived ? (
                      <Button variant="outline" onClick={() => void dir.perform("restore", a)}>
                        {tr("恢复")}
                      </Button>
                    ) : (
                      <>
                        {a.scope && (
                          <Button
                            variant="ghost"
                            onClick={() => {
                              if (confirm(tr("允许所有作品使用这份档案及关联素材？")))
                                void dir.perform("publish", a);
                            }}
                          >
                            {tr("加入全局资产库")}
                          </Button>
                        )}
                        <Button className="mt-auto" variant="outline" size="sm" onClick={() => edit(a)}>
                          {tr(a.kind === "character" ? "管理参考图 ·" : "编辑档案")}
                          {a.kind === "character" && d.photos.length}
                        </Button>
                        {attached &&
                        ctx.studio.grid?.references &&
                        ctx.studio.desk.actors[local] &&
                        d.photos.length > 0 ? (
                          <UseAsset
                            asset={{
                              type: "character",
                              name: local,
                              sheetPath: null,
                              description: d.description,
                              aliasCount: 0,
                              derivativeCount: 0,
                              referenceCount: 0,
                            }}
                          />
                        ) : (
                          project && (
                            <Button disabled={dir.busy} size="sm" onClick={() => void dir.perform("use", a)}>
                              <ArrowUpRight />
                              {tr(
                                !ctx?.studio.grid?.references
                                  ? "关联到作品"
                                  : local
                                    ? "用于当前创作"
                                    : "关联并使用",
                              )}
                            </Button>
                          )
                        )}
                      </>
                    )}
                  </div>
                </div>
              </CategoryCard>
            );
          })}
        </div>
        {rows.length > limit && (
          <Button className="mt-5" variant="outline" onClick={() => more((n) => n + 24)}>
            {tr("显示更多文件")}
          </Button>
        )}
      </CategoryLayout>
      {editor && (
        <CatalogEditor
          defaultPrivate={scope === "local" || (!!project && ["image", "video", "audio"].includes(kind))}
          onCreate={(id) => {
            if (scope === "archive") select("all");
            search("");
            if (categories.current) void tools.move([id], categories.current.id);
          }}
          kind={kind}
          row={editor === "new" ? undefined : editor}
          dir={dir}
          close={() => edit(undefined)}
        />
      )}
      {pair && <Compare a={pair[0]} b={pair[1]} dir={dir} close={() => compare(undefined)} />}
    </main>
  );
}
