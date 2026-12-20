import { tr } from "@/i18n/studioText";
import { TableToolbar, type Sorting, UsageTable, useUsageTable } from "./UsageTable";
import { Segmented } from "@/components/shared/Segmented";
import { useId } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import type { UsageSummary } from "@/types";
import type { UsageRecordsFilters, UsageStatusFilter } from "@/stores/usage-records-store";
import { USAGE_PAGE_SIZE } from "@/stores/usage-records-store";
import { RecordRow } from "./RecordRow";
import { UsagePager } from "./UsagePager";
import { projectTitleResolver, providerLabelResolver, usageProjectLabel } from "./usage-record-format";
import type { UsageRecordView } from "./usage-record-view";

interface UsageRecordsCardProps {
  onOpenTask?: (taskId: string) => void;
  onRefresh?: () => void;
  sorting?: Sorting;
  filters: UsageRecordsFilters;
  summary: UsageSummary | null;
  records: UsageRecordView[];
  inProgress: UsageRecordView[];
  loading: boolean;
  failed?: boolean;
  total: number;
  pageIndex: number;
  hasNext: boolean;
  onStatusChange: (status: UsageStatusFilter) => void;
  onPage: (direction: "prev" | "next") => void;
  onOpenDetail: (recordId: number) => void;
  onCancelAll?: () => void;
  paginatePending?: boolean;
}

const STATUS_TABS: { value: UsageStatusFilter; labelKey: string }[] = [
  { value: "all", labelKey: "all" },
  { value: "pending", labelKey: "usage_status_pending" },
  { value: "success", labelKey: "usage_status_success" },
  { value: "failed", labelKey: "usage_status_failed" },
  { value: "cancelled", labelKey: "usage_status_cancelled" },
];

export function UsageRecordsCard({
  filters,
  summary,
  records,
  inProgress,
  loading,
  failed = false,
  total,
  pageIndex,
  hasNext,
  onStatusChange,
  onPage,
  sorting,
  onOpenTask,
  onRefresh,
  onOpenDetail,
  onCancelAll,
  paginatePending = false,
}: UsageRecordsCardProps) {
  const { t, i18n } = useTranslation("dashboard");
  const headingId = useId();
  const providerLabel = providerLabelResolver(summary);
  const titleOf = projectTitleResolver(summary);
  const projectLabel = (record: UsageRecordView) =>
    usageProjectLabel(
      record.projectName,
      t,
      i18n.language,
      record.projectTitle ?? titleOf(record.projectName),
    );
  const showProject = filters.project === null;
  const table = useUsageTable(
    "calls",
    [
      { id: "media", label: t("usage_col_media_type"), width: 76 },
      ...(showProject ? [{ id: "project", label: t("usage_col_project"), width: 154 }] : []),
      { id: "target", label: t("usage_col_target"), width: 172 },
      { id: "model", label: t("usage_col_model"), width: 155 },
      { id: "status", label: t("usage_col_status"), width: 108 },
      { id: "duration", label: t("usage_col_duration"), width: 85, numeric: true },
      { id: "time", label: t("usage_col_time"), width: 134 },
      { id: "cost", label: t("usage_col_cost"), width: 132, numeric: true },
      { id: "record", label: tr("调用编号"), width: 90, optional: true },
      { id: "task", label: tr("任务编号"), width: 154, optional: true },
      { id: "end", label: tr("结束时间"), width: 146, optional: true },
      { id: "error", label: tr("错误信息"), width: 180, optional: true },
      { id: "actions", label: tr("操作"), width: onOpenTask ? 190 : 92, locked: true },
    ],
    sorting,
  );
  const columns = table.shown.length;
  const from = total === 0 ? 0 : pageIndex * USAGE_PAGE_SIZE + 1;
  const to = pageIndex * USAGE_PAGE_SIZE + records.length;
  const empty = records.length === 0 && inProgress.length === 0 && !loading;
  const showPagination = (paginatePending || filters.status !== "pending") && !empty;

  const row = (record: UsageRecordView) => (
    <RecordRow
      key={record.key}
      record={record}
      layout="table"
      showProject={showProject}
      providerLabel={providerLabel}
      projectLabel={projectLabel}
      onOpenTask={onOpenTask}
      onOpenDetail={onOpenDetail}
    />
  );

  return (
    <section aria-labelledby={headingId} className="flex flex-col rounded-xl border border-border bg-card">
      <TableToolbar
        model={table}
        id={headingId}
        title={onRefresh ? tr("模型调用") : t("usage_records_list")}
        onRefresh={onRefresh}
        busy={loading}
      >
        <Segmented
          className="usage-status st-switch-small"
          label={t("usage_status_filter_label")}
          value={filters.status}
          onChange={onStatusChange}
          items={STATUS_TABS.map((o) => [o.value, t(o.labelKey)] as const)}
        />
      </TableToolbar>
      {onOpenTask && (
        <p className="px-4 pb-3 text-xs text-muted-foreground">
          {tr("每行是一次模型调用。重试分别列出，可查看单次耗时和费用。AI 会话另列。")}
        </p>
      )}

      {empty ? (
        !failed && <p className="px-4 pb-5 text-sm text-muted-foreground">{t("usage_records_empty")}</p>
      ) : (
        <UsageTable model={table}>
          {inProgress.length > 0 && (
            <tbody>
              <tr className="border-t border-border bg-muted/30">
                <td colSpan={columns} className="px-3 py-1.5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-primary">
                      {t("usage_status_pending")} · {inProgress.length}
                    </span>
                    {onCancelAll && (
                      <Button size="xs" variant="ghost" className="ml-auto" onClick={onCancelAll}>
                        {t("usage_cancel_all")}
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
              {inProgress.map(row)}
            </tbody>
          )}

          <tbody>{records.map(row)}</tbody>
        </UsageTable>
      )}

      {showPagination && (
        <UsagePager
          from={from}
          to={to}
          total={total}
          hasPrev={pageIndex > 0}
          hasNext={hasNext}
          onPage={onPage}
        />
      )}
    </section>
  );
}
