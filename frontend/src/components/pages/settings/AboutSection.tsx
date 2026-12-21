import { useLoad } from "@/components/shorts/studio";
import { FormHeading } from "@/components/shared/page-shell/FormSurface";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, ChevronRight, ExternalLink, Loader2, RefreshCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { API } from "@/api";
import { ProductNotice } from "@/components/shared/ProductNotice";
import { BRAND, getDocsUrl } from "@/branding";
import { StreamMarkdown } from "@/components/copilot/StreamMarkdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { formatDate } from "@/utils/date-format";
import { downloadBlob } from "@/utils/download";
import type { GetSystemVersionResponse } from "@/types";

const ABOUT_DATE_OPTS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};

export function AboutSection() {
  const summary = useLoad<{ summary: string }>("/system/diagnostics/preview");
  const { t, i18n } = useTranslation(["dashboard", "common"]);
  const [data, setData] = useState<GetSystemVersionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const versionLabelId = useId();

  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const handleDownloadDiagnostics = useCallback(async () => {
    if (!mountedRef.current) return;
    setDownloading(true);
    setDownloadError(null);
    try {
      const { blob, filename } = await API.downloadDiagnostics();
      downloadBlob(blob, filename);
    } catch (err) {
      if (!mountedRef.current) return;
      setDownloadError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mountedRef.current) {
        setDownloading(false);
      }
    }
  }, []);

  const fetchVersion = useCallback(async () => {
    setError(null);
    setRefreshing(true);
    try {
      const result = await API.getSystemVersion();
      if (mountedRef.current) setData(result);
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : t("about_load_failed"));
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount 后异步拉取版本，回调内回写状态
    void fetchVersion();
  }, [fetchVersion]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 text-primary animate-spin" aria-hidden />
        {t("about_loading")}
      </div>
    );
  }

  const docsUrl = getDocsUrl(i18n.language);
  const releasesUrl = data?.releases_url;
  const latest = data?.latest ?? null;
  const checkError = error ?? data?.update_check_error;

  return (
    <div className="flex flex-col gap-6">
      <FormHeading className="text-lg font-medium">
        {t("about")} · {BRAND.name}
      </FormHeading>

      <section
        aria-labelledby={versionLabelId}
        className="flex flex-col rounded-lg border border-border bg-card"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 p-4">
          <div className="flex min-w-0 flex-col gap-2">
            <p id={versionLabelId} className="text-xs font-medium text-muted-foreground">
              {t("about_current_version")}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-2xl font-medium tabular-nums">{data?.current.version ?? "-"}</span>
              {!checkError &&
                latest &&
                (data?.has_update ? (
                  <Badge>{t("about_update_available")}</Badge>
                ) : (
                  <Badge variant="secondary">{t("about_up_to_date")}</Badge>
                ))}
            </div>
            <div className="flex flex-col gap-0.5 text-sm text-muted-foreground">
              {latest && <p>{t("about_latest_version", { version: latest.version })}</p>}
              {latest?.published_at && (
                <p>
                  {t("about_published_at", {
                    date: formatDate(latest.published_at, i18n.language, ABOUT_DATE_OPTS, "-"),
                  })}
                </p>
              )}
              {data?.checked_at && (
                <p>
                  {t("about_checked_at", {
                    date: formatDate(data?.checked_at ?? "", i18n.language, ABOUT_DATE_OPTS, "-"),
                  })}
                </p>
              )}
            </div>
          </div>
          {(releasesUrl || error) && (
            <Button variant="outline" onClick={() => void fetchVersion()} disabled={refreshing}>
              <RefreshCcw className={refreshing ? "animate-spin" : undefined} aria-hidden />
              {refreshing ? t("about_checking_update") : t("about_check_update")}
            </Button>
          )}
        </div>

        {checkError && (
          <p
            role="alert"
            className="mx-4 mb-4 flex items-start gap-2 rounded-md bg-warn/10 px-3 py-2 text-sm text-warn"
          >
            <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 break-words">
              {checkError}{" "}
              {releasesUrl && (
                <a className="underline" href={releasesUrl} target="_blank" rel="noreferrer">
                  {t("about_releases")}
                </a>
              )}
            </span>
          </p>
        )}

        {latest && (
          <div className="border-t border-border px-4 py-3">
            <Collapsible>
              <CollapsibleTrigger render={<Button variant="ghost" size="sm" className="-ml-2.5" />}>
                <ChevronRight
                  aria-hidden
                  className="transition-transform group-aria-expanded/button:rotate-90"
                />
                {t("about_release_notes")}
                {latest && (
                  <span className="font-normal text-muted-foreground tabular-nums">{latest.version}</span>
                )}
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-2">
                <div className="flex flex-col gap-3 pl-6">
                  {latest?.body ? (
                    <div className="max-w-prose min-w-0 text-subtle-foreground">
                      <StreamMarkdown content={latest.body} />
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">{t("about_release_notes_empty")}</p>
                  )}
                  {latest?.html_url && (
                    <a
                      href={latest.html_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex w-fit items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline"
                    >
                      {t("about_open_release")}
                      <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  )}
                </div>
              </CollapsibleContent>
            </Collapsible>
          </div>
        )}
      </section>

      <section className="st-panel flex flex-col items-start gap-2 rounded-lg border border-border bg-card p-4">
        <h3 className="text-sm font-medium">{t("common:documentation")}</h3>
        <p className="text-sm text-muted-foreground">{t("about_start")}</p>
        <p className="text-sm text-muted-foreground">{t("about_finish")}</p>
        {docsUrl && (
          <a
            href={docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex w-fit items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline"
          >
            {t("about_open_docs")}
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
        <h3 className="text-sm font-medium">{t("common:legal_title")}</h3>
        <ProductNotice />
      </section>

      <section className="st-panel flex flex-col items-start gap-3 rounded-lg border border-border bg-card p-4">
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-medium">{t("diagnostics_section_title")}</h3>
          <p className="text-sm text-muted-foreground">{t("diagnostics_section_desc")}</p>
        </div>
        {summary.data && (
          <pre className="max-w-full whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-xs">
            {summary.data.summary}
          </pre>
        )}
        {summary.error && <p role="alert">{summary.error}</p>}
        <Button
          variant="outline"
          onClick={() => void handleDownloadDiagnostics()}
          disabled={downloading || !!summary.error}
        >
          {downloading ? t("diagnostics_downloading") : t("diagnostics_download")}
        </Button>
        {downloadError && (
          <p role="alert" className="text-sm text-destructive">
            {t("diagnostics_download_failed", { error: downloadError })}
          </p>
        )}
      </section>
    </div>
  );
}
