import { useReportingRate } from "./reporting-currency";
import { useTableSort } from "./table-layout";
import { useUsagePreference } from "./usage-preferences";
import { ChevronDown } from "lucide-react";
import { ArrowRight, ListChecks, MessagesSquare } from "lucide-react";
import { tr } from "@/i18n/studioText";
import { usageDestination } from "./usage-navigation";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useSearch } from "wouter";
import { useShallow } from "zustand/react/shallow";
import { cn } from "cn";

import { useTaskRefresh } from "@/hooks/useTaskRefresh";
import { selectActiveTasks, useTasksStore } from "@/stores/tasks-store";
import {
  parseUsageFilters,
  parseUsageRecordId,
  useUsageRecordsStore,
  viewPatch,
  writeUsageFilters,
} from "@/stores/usage-records-store";
import type { UsageRecordsFilters } from "@/stores/usage-records-store";
import type { TaskItem, UsageView } from "@/types";
import { Button } from "@/components/ui/button";
import { CancelConfirmDialog } from "./CancelConfirmDialog";
import { UsageAttentionCard } from "./UsageAttentionCard";
import { UsageBreakdownCard } from "./UsageBreakdownCard";
import { UsageFilterBar } from "./UsageFilterBar";
import { UsageKpiStrip } from "./UsageKpiStrip";
import { UsageRecordDetailModal } from "./UsageRecordDetailModal";
import { UsageRecordsCard } from "./UsageRecordsCard";
import { UsageSessionsCard } from "./UsageSessionsCard";
import { UsageSubscriptionCard } from "./UsageSubscriptionCard";
import { UsageTrendCard } from "./UsageTrendCard";
import { providerLabelResolver } from "./usage-record-format";
import { useRefreshResumedDownloads } from "./use-refresh-resumed-downloads";
import { useTaskCancellation } from "./use-task-cancellation";
import { sortByStartedDesc, taskToUsageRecordView, usageRecordToView } from "./usage-record-view";

const PENDING_POLL_MS = 3000;

const VIEWS: { value: UsageView; labelKey: string }[] = [
  { value: "generation", labelKey: "usage_view_generation" },
  { value: "agent", labelKey: "usage_view_agent" },
];

function taskMatchesFilters(task: TaskItem, filters: UsageRecordsFilters): boolean {
  if (filters.project !== null && task.project_name !== filters.project) return false;
  if (filters.mediaType !== null && task.media_type !== filters.mediaType) return false;
  if (filters.provider !== null && task.provider_id !== filters.provider) return false;
  if (filters.segment !== null && task.resource_id !== filters.segment) return false;
  if (filters.model !== null && task.model !== filters.model) return false;
  return true;
}

