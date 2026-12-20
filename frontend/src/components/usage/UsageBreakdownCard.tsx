import { Cell, TableToolbar, TableRow, useTableSort, UsageTable, useUsageTable } from "./UsageTable";
import { tr } from "@/i18n/studioText";
import { Segmented } from "@/components/shared/Segmented";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "cn";

import { TruncatedText } from "@/components/shared/TruncatedText";
import type { UsageStatsBlock, UsageSummary } from "@/types";
import { viewPatch } from "@/stores/usage-records-store";
import type { UsageRecordsFilters } from "@/stores/usage-records-store";
import { costEntries, formatCurrencyAmount } from "@/utils/providers/cost-format";
import {
  formatRatio,
  projectTitleResolver,
  providerLabelResolver,
  usageProjectLabel,
} from "./usage-record-format";

type BreakdownDim = "project" | "provider" | "model";

const DIMS: { value: BreakdownDim; labelKey: string }[] = [
  { value: "project", labelKey: "usage_filter_project" },
  { value: "provider", labelKey: "usage_filter_provider" },
  { value: "model", labelKey: "usage_filter_model" },
];

const NAME_COL_KEYS: Record<BreakdownDim, string> = {
  project: "usage_col_project",
  provider: "usage_col_provider",
  model: "usage_col_model",
};

const LOW_SUCCESS_RATE = 0.85;

interface BreakdownRowView {
  key: string;
  name: string;
  sub: string | null;
  stats: UsageStatsBlock;
  filters: Partial<UsageRecordsFilters> | null;
  active: boolean;
}

interface UsageBreakdownCardProps {
  loading?: boolean;
  onRefresh?: () => void;
  summary: UsageSummary | null;
  filters: UsageRecordsFilters;
  onChange: (patch: Partial<UsageRecordsFilters>) => void;
}

export function UsageBreakdownCard({
  summary,
  filters,
  onChange,
  onRefresh,
  loading,
}: UsageBreakdownCardProps) {
  const { t, i18n } = useTranslation("dashboard");
  const [dim, setDim] = useState<BreakdownDim>("provider");
  const providerLabel = providerLabelResolver(summary);
  const titleOf = projectTitleResolver(summary);
  const primary = summary?.primary_currency ?? null;

  const rows = buildRows(dim, summary, filters, {
    providerLabel,
    projectLabel: (name: string) => usageProjectLabel(name, t, i18n.language, titleOf(name)),
    other: (count: number) => t("usage_breakdown_other", { count }),
    agentSessions: t("usage_breakdown_agent_sessions"),
  });
  const sorting = useTableSort("breakdown");
  const table = useUsageTable(
    "breakdown",
    [
      { id: "name", label: t(NAME_COL_KEYS[dim]), width: 188, locked: true },
      { id: "calls", label: t("usage_breakdown_col_calls"), width: 108, numeric: true },
      { id: "rate", label: t("usage_kpi_success_rate"), width: 116, numeric: true },
      { id: "cost", label: t("usage_col_cost"), width: 132, numeric: true },
      { id: "success", label: tr("成功"), width: 90, optional: true },
      { id: "failed", label: t("usage_kpi_failed"), width: 92, optional: true },
      { id: "cancelled", label: tr("已取消"), width: 95, optional: true },
      { id: "unpriced", label: tr("未定价"), width: 100, optional: true },
    ],
    sorting,
  );
  if (sorting.value) {
    const value = (row: BreakdownRowView) =>
      (
        ({
          cost: row.stats.cost.USD ?? (row.stats.unpriced_calls === row.stats.calls ? null : 0),
          name: row.name,
          calls: row.stats.calls,
          rate: row.stats.success_rate,
          success: row.stats.success,
          failed: row.stats.failed,
          cancelled: row.stats.cancelled,
          unpriced: row.stats.unpriced_calls,
        }) as Record<string, string | number | null>
      )[sorting.field];
    rows.sort((a, b) => {
      const x = value(a),
        y = value(b);
      if (x == null || y == null) return Number(x == null) - Number(y == null);
      return (
        (sorting.desc ? -1 : 1) *
        (typeof x === "string" ? x.localeCompare(String(y), i18n.language) : x - Number(y))
      );
    });
  }
  const totalCalls = Math.max(1, summary?.kpi.calls ?? 0);

  return (
    <section
      aria-label={t("usage_breakdown_title")}
      className="flex min-w-0 flex-col rounded-xl border border-border bg-card"
    >
      <TableToolbar title={t("usage_breakdown_title")} model={table} busy={loading} onRefresh={onRefresh}>
        {" "}
        <Segmented
          className="st-switch-small"
          label={t("usage_breakdown_dim_label")}
          value={dim}
          onChange={setDim}
          items={DIMS.map((o) => [o.value, t(o.labelKey)] as const)}
        />
      </TableToolbar>

      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t("usage_breakdown_empty")}</p>
      ) : (
        <UsageTable model={table}>
          <tbody>
            {rows.map((row) => (
              <BreakdownRow
                key={row.key}
                row={row}
                share={row.stats.calls / totalCalls}
                primary={primary}
                onChange={onChange}
              />
            ))}
          </tbody>
        </UsageTable>
      )}
    </section>
  );
}

