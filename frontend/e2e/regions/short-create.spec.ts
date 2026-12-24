import type { Page } from "@playwright/test";
import { recorded } from "../support/recorded.ts";
import { defineRegionScenarios, defineViewportContracts } from "../support/scenarios.ts";
import { expect } from "../support/test.ts";

const path = "/app/shorts/demo";
const spec = "short-create.spec.ts";
const prompt = (page: Page) => page.getByLabel("创作描述", { exact: true });
async function ready(page: Page) {
  await expect(page.getByRole("button", { name: "写创作描述", exact: true })).toBeVisible();
}

async function write(page: Page) {
  await page.getByRole("button", { name: "写创作描述", exact: true }).click();
  await prompt(page).fill("晚霞映照下的海浪".repeat(32));
  await expect(page.getByRole("button", { name: "保存草稿" })).toBeEnabled();
}

defineRegionScenarios("作品创作", [
  {
    name: "拖动调整指令栏，重载后保留宽度且键盘可复位", path, ready,
    act: async (page) => {
      const handle = page.getByRole("slider", { name: "指令面板宽度" });
      const width = () => handle.getAttribute("aria-valuenow");
      const before = Number(await width());
      const box = await handle.boundingBox();
      if (!box) throw new Error("未显示指令面板分隔条");
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - 48, y, { steps: 4 });
      await page.mouse.up();
      await expect(handle).toHaveAttribute("aria-valuenow", String(before + 48));
      await page.reload();
      await ready(page);
      await expect(handle).toHaveAttribute("aria-valuenow", String(before + 48));
      await handle.press("ArrowRight");
      await expect(handle).toHaveAttribute("aria-valuenow", String(before + 40));
      await handle.press("Enter");
      await expect(handle).toHaveAttribute("aria-valuenow", String(before));
    },
  },
  {
    name: "切换 AI 会话后保留未保存的长描述", path, ready, viewports: "both", a11y: true,
    api: {
      "GET /api/v1/shorts/demo/text-chat": {
        status: 200,
        body: { ...recorded<Record<string, unknown>>("short-chat.json"), provider: "" },
      },
    },
    act: async (page) => {
      await write(page);
      await page.getByRole("tab", { name: "AI 会话" }).click();
      await expect(page.getByRole("link", { name: "连接文字助手" })).toBeVisible();
      await page.getByRole("tab", { name: "指令" }).click();
      await expect(prompt(page)).toHaveValue("晚霞映照下的海浪".repeat(32));
    },
  },
  {
    name: "直接打开 AI 会话，不默认授权自动编辑", path: path + "?chat=1", ready,
    viewports: "both", a11y: "all-viewports",
    act: async (page) => {
      await expect(page.getByRole("combobox", { name: "工作模式" })).toHaveValue("text");
      await expect(page.getByRole("button", { name: "发送", exact: true })).toBeDisabled();
    },
  },
  {
    name: "从预览选择角色进入资产库", path, ready,
    act: async (page) => {
      await page.getByRole("button", { name: "选择已有角色" }).click();
      await expect(page.getByText("陈默", { exact: true }).first()).toBeVisible();
    },
  },
], { spec });

defineViewportContracts("创作小屏", [
  ...[{width:390,height:844},{width:768,height:1024},{width:844,height:390}].map(viewport => ({
    name: "预览进入创作描述，可输入并找到保存操作", path, ready, viewport,
    act: write, a11y: "all-viewports" as const,
  })),
], { spec });
