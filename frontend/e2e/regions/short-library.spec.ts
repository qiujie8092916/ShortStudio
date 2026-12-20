import type { Page } from "@playwright/test";
import { recorded } from "../support/recorded.ts";
import { defineViewportContracts, type ViewportContractScenario } from "../support/scenarios.ts";
import { expect } from "../support/test.ts";

const path = "/app/assets";
const indexPath = "/api/v1/shorts/library/index?project=";
const changePath = "/api/v1/shorts/library/change";
const categories = "/api/v1/shorts/personal/categories/character";
const name = "海边旧书店的夜班掌柜与守灯人".repeat(12);
const description = "工作时戴浅色围巾，常在打烊前到海边散步。".repeat(50);
const identity = "左眉有一道浅疤，戴细圆框眼镜。";
const category = "海边旧书店的人物与临时来访者".repeat(2);

interface Entry {
  id: string;
  version: string;
  kind: string;
  details: { name: string; description: string; profile: Record<string, string> };
}
const people = recorded<{ items: Entry[] }>("short-library.json").items.filter(item => item.kind === "character");
const first = people[0];
const saved = {
  ...first, id: "person-on-the-coast", version: "b".repeat(64),
  details: { ...first.details, name, description, profile: { identity } },
};
const ready = async (page: Page) => {
  await expect(page.getByRole("button", { name: "查看档案 " + first.details.name })).toBeVisible();
};
const open = (page: Page) => page.getByRole("button", { name: "查看档案 " + name });
const save = (page: Page) => page.getByRole("button", { name: "保存档案" });

async function createPerson(page: Page) {
  await page.getByRole("button", { name: "添加角色" }).click();
  const dialog = page.getByRole("dialog", { name: /新增资产.*人物/ });
  const input = dialog.getByLabel("名称", { exact: true });
  await expect(save(page)).toBeDisabled();
  await input.fill("   ");
  await expect(save(page)).toBeDisabled();
  await input.fill(name);
  await dialog.getByLabel("描述").fill(description);
  await dialog.getByLabel("稳定特征").fill(identity);
  await expect(save(page)).toBeInViewport({ ratio: 1 });
  await expect(dialog.getByRole("button", { name: "取消" })).toBeInViewport({ ratio: 1 });

  // Use the post-save listing for the directory refresh and the following reload.
  await page.route(url => url.pathname + url.search === indexPath, route => route.fulfill({
    json: { items: [...people, saved], unavailable: [] },
  }));
  const sent = page.waitForRequest(r => r.method() === "POST" && new URL(r.url()).pathname === changePath);
  await save(page).click();
  expect((await sent).postDataJSON()).toMatchObject({
    action: "save", project: "", kind: "character", private: false,
    details: { name, description, profile: { identity } },
  });
  await expect(dialog).toBeHidden();
  await expect(open(page)).toBeVisible();
  await page.reload();
  await page.getByLabel("搜索资产名称或描述").fill("夜班掌柜");
  await expect(page.locator("article.st-record")).toHaveCount(1);
  await open(page).click();
  const edit = page.getByRole("dialog", { name: /编辑档案/ });
  await expect(edit.getByLabel("名称", { exact: true })).toHaveValue(name);
  await expect(edit.getByLabel("描述")).toHaveValue(description);
  await expect(edit.getByLabel("稳定特征")).toHaveValue(identity);
}

async function editConflict(page: Page) {
  await open(page).click();
  const edit = page.getByRole("dialog", { name: /编辑档案/ });
  const notes = edit.getByLabel("描述");
  const changed = description + "今天提前打烊。";
  await notes.fill(changed);
  const sent = page.waitForRequest(r => r.method() === "POST" && new URL(r.url()).pathname === changePath);
  await save(page).click();
  expect((await sent).postDataJSON()).toMatchObject({
    action: "save", id: saved.id, version: saved.version, details: { name, description: changed },
  });
  await expect(edit.getByRole("alert")).toContainText("档案已被其他窗口修改");
  await expect(notes).toHaveValue(changed);
  const cancel = edit.getByRole("button", { name: "取消" });
  await expect(cancel).toBeInViewport({ ratio: 1 });
  page.once("dialog", d => d.dismiss());
  await cancel.click();
  await expect(notes).toHaveValue(changed);
  page.once("dialog", d => d.accept());
  await cancel.click();
  await expect(edit).toBeHidden();
  await open(page).click();
  await expect(notes).toHaveValue(description);
}

async function organize(page: Page) {
  const group = { id: "a".repeat(32), name: category, items: [first.id] };
  const assign = page.getByRole("button", { name: "调整分类 · " + first.details.name });
  await assign.click();
  const dialog = page.getByRole("dialog", { name: /调整分类/ });
  await dialog.getByLabel("分类名称").fill(category);
  await dialog.getByRole("button", { name: "新建分类" }).click();
  await expect(dialog.getByRole("checkbox", { name: category })).toBeChecked();
  const sent = page.waitForRequest(r => r.method() === "PUT" && new URL(r.url()).pathname === categories);
  await dialog.getByRole("button", { name: "保存分类" }).click();
  const payload = (await sent).postDataJSON() as { revision: number; groups: typeof group[] };
  expect(payload).toEqual({ revision: 0, groups: [{ ...group, id: expect.stringMatching(/^[a-f0-9]{32}$/) }] });
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "全部", exact: true }).click();
  await page.getByRole("button", { name: category + " · 1" }).click();
  await expect(page.locator("article.st-record")).toHaveCount(1);
  await expect(assign).toBeVisible();
  await page.getByRole("button", { name: "新建分类", exact: true }).click();
  const create = page.getByRole("dialog", { name: "新建分类" });
  await create.getByLabel("分类名称").fill(" " + category + " ");
  await expect(create.getByRole("alert")).toContainText("分类名称已存在");
  await expect(create.getByRole("button", { name: "保存分类" })).toBeDisabled();
  await create.getByRole("button", { name: "取消" }).click();
  await expect(assign).toBeVisible();
}

const scenarios: ViewportContractScenario[] = [];
for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }]) {
  scenarios.push(
    {
      viewport, path, ready, name: "新增人物、保存长名称与特征后重新检索档案", act: createPerson,
      api: { ["POST " + changePath]: { status: 200, body: saved } }, a11y: true,
    },
    {
      viewport, path, ready, name: "编辑冲突保留未提交内容，取消需二次确认", act: editConflict,
      api: {
        ["GET " + indexPath]: { status: 200, body: { items: [...people, saved], unavailable: [] } },
        ["POST " + changePath]: { status: 409, body: { detail: "档案已被其他窗口修改" } },
      },
    },
    {
      viewport, path, ready, name: "从人物卡新建并分配分类，筛选与重名保护", act: organize,
      api: { ["PUT " + categories]: { status: 200, body: { revision: 1, groups: [
        { id: "a".repeat(32), name: category, items: [first.id] },
      ] } } },
    },
  );
}

defineViewportContracts("人物资产库", scenarios, { spec: "short-library.spec.ts" });
