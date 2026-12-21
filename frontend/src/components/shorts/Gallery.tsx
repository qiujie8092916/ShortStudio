import { FirstVideo } from "./FirstVideo";
import { useListChoice } from "./location";
import { CategoryCard, CategoryLayout, useOrganizer } from "./CategoryControls";
import { useCategories } from "./categories";
import { Segmented } from "@/components/shared/Segmented";
import { Progress } from "@/components/ui/progress";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "wouter";
import { API } from "@/api";
import { projectSettingsPath } from "@/app-routes";
import { tr } from "@/i18n/studioText";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogHeader } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useProjectExport } from "@/components/layout/useProjectExport";
import {
  ChevronDown,
  Search,
  ArchiveRestore,
  PencilLine,
  Copy,
  FileDown,
  Settings2,
  ArrowDownAZ,
  Clock3,
  Archive,
  ArrowUpRight,
  LayoutGrid,
  Rows3,
  Ellipsis,
  FileUp,
  Heart,
  Trash2,
} from "lucide-react";
import { errMsg } from "@/utils/async";
import { Projects } from "./Projects";
import { Preview } from "./Preview";
import { home, type Overview } from "./model";
import { useLoad } from "./studio";
import { LibraryLayout } from "./Navigation";

type Work = Overview["projects"][number];
type Mode = "all" | "saved" | "archive";
type Shelf = Record<string, { saved?: boolean; archive?: boolean }>;
function readShelf(key: string): Shelf {
  try {
    const shelf: unknown = JSON.parse(localStorage.getItem(key) || "{}");
    return shelf && typeof shelf === "object" && !Array.isArray(shelf) ? (shelf as Shelf) : {};
  } catch {
    return {};
  }
}
export function ShortHome() {
  useTranslation("studio");
  const [revision, tick] = useState(0);
  const { data, error } = useLoad<Overview>("/shorts", revision);
  return (
    <LibraryLayout area="works">
      <main className="@container/studio relative min-h-0 flex-1 overflow-auto bg-muted/25 text-foreground">
        {data ? (
          <Gallery key={data.draft_scope} data={data} reload={() => tick((n) => n + 1)} />
        ) : (
          <div className="p-8">
            {error || tr("正在读取作品…")}
            {error && <Button onClick={() => tick((n) => n + 1)}>{tr("刷新")}</Button>}
          </div>
        )}
      </main>
    </LibraryLayout>
  );
}
function Gallery({ data, reload }: { data: Overview; reload: () => void }) {
  const key = "studio.shelf." + data.draft_scope;
  const [shelf, set] = useState(() => readShelf(key));
  const [mode, filter] = useListChoice<Mode>("shelf", "all", ["all", "saved", "archive"]);
  const [query, search] = useState("");
  const [sort, order] = useListChoice("sort", "modified", ["modified", "name"]);
  const [list, setList] = useState(() => localStorage.getItem(key + ".display") === "list");
  function display(next: boolean) {
    setList(next);
    try {
      localStorage.setItem(key + ".display", next ? "list" : "grid");
    } catch {
      /* use session state */
    }
  }
  const [message, notice] = useState("");
  const [busy, lock] = useState(false);
  const [action, open] = useState<{ kind: "rename" | "trash" | "export" | "copy"; work: Work }>();
  const [panel, show] = useState(false);
  const [deleted, bin] = useState<Awaited<ReturnType<typeof API.listDeletedProjects>>>();
  const archive = useProjectExport();
  function resume(name: string) {
    const value = localStorage.getItem("studio.resume." + data.draft_scope + "." + name) || "";
    return /^(?:\/episodes\/\d+\?view=edit&tl=[\w-]+|\/\?clip=[\w-]+)$/.test(value) ? value : "";
  }
  const recent = localStorage.getItem("shorts.last");
  const drafts = new Set<string>();
  for (let i = 0; i < sessionStorage.length; i++) {
    const k = sessionStorage.key(i);
    if (k?.startsWith('["studio.draft",'))
      try {
        const parsed: unknown = JSON.parse(k);
        if (!Array.isArray(parsed) || !parsed.every((value: unknown) => typeof value === "string")) continue;
        const [, scope, name] = parsed;
        if (scope === data.draft_scope) drafts.add(name);
      } catch {
        /* unrelated entry */
      }
  }
  function toggle(name: string, field: "archive" | "saved") {
    const next = { ...shelf, [name]: { ...shelf[name], [field]: !shelf[name]?.[field] } };
    try {
      localStorage.setItem(key, JSON.stringify(next));
      set(next);
    } catch (e) {
      notice(errMsg(e));
    }
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    lock(true);
    notice("");
    try {
      await fn();
      open(undefined);
    } catch (e) {
      notice(errMsg(e));
    } finally {
      lock(false);
    }
  }
  async function bring(file: File, copyTitle?: string) {
    let result;
    try {
      result = await API.importProject(file, "rename", { shortsOnly: true });
    } catch (e) {
      if (!(e instanceof Error && "confirmation_required" in e && e.confirmation_required)) throw e;
      const report = "migration_report" in e ? JSON.stringify(e.migration_report, null, 2) : "";
      if (!confirm(e.message + "\n" + report)) return;
      result = await API.importProject(file, "rename", { confirmReport: true, shortsOnly: true });
    }
    if (copyTitle) {
      try {
        await API.updateProject(result.project_name, { title: copyTitle });
      } catch (e) {
        notice(tr("副本已创建，请单独重命名") + " · " + errMsg(e));
        reload();
        return;
      }
    }
    notice([tr("已导入"), result.project_name, ...result.warnings].join(" · "));
    reload();
  }
  async function execute(form: FormData) {
    if (!action) return;
    const {
      work: { name },
      kind,
    } = action;
    if (kind === "rename") {
      const rawTitle = form.get("title");
      const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
      if (!title) throw Error(tr("请填写作品名称"));
      await API.updateProject(name, { title });
    } else if (kind === "trash") await API.deleteProject(name);
    else if (kind === "export") {
      archive.open(name);
      return;
    } else {
      const rawTitle = form.get("title");
      const copyTitle = typeof rawTitle === "string" ? rawTitle.trim() : "";
      if (!copyTitle) throw Error(tr("请填写作品名称"));
      const { download_token } = await API.requestExportToken(name, "full");
      const response = await fetch(API.getExportDownloadUrl(name, download_token, "full"));
      if (!response.ok) throw Error(response.statusText);
      await bring(new File([await response.blob()], name + ".zip", { type: "application/zip" }), copyTitle);
      return;
    }
    reload();
  }
  const results = data.projects
    .filter(
      (p) =>
        !!shelf[p.name]?.archive === (mode === "archive") &&
        (mode !== "saved" || shelf[p.name]?.saved) &&
        p.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
    )
    .sort((a, b) =>
      sort === "name" ? a.title.localeCompare(b.title) : (b.modified ?? 0) - (a.modified ?? 0),
    );
  const categories = useCategories(
    "work",
    results.map((p) => p.name),
    true,
  );
  const items = results.filter((p) => categories.matches(p.name));
  const tools = useOrganizer(
    categories,
    items.map((p) => p.name),
  );
  return (
    <div className="st-home w-full">
      <section className="st-home-actions st-page-heading">
        <h1>
          {tr("最近作品")} <span>{items.length}</span>
        </h1>
        <Button
          variant="outline"
          disabled={busy}
          aria-label={tr("回收站")}
          title={tr("回收站")}
          onClick={() =>
            void run(async () => {
              bin(await API.listDeletedProjects());
              show(true);
            })
          }
        >
          <Trash2 />
          <span className="hidden @3xl/studio:inline">{tr("回收站")}</span>
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          aria-label={tr("导入工程")}
          title={tr("导入工程")}
          onClick={() => document.getElementById("import-archive")?.click()}
        >
          <FileUp />
          <span className="hidden @3xl/studio:inline">{tr("导入工程")}</span>
        </Button>
        <input
          type="file"
          accept=".zip"
          hidden
          id="import-archive"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void run(() => bring(file));
          }}
        />
        {data.projects.length > 0 && <FirstVideo welcome={false} reload={reload} />}
        <Projects info={data} />
      </section>
      {!data.projects.length && <FirstVideo welcome reload={reload} />}
      {data.projects.length > 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <Segmented<Mode>
            label={tr("作品状态")}
            value={mode}
            onChange={filter}
            items={[
              ["all", tr("全部作品")],
              ["saved", tr("收藏")],
              ["archive", tr("归档")],
            ]}
          />
          <div className="ml-auto flex w-full min-w-0 items-center gap-2 @3xl/studio:w-auto @3xl/studio:min-w-56 @3xl/studio:max-w-md @3xl/studio:flex-1">
            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                inset="start"
                className="h-9"
                type="search"
                placeholder={tr("搜索作品名称")}
                aria-label={tr("搜索作品")}
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="outline"
                    className="h-9"
                    aria-label={tr("排序方式") + " · " + tr(sort === "name" ? "作品名称" : "最近修改")}
                  />
                }
              >
                {sort === "name" ? <ArrowDownAZ /> : <Clock3 />}
                <span className="hidden @[380px]/studio:inline">
                  {tr(sort === "name" ? "作品名称" : "最近修改")}
                </span>
                <ChevronDown className="text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuRadioGroup
                  value={sort}
                  onValueChange={(value) => order(value === "name" ? "name" : "modified")}
                >
                  <DropdownMenuRadioItem closeOnClick className="min-h-9" value="modified">
                    <Clock3 />
                    {tr("最近修改")}
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem closeOnClick className="min-h-9" value="name">
                    <ArrowDownAZ />
                    {tr("作品名称")}
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              size="icon"
              variant="outline"
              aria-label={tr(list ? "网格视图" : "列表视图")}
              title={tr(list ? "网格视图" : "列表视图")}
              onClick={() => display(!list)}
            >
              {list ? <LayoutGrid /> : <Rows3 />}
            </Button>
          </div>
        </div>
      )}
      {message && (
        <p role="status" className="mb-3 break-words text-sm">
          {message}
        </p>
      )}
      {data.unsupported ? (
        <p role="status" className="mb-3 text-sm text-muted-foreground">
          {tr("已保留未展示的非短视频工程")} · {data.unsupported}
        </p>
      ) : null}
      {data.unavailable?.length ? (
        <p role="alert">
          {tr("无法读取部分作品")} · {data.unavailable.join(", ")}
        </p>
      ) : null}
      {busy && <Progress value={null} className="w-full" />}
      {data.projects.length > 0 && (
        <CategoryLayout tools={tools}>
          {data.projects.length > 0 && !items.length && (
            <div className="st-empty" role="status">
              {query ? (
                <Search />
              ) : mode === "saved" ? (
                <Heart />
              ) : mode === "archive" ? (
                <Archive />
              ) : (
                <LayoutGrid />
              )}
              <strong>
                {tr(
                  categories.selected
                    ? "分类中暂无匹配内容"
                    : query
                      ? "未找到作品"
                      : mode === "saved"
                        ? "暂无收藏"
                        : mode === "archive"
                          ? "暂无归档作品"
                          : "新建作品，从创作描述或已有视频开始。",
                )}
              </strong>
              {query ? (
                <Button variant="outline" onClick={() => search("")}>
                  {tr("清空搜索")}
                </Button>
              ) : mode === "saved" ? (
                tr("点作品封面上的心形图标，将作品加入收藏。")
              ) : mode === "archive" ? (
                tr("在作品菜单中选择归档，稍后可在这里恢复。")
              ) : null}
            </div>
          )}
          <div className={list ? "st-list" : "st-collection st-grid"}>
            {items.map((p) => (
              <CategoryCard key={p.name} className="group" id={p.name} name={p.title} tools={tools}>
                <Link href={"~" + home(p.name) + resume(p.name)} className="block">
                  <div className="st-cover">
                    {p.cover ? (
                      <div className="absolute inset-0">
                        <Preview project={p.name} path={p.cover} />
                      </div>
                    ) : (
                      <div
                        className="st-art"
                        data-overflow-ok="Decorative rings clipped by the cover"
                        aria-hidden
                        style={
                          {
                            "--tint": String(
                              190 + (Array.from(p.name).reduce((sum, c) => sum + c.charCodeAt(0), 0) % 115),
                            ),
                          } as React.CSSProperties
                        }
                      >
                        <i />
                        <i />
                        <i />
                        <span>{p.aspect}</span>
                      </div>
                    )}
                    {p.name === recent && (
                      <span className="absolute bottom-3 right-3 rounded-md bg-background/90 px-2 py-1 text-xs">
                        {tr(resume(p.name).startsWith("/episodes/") ? "继续剪辑" : "上次打开")}
                      </span>
                    )}
                  </div>
                  <div className="st-meta">
                    <h3 className="flex items-center justify-between gap-2 font-semibold">
                      <span className="truncate" title={p.title}>
                        {p.title}
                      </span>
                      <ArrowUpRight size={15} className="shrink-0 text-muted-foreground" />
                    </h3>
                    <div className="mt-2 flex flex-wrap gap-2 text-xs text-muted-foreground">
                      {p.modified
                        ? new Date(p.modified * 1000).toLocaleDateString(
                            document.documentElement.lang || undefined,
                          )
                        : null}
                      {drafts.has(p.name) && (
                        <span className="text-primary">{tr("仅本标签页暂存，关闭前请保存")}</span>
                      )}
                      <span className="ml-auto">
                        {p.seconds ? tr("计划时长 ") + p.seconds + " s" : tr("草稿")}
                      </span>
                    </div>
                  </div>
                </Link>
                <div className="st-card-actions">
                  <Button
                    size="icon"
                    variant="secondary"
                    aria-label={tr("收藏")}
                    title={tr(shelf[p.name]?.saved ? "取消收藏" : "收藏")}
                    aria-pressed={!!shelf[p.name]?.saved}
                    onClick={() => toggle(p.name, "saved")}
                  >
                    <Heart className={shelf[p.name]?.saved ? "fill-primary text-primary" : ""} />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          size="icon"
                          variant="secondary"
                          aria-label={tr("管理作品")}
                          title={tr("管理作品")}
                        />
                      }
                    >
                      {" "}
                      <Ellipsis />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-44 [&_[role=menuitem]]:min-h-9">
                      {(
                        [
                          ["rename", "重命名", PencilLine],
                          ["copy", "复制作品", Copy],
                          ["export", "导出工程", FileDown],
                        ] as const
                      ).map(([kind, label, Icon]) => (
                        <DropdownMenuItem
                          key={kind}
                          onClick={() => {
                            notice("");
                            open({ kind, work: p });
                          }}
                        >
                          <Icon />
                          {tr(label)}
                        </DropdownMenuItem>
                      ))}
                      <DropdownMenuItem
                        render={
                          <Link href={"~" + projectSettingsPath(p.name, undefined, { from: "works" })} />
                        }
                      >
                        <Settings2 />
                        {tr("作品设置")}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => toggle(p.name, "archive")}>
                        {shelf[p.name]?.archive ? <ArchiveRestore /> : <Archive />}
                        {tr(shelf[p.name]?.archive ? "取消归档" : "归档")}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => {
                          notice("");
                          open({ kind: "trash", work: p });
                        }}
                      >
                        <Trash2 />
                        {tr("移至回收站")}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </CategoryCard>
            ))}
          </div>
        </CategoryLayout>
      )}
      {archive.element}
      <Dialog
        open={!!action}
        onOpenChange={(v) => {
          if (!v && !busy) open(undefined);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {action &&
                tr(
                  { rename: "重命名", trash: "移至回收站", export: "导出工程", copy: "复制作品" }[
                    action.kind
                  ],
                )}
            </DialogTitle>
          </DialogHeader>
          {action && (
            <form
              className="relative min-h-0 space-y-4 overflow-y-auto p-5"
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                void run(() => execute(form));
              }}
            >
              {action.kind === "rename" ? (
                <Input required name="title" defaultValue={action.work.title} maxLength={80} />
              ) : (
                <>
                  <strong>{action.work.title}</strong>
                  {action.kind === "copy" && (
                    <label className="block">
                      {tr("副本名称")}
                      <Input
                        required
                        name="title"
                        maxLength={80}
                        defaultValue={(tr("副本") + " · " + action.work.title).slice(0, 80)}
                      />
                    </label>
                  )}
                  <p className="text-sm">
                    {tr(
                      action.kind === "trash"
                        ? "仅在保留期内可以恢复。"
                        : "工程包可能包含私人素材、提示词和对话，不包含时间线渲染文件。",
                    )}
                  </p>
                </>
              )}
              {message && <p role="alert">{message}</p>}
              <Button disabled={busy} type="submit">
                {tr("确认")}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!panel}
        onOpenChange={(v) => {
          if (!v) show(false);
        }}
      >
        <DialogContent size="xl">
          <DialogHeader>
            <DialogTitle>{tr("回收站")}</DialogTitle>
          </DialogHeader>
          <div className="relative max-h-[65dvh] overflow-y-auto p-4">
            {deleted?.retention_days} {tr("天内可恢复")}
            {deleted?.projects.map((p) => (
              <div key={p.id} className="flex items-center gap-2 border-b py-3">
                <span className="mr-auto">{p.title || p.name}</span>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await API.restoreDeletedProject(p.id);
                      bin(await API.listDeletedProjects());
                      reload();
                    })
                  }
                >
                  {tr("恢复")}
                </Button>
              </div>
            ))}
            {message}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
