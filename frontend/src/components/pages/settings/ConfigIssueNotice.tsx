import { AlertTriangle, ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import type { ConfigIssue } from "@/stores/config-status-store";

export function ConfigIssueNotice({ issues, compact }: { issues: ConfigIssue[]; compact?: boolean }) {
  const { t } = useTranslation("dashboard");
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  if (issues.length === 0) return null;
  const [only] = issues;
  if (compact && issues.length > 1) {
    return (
      <div className="st-issue-list rounded-lg border bg-card text-sm" role="note" aria-labelledby={titleId}>
        <button
          id={titleId}
          type="button"
          aria-expanded={expanded}
          aria-controls={titleId + "-items"}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 font-medium"
          onClick={() => setExpanded(!expanded)}
        >
          <AlertTriangle aria-hidden className="size-4 shrink-0 text-warn" />
          {t("config_incomplete")} · {issues.length}
          <ChevronDown aria-hidden className="ml-auto size-4 shrink-0" />
        </button>
        <ul id={titleId + "-items"} hidden={!expanded} className="space-y-1 px-3 pb-3 text-muted-foreground">
          {issues.map((issue) => (
            <li key={issue.key}>{t(issue.label)}</li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <Alert role="note" aria-labelledby={titleId}>
      <AlertTriangle aria-hidden />
      <AlertTitle id={titleId}>{t(issues.length === 1 ? only.label : "config_incomplete")}</AlertTitle>
      {issues.length === 1 ? (
        only.description && <AlertDescription>{t(only.description)}</AlertDescription>
      ) : (
        <AlertDescription>
          <ul className="flex flex-col gap-0.5">
            {issues.map((issue) => (
              <li key={issue.key}>{t(issue.label)}</li>
            ))}
          </ul>
        </AlertDescription>
      )}
    </Alert>
  );
}
