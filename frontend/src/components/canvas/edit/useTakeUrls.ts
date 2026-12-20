import { useEffect, useState } from "react";
import { requestJson } from "@/api/transport";
import { api } from "@/components/shorts/model";
import { takePath } from "@/components/shorts/cutModel";
import type { PlaybackSegment } from "./playback-schedule";

const empty: Record<string, string> = {};
// Candidate files remain private. Use the same short-lived scoped playback cookies as Review.
export function useTakeUrls(project: string, segments: PlaybackSegment[]) {
  const ids = [...new Set(segments.flatMap((s) => (s.take && s.hasVideo ? [s.take] : [])))].sort().join(",");
  const [attempt, refresh] = useState(0);
  const [result, set] = useState<{ key: string; urls: Record<string, string>; failed: boolean }>();
  const key = project + "/" + ids;
  useEffect(() => {
    if (!ids) return;
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      const urls: Record<string, string> = {};
      let failed = false;
      await Promise.all(
        ids.split(",").map(async (id) => {
          try {
            const res = await requestJson<{ url: string }>(
              api(project) + "/playback?path=" + encodeURIComponent(takePath(id)),
              { method: "POST", signal },
            );
            urls[id] = res.url;
          } catch {
            failed = true;
          }
        }),
      );
      if (!signal.aborted) set({ key, urls, failed });
    };
    void load();
    const timer = window.setInterval(() => void load(), 25 * 60 * 1000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [ids, key, project, attempt]);
  const current = result?.key === key ? result : undefined;
  return { urls: current?.urls ?? empty, failed: current?.failed, retry: () => refresh((n) => n + 1) };
}
