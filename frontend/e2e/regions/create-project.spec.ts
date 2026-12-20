import type { Page } from "@playwright/test";
import { defineRegionScenarios } from "../support/scenarios.ts";
import { expect } from "../support/test.ts";

const path = "/app/shorts";
async function ready(page: Page) {
  await page.getByRole("button", { name: "新作品", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "新作品" })).toBeVisible();
}
const submit = (page: Page) => page.getByRole("button", { name: "创建作品", exact: true });
const title = (page: Page) => page.getByRole("textbox", { name: "作品名称" });
const ratio = (page: Page) => page.getByRole("combobox", { name: "画幅" });

defineRegionScenarios("新建作品", [
  {
    name: "必填作品名称，纯空格不能提交，默认竖屏且无短剧选项", path, ready, a11y: true, viewports: "both",
    act: async page => {
      await submit(page).click();
      await expect(title(page)).toBeFocused();
      await expect(ratio(page)).toHaveValue("9:16");
      await expect(page.getByRole("dialog").getByText(/短剧|分镜图生视频|旁白/)).toHaveCount(0);
      await title(page).fill("   ");
      await submit(page).click();
      await expect(page.getByRole("alert")).toHaveText("请填写作品名称");
      await expect(submit(page)).toBeInViewport({ ratio: 1 });
    },
  },
  {
    name: "长名称在切换画幅时保留，键盘关闭后焦点返回新作品", path, ready, viewports: "both",
    act: async page => {
      const name = "海边的一天".repeat(16);
      await title(page).fill(name + "超长");
      await ratio(page).selectOption("16:9");
      await expect(title(page)).toHaveValue(name);
      await expect(ratio(page)).toHaveValue("16:9");
      await expect(submit(page)).toBeInViewport({ ratio: 1 });
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "新作品", exact: true })).toBeFocused();
    },
  },
  {
    name: "创建失败保留已填写的名称和画幅，允许修改重试", path, ready,
    api: { "POST /api/v1/projects": { status: 409, body: { detail: "作品名称已存在" } } },
    act: async page => {
      await title(page).fill("周末海边");
      await ratio(page).selectOption("16:9");
      await submit(page).click();
      await expect(page.getByRole("alert")).toContainText("作品名称已存在");
      await expect(title(page)).toHaveValue("周末海边");
      await expect(ratio(page)).toHaveValue("16:9");
      await title(page).fill("海边第二日");
      await expect(submit(page)).toBeEnabled();
    },
  },
  {
    name: "横屏新作品使用参考视频模式，初始化首个片段组后进入工作台", path, ready,
    api: { "POST /api/v1/projects": { status: 201, body: { name: "demo" } } },
    act: async page => {
      await title(page).fill("  海边  ");
      await ratio(page).selectOption("16:9");
      const create = page.waitForRequest(r => r.method() === "POST" && new URL(r.url()).pathname === "/api/v1/projects");
      const init = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/demo/episodes/1/blank-script"));
      await submit(page).click();
      expect((await create).postDataJSON()).toEqual({ title: "海边", aspect_ratio: "16:9", content_mode: "ad", generation_mode: "reference_video" });
      expect((await init).ok()).toBe(true);
      await expect(page).toHaveURL(/\/app\/shorts\/demo(?:\?|$)/);
      await expect(page.getByLabel("创作描述", { exact: true })).toBeVisible();
    },
  },
], { spec: "create-project.spec.ts" });