export function UsageRecordsSection({
  studioView,
  navigation,
  queue,
}: { studioView?: "stats" | "records"; navigation?: React.ReactNode; queue?: React.ReactNode } = {}) {
  const [collapsed, collapse] = useUsagePreference("overview", false, (v) => v === true);
  const { t, i18n } = useTranslation("dashboard");
  const [location, navigate] = useLocation();
  const search = useSearch();

  const stats = studioView === "stats";
  const calls = studioView === "records";
  const parsedFilters = useMemo(
    () => parseUsageFilters(stats ? usageDestination(search, "stats").toString() : search),
    [search, stats],
  );
  const { view, range, project, provider, model, mediaType, segment, status } = parsedFilters;
  const filters = useMemo(
    () => ({ view, range, project, provider, model, mediaType, segment, status }),
    [view, range, project, provider, model, mediaType, segment, status],
  );
  const usdCny = useReportingRate();
  const sorting = useTableSort(view === "agent" ? "sessions" : "calls");
  const sort = calls ? sorting.value : "";
  const recordId = stats ? null : parseUsageRecordId(search);

  useTaskRefresh(filters.project, !studioView);

  const summary = useUsageRecordsStore((s) => s.summary);
  const records = useUsageRecordsStore((s) => s.records);
  const sessions = useUsageRecordsStore((s) => s.sessions);
  const pendingRecords = useUsageRecordsStore((s) => s.pendingRecords);
  const recordsLoading = useUsageRecordsStore((s) => s.recordsLoading);
  const recordsFailed = useUsageRecordsStore((s) => s.recordsFailed);
  const summaryLoading = useUsageRecordsStore((s) => s.summaryLoading);
  const summaryFailed = useUsageRecordsStore((s) => s.summaryFailed);
  const total = useUsageRecordsStore((s) => s.total);
  const pageIndex = useUsageRecordsStore((s) => s.pageIndex);
  const nextCursor = useUsageRecordsStore((s) => s.nextCursor);
  const detailId = useUsageRecordsStore((s) => s.detailId);
  const detail = useUsageRecordsStore((s) => s.detail);
  const detailLoading = useUsageRecordsStore((s) => s.detailLoading);
  const detailFailed = useUsageRecordsStore((s) => s.detailFailed);
  const applyFilters = useUsageRecordsStore((s) => s.applyFilters);
  const refresh = useUsageRecordsStore((s) => s.refresh);
  useRefreshResumedDownloads(!stats && filters.view === "generation" ? records : [], refresh);
  const refreshSummary = useUsageRecordsStore((s) => s.refreshSummary);
  const refreshPending = useUsageRecordsStore((s) => s.refreshPending);
  const goToPage = useUsageRecordsStore((s) => s.goToPage);
  const openDetail = useUsageRecordsStore((s) => s.openDetail);
  const closeDetail = useUsageRecordsStore((s) => s.closeDetail);

  const truncated = useTasksStore((s) => s.activeTruncated);
  const activeTasks = useTasksStore(useShallow(selectActiveTasks));

  const openedRef = useRef(false);
  useEffect(() => {
    const opened = openedRef.current;
    openedRef.current = true;
    void applyFilters(filters, { refetchSummary: !opened, mode: studioView, sort, usdCny });
  }, [filters, applyFilters, studioView, sort, usdCny]);

  useEffect(() => {
    if (recordId === null) {
      closeDetail();
      return;
    }
    void openDetail(recordId);
  }, [recordId, openDetail, closeDetail]);

  const languageRef = useRef(i18n.language);
  useEffect(() => {
    if (languageRef.current === i18n.language) return;
    languageRef.current = i18n.language;
    void refreshSummary();
  }, [i18n.language, refreshSummary]);

  const writeQuery = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(search);
      mutate(params);
      const qs = params.toString();
      navigate(qs ? `${location}?${qs}` : location, { replace: true });
    },
    [search, location, navigate],
  );

  const onFiltersChange = useCallback(
    (patch: Partial<UsageRecordsFilters>) => {
      writeQuery((params) => writeUsageFilters(params, { ...filters, ...patch }));
    },
    [filters, writeQuery],
  );

  const onOpenDetail = useCallback(
    (id: number) => writeQuery((params) => params.set("record", String(id))),
    [writeQuery],
  );

  const onCloseDetail = useCallback(() => writeQuery((params) => params.delete("record")), [writeQuery]);

  function drillDown(patch: Partial<UsageRecordsFilters> = {}) {
    const q = usageDestination(search, patch.view ?? "generation", patch);
    navigate(location + "?" + q.toString());
  }
  function openTask(taskId: string) {
    const q = new URLSearchParams(search);
    q.set("panel", "queue");
    q.set("task", taskId);
    if (!q.has("record")) q.set("fromCalls", "1");
    navigate(location + "?" + q.toString());
  }
  const showInProgress =
    !studioView &&
    filters.view === "generation" &&
    pageIndex === 0 &&
    (filters.status === "all" || filters.status === "pending");
  const inProgress = useMemo(() => {
    if (!showInProgress) return [];
    return sortByStartedDesc([
      ...activeTasks.flatMap((task) => {
        const view = taskMatchesFilters(task, filters) ? taskToUsageRecordView(task) : null;
        return view === null ? [] : [view];
      }),
      ...pendingRecords
        .filter(
          (r) =>
            !r.task_id ||
            !activeTasks.some((t) => t.task_id === r.task_id && taskToUsageRecordView(t) !== null),
        )
        .map(usageRecordToView),
    ]);
  }, [showInProgress, activeTasks, filters, pendingRecords]);

  const hasInProgress = inProgress.length > 0;
  const liveCalls =
    calls &&
    view === "generation" &&
    (records.some((r) => r.status === "pending") || activeTasks.some((t) => taskMatchesFilters(t, filters)));
  useEffect(() => {
    if (!liveCalls) return;
    const timer = setInterval(() => void refresh(), PENDING_POLL_MS);
    return () => clearInterval(timer);
  }, [liveCalls, refresh]);
  useEffect(() => {
    if (!hasInProgress) return;
    const timer = setInterval(() => {
      void refreshPending();
    }, PENDING_POLL_MS);
    return () => clearInterval(timer);
  }, [hasInProgress, refreshPending]);

  const inProgressKeys = useMemo(() => inProgress.map((row) => row.key), [inProgress]);
  const viewKey = `${studioView}|${JSON.stringify(filters)}|${pageIndex}`;
  const lastInProgressRef = useRef<{ viewKey: string; keys: readonly string[] } | null>(null);
  useEffect(() => {
    const previous = lastInProgressRef.current;
    lastInProgressRef.current = { viewKey, keys: inProgressKeys };
    if (previous === null || previous.viewKey !== viewKey) return;
    const current = new Set(inProgressKeys);
    if (previous.keys.some((key) => !current.has(key))) void refresh();
  }, [inProgressKeys, viewKey, refresh]);

  const rows = useMemo(
    () => records.filter((record) => calls || record.status !== "pending").map(usageRecordToView),
    [records, calls],
  );

  const hasAttention = (summary?.attention.length ?? 0) > 0;

  const cancellation = useTaskCancellation(
    filters.project,
    useCallback(
      () => Promise.all([refresh(), useTasksStore.getState().refreshTasks()]).then(() => undefined),
      [refresh],
    ),
  );
  const cancelProject = filters.project;
  const onCancelAll =
    cancelProject === null ||
    activeTasks.every((task) => task.status !== "queued" || !taskMatchesFilters(task, filters))
      ? undefined
      : () => void cancellation.requestAll(cancelProject);

  return (
    <section className="flex flex-col gap-4">
      {!studioView && (
        <>
          <header className="flex flex-col gap-1">
            <h2 className="text-lg font-medium">{t("usage_records_title")}</h2>
            <p className="text-sm text-muted-foreground">{t("usage_records_desc")}</p>
          </header>

          <div role="group" aria-label={t("usage_view_label")} className="flex items-center gap-1">
            {VIEWS.map((option) => {
              const active = filters.view === option.value;
              return (
                <Button
                  key={option.value}
                  size="sm"
                  variant={active ? "secondary" : "ghost"}
                  aria-pressed={active}
                  onClick={() => {
                    if (!active) onFiltersChange(viewPatch(option.value));
                  }}
                >
                  {t(option.labelKey)}
                </Button>
              );
            })}
          </div>
        </>
      )}
      <UsageFilterBar
        overviewToggle={
          studioView && (
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto"
              aria-expanded={!collapsed}
              onClick={() => collapse(!collapsed)}
            >
              <ChevronDown className={collapsed ? "-rotate-90" : ""} />
              {tr("总览与趋势")}
            </Button>
          )
        }
        filters={filters}
        summary={summary}
        segmentRef={
          filters.segment
            ? (records.find((record) => record.segment_id === filters.segment)?.segment_ref ?? null)
            : null
        }
        onChange={onFiltersChange}
        onRefresh={() => void refresh()}
        refreshing={summaryLoading || (!stats && recordsLoading)}
      />

      {(summaryFailed || (!stats && recordsFailed)) && (
        <p role="status" className="text-sm text-destructive">
          {t("usage_load_failed")}
        </p>
      )}

      {(!studioView || !collapsed) && (
        <div className="grid min-w-0 gap-3">
          <UsageKpiStrip summary={summary} />
          <UsageSubscriptionCard summary={summary} />
          <UsageTrendCard summary={summary} />
        </div>
      )}
      {navigation}
      {queue}
      {stats && !queue && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto min-w-0 flex-[1_1_18rem] text-sm text-muted-foreground">
            {tr("合计、趋势和构成包含符合筛选条件的生成调用和 AI 会话。")}
          </p>
          {!filters.mediaType && (
            <Button size="sm" variant="outline" onClick={() => drillDown({ view: "agent" })}>
              <MessagesSquare />
              {tr("查看 AI 会话")}
            </Button>
          )}
          <Button size="sm" onClick={() => drillDown()}>
            {tr("查看模型调用")}
            <ArrowRight />
          </Button>
        </div>
      )}
      {!calls && !queue && (
        <>
          <div className="grid grid-cols-1 gap-4 @4xl/page:grid-cols-12">
            <div
              className={cn(
                "flex min-w-0 flex-col",
                hasAttention ? "@4xl/page:col-span-7" : "@4xl/page:col-span-12",
              )}
            >
              <UsageBreakdownCard
                loading={summaryLoading}
                onRefresh={studioView ? () => void refresh() : undefined}
                summary={summary}
                filters={filters}
                onChange={(patch) =>
                  stats && patch.view === "agent" ? drillDown(patch) : onFiltersChange(patch)
                }
              />
            </div>
            {hasAttention && summary && (
              <div className="flex min-w-0 flex-col @4xl/page:col-span-5">
                <UsageAttentionCard summary={summary} onChange={stats ? drillDown : onFiltersChange} />
              </div>
            )}
          </div>
        </>
      )}
      {showInProgress && truncated && (
        <p role="status" className="text-sm text-warn">
          {t("usage_active_incomplete")}
        </p>
      )}
      {stats ? null : filters.view === "agent" ? (
        <UsageSessionsCard
          onRefresh={studioView ? () => void refresh() : undefined}
          sorting={calls ? sorting : undefined}
          filters={filters}
          summary={summary}
          sessions={sessions}
          loading={recordsLoading}
          failed={recordsFailed}
          total={total}
          pageIndex={pageIndex}
          hasNext={nextCursor !== null}
          onPage={(direction) => void goToPage(direction)}
        />
      ) : (
        <UsageRecordsCard
          onOpenTask={calls ? openTask : undefined}
          onRefresh={studioView ? () => void refresh() : undefined}
          sorting={calls ? sorting : undefined}
          filters={filters}
          summary={summary}
          records={rows}
          inProgress={inProgress}
          paginatePending={calls}
          loading={recordsLoading}
          failed={recordsFailed}
          total={total}
          pageIndex={pageIndex}
          hasNext={nextCursor !== null}
          onStatusChange={(status) => onFiltersChange({ status })}
          onPage={(direction) => void goToPage(direction)}
          onOpenDetail={onOpenDetail}
          onCancelAll={onCancelAll}
        />
      )}

      {cancellation.request && (
        <CancelConfirmDialog
          request={cancellation.request}
          cancelling={cancellation.cancelling}
          failed={cancellation.failed}
          failureDetail={cancellation.failureDetail}
          onConfirm={cancellation.confirm}
          onDismiss={cancellation.dismiss}
        />
      )}

      {recordId !== null && (
        <UsageRecordDetailModal
          recordId={recordId}
          detail={detailId === recordId ? detail : null}
          loading={detailLoading}
          failed={detailFailed}
          providerLabel={providerLabelResolver(summary)}
          taskAction={
            calls
              ? (taskId) => (
                  <Button className="self-start" size="sm" variant="outline" onClick={() => openTask(taskId)}>
                    <ListChecks />
                    {tr("查看关联任务")}
                  </Button>
                )
              : undefined
          }
          onClose={onCloseDetail}
        />
      )}
    </section>
  );
}
