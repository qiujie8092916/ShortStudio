import { translate } from "@docusaurus/Translate";

export function getSiteTitle(): string {
  return translate({
    id: "site.title",
    message: "ShortStudio 文档中心",
    description: "The documentation site title used in browser tabs and social cards",
  });
}

export function getSiteTagline(): string {
  return translate({
    id: "site.tagline",
    message: "开源、自托管的短视频创作工作台",
    description: "The documentation site description used in social cards",
  });
}
