import { useSearch } from "wouter";
import { home, type Desk, type Version } from "./model";

// Preserve router history state, the hash and query keys owned by other panels.
export function replaceParams(changes: Record<string, string | undefined>) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
}

export function useListChoice<T extends string>(key: string, fallback: T, options: readonly T[]) {
  const raw = new URLSearchParams(useSearch()).get(key);
  const value = options.find((item) => item === raw) ?? fallback;
  return [value, (next: T) => replaceParams({ [key]: next === fallback ? undefined : next })] as const;
}

export function creationLocation(project: string, desk: Desk, versions: Version[]) {
  const path = location.pathname.replace(/\/$/, "");
  const root = home(project);
  const tool = path.startsWith(root + "/") ? path.slice(root.length + 1) : "";
  const asset = ["characters", "products", "scenes", "props", "images", "videos", "audios", "media"].includes(tool);
  if (path !== root && path !== root + "/episodes" && !asset) return;
  const params = new URLSearchParams(location.search);
  const clip = params.get("clip");
  const review = params.get("review");
  const version = review ? versions.find((v) => v.id === review && v.file && (!clip || v.plan.unit === clip)) : undefined;
  const id = clip || version?.plan.unit;
  const shot = id ? desk.shots.find((s) => s.unit_id === id) : undefined;
  const take = shot && version?.plan.episode === shot.episode ? version : undefined;
  return {
    key: JSON.stringify([path, clip, review]),
    shot,
    take,
    missing: (!!clip && !shot) || (!!review && !take),
  };
}
