import {
  Children,
  isValidElement,
  useLayoutEffect,
  createContext,
  useContext,
  useRef,
  type ComponentProps,
  type ReactNode,
} from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { tr } from "@/i18n/studioText";


import {
  Columns3,
  RotateCcw,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  ArrowLeftToLine,
  ArrowRightToLine,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import { clamp, type Column, type Model } from "./table-layout";
export { decodeLayout, useUsageTable, useTableSort, type Sorting } from "./table-layout";

export function TableToolbar({
  model,
  title,
  id,
  children,
  onRefresh,
  busy,
}: {
  model: Model;
  title: string;
  id?: string;
  children?: ReactNode;
  onRefresh?: () => void;
  busy?: boolean;
}) {
  return (
    <header className="usage-toolbar">
      <h3 id={id} className="text-sm font-medium">
        {title}
      </h3>
      {children}
      <div className="usage-controls">
        {onRefresh && (
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={busy}>
            <RefreshCw className={busy ? "animate-spin" : ""} />
            {tr("刷新")}
          </Button>
        )}
        <ColumnMenu model={model} />
      </div>
    </header>
  );
}

function ColumnMenu({ model }: { model: Model }) {
  const { columns, sort } = model;
  return (
    <Popover>
      <PopoverTrigger render={<Button type="button" size="sm" variant="outline" />}>
        <Columns3 />
        {tr("显示列")}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="relative w-96 max-w-[94vw] overflow-y-auto max-h-[min(90dvh,var(--available-height))]"
      >
        <div className="px-2 text-xs text-muted-foreground">{tr("拖动表头调整顺序，点击标题排序。")}</div>
        {columns.map((c, i) => (
          <div key={c.id} className="flex items-center gap-0.5 rounded-md hover:bg-muted">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-1 py-2 text-sm">
              <input
                className="size-4 shrink-0 accent-primary"
                type="checkbox"
                disabled={c.locked}
                checked={model.shown.includes(c)}
                onChange={() => model.toggle(c)}
              />
              <span className="min-w-0 break-words">{c.label}</span>
            </label>
            {sort?.fields.includes(c.id) && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={tr("排序") + " · " + c.label}
                title={tr("排序")}
                disabled={!model.shown.includes(c)}
                onClick={() => sort.toggle(c.id)}
              >
                {sort.field !== c.id ? <ArrowUpDown /> : sort.desc ? <ArrowDown /> : <ArrowUp />}
              </Button>
            )}
            {([-1, 1] as const).map((delta) => {
              const text = delta < 0 ? tr("前移") : tr("后移");
              const target = columns[i + delta];
              return (
                <Button
                  type="button"
                  key={delta}
                  variant="ghost"
                  size="icon-sm"
                  title={text}
                  aria-label={text + " · " + c.label}
                  disabled={!target}
                  onClick={() => model.move(c.id, target.id)}
                >
                  {delta < 0 ? <ChevronLeft /> : <ChevronRight />}
                </Button>
              );
            })}
            {(["left", "right"] as const).map((side) => {
              const on = model.pins[c.id] === side;
              const text = on ? tr("取消固定") : side === "left" ? tr("固定到左侧") : tr("固定到右侧");
              return (
                <Button
                  type="button"
                  key={side}
                  variant={on ? "secondary" : "ghost"}
                  size="icon-sm"
                  disabled={!model.shown.includes(c)}
                  aria-pressed={on}
                  aria-label={text + " · " + c.label}
                  title={text}
                  onClick={() => model.pin(c.id, side)}
                >
                  {side === "left" ? <ArrowLeftToLine /> : <ArrowRightToLine />}
                </Button>
              );
            })}
          </div>
        ))}
        <Button type="button" size="sm" variant="ghost" className="mt-2" onClick={model.reset}>
          <RotateCcw />
          {tr("恢复表格默认设置")}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

const Visible = createContext<Model | null>(null);
export function TableRow({ children, ...rest }: ComponentProps<"tr">) {
  const model = useContext(Visible);
  if (!model) return <tr {...rest}>{children}</tr>;
  const fields = new Map(
    Children.toArray(children).flatMap((child) =>
      isValidElement<{ field?: string }>(child) && child.props.field
        ? [[child.props.field, child] as const]
        : [],
    ),
  );
  return <tr {...rest}>{model.shown.map((col) => fields.get(col.id))}</tr>;
}
function pinProps(model: Model | null, id: string) {
  const pin = model?.pins[id];
  if (!pin) return {};
  return { "data-pin": pin, style: { [pin]: "var(--pin-" + id + ",auto)" } };
}
export function Cell({ field, extra, ...props }: ComponentProps<"td"> & { field: string; extra?: boolean }) {
  const model = useContext(Visible);
  const col = model?.shown.find((c) => c.id === field);
  if (model ? !col : extra) return null;
  return (
    <td
      data-numeric={col?.numeric || undefined}
      data-label={col?.label}
      data-field={field}
      {...pinProps(model, field)}
      {...props}
    />
  );
}
const transfer = "application/x-usage-column";
function ColumnHeading({ col, model }: { col: Column; model: Model }) {
  const drag = useRef<{
    x: number;
    start: number;
    table: HTMLTableElement;
    base: number;
    cell: HTMLTableColElement;
  } | null>(null);
  const n = model.width(col);
  const sort = model.sort;
  const selected = sort?.field === col.id;
  const sortable = sort?.fields.includes(col.id);
  return (
    <th
      scope="col"
      data-key={col.id}
      {...pinProps(model, col.id)}
      className={col.numeric ? "text-right" : "text-left"}
      aria-sort={selected ? (sort?.desc ? "descending" : "ascending") : undefined}
      draggable
      onDragStart={(e) => {
        if (drag.current) {
          e.preventDefault();
          return;
        }
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData(transfer, model.key + ":" + col.id);
      }}
      onDragEnd={(e) => {
        e.currentTarget
          .closest("tr")
          ?.querySelectorAll("[data-over]")
          .forEach((el) => el.removeAttribute("data-over"));
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(transfer)) {
          e.preventDefault();
          e.currentTarget.dataset.over = "true";
        }
      }}
      onDragLeave={(e) => delete e.currentTarget.dataset.over}
      onDrop={(e) => {
        e.preventDefault();
        delete e.currentTarget.dataset.over;
        const [key, id] = e.dataTransfer.getData(transfer).split(":");
        if (key === model.key) model.move(id, col.id);
      }}
    >
      {sortable && sort ? (
        <button
          type="button"
          className="usage-sort"
          title={col.label}
          aria-label={col.label}
          onClick={() => sort.toggle(col.id)}
        >
          <span className="truncate">{col.label}</span>
          {selected ? sort.desc ? <ArrowDown /> : <ArrowUp /> : <ArrowUpDown />}
        </button>
      ) : (
        <span className="block truncate" title={col.label}>
          {col.label}
        </span>
      )}
      <span
        role="slider"
        tabIndex={0}
        aria-orientation="horizontal"
        aria-label={tr("调整列宽") + " · " + col.label}
        aria-valuenow={n}
        aria-valuetext={n + tr(" 像素")}
        aria-valuemin={64}
        aria-valuemax={640}
        onDoubleClick={() => model.resize(col, col.width)}
        onKeyDown={(e) => {
          if (["ArrowRight", "ArrowLeft", "Home"].includes(e.key)) {
            e.preventDefault();
            model.resize(col, e.key === "Home" ? col.width : n + (e.key === "ArrowRight" ? 12 : -12));
          }
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          const table = e.currentTarget.closest("table")!;
          const cell = table.querySelectorAll("col")[model.shown.indexOf(col)];
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = {
            x: e.clientX,
            start: n,
            table,
            cell,
            base: model.shown.reduce((a, c) => a + model.width(c), 0),
          };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const w = clamp(d.start + e.clientX - d.x);
          d.cell.style.width = w + "px";
          d.table.style.setProperty("--cols", d.base + w - d.start + "px");
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          if (!d) return;
          drag.current = null;
          model.resize(col, d.start + e.clientX - d.x);
        }}
        onLostPointerCapture={() => {
          const d = drag.current;
          if (!d) return;
          d.cell.style.width = d.start + "px";
          d.table.style.setProperty("--cols", d.base + "px");
          drag.current = null;
        }}
      />
    </th>
  );
}
export function UsageTable({ model, children }: { model: Model; children: ReactNode }) {
  const ref = useRef<HTMLTableElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !el.parentElement) return;
    const container = el.parentElement;
    const headers = Array.from(el.querySelectorAll<HTMLElement>(":scope > thead th"));
    function update() {
      let reserved = 0;
      for (const side of ["left", "right"]) {
        let offset = 0;
        for (const h of side === "left" ? headers : [...headers].reverse()) {
          if (h.dataset.pin !== side) continue;
          // Leave space for the scrollable region when several wide fields are pinned.
          const fits = reserved + h.offsetWidth <= container.clientWidth - 120;
          el?.style.setProperty("--pin-" + h.dataset.key, fits ? offset + "px" : "auto");
          if (fits) {
            offset += h.offsetWidth;
            reserved += h.offsetWidth;
          }
        }
      }
    }
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(container);
    headers.forEach((h) => observer.observe(h));
    return () => observer.disconnect();
  }, [model.shown, model.pins]);
  const minWidth = model.shown.reduce((a, c) => a + model.width(c), 0);
  return (
    <Visible.Provider value={model}>
      <div className="usage-scroll relative overflow-x-auto">
        <table
          ref={ref}
          data-table={model.key}
          className="studio-table usage-table"
          style={{ "--cols": minWidth + "px" } as React.CSSProperties}
        >
          <colgroup>
            {model.shown.map((c) => (
              <col key={c.id} className="w-(--column-width)" style={{ "--column-width": model.width(c) + "px" } as React.CSSProperties} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {model.shown.map((c) => (
                <ColumnHeading key={c.id} col={c} model={model} />
              ))}
            </tr>
          </thead>
          {children}
        </table>
      </div>
    </Visible.Provider>
  );
}
