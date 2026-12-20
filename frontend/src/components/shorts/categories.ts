import { useSearch } from "wouter";
import { replaceParams } from "./location";
import { useCallback, useEffect, useRef, useState } from "react";
import { requestJson } from "@/api/transport";
import { errMsg } from "@/utils/async";
import { tr } from "@/i18n/studioText";
import type { Kind } from "./catalog";
import { post } from "./studio";

export type Area = Kind | "work";
export type Category = { id: string; name: string; parent?: string; items: string[] };
type Index = { revision: number; groups: Category[] };
export type Selection = Record<string, boolean>;

export function assign(groups: Category[], ids: string[], changes: Selection) {
  const items = new Set(ids);
  return groups.map((g) => {
    if (!(g.id in changes)) return g;
    return {
      ...g,
      items: changes[g.id]
        ? Array.from(new Set([...g.items, ...ids]))
        : g.items.filter((id) => !items.has(id)),
    };
  });
}

export function memberships(groups: Category[]) {
  const byItem = new Map<string, Category[]>();
  for (const group of groups)
    for (const id of group.items) {
      const list = byItem.get(id) ?? [];
      list.push(group);
      byItem.set(id, list);
    }
  return byItem;
}

export function categoryTree(groups: Category[]) {
  const children = new Map<string, Category[]>();
  const paths = new Map<string, string>();
  for (const g of groups) {
    const key = g.parent ?? "";
    const siblings = children.get(key) ?? [];
    siblings.push(g);
    children.set(key, siblings);
  }
  const rows: { group: Category; depth: number; path: string; expandable: boolean }[] = [];
  const stack = (children.get("") ?? []).map((group) => ({ group, depth: 0 })).reverse();
  while (stack.length) {
    const { group, depth } = stack.pop()!;
    const path = group.parent ? paths.get(group.parent) + " / " + group.name : group.name;
    paths.set(group.id, path);
    const branch = children.get(group.id) ?? [];
    rows.push({ group, depth, path, expandable: branch.length > 0 });
    for (let i = branch.length - 1; i >= 0; i--) stack.push({ group: branch[i], depth: depth + 1 });
  }
  return { rows, paths, children };
}

export function parentOptions(rows: ReturnType<typeof categoryTree>["rows"], editing?: string) {
  const blocked = new Set<string>();
  return rows.filter(({ group }) => {
    if (group.id === editing || (group.parent && blocked.has(group.parent))) {
      blocked.add(group.id);
      return false;
    }
    return true;
  });
}

export function reorder(groups: Category[], group: Category, delta: -1 | 1) {
  const siblings = groups.filter((g) => g.parent === group.parent);
  const other = siblings[siblings.indexOf(group) + delta];
  if (!other) return groups;
  return groups.map((g) => (g === group ? other : g === other ? group : g));
}

export const categoryKey = (name: string) => name.normalize("NFKC").trim().toLowerCase();

export function removalPlan(groups: Category[], target: Category) {
  const children = groups.filter((g) => g.parent === target.id);
  const siblings = new Set(
    groups.filter((g) => g.id !== target.id && g.parent === target.parent).map((g) => categoryKey(g.name)),
  );
  const conflict = children.find((g) => siblings.has(categoryKey(g.name)));
  // Splice the promoted branch into the old position, preserving sibling order.
  const next = groups.flatMap((g) =>
    g.id === target.id
      ? children.map((child) => ({ ...child, parent: target.parent }))
      : g.parent === target.id
        ? []
        : [g],
  );
  return { next, conflict, count: children.length };
}

export function categoryFilters(groups: Category[], available: string[]) {
  const { rows, paths } = categoryTree(groups);
  const visible = new Set(available);
  const byGroup = new Map<string, Set<string>>();
  for (const { group } of rows) {
    byGroup.set(group.id, new Set(group.items.filter((id) => visible.has(id))));
  }
  // Children are visited first. Never write inherited membership back to the index.
  for (let i = rows.length - 1; i >= 0; i--) {
    const { id, parent } = rows[i].group;
    if (!parent) continue;
    const destination = byGroup.get(parent)!;
    for (const item of byGroup.get(id)!) destination.add(item);
  }
  const filters = [
    { id: "", name: tr("全部"), path: tr("全部"), depth: 0, expandable: false, count: visible.size },
    ...rows.map(({ group, path, depth, expandable }) => ({
      id: group.id,
      name: group.name,
      path,
      depth,
      expandable,
      count: byGroup.get(group.id)!.size,
    })),
  ];
  return { filters, paths, byGroup };
}

export function useCategories(area: Area, available: string[], linked = false) {
  const path = "/shorts/personal/categories/" + area;
  const [data, set] = useState<Index>();
  const [local, setLocal] = useState("");
  const query = useSearch();
  const active = linked ? new URLSearchParams(query).get("category") || "" : local;
  const filter = (id: string) => linked ? replaceParams({ category: id }) : setLocal(id);
  const [error, fail] = useState("");
  const [busy, lock] = useState(false);
  const [message, notify] = useState("");
  const serial = useRef(0);
  const refresh = useCallback((signal?: AbortSignal) => {
    const request = ++serial.current;
    return requestJson<Index>(path, { signal })
      .then((loaded) => {
        if (signal?.aborted || serial.current !== request) return;
        set(loaded);
        fail("");
      })
      .catch((e) => {
        if (!signal?.aborted && serial.current === request) fail(tr(errMsg(e)));
      });
  }, [path]);
  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);
  useEffect(() => {
    if (busy) return;
    const focus = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    return () => {
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [refresh, busy]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => notify(""), 2400);
    return () => clearTimeout(timer);
  }, [message]);
  const groups = data?.groups ?? [];
  const lookup = memberships(groups);
  const current = groups.find((g) => g.id === active);
  const selected = current?.id ?? "";
  useEffect(() => {
    if (linked && data && active && !selected) replaceParams({ category: undefined });
  }, [linked, data, active, selected]);
  const { filters, paths, byGroup } = categoryFilters(groups, available);
  const matches = (id: string) => !selected || !!byGroup.get(selected)?.has(id);
  const save = async (next: Category[], revision = data?.revision) => {
    if (busy || revision === undefined) return false;
    serial.current++;
    lock(true);
    fail("");
    notify("");
    try {
      const result = await post<Index>(path, { revision, groups: next }, "PUT");
      set(result);
      notify(tr("已更新分类"));
      return true;
    } catch (e) {
      const reason = tr(errMsg(e));
      await refresh();
      fail(reason);
      return false;
    } finally {
      lock(false);
    }
  };
  return {
    area,
    data,
    busy,
    groups,
    lookup,
    paths,
    filters,
    selected,
    filter,
    current,
    matches,
    save,
    error,
    message,
    refresh,
    clearError: () => fail(""),
  };
}

export type Organizer = ReturnType<typeof useCategories>;
