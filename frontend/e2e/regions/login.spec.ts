import { expect } from "../support/test.ts";
import { defineRegionScenarios } from "../support/scenarios.ts";

defineRegionScenarios("登录页", [
  {
    name: "登录前可用键盘查看版权并返回，不常驻上游页脚",
    viewports: "both",
    a11y: "all-viewports",
    path: "/login",
    auth: "signed-out",
    ready: async (page) => {
      await expect(page.getByRole("heading", { name: "ShortStudio" })).toBeVisible();
      await expect(page.getByText(/Powered by/)).toHaveCount(0);
    },
    act: async (page) => {
      const trigger = page.getByRole("button", { name: "版权与署名" });
      await trigger.press("Enter");
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("link", { name: /Powered by ArcReel/ })).toHaveAttribute("href", "https://github.com/ArcReel/ArcReel");
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
      await trigger.press("Enter");
      await expect(dialog).toBeVisible();
    },
  },
  {
    name: "未登录打开登录页",
    viewports: "both",
    a11y: true,
    path: "/login",
    auth: "signed-out",
    ready: async (page) => {
      await page.getByRole("button", { name: "登录" }).waitFor();
    },
  },
  {
    name: "登录失败显示错误提示",
    a11y: true,
    path: "/login",
    auth: "signed-out",
    api: { "POST /api/v1/auth/token": { status: 401, body: { detail: "用户名或密码错误" } } },
    ready: async (page) => {
      await page.getByRole("button", { name: "登录" }).waitFor();
    },
    act: async (page) => {
      await page.getByLabel("用户名").fill("demo");
      await page.getByLabel("密码").fill("wrong-password");
      await page.getByRole("button", { name: "登录" }).click();
      await page.getByRole("alert").waitFor();
    },
  },
], { spec: "login.spec.ts" });
