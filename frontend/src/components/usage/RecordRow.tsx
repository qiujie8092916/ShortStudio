import { tr } from "@/i18n/studioText";
import { useReportingRate, reportedCost } from "./reporting-currency";
import { Cell, TableRow } from "./UsageTable";
import type { ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "cn";

import { EpisodeItemRefView } from "@/components/shared/episode-item/EpisodeItemRef";
import { TaskElapsedReadout } from "@/components/shared/task-status/TaskElapsedReadout";
import { TextTaskLongWaitHint, TextTaskPhaseLabel } from "@/components/shared/task-status/TextTaskProgress";
import { TruncatedText } from "@/components/shared/TruncatedText";
import { Button } from "@/components/ui/button";
import { useNowTick } from "@/hooks/useNowTick";
import { isActiveStatus, useTasksStore } from "@/stores/tasks-store";
import { formatCurrencyAmount } from "@/utils/providers/cost-format";
import { formatTableDateTime } from "@/utils/date-format";
import {
  MEDIA_META,
  STATUS_DOT_CLASSES,
  STATUS_LABEL_KEYS,
  STATUS_TEXT_CLASSES,
  elapsedSince,
  failurePhraseKey,
  formatDurationMs,
  targetParts,
} from "./usage-record-format";
import type { UsageRecordView } from "./usage-record-view";

export interface RecordRowProps {
  record: UsageRecordView;
  layout: "table" | "compact";
  providerLabel: (provider: string | null) => string;
  projectLabel?: (record: UsageRecordView) => string;
  showProject?: boolean;
  onOpenDetail?: (recordId: number) => void;
  onOpenTask?: (taskId: string) => void;
  trailing?: ReactNode;
}

export function TargetLabel({
  record,
  focusable = true,
  taskType,
}: {
  record: Pick<UsageRecordView, "projectName" | "segmentId" | "segmentRef" | "purpose">;
  focusable?: boolean;
  taskType?: string;
}) {
  const { t } = useTranslation("dashboard");
  const { item, prefix, name } = targetParts(record.segmentId, record.segmentRef, record.purpose, t);
  const text = item?.excerpt ? `${name} · ${item.excerpt}` : name;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {item && (
        <span className="inline-flex shrink-0" title={item.thumbnail ? tr("关联片段的当前预览") : undefined}>
          <EpisodeItemRefView
            item={{ ...item, excerpt: "" }}
            kind={item.kind}
            projectName={record.projectName}
          />
        </span>
      )}
      <span className="min-w-0">
        {taskType && <span>{taskType}</span>}
        {taskType ? (
          record.segmentId && <TruncatedText text={record.segmentId} className="table-secondary" />
        ) : (
          <>
            {prefix && <span>{prefix}</span>}
            {text && (
              <TruncatedText
                text={text}
                focusable={focusable}
                className={prefix ? "table-secondary" : undefined}
              />
            )}
          </>
        )}
      </span>
    </span>
  );
}

function ActiveTextStatusLabel({ taskId }: { taskId: string }) {
  const { t } = useTranslation("dashboard");
  const task = useTasksStore((s) => s.rowsById.get(taskId));
  const progress = useTasksStore((s) => s.progressById.get(taskId));
  if (!task || !isActiveStatus(task.status)) {
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <span
          aria-hidden="true"
          className={cn("size-1.5 shrink-0 rounded-full", STATUS_DOT_CLASSES.pending)}
        />
        <span className={cn("shrink-0 whitespace-nowrap", STATUS_TEXT_CLASSES.pending)}>
          {t(STATUS_LABEL_KEYS.pending)}
        </span>
      </span>
    );
  }
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="flex min-w-0 items-center gap-1.5">
        <LoaderCircle aria-hidden="true" className="size-3.5 shrink-0 animate-spin text-primary" />
        <TextTaskPhaseLabel
          progress={task.status === "running" ? progress : undefined}
          fallback={t(task.status === "queued" ? "queued_status" : "generating_status")}
          className="wrap-anywhere text-primary"
        />
      </span>
      <TextTaskLongWaitHint task={task} />
    </span>
  );
}

function StatusLabel({
  record,
  showPhrase,
  focusable = true,
}: {
  record: UsageRecordView;
  showPhrase: boolean;
  focusable?: boolean;
}) {
  const { t } = useTranslation("dashboard");
  if (record.status === "pending" && record.mediaType === "text" && record.taskId !== null) {
    return <ActiveTextStatusLabel taskId={record.taskId} />;
  }
  const phraseKey = record.status === "failed" && showPhrase ? failurePhraseKey(record.errorCode) : null;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span
        aria-hidden="true"
        className={cn("size-1.5 shrink-0 rounded-full", STATUS_DOT_CLASSES[record.status])}
      />
      <span className={cn("shrink-0 whitespace-nowrap", STATUS_TEXT_CLASSES[record.status])}>
        {t(STATUS_LABEL_KEYS[record.status])}
      </span>
      {phraseKey && (
        <TruncatedText text={t(phraseKey)} focusable={focusable} className="text-muted-foreground" />
      )}
    </span>
  );
}

function ElapsedCell({ record }: { record: UsageRecordView }) {
  const { t } = useTranslation("dashboard");
  const now = useNowTick();
  const task = useTasksStore((s) => (record.taskId ? s.rowsById.get(record.taskId) : undefined));
  if (task) return <TaskElapsedReadout task={task} />;
  return <>{elapsedSince(record.startedAt, now, t)}</>;
}

