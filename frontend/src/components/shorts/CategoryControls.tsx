import { useRef, useState, type ReactNode, type DragEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronRight,
  Folder,
  FolderPlus,
  ListFilter,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Settings2,
  Square,
  Tags,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { tr } from "@/i18n/studioText";
import {
  assign,
  categoryTree,
  categoryKey,
  removalPlan,
  parentOptions,
  reorder,
  type Category,
  type Organizer,
  type Selection,
} from "./categories";
import { useCategoryRail } from "./rail";

type Pane =
  | { type: "manage" | "browse" }
  | { type: "name"; group?: Category; parent?: string }
  | { type: "delete"; group: Category }
  | { type: "assign"; ids: string[] };
const transfer = "application/x-studio-category-items";

export function useOrganizer(c: Organizer, ids: string[]) {
  const [pane, open] = useState<Pane>();
  const [checked, check] = useState<string[]>();
  const { collapsed, collapse } = useCategoryRail();
  const available = new Set(ids);
  const selection = checked?.filter((id) => available.has(id)) ?? [];
  const selectedIds = new Set(selection);
  const picking = checked !== undefined;
  const toggle = (id: string) =>
    check(selection.includes(id) ? selection.filter((x) => x !== id) : [...selection, id]);
  const show = (next?: Pane) => {
    c.clearError();
    open(next);
  };
  const pick = (id: string) => {
    c.filter(id);
    check(undefined);
    show();
  };
  const move = async (ids: string[], target: string) => {
    const changes = { [target]: true };
    if (await c.save(assign(c.groups, ids, changes))) check(undefined);
  };
  return {
    c,
    ids,
    pane,
    show,
    pick,
    selectedIds,
    check,
    selection,
    picking,
    toggle,
    collapsed,
    collapse,
    move,
  };
}

type Controls = ReturnType<typeof useOrganizer>;

export function CategoryCard({
  tools,
  id,
  name,
  className = "",
  children,
}: {
  tools: Controls;
  id: string;
  name: string;
  className?: string;
  children: ReactNode;
}) {
  const { c, picking, selection, toggle, show } = tools;
  const selected = tools.selectedIds.has(id);
  const labels = c.lookup.get(id);
  const label = labels?.find((g) => g.id === c.selected) ?? labels?.[0];
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const long = useRef(false);
  const down = useRef({ x: 0, y: 0 });
  const clear = () => clearTimeout(hold.current);
  const action = picking ? tr("选择此项") : tr("调整分类");
  return (
    <article
      className={"st-record " + className}
      data-picked={selected || undefined}
      draggable={!!c.data && !c.busy}
      onDragStart={(e) => {
        clear();
        e.dataTransfer.effectAllowed = "copy";
        e.dataTransfer.setData(
          transfer,
          JSON.stringify({ area: c.area, items: selected ? selection : [id] }),
        );
      }}
      onPointerDown={(e) => {
        clear();
        long.current = false;
        down.current = { x: e.clientX, y: e.clientY };
        if (e.pointerType !== "touch" || picking || !c.data) return;
        if ((e.target as Element).closest("button:not(.st-cover),input,select,textarea")) return;
        hold.current = setTimeout(() => {
          long.current = true;
          toggle(id);
        }, 520);
      }}
      onContextMenu={(e) => {
        if (long.current) e.preventDefault();
      }}
      onPointerMove={(e) => {
        if (Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y) > 8) clear();
      }}
      onPointerCancel={clear}
      onPointerUp={clear}
      onPointerLeave={clear}
      onClickCapture={(e) => {
        if (!picking && !long.current) return;
        e.preventDefault();
        e.stopPropagation();
        if (!long.current) toggle(id);
        long.current = false;
      }}
    >
      <button
        type="button"
        className="st-categorize"
        disabled={!c.data || c.busy}
        aria-label={action + " · " + name}
        aria-pressed={picking ? selected : undefined}
        title={[action, ...(labels?.map((g) => c.paths.get(g.id)) ?? [])].join(" · ")}
        onClick={() => show({ type: "assign", ids: [id] })}
      >
        {picking ? selected ? <CheckSquare /> : <Square /> : <Tags />}
        {!picking && labels && label && (
          <>
            <span>{label.name}</span>
            {labels.length > 1 && <small>+{labels.length - 1}</small>}
          </>
        )}
      </button>
      {children}
    </article>
  );
}

