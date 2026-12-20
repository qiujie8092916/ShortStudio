import { Segmented } from "@/components/shared/Segmented";
import { usageDestination } from "@/components/usage/usage-navigation";
import { useEffect, useRef } from "react";
import { useLocation, useSearch, Redirect } from "wouter";
import { useTaskRefresh } from "@/hooks/useTaskRefresh";
import { UsageHeaderEntry } from "@/components/usage/UsageHeaderEntry";
import { UsageRecordsSection } from "@/components/usage/UsageRecordsSection";
import { useUsageHeaderStore } from "@/stores/usage-header-store";
import { useTasksStore } from "@/stores/tasks-store";
import { useAppStore } from "@/stores/app-store";
import { tr } from "@/i18n/studioText";
import { ReportingRate, RateControl, useSavedRate } from "../usage/reporting-currency";
import { TaskCenter } from "./TaskCenter";

export function Activity({ project = "" }: { project?: string }) {
  const [path] = useLocation();
  const params = new URLSearchParams(useSearch());
  const inUsage = path.endsWith("/usage");
  const selected = inUsage ? params.get("u_project") || "" : project;
  useTaskRefresh(selected || null);
  const { running, queued } = useTasksStore((s) => s.stats);
  useEffect(() => {
    const store = useUsageHeaderStore.getState();
    void store.setProject(selected, () => useAppStore.getState().usagePanelOpen);
    return () => {
      useAppStore.getState().setUsagePanelOpen(false);
      void store.setProject(null);
    };
  }, [selected]);
  const previous = useRef(0);
  useEffect(() => {
    if (previous.current > 0 && running + queued === 0) void useUsageHeaderStore.getState().refresh();
    previous.current = running + queued;
  }, [running, queued]);
  const href = project ? "/usage" : "~/app/usage";
  return (
    <UsageHeaderEntry
      projectName={selected}
      studioHref={href + (selected ? "?u_project=" + encodeURIComponent(selected) : "")}
    />
  );
}
export function LegacyUsage({ project }: { project?: string }) {
  const params = new URLSearchParams(useSearch());
  params.delete("section");
  if (project && !params.has("u_project")) params.set("u_project", project);
  return <Redirect replace to={(project ? "/usage" : "~/app/usage") + "?" + params.toString()} />;
}
export function UsagePage({ project }: { project?: string }) {
  const [rate, save] = useSavedRate();
  const [path, go] = useLocation();
  const params = new URLSearchParams(useSearch());
  const view = params.get("panel") || (params.get("u_view") === "agent" ? "agent" : "generation");
  const selected = params.get("u_project") || undefined;
  const taskId = view === "queue" ? params.get("task") : null;
  const switchTo = (next: string) => {
    const q = usageDestination(params.toString(), next);
    go(path + "?" + q.toString(), { replace: true });
  };
  const leaveTask = (back: boolean) => {
    params.delete("task");
    params.delete("calls");
    params.delete("callRecord");
    params.delete("callStatus");
    params.delete("fromCalls");
    if (back) params.delete("panel");
    else params.delete("record");
    go(path + "?" + params.toString(), { replace: true });
  };
  return (
    <ReportingRate.Provider value={rate}>
      <main className="st-usage relative st-directory @container/page min-h-0 flex-1 overflow-auto">
        <div className="st-page-heading">
          <h1>{tr("使用记录")}</h1>
          <RateControl rate={rate} save={save} />
          {project && !taskId && (
            <button
              className="text-sm text-muted-foreground hover:text-foreground"
              onClick={() => {
                params.delete("queuePage");
                params.delete("calls");
                params.delete("callRecord");
                params.delete("callStatus");
                if (selected) params.delete("u_project");
                else params.set("u_project", project);
                go(path + "?" + params.toString(), { replace: true });
              }}
            >
              {tr(selected ? "查看所有作品" : "仅当前作品")}
            </button>
          )}
        </div>
        <UsageRecordsSection
          studioView={view === "stats" || view === "queue" ? "stats" : "records"}
          navigation={
            <Segmented
              className="usage-tabs"
              label={tr("使用记录")}
              value={view}
              onChange={switchTo}
              items={[
                ["queue", tr("制作任务")],
                ["generation", tr("模型调用")],
                ["agent", tr("AI 会话")],
                ["stats", tr("构成")],
              ]}
            />
          }
          queue={
            view === "queue" ? (
              <TaskCenter
                key={JSON.stringify([selected, taskId])}
                project={selected}
                taskId={taskId}
                onShowAll={() => leaveTask(false)}
                onReturn={params.has("record") || params.has("fromCalls") ? () => leaveTask(true) : undefined}
              />
            ) : undefined
          }
        />
      </main>
    </ReportingRate.Provider>
  );
}
