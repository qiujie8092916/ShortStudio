import { BRAND } from "@/branding";
import { useNowTick } from "@/hooks/useNowTick";
import { useSearch } from "wouter";
import { replaceParams } from "./location";
import { useUsageRecordsStore } from "@/stores/usage-records-store";
import { UsagePager } from "../usage/UsagePager";
import { useReportingRate, reportedCost } from "../usage/reporting-currency";

import { useTranslation } from "react-i18next";
import { TaskCalls } from "@/components/usage/TaskCalls";
import {
  Cell,
  UsageTable,
  TableToolbar,
  TableRow,
  useTableSort,
  useUsageTable,
} from "@/components/usage/UsageTable";
import { Segmented } from "@/components/shared/Segmented";
import { ArrowLeft, ListChecks } from "lucide-react";
import { useState, useEffect } from "react";
import { useTasksStore } from "@/stores/tasks-store";
import { formatDurationMs, projectTitleResolver, usageProjectLabel } from "../usage/usage-record-format";
import { formatTableDateTime, parseIsoTimestamp } from "@/utils/date-format";
import { API } from "@/api";
import { Button } from "@/components/ui/button";
import { TruncatedText } from "../shared/TruncatedText";
import { TargetLabel } from "../usage/RecordRow";
import { STATUS_DOT_CLASSES, STATUS_TEXT_CLASSES } from "../usage/usage-record-format";
import { errMsg } from "@/utils/async";
import { tr } from "@/i18n/studioText";
import { api, home } from "./model";
import type { Overview } from "./model";
import { useLoad, post } from "./studio";
import type { TaskItem } from "@/types/generation/task";

const tones = {
  queued: "cancelled",
  running: "pending",
  succeeded: "success",
  failed: "failed",
  cancelled: "cancelled",
} as const;
const statuses = {
  queued: "排队中",
  running: "进行中",
  succeeded: "已完成",
  failed: "失败",
  cancelled: "已取消",
};
function TaskCost({ usage }: { usage: TaskItem["usage"] }) {
  const rate = useReportingRate();
  if (!usage?.calls) return <>—</>;
  const priced = usage.calls > usage.pending + usage.unpriced_calls + usage.subscription_calls;
  return (
    <>
      {priced && (reportedCost(usage.cost, rate) || "$0.00")}
      {(
        [
          [usage.pending, "进行中"],
          [usage.unpriced_calls, "未定价"],
          [usage.subscription_calls, "订阅调用"],
        ] as const
      ).map(
        ([count, key]) =>
          count > 0 && (
            <small key={key} className="block text-muted-foreground">
              {tr(key)} × {count}
            </small>
          ),
      )}
    </>
  );
}