function CategoryList({ tools }: { tools: Controls }) {
  const { c, pick } = tools;
  const [over, hover] = useState("");
  const [folded, fold] = useState<Set<string>>(() => new Set());
  let hiddenBelow = Infinity;
  const visible = [];
  for (const f of c.filters) {
    if (f.depth > hiddenBelow) continue;
    hiddenBelow = folded.has(f.id) ? f.depth : Infinity;
    visible.push(f);
  }
  function drop(event: DragEvent, target: string) {
    event.preventDefault();
    hover("");
    try {
      const data = JSON.parse(event.dataTransfer.getData(transfer)) as {area?: unknown; items?: unknown};
      if (data.area !== c.area || !Array.isArray(data.items)) return;
      const allowed = new Set(tools.ids);
      const items = (data.items as unknown[]).filter((id): id is string => typeof id === "string" && allowed.has(id));
      if (items.length) void tools.move(items, target);
    } catch {
      /* Ignore unrelated drops. */
    }
  }
  return (
    <div className="st-category-options">
      {visible.map(({ id, name, path, depth, expandable, count }) => (
        <div key={id} className="st-category-row ps-(--indent)" style={{ "--indent": Math.min(depth, 4) * 12 + "px" } as React.CSSProperties}>
          {expandable && (
            <button
              type="button"
              className="st-branch"
              aria-expanded={!folded.has(id)}
              aria-label={(folded.has(id) ? tr("展开子分类") : tr("收起子分类")) + " · " + path}
              onClick={() => {
                const next = new Set(folded);
                if (!next.delete(id)) next.add(id);
                fold(next);
              }}
            >
              <ChevronRight />
            </button>
          )}
          <button
            type="button"
            className="st-category-filter"
            title={path}
            aria-label={path + " · " + count}
            aria-pressed={id === c.selected}
            data-over={(!!id && id === over) || undefined}
            onClick={() => pick(id)}
            onDragOver={(e) => {
              if (!id || !e.dataTransfer.types.includes(transfer)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              hover(id);
            }}
            onDragLeave={() => hover("")}
            onDrop={(e) => id && drop(e, id)}
          >
            {!id ? <ListFilter /> : !expandable && <Folder />}
            <span className="min-w-0 flex-1 truncate">{name}</span>
            <span className="tabular-nums text-xs text-muted-foreground">{count}</span>
          </button>
        </div>
      ))}
    </div>
  );
}

export function CategoryLayout({ tools, children }: { tools: Controls; children: ReactNode }) {
  const { c, selection, picking, show, check, ids, collapsed, collapse } = tools;
  const message = c.error || c.message;
  return (
    <div className="st-organizer">
      <div className="st-category-tools" data-picking={picking || undefined}>
        <Button
          size="icon-sm"
          variant="ghost"
          className="st-cat-wide"
          title={collapsed ? tr("展开分类") : tr("收起分类")}
          aria-label={collapsed ? tr("展开分类") : tr("收起分类")}
          onClick={() => collapse(!collapsed)}
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </Button>
        <Button
          size="sm"
          variant="outline"
          title={c.paths.get(c.selected)}
          className={collapsed ? "" : "st-cat-narrow"}
          onClick={() => show({ type: "browse" })}
        >
          <ListFilter />
          <span className="max-w-36 truncate">{c.filters.find((f) => f.id === c.selected)?.name}</span>
        </Button>
        {!collapsed && (
          <strong className="st-cat-wide text-sm max-w-56 truncate" title={c.paths.get(c.selected)}>
            {c.paths.get(c.selected) || tr("分类")}
          </strong>
        )}
        <Button size="sm" variant="ghost" disabled={!c.data} onClick={() => show({ type: "name" })}>
          <FolderPlus />
          {tr("新建分类")}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          title={tr("管理分类")}
          aria-label={tr("管理分类")}
          disabled={!c.data}
          onClick={() => show({ type: "manage" })}
        >
          <Settings2 />
        </Button>
        {message && !tools.pane && (
          <span role="status" className={c.error ? "text-destructive" : "text-muted-foreground"}>
            {message}
          </span>
        )}
        {c.error && !tools.pane && (
          <Button size="sm" variant="outline" onClick={() => void c.refresh()}>
            {tr("重试")}
          </Button>
        )}
        <div className="ml-auto flex flex-wrap gap-1">
          {picking ? (
            <>
              <Button size="sm" variant="outline" onClick={() => check(ids)}>
                {tr("全选筛选结果")}
              </Button>
              <Button
                size="sm"
                disabled={!selection.length}
                onClick={() => show({ type: "assign", ids: selection })}
              >
                <Tags />
                {tr("调整分类")} · {selection.length}
              </Button>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={tr("取消选择")}
                onClick={() => check(undefined)}
              >
                <X />
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" disabled={!ids.length || !c.data} onClick={() => check([])}>
              <CheckSquare />
              {tr("批量选择")}
            </Button>
          )}
        </div>
      </div>
      <div className="st-category-content" data-picking={picking || undefined}>
        {!collapsed && (
          <aside className="st-cat-wide" aria-label={tr("分类")}>
            <CategoryList tools={tools} />
          </aside>
        )}
        <div className="min-w-0 flex-1">{children}</div>
      </div>
      {tools.pane && <CategoryDialog key={tools.pane.type} tools={tools} pane={tools.pane} />}
    </div>
  );
}

function CategoryDialog({ tools, pane }: { tools: Controls; pane: Pane }) {
  const { c, show } = tools;
  const [snapshot] = useState(c.data);
  const [name, setName] = useState(pane.type === "name" ? pane.group?.name || "" : "");
  const [changes, update] = useState<Selection>({});
  const [extra, add] = useState<Category[]>([]);
  const groups = [...(snapshot?.groups ?? []), ...extra];
  const tree = categoryTree(pane.type === "manage" ? c.groups : groups);
  const editing = pane.type === "name" ? pane.group : undefined;
  const [parent, setParent] = useState(
    editing?.parent ?? (pane.type === "name" ? pane.parent : undefined) ?? "",
  );
  const title =
    pane.type === "assign"
      ? tr("调整分类")
      : pane.type === "delete"
        ? tr("删除分类")
        : pane.type === "name"
          ? pane.group
            ? tr("编辑分类")
            : tr("新建分类")
          : pane.type === "browse"
            ? tr("分类")
            : tr("管理分类");
  const stale = !!snapshot && snapshot.revision !== c.data?.revision;
  const create = () => ({
    id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join(
      "",
    ),
    name: name.trim(),
    parent: parent || undefined,
    items: [],
  });
  const conflict = groups.some(
    (g) => editing?.id !== g.id && (g.parent ?? "") === parent && categoryKey(g.name) === categoryKey(name),
  );
  const removal = pane.type === "delete" ? removalPlan(groups, pane.group) : undefined;
  const invalid = stale || c.busy || conflict || !name.trim();
  const submit = async () => {
    if (stale || c.busy) return;
    if (pane.type === "name" && !invalid) {
      const next = pane.group
        ? groups.map((g) =>
            g.id === pane.group?.id ? { ...g, name: name.trim(), parent: parent || undefined } : g,
          )
        : [...groups, create()];
      if (await c.save(next, snapshot?.revision)) show();
    } else if (pane.type === "delete" && removal && !removal.conflict) {
      if (await c.save(removal.next, snapshot?.revision)) {
        if (c.selected === pane.group.id) c.filter(pane.group.parent ?? "");
        show();
      }
    } else if (pane.type === "assign") {
      const next = assign(groups, pane.ids, changes);
      if (name.trim() && !conflict) next.push({ ...create(), items: pane.ids });
      if (await c.save(next, snapshot?.revision)) {
        tools.check(undefined);
        show();
      }
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !c.busy) show();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {title}
            {pane.type === "assign" && " · " + pane.ids.length}
          </DialogTitle>
        </DialogHeader>
        <DialogBody spacing={3}>
          {pane.type === "browse" && <CategoryList tools={tools} />}
          {pane.type === "manage" &&
            tree.rows.map(({ group: g, path }) => {
              const siblings = tree.children.get(g.parent ?? "")!;
              return (
                <div key={g.id} className="st-category-manage flex min-w-0 items-center gap-1">
                  <span className="min-w-0 flex-1 break-words text-sm">{path}</span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={tr("新建子分类") + " · " + path}
                    title={tr("新建子分类")}
                    disabled={c.busy}
                    onClick={() => show({ type: "name", parent: g.id })}
                  >
                    <FolderPlus />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={tr("上移分类") + " · " + path}
                    title={tr("上移分类")}
                    disabled={c.busy || siblings[0] === g}
                    onClick={() => void c.save(reorder(c.groups, g, -1))}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={tr("下移分类") + " · " + path}
                    title={tr("下移分类")}
                    disabled={c.busy || siblings[siblings.length - 1] === g}
                    onClick={() => void c.save(reorder(c.groups, g, 1))}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={tr("编辑分类") + " · " + path}
                    title={tr("编辑分类")}
                    disabled={c.busy}
                    onClick={() => show({ type: "name", group: g })}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={tr("删除分类") + " · " + path}
                    title={tr("删除分类")}
                    disabled={c.busy}
                    onClick={() => show({ type: "delete", group: g })}
                  >
                    <Trash2 />
                  </Button>
                </div>
              );
            })}
          {pane.type === "delete" && (
            <>
              <strong className="break-words">{tree.paths.get(pane.group.id)}</strong>
              <p className="text-sm text-muted-foreground">
                {removal?.count
                  ? tr("仅删除当前分类，直属子分类上移一级。所有内容和其他分类都会保留。")
                  : tr("仅删除分类，保留全部内容和其他分类。")}
              </p>
            </>
          )}
          {removal?.conflict && (
            <p role="alert" className="break-words text-sm text-destructive">
              <strong>{removal.conflict.name}</strong> ·{" "}
              {tr("上移后会出现同名分类，请先重命名或移动其中一个。")}
            </p>
          )}
          {pane.type === "assign" && (
            <>
              <p className="text-sm text-muted-foreground">{tr("可多选，取消勾选可移出分类。")}</p>
              {tree.rows.some((row) => row.expandable) && (
                <p className="text-sm text-muted-foreground">
                  {tr("只勾选直接归属的分类，筛选上级时也会显示下级内容。")}
                </p>
              )}
              {tree.rows.map(({ group: g, path }) => {
                const members = new Set(g.items);
                const count = pane.ids.filter((id) => members.has(id)).length;
                const mixed = !(g.id in changes) && count > 0 && count < pane.ids.length;
                const checked = changes[g.id] ?? count === pane.ids.length;
                return (
                  <label key={g.id} className="flex min-h-9 cursor-pointer items-center gap-3 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-primary"
                      checked={checked}
                      ref={(el) => {
                        if (el) el.indeterminate = mixed;
                      }}
                      onChange={(e) => update({ ...changes, [g.id]: e.target.checked })}
                    />
                    <span className="min-w-0 break-words">{path}</span>
                    {mixed && (
                      <small className="ml-auto text-muted-foreground">{tr("部分选中，保持不变")}</small>
                    )}
                  </label>
                );
              })}
            </>
          )}
          {(pane.type === "name" || pane.type === "assign") && (
            <>
              {groups.length > 0 && (
                <label className="grid gap-1 text-sm text-muted-foreground">
                  {pane.type === "assign" ? tr("新分类的上级") : tr("上级分类")}
                  <NativeSelect
                    aria-label={pane.type === "assign" ? tr("新分类的上级") : tr("上级分类")}
                    className="st-field text-foreground"
                    value={parent}
                    onChange={(e) => setParent(e.target.value)}
                  >
                    <option value="">{tr("无上级（顶级分类）")}</option>
                    {parentOptions(tree.rows, editing?.id).map(({ group, path }) => (
                      <option key={group.id} value={group.id}>
                        {path}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
              )}
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (invalid) return;
                  if (pane.type === "name") {
                    void submit();
                    return;
                  }
                  const fresh = create();
                  add([...extra, fresh]);
                  update({ ...changes, [fresh.id]: true });
                  setName("");
                }}
              >
                <Input
                  className="min-w-0"
                  value={name}
                  maxLength={40}
                  aria-label={tr("分类名称")}
                  placeholder={tr(pane.type === "assign" ? "新建分类" : "分类名称")}
                  onChange={(e) => setName(e.target.value)}
                />
                {pane.type === "assign" && (
                  <Button
                    type="submit"
                    variant="outline"
                    size="icon"
                    title={tr("新建分类")}
                    aria-label={tr("新建分类")}
                    disabled={invalid}
                  >
                    <FolderPlus />
                  </Button>
                )}
              </form>
              {conflict && (
                <p role="alert" className="text-sm text-destructive">
                  {tr("分类名称已存在")}
                </p>
              )}
            </>
          )}
          {!!c.error && (
            <p role="alert" className="text-sm text-destructive">
              {c.error}
            </p>
          )}
          {!c.error && stale && pane.type !== "manage" && pane.type !== "browse" && (
            <p role="alert" className="text-sm text-destructive">
              {tr("分类已在其他窗口修改，请重新操作。")}
            </p>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" disabled={c.busy} onClick={() => show()}>
            {tr(pane.type === "browse" || pane.type === "manage" ? "关闭" : "取消")}
          </Button>
          {pane.type === "manage" || pane.type === "browse" ? (
            <Button onClick={() => show({ type: "name" })} disabled={c.busy}>
              <FolderPlus />
              {tr("新建分类")}
            </Button>
          ) : (
            <Button
              variant={pane.type === "delete" ? "destructive" : "default"}
              disabled={
                !!removal?.conflict || c.busy || stale || conflict || (pane.type === "name" && invalid)
              }
              onClick={() => void submit()}
            >
              {pane.type === "delete" ? (
                <>
                  <Trash2 />
                  {tr("删除分类")}
                </>
              ) : (
                <>
                  <Check />
                  {tr("保存分类")}
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
