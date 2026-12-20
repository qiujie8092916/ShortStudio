import { parseUsageFilters, writeUsageFilters, type UsageRecordsFilters } from "@/stores/usage-records-store";

// Carry only dimensions the destination understands. The task queue is scoped by project.
export function usageDestination(search: string, panel: string, patch: Partial<UsageRecordsFilters> = {}) {
  const params = new URLSearchParams(search);
  const filters = { ...parseUsageFilters(search), ...patch };
  params.delete("panel");
  params.delete("task");
  params.delete("calls");
  params.delete("callRecord");
  params.delete("callStatus");
  if (panel !== "queue") {
    params.delete("queuePage");
    params.delete("queueStatus");
  }
  params.delete("fromCalls");
  params.delete("record");
  if (panel === "stats" || panel === "queue") params.set("panel", panel);
  const view = panel === "agent" ? "agent" : "generation";
  return writeUsageFilters(params, {
    ...filters,
    view,
    status: panel === "generation" ? filters.status : "all",
    segment: panel === "generation" ? filters.segment : null,
    mediaType: view === "agent" ? null : filters.mediaType,
  });
}
