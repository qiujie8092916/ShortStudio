import { tr } from "@/i18n/studioText";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { UsageSummary } from "@/types";
import { formatCurrencyAmount } from "@/utils/providers/cost-format";
import { formatCalendarDay, formatCount, formatRatio } from "./usage-record-format";

const DASH = "—";

const RANGE_DAY_OPTIONS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
};

function Cell({ label, value, sub }: { label: string; value: string; sub: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-3">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="num break-words text-2xl leading-tight text-foreground">{value}</dd>
      <dd className="text-xs text-muted-foreground text-pretty break-words">{sub}</dd>
    </div>
  );
}

export function UsageKpiStrip({ summary }: { summary: UsageSummary | null }) {
  const { t, i18n } = useTranslation("dashboard");
  const language = i18n.language;

  const kpi = summary?.kpi;
  const primary = summary?.primary_currency ?? null;
  const costEntries = Object.entries(kpi?.cost ?? {}).filter(([, amount]) => amount > 0);
  const primaryAmount = primary ? (kpi?.cost[primary] ?? 0) : 0;
  const others = costEntries.filter(([currency]) => currency !== primary);
  const costSub =
    [
      ...others.map(([currency, amount]) => `+ ${formatCurrencyAmount(currency, amount)}`),
      ...(kpi && kpi.unpriced_calls > 0
        ? [t("usage_kpi_unpriced_count", { count: kpi.unpriced_calls })]
        : []),
    ].join("  ") || DASH;

  return (
    <dl className="grid grid-cols-2 divide-border rounded-xl border border-border bg-card @2xl/page:grid-cols-4 @2xl/page:divide-x">
      <Cell
        label={t("usage_kpi_calls")}
        value={kpi ? formatCount(kpi.calls, language) : DASH}
        sub={
          summary?.range
            ? `${formatCalendarDay(summary.range.since, language, RANGE_DAY_OPTIONS)} – ${formatCalendarDay(summary.range.until, language, RANGE_DAY_OPTIONS)}`
            : DASH
        }
      />
      <Cell
        label={t("usage_kpi_success_rate")}
        value={kpi ? formatRatio(kpi.success_rate, language) : DASH}
        sub={kpi ? t("usage_kpi_success_count", { count: kpi.success }) : DASH}
      />
      <Cell
        label={tr("失败率")}
        value={formatRatio(
          kpi && kpi.failed + kpi.success > 0 ? kpi.failed / (kpi.failed + kpi.success) : null,
          language,
        )}
        sub={
          kpi
            ? [
                t("usage_kpi_failed") + " " + formatCount(kpi.failed, language),
                kpi.cancelled ? t("usage_kpi_cancelled_count", { count: kpi.cancelled }) : "",
              ]
                .filter(Boolean)
                .join(" · ")
            : DASH
        }
      />
      <Cell
        label={primary ? `${t("usage_kpi_cost")} · ${primary}` : t("usage_kpi_cost")}
        value={primary ? formatCurrencyAmount(primary, primaryAmount, { maximumFractionDigits: 6 }) : DASH}
        sub={costSub}
      />
    </dl>
  );
}
