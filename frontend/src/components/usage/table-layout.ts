import { useUsagePreference } from "./usage-preferences";
export type Side = "left" | "right";
export interface Column {
  id: string;
  label: string;
  width: number;
  optional?: boolean;
  locked?: boolean;
  numeric?: boolean;
}
export interface Layout {
  widths: Record<string, number>;
  visible: Record<string, boolean>;
  order: string[];
  pins: Record<string, Side>;
}
const empty: Layout = { widths: {}, visible: {}, order: [], pins: {} };
export const clamp = (n: number) => Math.round(Math.min(640, Math.max(64, n)));
const validKey = (x: unknown): x is string => typeof x === "string" && /^[a-z]+$/.test(x);
export function decodeLayout(value: unknown): Layout {
  const raw = value as Partial<Layout> | null;
  return {
    widths: Object.fromEntries(
      Object.entries(raw?.widths ?? {})
        .filter(([k, v]) => validKey(k) && Number.isFinite(v))
        .map(([k, v]) => [k, clamp(v)]),
    ),
    visible: Object.fromEntries(
      Object.entries(raw?.visible ?? {}).filter(([k, v]) => validKey(k) && typeof v === "boolean"),
    ),
    pins: Object.fromEntries(
      Object.entries(raw?.pins ?? {}).filter(([k, v]) => validKey(k) && (v === "left" || v === "right")),
    ),
    order: Array.isArray(raw?.order) ? [...new Set(raw.order.filter(validKey))] : [],
  };
}
export function orderedColumns(columns: Column[], layout: Layout) {
  const side = (id: string) => (layout.pins[id] === "left" ? -1 : layout.pins[id] === "right" ? 1 : 0);
  const rank = new Map(layout.order.map((id, i) => [id, i]));
  return [...columns].sort(
    (a, b) => side(a.id) - side(b.id) || (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity),
  );
}
export function moveColumn(layout: Layout, columns: Column[], id: string, to: string) {
  const order = orderedColumns(columns, layout).map((c) => c.id);
  const from = order.indexOf(id),
    target = order.indexOf(to);
  if (from < 0 || target < 0 || from === target) return layout;
  order.splice(from, 1);
  order.splice(target, 0, id);
  const pins = { ...layout.pins };
  if (pins[to]) pins[id] = pins[to];
  else delete pins[id];
  return { ...layout, pins, order };
}

const sortFields: Record<string, string[]> = {
  tasks: "id queued start end duration calls project status source provider type target model cost".split(
    " ",
  ),
  calls: "record time end duration model status media project target task error cost".split(" "),
  sessions: "id time first session model project calls usage input output cost".split(" "),
  breakdown: "name calls rate success failed cancelled unpriced cost".split(" "),
};
export function useTableSort(key: string) {
  const fields = sortFields[key] ?? [];
  const [value, save] = useUsagePreference("sort." + key, "", (raw) =>
    typeof raw === "string" && fields.includes(raw.replace(/^-/, "")) ? raw : "",
  );
  const field = value.replace(/^-/, "");
  return {
    value,
    field,
    fields,
    desc: value.startsWith("-"),
    toggle: (id: string) => save(value === id ? "-" + id : value === "-" + id ? "" : id),
    clear: () => save(""),
  };
}
export type Sorting = ReturnType<typeof useTableSort>;
export function useUsageTable(key: string, definitions: Column[], sort?: Sorting) {
  const defaults: Layout = definitions.some((c) => c.id === "actions")
    ? { ...empty, pins: { actions: "right" } }
    : empty;
  const [layout, save] = useUsagePreference("columns." + key, defaults, (raw) => {
    const decoded = decodeLayout(raw);
    return (raw as Partial<Layout> | null)?.pins ? decoded : { ...decoded, pins: defaults.pins };
  });
  const columns = orderedColumns(definitions, layout);
  const shown = columns.filter((c) => c.locked || (layout.visible[c.id] ?? !c.optional));
  return {
    key,
    columns,
    shown,
    sort,
    pins: layout.pins,
    width: (c: Column) => layout.widths[c.id] ?? c.width,
    resize: (c: Column, n: number) => save({ ...layout, widths: { ...layout.widths, [c.id]: clamp(n) } }),
    toggle: (c: Column) => {
      if (c.locked) return;
      if (sort?.field === c.id) sort.clear();
      save({ ...layout, visible: { ...layout.visible, [c.id]: !shown.includes(c) } });
    },
    pin: (id: string, side: Side) => {
      const pins = { ...layout.pins };
      if (pins[id] === side) delete pins[id];
      else pins[id] = side;
      save({ ...layout, pins });
    },
    move: (id: string, to: string) => save(moveColumn(layout, definitions, id, to)),
    reset: () => {
      save(defaults);
      sort?.clear();
    },
  };
}
export type Model = ReturnType<typeof useUsageTable>;
