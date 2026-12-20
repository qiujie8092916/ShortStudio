
import { tr } from "@/i18n/studioText";

const env = import.meta.env as Record<string, string | undefined>;

const DEFAULT_DOCS_URL = "";

function fallback(value: string | undefined, defaultValue: string): string {
  if (typeof value !== "string") return defaultValue;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : defaultValue;
}

function normalizeBaseUrl(value: string | undefined, defaultValue: string): string {
  const normalized = fallback(value, defaultValue).replace(/\/+$/, "");
  return normalized.length > 0 ? normalized : defaultValue;
}

export const BRAND = {
  name: fallback(env.VITE_BRAND_NAME, "ShortStudio"),
  tagline: fallback(env.VITE_BRAND_TAGLINE, ""),
  description: fallback(
    env.VITE_BRAND_DESCRIPTION,
    "集中管理作品与素材，完成短视频创作、版本审看、剪辑和导出。",
  ),
  docsUrl: normalizeBaseUrl(env.VITE_BRAND_DOCS_URL, DEFAULT_DOCS_URL),
} as const;

export function brandDocumentTitle(): string {
  return `${BRAND.name} · ${BRAND.tagline || tr("短视频工作台")}`;
}

export function getDocsUrl(language: string | undefined, baseUrl: string = BRAND.docsUrl): string {
  const base = normalizeBaseUrl(baseUrl, DEFAULT_DOCS_URL);
  if (!base) return "";
  const normalizedLanguage = (language ?? "").trim().toLowerCase();
  if (
    normalizedLanguage === "zh"
    || normalizedLanguage.startsWith("zh-")
    || normalizedLanguage.startsWith("zh_")
  ) {
    return `${base}/`;
  }
  return `${base}/en/`;
}