export function TaskCenter({
  project,
  taskId,
  onShowAll,
  onReturn,
}: {
  project?: string;
  taskId?: string | null;
  onShowAll?: () => void;
  onReturn?: () => void;
}) {
  const { t: label, i18n } = useTranslation("dashboard");
  const refreshSummary = useUsageRecordsStore((s) => s.refreshSummary);
  const [loading, setLoading] = useState(false);
  const params = new URLSearchParams(useSearch());
  const calls = params.get("calls");
  const target = taskId || (calls && /^[a-zA-Z0-9_-]{1,128}$/.test(calls) ? calls : null);
  const showingCalls = !!target && target === calls;
  const rawStatus = params.get("queueStatus") || "";
  const status = !target && Object.hasOwn(statuses, rawStatus) ? rawStatus : "";
  const rawPage = Number(params.get("queuePage"));
  const page = !target && Number.isSafeInteger(rawPage) && rawPage > 0 && rawPage <= 1000000 ? rawPage : 1;
  const go = (n: number) => replaceParams({ queuePage: n > 1 ? String(n) : undefined });
  const sorting = useTableSort("tasks");
  const usdCny = useReportingRate();
  const table = useUsageTable(
    "tasks",
    [
      { id: "project", label: label("usage_col_project"), width: 154, locked: true },
      { id: "type", label: tr("任务类型"), width: 172 },
      { id: "status", label: label("usage_col_status"), width: 100 },
      { id: "calls", label: label("usage_kpi_calls"), width: 116, numeric: true },
      { id: "cost", label: tr("总费用"), width: 145, numeric: true },
      { id: "model", label: label("usage_col_model"), width: 136 },
      { id: "queued", label: tr("排队时间"), width: 146 },
      { id: "duration", label: label("usage_col_duration"), width: 86 },
      { id: "id", label: tr("任务编号"), width: 160, optional: true },
      { id: "start", label: tr("开始时间"), width: 146, optional: true },
      { id: "end", label: tr("结束时间"), width: 146, optional: true },
      { id: "provider", label: label("usage_col_provider"), width: 122, optional: true },
      { id: "target", label: label("usage_col_target"), width: 170, optional: true },
      { id: "source", label: tr("来源"), width: 100, optional: true },
      { id: "actions", label: tr("操作"), width: 218, locked: true },
    ],
    {
      ...sorting,
      toggle: (id) => {
        go(1);
        sorting.toggle(id);
      },
      clear: () => {
        go(1);
        sorting.clear();
      },
    },
  );
  const overview = useLoad<Overview>("/shorts");
  const now = useNowTick();
  const [revision, bump] = useState(0);
  const running = useTasksStore((s) => s.stats.running),
    queued = useTasksStore((s) => s.stats.queued);
  const [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const [result, set] = useState<Awaited<ReturnType<typeof API.listTasks>>>();
  const [message, notice] = useState("");
  useEffect(() => {
    const abort = new AbortController();

    async function refresh() {
      setLoading(true);
      try {
        if (target) {
          const task = await API.getTask(target, { includeUsage: true, signal: abort.signal });
          if (abort.signal.aborted) return;
          if (project && task.project_name !== project) throw new Error(tr("找不到关联任务"));
          set({ items: [task], total: 1, page: 1, page_size: 1 });
          fail("");
          return;
        }
        const data = await API.listTasks(
          {
            includeUsage: true,
            sort: sorting.value || undefined,
            usdCny,
            page,
            pageSize: 15,
            status: status || undefined,
            projectName: project,
          },
          { signal: abort.signal },
        );
        if (!abort.signal.aborted) {
          if (page > 1 && !data.items.length) go(1);
          set(data);
          fail("");
        }
      } catch (e) {
        if (!abort.signal.aborted) fail(target ? tr("无法读取关联任务，请刷新或返回模型调用。") : errMsg(e));
      }
    }
    void refresh().finally(() => {
      if (!abort.signal.aborted) setLoading(false);
    });
    return () => {
      abort.abort();
    };
  }, [revision, page, status, running, queued, project, target, sorting.value, usdCny]);
  async function stop(task: TaskItem) {
    lock(true);
    notice("");
    try {
      if (task.status === "running" && typeof task.payload?.short_render === "string") {
        if (!confirm(tr("停止接收结果？引擎可能仍在计算。"))) return;
        await post(api(task.project_name) + "/stop/" + encodeURIComponent(task.payload.short_render));
        notice(tr("已请求停止，算力释放取决于引擎。"));
      } else {
        const preview = await API.cancelPreview(task.task_id);
        if (
          preview.task.status !== "queued" ||
          !confirm(tr("取消排队任务及关联任务") + " (" + (preview.cascaded.length + 1) + ")?")
        )
          return;
        await API.cancelTask(task.task_id);
      }
      await useTasksStore.getState().refreshTasks();
      bump((r) => r + 1);
    } catch (e) {
      notice(errMsg(e));
    } finally {
      lock(false);
    }
  }
  const summaryTitle = projectTitleResolver(useUsageRecordsStore((s) => s.summary));
  const titleOf = (task: TaskItem) =>
    usageProjectLabel(
      task.project_name,
      label,
      i18n.language,
      summaryTitle(task.project_name) ||
        overview.data?.projects.find((p) => p.name === task.project_name)?.title,
    );
  const focus = showingCalls && result?.items.find((item) => item.task_id === target);
  if (focus && !error)
    return <TaskCalls key={focus.task_id} id={focus.task_id} title={titleOf(focus)} onBack={() => replaceParams({ calls: undefined, callStatus: undefined, callRecord: undefined })} />;
  return (
    <section className="min-w-0 rounded-xl border bg-card">
      <TableToolbar
        title={tr("制作任务")}
        model={table}
        busy={loading}
        onRefresh={() => {
          bump((r) => r + 1);
          void refreshSummary();
        }}
      >
        {target ? (
          <>
            {onReturn && (
              <Button variant="outline" size="sm" onClick={onReturn}>
                <ArrowLeft />
                {tr("返回模型调用")}
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={onShowAll}>
              <ListChecks />
              {tr("查看全部任务")}
            </Button>
          </>
        ) : (
          <Segmented
            className="usage-status st-switch-small"
            label={tr("任务状态")}
            value={status}
            onChange={(key) => {
              replaceParams({ queueStatus: key, queuePage: undefined });
            }}
            items={[
              ["", tr("全部任务")],
              ...Object.entries(statuses).map(([key, label]) => [key, tr(label)] as const),
            ]}
          />
        )}
      </TableToolbar>
      {!taskId && (
        <p className="px-4 pb-3 text-xs text-muted-foreground">
          {tr("每行是一项制作任务。重试合并统计，本地导出可能没有模型调用。时间和模型筛选仅影响上方总览。")}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {taskId && (
        <div className="px-4 pb-3 break-all text-xs text-muted-foreground">
          {tr("关联任务")} · {taskId}
        </div>
      )}
      {!result?.total && !error && (
        <p className="py-8 text-center text-muted-foreground">{tr(result ? "暂无任务" : "正在读取任务…")}</p>
      )}
      {!!result?.items.length && (
        <UsageTable model={table}>
          <tbody>
            {result.items.map((t) => (
              <TableRow key={t.task_id}>
                <Cell field="project">
                  <a className="table-link" href={home(t.project_name)}>
                    <TruncatedText text={titleOf(t)} focusable={false} />
                  </a>
                  {t.error_message && <p className="text-xs text-destructive">{t.error_message}</p>}
                </Cell>
                <Cell field="status">
                  <span className="flex items-center gap-1.5">
                    <span
                      aria-hidden
                      className={"size-1.5 shrink-0 rounded-full " + STATUS_DOT_CLASSES[tones[t.status]]}
                    />
                    <span className={STATUS_TEXT_CLASSES[tones[t.status]]}>{tr(statuses[t.status])}</span>
                  </span>
                </Cell>
                <Cell field="calls" className="num text-right">
                  {t.usage?.calls ?? "—"}
                </Cell>
                <Cell field="cost" className="num text-right">
                  <TaskCost usage={t.usage} />
                </Cell>
                <Cell field="type">
                  <TargetLabel
                    record={{
                      projectName: t.project_name,
                      segmentRef: t.resource_ref ?? null,
                      segmentId: t.media_type === "render" ? null : t.resource_id,
                      purpose: null,
                    }}
                    taskType={
                      t.task_type === "reference_video"
                        ? tr("生成视频")
                        : label("task_type_" + t.task_type, { defaultValue: t.task_type })
                    }
                  />
                </Cell>
                <Cell field="model">
                  {t.model || (t.media_type === "render" ? "—" : t.provider_id) || "—"}
                </Cell>
                <Cell field="queued">{formatTableDateTime(t.queued_at)}</Cell>
                <Cell field="duration">
                  {t.started_at
                    ? formatDurationMs(
                        Math.max(
                          0,
                          (t.finished_at ? parseIsoTimestamp(t.finished_at).getTime() : now) -
                            parseIsoTimestamp(t.started_at).getTime(),
                        ),
                        label,
                      )
                    : "—"}
                </Cell>
                <Cell field="id">{t.task_id}</Cell>
                <Cell field="start">{formatTableDateTime(t.started_at)}</Cell>
                <Cell field="end">{formatTableDateTime(t.finished_at)}</Cell>
                <Cell field="provider">{t.provider_id || "—"}</Cell>
                <Cell field="target">{t.resource_id || "—"}</Cell>
                <Cell field="source">{t.source === "webui" ? BRAND.name : tr("AI 会话")}</Cell>
                <Cell field="actions">
                  <div className="flex flex-wrap gap-1">
                    <Button variant="outline" size="sm" onClick={() => replaceParams({ calls: t.task_id })}>
                      {tr("查看调用")}
                    </Button>
                    {t.status === "succeeded" && typeof t.payload?.short_render === "string" && (
                      <Button
                        variant="outline"
                        size="sm"
                        nativeButton={false}
                        render={
                          <a
                            aria-label={tr("审看候选版本")}
                            href={
                              home(t.project_name) + "?review=" + encodeURIComponent(t.payload.short_render)
                            }
                          />
                        }
                      >
                        {tr("审看候选版本")}
                      </Button>
                    )}
                    {(t.status === "queued" || (t.status === "running" && !!t.payload?.short_render)) && (
                      <Button variant="outline" size="sm" disabled={busy} onClick={() => void stop(t)}>
                        {tr(t.status === "running" ? "停止接收" : "取消")}
                      </Button>
                    )}
                  </div>
                </Cell>
              </TableRow>
            ))}
          </tbody>
        </UsageTable>
      )}
      {result && result.total > 15 && (
        <UsagePager
          from={(page - 1) * 15 + 1}
          to={(page - 1) * 15 + result.items.length}
          total={result.total}
          hasPrev={page > 1}
          hasNext={page * 15 < result.total}
          onPage={(direction) => go(page + (direction === "prev" ? -1 : 1))}
        />
      )}
    </section>
  );
}
