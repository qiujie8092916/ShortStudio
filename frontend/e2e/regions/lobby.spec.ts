import type { Page } from "@playwright/test";
import { recorded } from "../support/recorded.ts";
import { defineRegionScenarios, defineViewportContracts } from "../support/scenarios.ts";
import { expect } from "../support/test.ts";

const path = "/app/shorts";
const overview = recorded<Record<string, unknown>>("short-overview.json");
const title = "雾港来信：一个关于灯塔守夜人、失踪的邮差与三十年后才寄到的那封信的长篇悬疑故事";
const projects = Array.from({ length: 24 }, (_, i) => ({ name: "project-" + i, title: title + " 第 " + (i + 1) + " 部", modified: 1767254400 - i, aspect: "9:16", seconds: 5, cover: null }));
const many = { "GET /api/v1/shorts": { status: 200, body: { ...overview, projects, unsupported: 2, unavailable: ["未完成作品"] } } };
const cards = (page: Page) => page.locator(".st-home article.st-record");
const ready = async (page: Page) => { await expect(cards(page)).toHaveCount(projects.length) };
defineRegionScenarios("作品首页", [
  {
    name: "最近作品可检索、收藏并切换列表", path, a11y: true, api: many, ready,
    act: async page => {
      await expect(page.getByRole("heading", { name: /最近作品.*24/ })).toBeVisible();
      await page.getByLabel("搜索作品", { exact: true }).fill("第 18 部");
      await expect(cards(page)).toHaveCount(1);
      await cards(page).getByRole("button", { name: "收藏", exact: true }).click();
      await page.getByLabel("搜索作品", { exact: true }).clear();
      await page.getByRole("radio", { name: "收藏", exact: true }).locator("..").click();
      await page.getByRole("button", { name: "列表视图" }).click();
      await expect(cards(page)).toHaveCount(1);
      await expect(cards(page).getByRole("link")).toHaveAttribute("href", "/app/shorts/project-17");
    },
  },
  {
    name: "空状态提供新作品与导入工程入口", path, api: { "GET /api/v1/shorts": { status: 200, body: { ...overview, projects: [] } } },
    ready: async page => {
      await expect(page.getByText(/开始第一条视频/)).toBeVisible();
      for (const name of ["新作品", "导入工程", "打开示例", "导入视频", "AI 能力"]) await expect(page.getByRole("button", { name, exact: true })).toBeEnabled();
    },
  },
  {
    name: "无法读取的作品与非短视频工程分别提示，长标题卡片仍可操作", path, api: many, ready, viewports: "both",
    act: async page => {
      await expect(page.getByText(/已保留未展示的非短视频工程.*2/)).toBeVisible();
      await expect(page.getByRole("alert")).toContainText("未完成作品");
      const card = cards(page).last();
      await card.scrollIntoViewIfNeeded();
      await expect(card.getByRole("button", { name: "管理作品" })).toBeInViewport();
      expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    },
  },
  {
    name: "回收站长标题列表可滚至末条并恢复，关闭后回到作品页", path, ready, api: { ...many, "GET /api/v1/deleted-projects": { status: 200, body: { projects: projects.map(p => ({ ...p, id: p.name + "#deleted-20261020T080000Z" })), retention_days: 30 } } },
    act: async page => {
      await page.getByRole("button", { name: "回收站", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: "回收站" });
      const restore = dialog.getByRole("button", { name: "恢复" });
      await expect(restore).toHaveCount(24);
      for (const button of [restore.first(), restore.last()]) {
        await button.scrollIntoViewIfNeeded();
        await expect(button).toBeInViewport({ ratio: 1 });
        await expect(button).toBeEnabled();
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    },
  },
  {
    name: "移至回收站失败后长错误可滚动，键盘能关闭且原作品仍在", path, ready, viewports: "both", a11y: true,
    api: { ...many, "DELETE /api/v1/projects/project-0": { status: 500, body: { detail: "无法删除作品，存储系统返回诊断。".repeat(120) } } },
    act: async page => {
      await cards(page).first().getByRole("button", { name: "管理作品" }).click();
      await page.getByRole("menuitem", { name: "移至回收站" }).click();
      const dialog = page.getByRole("dialog", { name: "移至回收站" });
      const confirm = dialog.getByRole("button", { name: "确认" });
      await confirm.click();
      await expect(dialog.getByRole("alert")).toContainText("无法删除作品");
      await confirm.focus();
      await expect(confirm).toBeInViewport();
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(cards(page)).toHaveCount(24);
    },
  },
], { spec: "lobby.spec.ts" });
defineViewportContracts("作品首页", [
  {
    name: "宽屏下作品卡片按网格可用宽度自动排满", path, api: many, ready, viewport: { width: 2560, height: 1440 },
    act: async page => {
      const width = await page.locator(".st-grid").evaluate(el => el.clientWidth);
      const columns = await cards(page).evaluateAll(items => new Set(items.map(i => Math.round(i.getBoundingClientRect().left))).size);
      expect(columns).toBe(Math.floor((width + 22) / 278));
      expect(columns).toBe(7);
    }
  },
], { spec: "lobby.spec.ts" });
