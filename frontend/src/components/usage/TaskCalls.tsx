import { useSearch } from "wouter";
import { replaceParams, useListChoice } from "../shorts/location";
import { useTableSort } from "./table-layout";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { API } from "@/api";
import { Button } from "@/components/ui/button";
import { tr } from "@/i18n/studioText";
import {
  DEFAULT_USAGE_FILTERS,
  USAGE_PAGE_SIZE,
  useUsageRecordsStore,
  type UsageStatusFilter,
} from "@/stores/usage-records-store";
import type { UsageRecordPage, UsageRecordDetail } from "@/types";
import { useReportingRate, reportedCost } from "./reporting-currency";
import { UsageRecordsCard } from "./UsageRecordsCard";
import { UsageRecordDetailModal } from "./UsageRecordDetailModal";
import { providerLabelResolver } from "./usage-record-format";
import { usageRecordToView } from "./usage-record-view";

export function TaskCalls({ id, title, onBack }: { id: string; title: string; onBack: () => void }) {
  const summary = useUsageRecordsStore((s) => s.summary);
  const usdCny = useReportingRate();
  const sorting = useTableSort("calls");
  const [status, filter] = useListChoice<UsageStatusFilter>("callStatus", "all", ["pending", "success", "failed", "cancelled"]);
  const orderKey = sorting.field === "cost" ? sorting.value + ":" + usdCny : sorting.value;
  const [cursorState, saveCursor] = useState<{ sort: string; stack: string[] }>({
    sort: orderKey,
    stack: [],
  });
  const stack = cursorState.sort === orderKey ? cursorState.stack : [];
  const move = (value: string[]) => saveCursor({ sort: orderKey, stack: value });
  const cursor = stack.at(-1);
  const [revision, refresh] = useState(0);
  const query = useMemo(
    () => ({ id, status, cursor, sort: sorting.value, usdCny, revision }),
    [id, status, cursor, sorting.value, usdCny, revision],
  );
  const [result, set] = useState<{ query: typeof query; page?: UsageRecordPage }>();
  const busy = result?.query !== query;
  const data = result?.query.id === id ? result.page : undefined;
  const failed = !busy && !data;
  const value = Number(new URLSearchParams(useSearch()).get("callRecord"));
  const record = Number.isSafeInteger(value) && value > 0 ? value : undefined;
  const open = (next?: number) => replaceParams({ callRecord: next ? String(next) : undefined });
  const selection = useMemo(() => ({ record, id }), [record, id]);
  const [response, show] = useState<{ selection: typeof selection; detail: UsageRecordDetail | null }>();
  const detail = response?.selection === selection ? response.detail : null;
  const detailFailed = response?.selection === selection && !detail;
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const { id, cursor, usdCny, sort, status } = query;
    API.getUsageRecords(
      {
        taskId: id,
        limit: USAGE_PAGE_SIZE,
        cursor,
        usdCny,
        sort: sort || undefined,
        statuses: status === "all" ? undefined : [status],
      },
      { signal },
    )
      .then((page) => {
        if (!signal.aborted) set({ query, page });
      })
      .catch(() => {
        if (!signal.aborted) set({ query });
      });
    return () => controller.abort();
  }, [query]);
  useEffect(() => {
    const { id, record } = selection;
    if (record === undefined) return;
    const controller = new AbortController();
    const { signal } = controller;
    API.getUsageRecord(record, { signal })
      .then((d) => {
        if (signal.aborted) return;
        show({ selection, detail: d.task_id === id ? d : null });
      })
      .catch(() => {
        if (!signal.aborted) show({ selection, detail: null });
      });
    return () => controller.abort();
  }, [selection]);
  const stats = data?.task_summary;
  const costs = reportedCost(stats?.cost ?? {}, usdCny);
  const priced = stats && stats.calls > stats.unpriced_calls + (stats.subscription_calls ?? 0);
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={onBack}>
          <ArrowLeft />
          {tr("返回制作任务")}
        </Button>
        <strong className="min-w-0 truncate">{title}</strong>
      </div>
      <p className="break-all text-xs text-muted-foreground">
        {tr("任务编号")} · {id}
      </p>
      {failed && <p role="alert">{tr("无法读取调用记录，请刷新重试。")}</p>}
      {stats && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border bg-card p-4">
          <span>
            {tr("全部调用")} · {stats.calls + (stats.pending ?? 0)}
          </span>
          <strong>
            {tr("已计价合计")} · {costs || (priced ? "$0.00" : "—")}
          </strong>
          <span>
            {tr("成功")} {stats.success}
          </span>
          <span>
            {tr("失败")} {stats.failed}
          </span>
          <span>
            {tr("已取消")} {stats.cancelled}
          </span>
          <span>
            {tr("进行中")} {stats.pending ?? 0}
          </span>
          <span>
            {tr("未定价")} {stats.unpriced_calls}
          </span>
          {!!stats.subscription_calls && (
            <span>
              {tr("订阅调用")} {stats.subscription_calls}
            </span>
          )}
          <p className="basis-full text-xs text-muted-foreground">
            {tr("合计覆盖此任务的全部记录，不随分页或状态筛选变化。进行中、未定价及订阅调用不计入金额。")}
          </p>
        </div>
      )}
      {data?.total === 0 && status === "all" && !busy && !failed ? (
        <p className="py-6 text-center text-muted-foreground">
          {tr("此任务暂无关联调用记录。")}
          <Button variant="outline" size="sm" onClick={() => refresh((x) => x + 1)}>
            {tr("刷新")}
          </Button>
        </p>
      ) : (
        <UsageRecordsCard
          sorting={{
            ...sorting,
            toggle: (field) => {
              sorting.toggle(field);
              move([]);
            },
            clear: () => {
              sorting.clear();
              move([]);
            },
          }}
          onRefresh={() => refresh((x) => x + 1)}
          filters={{ ...DEFAULT_USAGE_FILTERS, range: "all", status }}
          summary={summary}
          records={(data?.items ?? []).map(usageRecordToView)}
          inProgress={[]}
          paginatePending
          loading={busy}
          failed={failed}
          total={data?.total ?? 0}
          pageIndex={stack.length}
          hasNext={!!data?.next_cursor}
          onPage={(dir) => {
            if (dir === "prev") move(stack.slice(0, -1));
            else if (data?.next_cursor) move([...stack, data.next_cursor]);
          }}
          onStatusChange={(next) => {
            filter(next);
            move([]);
          }}
          onOpenDetail={open}
        />
      )}
      {record !== undefined && (
        <UsageRecordDetailModal
          recordId={record}
          detail={detail?.id === record ? detail : null}
          loading={!detailFailed && detail?.id !== record}
          failed={detailFailed}
          providerLabel={providerLabelResolver(summary)}
          onClose={() => open(undefined)}
        />
      )}
    </section>
  );
}
