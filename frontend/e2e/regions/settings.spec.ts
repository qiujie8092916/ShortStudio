import type { Page } from "@playwright/test";
import { defineRegionScenarios } from "../support/scenarios.ts";
import { expect, type ApiOverrides } from "../support/test.ts";



function settings(section: string) {
  return `/app/settings?section=${section}`;
}





const REMOTE_STORAGE: ApiOverrides = {
  "GET /api/v1/object-storage/connection": {
    status: 200,
    body: {
      connection: {
        id: 1,
        kind: "s3",
        region: "cn-beijing",
        endpoint: "https://tos-s3-cn-beijing.volces.com",
        bucket: "arcreel-production-materials-and-relay-bucket-for-the-north-china-studio-team",
        addressing_style: "virtual",
        needs_endpoint_review: false,
        access_key_id_masked: "TEST…0001",
        secret_access_key_masked: "TEST…0001",
        updated_at: "2026-01-01T07:00:00Z",
      },
      new_image_target: "object_storage",
      pending_ingest_tasks: 12,
    },
  },
};

const MEDIA_STORAGE = settings("media-storage");
const ASSET_LIBRARY = settings("asset-library");

async function mediaStorageReady(page: Page) {
  await settingsReady(page);
  await page.getByRole("radiogroup", { name: "新增图片保存位置" }).waitFor();
}

async function assetLibraryReady(page: Page) {
  await settingsReady(page);
  await page.getByRole("heading", { name: "供应商素材库", level: 2 }).waitFor();
}

const PROMPT_TEMPLATES = settings("prompt-templates");

async function settingsReady(page: Page) {
  await page.getByRole("navigation", { name: "设置" }).getByRole("link", { name: "关于" }).waitFor();
}