function DurationLabel({ record }: { record: UsageRecordView }) {
  const { t } = useTranslation("dashboard");
  return record.status === "pending" ? (
    <ElapsedCell record={record} />
  ) : (
    <>{formatDurationMs(record.durationMs, t)}</>
  );
}

function CostLabel({ record }: { record: UsageRecordView }) {
  const rate = useReportingRate();
  const { t } = useTranslation("dashboard");
  if (record.status === "pending") return "—";
  if (record.billingMode === "subscription") {
    return (
      <>
        <span className="block">{t("usage_cost_subscription_included")}</span>
        {record.apiEquivalentCost !== null && (
          <span className="num block text-muted-foreground">
            {t("usage_cost_approximate_amount", {
              amount: rate
                ? reportedCost({ [record.currency]: record.apiEquivalentCost }, rate)
                : formatCurrencyAmount(record.currency, record.apiEquivalentCost, {
                    maximumFractionDigits: 4,
                  }),
            })}
          </span>
        )}
      </>
    );
  }
  if (record.costAmount === null) return t("usage_cost_unpriced");
  const amount = rate
    ? reportedCost({ [record.currency]: record.costAmount }, rate)
    : formatCurrencyAmount(record.currency, record.costAmount, { maximumFractionDigits: 4 });
  return <span className="num">{amount}</span>;
}

function MediaIcon({ record, className }: { record: UsageRecordView; className?: string }) {
  const { t } = useTranslation("dashboard");
  const media = MEDIA_META[record.mediaType];
  return (
    <media.Icon
      role="img"
      aria-label={t(media.labelKey)}
      className={cn("size-3.5 shrink-0", media.iconClass, className)}
    />
  );
}

export function RecordRow({
  record,
  layout,
  providerLabel,
  projectLabel,
  showProject = true,
  onOpenDetail,
  onOpenTask,
  trailing,
}: RecordRowProps) {
  const { t } = useTranslation("dashboard");
  const model = record.model ?? t("usage_model_unresolved");
  const recordId = record.recordId;
  const canOpen = recordId !== null && onOpenDetail !== undefined;

  if (layout === "compact") {
    const focusable = !canOpen;
    const body = (
      <>
        <MediaIcon record={record} className="mt-0.5" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-2 text-sm">
            <TargetLabel record={record} focusable={focusable} />
            <span className="num ml-auto shrink-0 text-xs text-muted-foreground">
              <DurationLabel record={record} />
            </span>
          </span>
          <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <TruncatedText text={`${providerLabel(record.provider)} · ${model}`} focusable={focusable} />
            <span className="ml-auto shrink-0">
              <StatusLabel record={record} showPhrase={!trailing} focusable={focusable} />
            </span>
          </span>
        </span>
      </>
    );
    return (
      <div className="flex items-start gap-1">
        {canOpen ? (
          <button
            type="button"
            onClick={() => onOpenDetail(recordId)}
            className="flex min-w-0 flex-1 items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {body}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-start gap-2 px-2 py-1.5">{body}</div>
        )}
        {trailing && <div className="shrink-0 py-1 pr-1">{trailing}</div>}
      </div>
    );
  }

  return (
    <TableRow className="border-t border-border transition-colors hover:bg-muted/30">
      <Cell field="media" data-label={t("usage_col_media_type")} className="py-2 pl-3">
        <MediaIcon record={record} />
      </Cell>
      {showProject && (
        <Cell field="project" data-label={t("usage_col_project")} className="px-2 py-2">
          <TruncatedText text={projectLabel?.(record) ?? record.projectName} className="font-medium" />
        </Cell>
      )}
      <Cell field="target" data-label={t("usage_col_target")} className="px-2 py-2">
        <TargetLabel record={record} />
      </Cell>
      <Cell field="model" data-label={t("usage_col_model")} className="px-2 py-2">
        <TruncatedText text={model} className="num" />
        <TruncatedText text={providerLabel(record.provider)} className="table-secondary" />
      </Cell>
      <Cell field="status" data-label={t("usage_col_status")} className="px-2 py-2">
        <StatusLabel record={record} showPhrase />
      </Cell>
      <Cell field="duration" data-label={t("usage_col_duration")} className="num text-right">
        <DurationLabel record={record} />
      </Cell>
      <Cell field="time" data-label={t("usage_col_time")} className="num">
        {formatTableDateTime(record.startedAt) ?? "—"}
      </Cell>
      <Cell field="cost" data-label={t("usage_col_cost")} className="text-right">
        <CostLabel record={record} />
      </Cell>
      <Cell field="record" extra>
        {record.recordId ?? "—"}
      </Cell>
      <Cell field="task" extra>
        {record.taskId ?? "—"}
      </Cell>
      <Cell field="end" extra>
        {record.finishedAt ? formatTableDateTime(record.finishedAt) : "—"}
      </Cell>
      <Cell field="error" extra>
        {record.errorMessage || record.errorCode || "—"}
      </Cell>
      <Cell field="actions" className="py-2 pr-3 text-right">
        <div className="flex flex-wrap items-center gap-1">
          {trailing ??
            (canOpen && (
              <Button variant="outline" size="sm" onClick={() => onOpenDetail(recordId)}>
                {t("usage_row_detail")}
              </Button>
            ))}
          {record.taskId && onOpenTask && (
            <Button size="sm" variant="outline" onClick={() => onOpenTask(record.taskId!)}>
              {tr("查看关联任务")}
            </Button>
          )}
        </div>
      </Cell>
    </TableRow>
  );
}
