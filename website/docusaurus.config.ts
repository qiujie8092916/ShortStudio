import type * as Preset from "@docusaurus/preset-classic";
import type { Config } from "@docusaurus/types";

const config: Config = {
  title: "ShortStudio 文档中心",
  tagline: "开源、自托管的短视频创作工作台",
  favicon: "img/shortstudio.svg",

  url: process.env.SITE_URL ?? "http://localhost:3000",
  baseUrl: process.env.BASE_URL ?? "/",

  organizationName: "qiujie8092916",
  projectName: "ShortStudio",

  onBrokenLinks: "throw",
  onBrokenAnchors: "throw",

  markdown: {
    // .md 按 CommonMark 解析，只有 .mdx 走 MDX：文档正文里的 `<1.0.0`、`<域名>` 等
    // 尖括号片段在 MDX 下会被当成 JSX 而编译失败，且 CONTRIBUTING.md 还要在 GitHub 上原样可读
    format: "detect",
    mermaid: true,
    hooks: {
      onBrokenMarkdownLinks: "throw",
    },
  },

  i18n: {
    defaultLocale: "zh-Hans",
    locales: ["zh-Hans", "en"],
  },

  presets: [
    [
      "classic",
      {
        docs: {
          routeBasePath: "/",
          sidebarPath: "./sidebars.ts",
          editUrl: "https://github.com/qiujie8092916/ShortStudio/tree/main/website/",
        },
        blog: false,
        theme: {
          customCss: "./src/css/custom.css",
        },
      } satisfies Preset.Options,
    ],
  ],

  themes: [
    "@docusaurus/theme-mermaid",
    [
      "@easyops-cn/docusaurus-search-local",
      {
        indexBlog: false,
        // docs-only 模式下须与 docs 的 routeBasePath 一致，否则索引为空
        docsRouteBasePath: "/",
        language: ["en", "zh"],
        hashed: true,
        highlightSearchTermsOnTargetPage: true,
      },
    ],
  ],

  themeConfig: {
    colorMode: {
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: "ShortStudio",
      logo: {
        alt: "ShortStudio",
        src: "img/shortstudio.svg",
      },
      items: [
        {
          type: "localeDropdown",
          position: "right",
        },
        {
          href: "https://github.com/qiujie8092916/ShortStudio",
          label: "GitHub 仓库",
          position: "right",
        },
      ],
    },
    footer: {
      style: "dark",
      links: [
        {
          title: "资源",
          items: [
            { label: "上游 ArcReel", href: "https://github.com/ArcReel/ArcReel" },
            { label: "GitHub 仓库", href: "https://github.com/qiujie8092916/ShortStudio" },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} ShortStudio contributors. Based on ArcReel. Licensed under AGPL-3.0.`,
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
