import { defineRegionScenarios } from "../support/scenarios.ts";
import { expect } from "../support/test.ts";

defineRegionScenarios("浅色主题", [
  {
    name: "最近作品",
    path: "/app/shorts",
    colorScheme: "light",
    viewports: "both",
    a11y: "all-viewports",
    ready: async (page) => {
      await page.getByRole("heading", { name: /最近作品/ }).waitFor();
    },
  },
  {
    name: "创作指令与预览",
    path: "/app/shorts/demo",
    colorScheme: "light",
    viewports: "both",
    a11y: "all-viewports",
    ready: async (page) => {
      await page.getByLabel("创作描述", { exact: true }).waitFor();
    },
  },
  {
    name: "导出范围对话框",
    path: "/app/shorts",
    colorScheme: "light",
    a11y: true,
    ready: async (page) => {
      await page.getByRole("button", { name: "管理作品" }).click();
    },
    act: async (page) => {
      await page.getByRole("menuitem", { name: "导出工程" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "确认" }).click();
      await page.getByRole("dialog", { name: "选择导出范围" }).waitFor();
      // The closing confirmation still occupies the portal during its exit animation.
      await expect(page.locator('[data-slot="dialog-content"]')).toHaveCount(1);
    },
  },
], { spec: "light-theme.spec.ts" });
