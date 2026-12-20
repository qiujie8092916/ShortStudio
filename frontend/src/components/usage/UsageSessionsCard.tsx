import { useReportingRate, reportedCost } from "./reporting-currency";
import { tr } from "@/i18n/studioText";
import { TableToolbar, TableRow, type Sorting, UsageTable, useUsageTable, Cell } from "./UsageTable";
import { ChevronRight } from "lucide-react";
import { Fragment, useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "cn";

import { API } from "@/api";
import { TruncatedText } from "@/components/shared/TruncatedText";
import { Button } from "@/components/ui/button";
import { InfoTip, InfoTipContent, InfoTipTrigger } from "@/components/ui/info-tip";
import type { UsageAgentSession, UsageAgentSessionRecord, UsageSummary } from "@/types";
import { USAGE_PAGE_SIZE } from "@/stores/usage-records-store";
import type { UsageRecordsFilters } from "@/stores/usage-records-store";

import { formatTableDateTime } from "@/utils/date-format";
import { UsagePager } from "./UsagePager";
import {
  STATUS_LABEL_KEYS,
  STATUS_TEXT_CLASSES,
  formatCount,
  formatTokenAmount,
  projectTitleResolver,
  unpricedReasonKey,
  usageProjectLabel,
} from "./usage-record-format";

interface UsageSessionsCardProps {
  onRefresh?: () => void;
  sorting?: Sorting;
  filters: UsageRecordsFilters;
  summary: UsageSummary | null;
  sessions: UsageAgentSession[];
  loading: boolean;
  failed?: boolean;
  total: number;
  pageIndex: number;
  hasNext: boolean;
  onPage: (direction: "prev" | "next") => void;
}

const DASH = "—";

function HintedText({ hint, children }: { hint: string; children: ReactNode }) {
  return (
    <InfoTip>
      <InfoTipTrigger
        render={
          <button type="button" className="cursor-help underline decoration-dotted underline-offset-4" />
        }
      >
        {children}
      </InfoTipTrigger>
      <InfoTipContent title={children}>{hint}</InfoTipContent>
    </InfoTip>
  );
}

export function UsageSessionsCard({
  filters,
  summary,
  sessions,
  loading,
  failed = false,
  total,
  pageIndex,
  hasNext,
  onPage,
  sorting,
  onRefresh,
}: UsageSessionsCardProps) {
  const { t, i18n } = useTranslation("dashboard");
  const rate = useReportingRate();
  const costText = (cost: Record<string, number>) => reportedCost(cost, rate);
  const headingId = useId();
  const titleOf = projectTitleResolver(summary);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const showProject = filters.project === null;
  const table = useUsageTable(
    "sessions",
    [
      { id: "session", label: t("usage_col_session"), width: 180, locked: true },
      ...(showProject ? [{ id: "project", label: t("usage_col_project"), width: 154 }] : []),
      { id: "model", label: t("usage_col_model"), width: 160 },
      { id: "usage", label: t("usage_col_usage"), width: 122, numeric: true },
      { id: "cost", label: t("usage_col_cost"), width: 118, numeric: true },
      { id: "time", label: t("usage_col_time"), width: 146 },
      { id: "calls", label: t("usage_kpi_calls"), width: 100, optional: true },
      { id: "input", label: tr("输入 Token"), width: 134, optional: true },
      { id: "output", label: tr("输出 Token"), width: 134, optional: true },
      { id: "first", label: tr("开始时间"), width: 140, optional: true },
      { id: "id", label: tr("会话编号"), width: 170, optional: true },
    ],
    sorting,
  );
  const columns = table.shown.length;
  const from = total === 0 ? 0 : pageIndex * USAGE_PAGE_SIZE + 1;
  const to = pageIndex * USAGE_PAGE_SIZE + sessions.length;
  const empty = sessions.length === 0 && !loading;

  const toggle = (sessionId: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(sessionId)) next.add(sessionId);
      return next;
    });

  const sessionTitle = (session: UsageAgentSession) =>
    session.session_deleted ? t("usage_session_deleted") : session.title || t("usage_session_untitled");

  return (
    <section aria-labelledby={headingId} className="flex flex-col rounded-xl border border-border bg-card">
      <TableToolbar
        model={table}
        id={headingId}
        title={onRefresh ? tr("AI 会话") : t("usage_view_agent")}
        onRefresh={onRefresh}
        busy={loading}
      />

      {empty ? (
        !failed && <p className="px-4 pb-5 text-sm text-muted-foreground">{t("usage_sessions_empty")}</p>
      ) : (
        <UsageTable model={table}>
          <tbody>
            {sessions.map((session) => {
              const title = sessionTitle(session);
              const open = expanded.has(session.session_id);
              const detailId = `${headingId}-${session.session_id}`;
              return (
                <Fragment key={session.session_id}>
                  <TableRow className="border-t border-border transition-colors hover:bg-muted/30">
                    <Cell field="session" data-label={t("usage_col_session")} className="py-2 pr-2 pl-2">
                      <button
                        type="button"
                        aria-expanded={open}
                        aria-controls={detailId}
                        aria-label={t(open ? "usage_session_collapse" : "usage_session_expand", { title })}
                        onClick={() => toggle(session.session_id)}
                        className="table-link flex w-full min-w-0 items-center gap-1 rounded-md px-1 py-0.5 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <ChevronRight
                          aria-hidden="true"
                          className={cn(
                            "size-3.5 shrink-0 text-muted-foreground transition-transform",
                            open && "rotate-90",
                          )}
                        />
                        <TruncatedText
                          text={title}
                          focusable={false}
                          className={session.session_deleted ? "text-muted-foreground" : "text-foreground"}
                        />
                      </button>
                    </Cell>
                    {showProject && (
                      <Cell field="project" data-label={t("usage_col_project")} className="px-2 py-2">
                        <TruncatedText
                          className="font-medium"
                          text={usageProjectLabel(
                            session.project_name,
                            t,
                            i18n.language,
                            session.project_title ?? titleOf(session.project_name),
                          )}
                        />
                      </Cell>
                    )}
                    <Cell field="model" data-label={t("usage_col_model")} className="px-2 py-2">
                      <ul className="flex flex-col">
                        {session.models.map((model) => (
                          <li key={model} className="min-w-0">
                            <TruncatedText text={model} className="num" />
                          </li>
                        ))}
                      </ul>
                    </Cell>
                    <Cell field="usage" data-label={t("usage_col_usage")} className="num text-right">
                      {formatTokenAmount(session.input_tokens + session.output_tokens, i18n.language, t)}
                    </Cell>
                    <Cell field="cost" data-label={t("usage_col_cost")} className="num text-right">
                      {Object.keys(session.cost).length > 0 ? (
                        costText(session.cost)
                      ) : (session.subscription_calls ?? 0) > 0 ? (
                        <span className="text-muted-foreground">
                          {t("usage_subscription_badge")}
                          {session.api_equivalent_cost && Object.keys(session.api_equivalent_cost).length > 0
                            ? ` (${costText(session.api_equivalent_cost)})`
                            : ""}
                        </span>
                      ) : (
                        DASH
                      )}
                      {session.unpriced_calls > 0 && (
                        <span className="block text-muted-foreground">
                          {t("usage_session_partly_unpriced")}
                        </span>
                      )}
                    </Cell>
                    <Cell field="time" data-label={t("usage_col_time")} className="num">
                      {formatTableDateTime(session.last_started_at) ?? DASH}
                    </Cell>
                    <Cell field="calls">{session.calls}</Cell>
                    <Cell field="input">{session.input_tokens}</Cell>
                    <Cell field="output">{session.output_tokens}</Cell>
                    <Cell field="first">{formatTableDateTime(session.first_started_at)}</Cell>
                    <Cell field="id">{session.session_id}</Cell>
                  </TableRow>
                  {open && (
                    <tr id={detailId} className="bg-muted/20">
                      <td colSpan={columns} className="px-3 pb-3">
                        <SessionDetail
                          key={session.last_started_at}
                          sessionId={session.session_id}
                          title={title}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </UsageTable>
      )}

      {!empty && (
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

type DetailState =
  { status: "loading" } | { status: "failed" } | { status: "ready"; items: UsageAgentSessionRecord[] };

function SessionDetail({ sessionId, title }: { sessionId: string; title: string }) {
  const { t, i18n } = useTranslation("dashboard");
  const rate = useReportingRate();
  const [state, setState] = useState<DetailState>({ status: "loading" });
  const [openRows, setOpenRows] = useState<ReadonlySet<number>>(new Set());

  useEffect(() => {
    const controller = new AbortController();
    API.getUsageSession(sessionId, { signal: controller.signal }).then(
      (detail) => {
        if (!controller.signal.aborted) setState({ status: "ready", items: detail.items });
      },
      () => {
        if (!controller.signal.aborted) setState({ status: "failed" });
      },
    );
    return () => controller.abort();
  }, [sessionId]);

  if (state.status === "loading") {
    return <p className="py-2 text-xs text-muted-foreground">{t("usage_session_detail_loading")}</p>;
  }
  if (state.status === "failed") {
    return (
      <p role="status" className="py-2 text-xs text-destructive">
        {t("usage_session_detail_failed")}
      </p>
    );
  }

  const show = (value: number | null) => (value === null ? DASH : formatCount(value, i18n.language));
  const toggleRow = (id: number) =>
    setOpenRows((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="usage-scroll relative overflow-x-auto">
      <table
        aria-label={t("usage_session_detail_label", { title })}
        className="studio-table usage-table session-calls w-full table-fixed"
      >
        <colgroup>
          <col className="w-36" />
          <col />
          <col className="w-36" />
          <col className="w-16" />
          <col className="w-20" />
          <col className="w-20" />
          <col className="w-16" />
          <col className="w-32" />
          <col className="w-24" />
        </colgroup>
        <thead>
          <tr className="text-left font-medium whitespace-nowrap text-muted-foreground">
            <th scope="col" className="px-2 py-1.5 font-medium">
              {t("usage_col_time")}
            </th>
            <th scope="col" className="px-2 py-1.5 font-medium">
              {t("usage_col_message")}
            </th>
            <th scope="col" className="px-2 py-1.5 font-medium">
              {t("usage_col_model")}
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-medium">
              <HintedText hint={t("usage_field_input_tokens_hint")}>
                {t("usage_field_input_tokens")}
              </HintedText>
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-medium">
              {t("usage_field_cache_read_tokens")}
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-medium">
              {t("usage_field_cache_write_tokens")}
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-medium">
              {t("usage_field_output_tokens")}
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-medium">
              {t("usage_col_cost")}
            </th>
            <th scope="col" className="px-2 py-1.5 font-medium">
              <span className="sr-only">{t("usage_row_detail")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {state.items.map((record) => {
            const {
              input_tokens: input,
              cache_read_tokens: cacheRead,
              cache_write_5m_tokens: write5m,
              cache_write_1h_tokens: write1h,
            } = record;
            const hasWrite = write5m !== null || write1h !== null;
            const uncachedInput =
              input === null ? null : Math.max(0, input - (cacheRead ?? 0) - (write5m ?? 0) - (write1h ?? 0));
            const open = openRows.has(record.id);
            return (
              <Fragment key={record.id}>
                <tr className="border-t border-border/60">
                  <td data-label={t("usage_col_time")} className="num">
                    {formatTableDateTime(record.started_at) ?? DASH}
                  </td>
                  <td data-label={t("usage_col_message")} className="px-2 py-1.5">
                    <TruncatedText text={record.prompt ?? DASH} />
                  </td>
                  <td data-label={t("usage_col_model")} className="px-2 py-1.5">
                    <TruncatedText text={record.model} className="num" />
                  </td>
                  <td data-label={t("usage_field_input_tokens")} className="num px-2 py-1.5 text-right">
                    {show(uncachedInput)}
                  </td>
                  <td data-label={t("usage_field_cache_read_tokens")} className="num px-2 py-1.5 text-right">
                    {show(cacheRead)}
                  </td>
                  <td data-label={t("usage_field_cache_write_tokens")} className="num px-2 py-1.5 text-right">
                    {hasWrite ? formatCount((write5m ?? 0) + (write1h ?? 0), i18n.language) : DASH}
                  </td>
                  <td data-label={t("usage_field_output_tokens")} className="num px-2 py-1.5 text-right">
                    {show(record.output_tokens)}
                  </td>
                  <td
                    data-label={t("usage_col_cost")}
                    className="num px-2 py-1.5 text-right whitespace-nowrap"
                  >
                    {record.billing_mode === "subscription" ? (
                      <span className="whitespace-normal text-muted-foreground">
                        {t("usage_subscription_badge")}
                        {record.api_equivalent_cost != null && (
                          <span className="block">
                            {t("usage_subscription_api_equivalent")}{" "}
                            {reportedCost({ [record.currency]: record.api_equivalent_cost }, rate)}
                          </span>
                        )}
                      </span>
                    ) : record.cost_amount === null ? (
                      <HintedText hint={t(unpricedReasonKey(record.unpriced_reason))}>
                        {t("usage_cost_unpriced")}
                      </HintedText>
                    ) : (
                      reportedCost({ [record.currency]: record.cost_amount }, rate)
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      aria-expanded={open}
                      onClick={() => toggleRow(record.id)}
                    >
                      {t("usage_row_detail")}
                    </Button>
                  </td>
                </tr>
                {open && (
                  <tr>
                    <td colSpan={9} className="num px-2 pb-2 text-muted-foreground">
                      <span className="mr-4">
                        {t("usage_field_cache_write_tokens")} {t("usage_field_cache_write_5m_tokens")}{" "}
                        <span className="text-subtle-foreground">{show(write5m)}</span>
                      </span>
                      <span className="mr-4">
                        {t("usage_field_cache_write_tokens")} {t("usage_field_cache_write_1h_tokens")}{" "}
                        <span className="text-subtle-foreground">{show(write1h)}</span>
                      </span>
                      {record.status !== "success" && (
                        <span className={STATUS_TEXT_CLASSES[record.status]}>
                          {t(STATUS_LABEL_KEYS[record.status])}
                        </span>
                      )}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