function BreakdownRow({
  row,
  share,
  primary,
  onChange,
}: {
  row: BreakdownRowView;
  share: number;
  primary: string | null;
  onChange: (patch: Partial<UsageRecordsFilters>) => void;
}) {
  const { i18n } = useTranslation("dashboard");
  const patch = row.filters;
  const name = (
    <>
      <TruncatedText text={row.name} focusable={!patch} />
      {row.sub && <small className="block text-muted-foreground">{row.sub}</small>}
    </>
  );
  return (
    <TableRow>
      <Cell field="name">
        {patch ? (
          <button
            type="button"
            aria-pressed={row.active}
            className="table-link block w-full rounded text-left"
            onClick={() => onChange(patch)}
          >
            {name}
          </button>
        ) : (
          name
        )}
        <span
          aria-hidden
          className="mt-1 block h-1 w-(--share) rounded bg-primary/30"
          style={{ "--share": share * 100 + "%" } as React.CSSProperties}
        />
      </Cell>
      <Cell field="calls" className="num text-right">
        {row.stats.calls}
      </Cell>
      <Cell
        field="rate"
        className={cn(
          "num text-right",
          row.stats.success_rate !== null && row.stats.success_rate < LOW_SUCCESS_RATE && "text-destructive",
        )}
      >
        {formatRatio(row.stats.success_rate, i18n.language)}
      </Cell>
      <Cell field="cost" className="text-right">
        <CostCell cost={row.stats.cost} unpricedCalls={row.stats.unpriced_calls} primary={primary} />
      </Cell>
      <Cell field="success">{row.stats.success}</Cell>
      <Cell field="failed">{row.stats.failed}</Cell>
      <Cell field="cancelled">{row.stats.cancelled}</Cell>
      <Cell field="unpriced">{row.stats.unpriced_calls}</Cell>
    </TableRow>
  );
}

function CostCell({
  cost,
  unpricedCalls,
  primary,
}: {
  cost: Record<string, number>;
  unpricedCalls: number;
  primary: string | null;
}) {
  const { t } = useTranslation("dashboard");
  const entries = costEntries(cost);
  const others = entries.filter(([currency]) => currency !== primary);
  const main = primary
    ? formatCurrencyAmount(primary, cost[primary] ?? 0, { maximumFractionDigits: 6 })
    : "—";
  const othersText = others.map(([currency, amount]) => formatCurrencyAmount(currency, amount)).join(" + ");
  return (
    <span className="num relative text-right">
      {main}
      {unpricedCalls > 0 && (
        <span className="block text-xs text-muted-foreground">
          {t("usage_breakdown_unpriced", { count: unpricedCalls })}
        </span>
      )}
      {others.length > 0 && (
        <>
          <span aria-hidden="true" className="ml-1 text-xs text-muted-foreground">
            +{others.length}
          </span>
          <span className="sr-only">{` ${t("usage_breakdown_cost_others", { amounts: othersText })}`}</span>
        </>
      )}
    </span>
  );
}

interface RowLabels {
  providerLabel: (provider: string | null) => string;
  projectLabel: (name: string) => string;
  other: (count: number) => string;
  agentSessions: string;
}

function buildRows(
  dim: BreakdownDim,
  summary: UsageSummary | null,
  filters: UsageRecordsFilters,
  labels: RowLabels,
): BreakdownRowView[] {
  if (!summary) return [];
  const breakdown = summary.breakdown[dim];
  const rows: BreakdownRowView[] = [];

  if (dim === "project") {
    for (const row of summary.breakdown.project.rows) {
      rows.push({
        key: `project:${row.project_name}`,
        name: labels.projectLabel(row.project_name),
        sub: null,
        stats: row,
        active: filters.project === row.project_name,
        filters: filters.project === row.project_name ? { project: null } : { project: row.project_name },
      });
    }
  } else if (dim === "provider") {
    for (const row of summary.breakdown.provider.rows) {
      if (row.agent) {
        const active = filters.view === "agent";
        rows.push({
          key: "provider:agent",
          name: labels.agentSessions,
          sub: null,
          stats: row,
          active,
          filters: viewPatch(active ? "generation" : "agent"),
        });
        continue;
      }
      const active = filters.provider === row.provider;
      rows.push({
        key: `provider:${row.provider}`,
        name: labels.providerLabel(row.provider),
        sub: null,
        stats: row,
        active,
        filters: active ? { provider: null, model: null } : { provider: row.provider, model: null },
      });
    }
  } else {
    for (const row of summary.breakdown.model.rows) {
      if (row.agent) {
        const active = filters.view === "agent" && filters.model === row.model;
        rows.push({
          key: `model:agent/${row.model}`,
          name: row.model,
          sub: labels.agentSessions,
          stats: row,
          active,
          filters: active ? { model: null } : { ...viewPatch("agent"), model: row.model },
        });
        continue;
      }
      const active = filters.provider === row.provider && filters.model === row.model;
      rows.push({
        key: `model:${row.provider}/${row.model}`,
        name: row.model,
        sub: labels.providerLabel(row.provider),
        stats: row,
        active,
        filters: active ? { model: null } : { provider: row.provider, model: row.model },
      });
    }
  }

  if (breakdown.other) {
    rows.push({
      key: "other",
      name: labels.other(breakdown.other.groups),
      sub: null,
      stats: breakdown.other,
      active: false,
      filters: null,
    });
  }
  return rows;
}
