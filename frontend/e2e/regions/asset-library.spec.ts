import type { Page } from "@playwright/test";
import { recorded } from "../support/recorded.ts";
import { defineRegionScenarios } from "../support/scenarios.ts";
import { expect } from "../support/test.ts";
type Entry = { kind: string; details: Record<string, unknown> };

const path = "/app/assets";
const ready = async (page: Page) => { await expect(page.getByRole("navigation", { name: "资产分类" })).toBeVisible() };
const library = recorded<{ items: Entry[] }>("short-library.json");
const template = library.items.find(item => item.kind === "character")!;
const longName = "旧城灯塔巡夜人与他的机械挂钟".repeat(3);
const description = "穿着深色长袍和斗笠的修表匠，腰间带着一支黄铜小手电。".repeat(24);
const items = Array.from({ length: 75 }, (_, i) => ({ ...template, id: "character-" + i, details: { ...template.details, name: longName + String(i + 1).padStart(2, "0"), description } }));
const many = { "GET /api/v1/shorts/library/index?project=": { status: 200, body: { items, unavailable: [] } } };
const cards = (page: Page) => page.locator(".st-directory article.st-record");
defineRegionScenarios("资产库", [
  {
    name: "人物搜索与场景切换，标题统计当前结果数量", path, ready, viewports: "both", a11y: true,
    act: async page => {
      await expect(cards(page)).toHaveCount(2);
      await page.getByLabel("搜索资产名称或描述").fill("林夕");
      await expect(cards(page)).toHaveCount(1);
      await expect(page.getByRole("heading", { name: /资产库.*1/ })).toBeVisible();
      await expect(page.getByRole("button", { name: "查看档案 林夕" })).toBeVisible();
      await page.getByRole("navigation", { name: "资产分类" }).getByRole("link", { name: "场景" }).click();
      await expect(page.getByRole("heading", { name: /资产库.*1/ })).toBeVisible();
      await expect(page.getByRole("button", { name: "查看档案 旧城茶馆" })).toBeVisible();
    },
  },
  {
    name: "长文字资产逐页加载至末条，最后一页不再提供加载按钮", path, ready, api: many,
    act: async page => {
      const more = page.getByRole("button", { name: "显示更多文件" });
      await expect(cards(page)).toHaveCount(24);
      for (const count of [48, 72, 75]) {
        await more.click();
        await expect(cards(page)).toHaveCount(count);
      }
      const last = page.getByRole("button", { name: "查看档案 " + longName + "75" });
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport();
      await expect(more).toHaveCount(0);
    },
  },
  {
    name: "长档案编辑时取消与保存始终可达", path, ready, api: many,
    act: async page => {
      await cards(page).first().getByRole("button", { name: /查看档案/ }).click();
      const dialog = page.getByRole("dialog", { name: /编辑档案/ });
      await dialog.getByLabel("描述").fill(description + "。");
      const save = dialog.getByRole("button", { name: "保存档案" });
      await expect(save).toBeEnabled();
      await expect(save).toBeInViewport({ ratio: 1 });
      await expect(dialog.getByRole("button", { name: "取消" })).toBeInViewport({ ratio: 1 });
    },
  },
  {
    name: "归档需确认，长错误出现后仍能检索原档案", path, ready,
    api: { "POST /api/v1/shorts/library/change": { status: 500, body: { detail: "无法归档资产，存储系统返回诊断。".repeat(120) } } },
    act: async page => {
      const archive = page.getByRole("button", { name: "归档 林夕" });
      page.once("dialog", dialog => dialog.dismiss());
      await archive.click();
      await expect(archive).toBeEnabled();
      page.once("dialog", dialog => dialog.accept());
      await archive.click();
      await expect(page.getByRole("alert")).toContainText("无法归档资产");
      await page.getByLabel("搜索资产名称或描述").fill("林夕");
      await archive.scrollIntoViewIfNeeded();
      await expect(archive).toBeInViewport();
      await expect(cards(page)).toHaveCount(1);
    },
  },
], { spec: "asset-library.spec.ts" });