defineRegionScenarios("全局设置", [
  {
    name: "旧能力链接跳转到默认模型并引导添加视频供应商",
    path: settings("capabilities"),
    viewports: "both",
    a11y: "all-viewports",
    api: {
      "GET /api/v1/shorts/services/status": {
        status: 200,
        body: { engines: [], catalog: "manual", defaults: { video: "", text: true, image: true }, free: 123456789 },
      },
    },
    ready: async (page) => {
      await expect(page.getByText("模型目录自动同步已关闭")).toBeVisible();
      await expect(page).toHaveURL(/section=default-models/);
      await expect(page.getByText("请在供应商中添加 Tela 视频模型")).toBeVisible();
    },
  },
  {
    name: "关于页面展示本地版本、帮助、开源协议，无默认联网检查",
    path: settings("about"),
    viewports: "both",
    a11y: "all-viewports",
    api: {
      "GET /api/v1/system/diagnostics/preview": { status: 200, body: { summary: "ShortStudio · test" } },
      "GET /api/v1/system/version": {
        status: 200,
        body: { current: { version: "1.0.0" }, latest: null, has_update: false, checked_at: null, releases_url: null, update_check_error: null },
      },
    },
    ready: async (page) => {
      await expect(page.getByText("1.0.0", { exact: true })).toBeVisible();
      await expect(page.getByText(/导入视频即可剪辑/)).toBeVisible();
      await expect(page.getByRole("button", { name: "检查更新" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: /Powered by ArcReel/ })).toHaveCount(1);
      await expect(page.getByRole("link", { name: "GNU AGPL v3" })).toBeVisible();
      await expect(page.getByRole("link", { name: "NOTICE" })).toBeVisible();
    },
  },
  {
    name: "默认落在全出血档的供应商，侧栏与供应商列表各自滚动",
    viewports: "both",
    a11y: true,
    path: "/app/settings",
    ready: async (page) => {
      await settingsReady(page);
      const sidebar = page.getByRole("navigation", { name: "设置" });
      await expect(sidebar.getByRole("link", { name: /^供应商(?:\s|$)/ })).toHaveAttribute("aria-current", "page");
    },
  },
  {
    name: "打开界面语言下拉，选项留在视口内",
    path: settings("general"),
    ready: async (page) => {
      await settingsReady(page);
      await page.getByRole("combobox", { name: "界面语言" }).waitFor();
    },
    act: async (page) => {
      await page.getByRole("combobox", { name: "界面语言" }).click();
      const listbox = page.getByRole("listbox");
      await expect(listbox).toBeInViewport({ ratio: 1 });
      await expect(listbox.getByRole("option", { name: "Tiếng Việt" })).toBeVisible();
    },
  },
  {
    name: "订阅文字和图片与 Tela 共存时供应商页不误报",
    path: settings("providers"),
    api: {
      "GET /api/v1/system/config?studio=true": {
        status: 200,
        body: {
          settings: {
            default_text_backend: "codex:7/auto", default_image_backend: "codex:7/image_generation",
            default_video_backend: "custom-1/h3", agent_configured: false,
          },
          options: {
            text_backends: ["codex:7/auto"], image_backends: ["codex:7/image_generation"],
            video_backends: ["custom-1/h3"], audio_backends: [],
          },
        },
      },
    },
    ready: settingsReady,
    act: async page => {
      const nav = page.getByRole("navigation", { name: "设置" });
      const flagged = nav.getByRole("link").filter({ has: page.getByRole("img", { name: "配置不完整" }) });
      await expect(flagged).toHaveText(["ShortStudio Agent"]);
      await expect(page.getByText(/未配置支持.*生成的供应商/)).toHaveCount(0);
    },
  },
  {
    name: "缺少供应商时提示只出现在供应商分区顶部，侧栏只标记问题所属的分区",
    path: "/app/settings",
    ready: async (page) => {
      await settingsReady(page);
      await page.getByRole("note", { name: "配置不完整" }).waitFor();
    },
    act: async (page) => {
      const nav = page.getByRole("navigation", { name: "设置" });
      const flagged = nav.getByRole("link").filter({ has: page.getByRole("img", { name: "配置不完整" }) });
      await expect(flagged).toHaveText(["供应商", "ShortStudio Agent"]);
      await expect(page.getByRole("note", { name: "配置不完整" })).toBeInViewport();
    },
  },
  {
    name: "默认模型显示短视频偏好和音频配置入口",
    path: settings("default-models"),
    ready: async (page) => {
      await settingsReady(page);
      await page.getByRole("heading", { name: "默认模型", level: 2, exact: true }).waitFor();
    },
    act: async (page) => {
      const main = page.getByRole("main");
      await expect(page.getByRole("note", { name: "配置不完整" })).toHaveCount(0);
      await expect(main.getByRole("heading", { name: "短视频创作" })).toBeVisible();
      await expect(main.getByText("旁白配音", { exact: true })).toBeVisible();
      await expect(main.getByRole("link", { name: "前往「供应商」配置" })).toHaveAttribute("href", /section=providers/);
    },
  },
  {
    name: "编辑默认模型后切换分区，弹出未保存修改的拦截对话框",
    path: settings("default-models"),
    ready: async (page) => {
      await settingsReady(page);
      await page.getByRole("textbox", { name: "视频轮询超时（秒）" }).waitFor();
    },
    act: async (page) => {
      await page.getByRole("textbox", { name: "视频轮询超时（秒）" }).fill("7200");
      await page.getByRole("navigation", { name: "设置" }).getByRole("link", { name: "关于" }).click();
      const dialog = page.getByRole("alertdialog", { name: "有未保存的修改" });
      await expect(dialog).toBeVisible();
      await expect(page).toHaveURL(/section=default-models/);
    },
  },
  {
    name: "媒体存储：改桶时确认清理并提示进行中的入库任务",
    viewports: "both",
    path: MEDIA_STORAGE,
    api: REMOTE_STORAGE,
    ready: mediaStorageReady,
    act: async (page) => {
      await page.getByRole("button", { name: "编辑对象存储" }).click();
      const dialog = page.getByRole("dialog", { name: "编辑对象存储" });
      await expect(dialog.getByRole("checkbox")).toHaveCount(0);
      await dialog.getByLabel("桶名").fill("next-bucket");
      await expect(dialog.getByRole("checkbox")).toBeChecked();
      await expect(dialog.getByText(/有 12 个入库任务进行中/)).toBeVisible();
      await expect(dialog.getByRole("button", { name: "保存" })).toBeInViewport();
    },
  },
  {
    name: "供应商素材库：独立展示素材库账号与推理凭证绑定",
    a11y: true,
    path: ASSET_LIBRARY,
    ready: assetLibraryReady,
    act: async (page) => {
      await expect(page.getByRole("heading", { name: "素材库账号", level: 3 })).toBeVisible();
      await expect(page.getByRole("heading", { name: "推理凭证绑定", level: 3 })).toBeVisible();
      await expect(page.getByRole("radiogroup", { name: "新增图片保存位置" })).toHaveCount(0);
    },
  },
  {
    name: "提示词模板默认展示个人提示词，展开高级系统模板后按创作类型筛选",
    path: PROMPT_TEMPLATES,
    ready: async (page) => {
      await settingsReady(page);
      await expect(page.getByRole("heading", { name: "个人提示词", level: 2 })).toBeVisible();
    },
    act: async (page) => {
      await page.getByText("高级 · Agent 系统模板", { exact: true }).click();
      await expect(page.getByRole("heading", { name: "提示词模板", level: 2 })).toBeVisible();
      const contentMode = page.getByRole("group", { name: "创作类型" });
      await contentMode.getByRole("button", { name: "旁白/解说" }).click();
      await expect(contentMode.getByRole("button", { name: "旁白/解说" })).toHaveAttribute("aria-pressed", "true");
    },
  },
  {
    name: "提示词模板详情：展开片段与输出结构后滚动到底",
    path: `${PROMPT_TEMPLATES}&template=text/reference_video_script_plan`,
    ready: async (page) => {
      await settingsReady(page);
      await page.getByRole("heading", { name: "参考生视频 · 单元拆分", level: 2 }).waitFor();
    },
    act: async (page) => {
      const main = page.getByRole("main");
      await main.getByRole("button", { name: /variant\("text\/reference_video_script_plan\/task"/ }).click();
      await main.getByRole("button", { name: /输出结构/ }).click();
      await main.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
      await expect(main.getByRole("table")).toBeInViewport();
    },
  },
], { spec: "settings.spec.ts" });
