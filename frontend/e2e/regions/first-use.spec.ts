import type { Page } from "@playwright/test";
import { defineRegionScenarios } from "../support/scenarios.ts";
import { recorded } from "../support/recorded.ts";
import { expect } from "../support/test.ts";

const path = "/app/shorts";
const overview = recorded<Record<string, unknown>>("short-overview.json");
const api = { "GET /api/v1/shorts": { status: 200, body: { ...overview, projects: [] } } };
const create = (page: Page) => page.getByRole("button", { name: "新作品", exact: true });
async function ready(page: Page) {
  await expect(create(page)).toBeVisible();
  await expect(page.getByText("ShortStudio", { exact: true })).toBeVisible();
  await expect(page.getByText(/Powered by/)).toHaveCount(0);
}

defineRegionScenarios("首次使用", [
  {
    name: "空作品库可通过键盘开始创作", path, api, ready, viewports: "both", a11y: "all-viewports",
    act: async (page) => {
      await create(page).focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("textbox", { name: "作品名称" })).toBeFocused();
    },
  },
  {
    name: "新建对话框限定焦点，取消后归还入口", path, api, ready, viewports: "both",
    act: async (page) => {
      await create(page).click();
      const dialog = page.getByRole("dialog", { name: "新作品" });
      await expect(dialog).toBeVisible();
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press(i < 6 ? "Tab" : "Shift+Tab");
        await expect(dialog.locator(":focus")).toHaveCount(1);
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(create(page)).toBeFocused();
    },
  },
  {
    name: "首个作品键盘进入创作，可选择已有角色", path, ready, viewports: "both",
    act: async (page) => {
      await page.getByRole("link", { name: /演示项目/ }).press("Enter");
      await expect(page.getByRole("button", { name: "选择已有角色" })).toBeEnabled();
      await expect(page).toHaveTitle(/演示项目 · ShortStudio/);
      await expect(page.getByText(/Powered by/)).toHaveCount(0);
      await page.getByRole("link", { name: "ShortStudio" }).click();
      await expect(page).toHaveTitle(/^ShortStudio · /);
      await page.getByRole("link", { name: /演示项目/ }).press("Enter");
      await expect(page.getByRole("button", { name: "写创作描述" })).toBeVisible();
    },
  },
], { spec: "first-use.spec.ts" });
