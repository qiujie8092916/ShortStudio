import { createReadStream, readFileSync } from "node:fs";
import { expect, test, type APIRequestContext } from "@playwright/test";

const API = "/api/v1";
const PNG = new URL("../../public/android-chrome-192x192.png", import.meta.url);

test.use({ extraHTTPHeaders: { "Accept-Language": "zh" } });

async function post<T>(request: APIRequestContext, path: string, data?: unknown): Promise<T> {
  const response = await request.post(path, { data });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()) as T;
}

test("global asset library CRUD persists across reload, applies to a project, and deletes cleanly", async ({
  page,
  request,
}) => {
  await post(request, `${API}/onboarding/seen`, {});
  const targetProject = "live-asset-lib-target";
  const targetTitle = "全局资产库应用目标";
  await post(request, `${API}/projects`, {
    name: targetProject,
    title: targetTitle,
    generation_mode: "reference_video",
  });

  // 1. Create a global character asset with a real PNG sheet.
  const assetName = "沈砚";
  const createdResp = await request.post(`${API}/assets`, {
    multipart: {
      type: "character",
      name: assetName,
      description: "初始角色设定：旧书店掌柜。",
      voice_style: "低沉温和",
      image: createReadStream(PNG),
    },
  });
  await expect(createdResp).toBeOK();
  const { asset } = (await createdResp.json()) as { asset: { id: string } };

  // Global catalog entries can be linked to works and archived without removing local assets.
  await page.goto("/app/assets");
  const shared = "共享书店掌柜";
  await page.getByRole("button", { name: "添加角色" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("名称").fill(shared);
  await sheet.getByLabel("导入多张图片").setInputFiles({ name: "portrait.png", mimeType: "image/png", buffer: readFileSync(PNG) });
  await expect(sheet.getByLabel("图片 1 部位")).toBeVisible();
  await sheet.getByRole("button", { name: "保存档案" }).click();
  const entry = page.getByRole("button", { name: "查看档案 " + shared });
  await entry.click();
  const updatedDescription = "更新后的角色设定：旧书店掌柜，戴圆框眼镜，随身带着青铜书签。";
  await sheet.getByLabel("描述").fill(updatedDescription);
  await sheet.getByRole("button", { name: "保存档案" }).click();
  await expect(sheet).toBeHidden();
  await page.reload();
  await expect(page.getByText(updatedDescription, { exact: true })).toBeVisible();
  await page.goto(`/app/shorts/${targetProject}/characters`);
  const card = entry.locator("..");
  await card.getByRole("button", { name: /关联并使用|关联到作品/ }).click();
  await expect(card.getByText(targetTitle, { exact: true })).toBeVisible();
  await page.reload();
  await expect(card.getByText(targetTitle, { exact: true })).toBeVisible();
  await page.goto("/app/assets");
  page.once("dialog", d => d.accept());
  await page.getByRole("button", { name: "归档 " + shared }).click();
  await expect(entry).toHaveCount(0);
  await page.reload();
  await page.getByRole("radio", { name: "归档", exact: true }).locator("..").click();
  await expect(entry).toBeVisible();

  // Independent library copies retain their bytes even after the source is deleted.
  await expect(await request.patch(`${API}/assets/${asset.id}`, { data: { description: updatedDescription } })).toBeOK();
  expect(await post(request, `${API}/assets/apply-to-project`, { asset_ids: [asset.id], target_project: targetProject, conflict_policy: "overwrite" })).toMatchObject({ succeeded: [{ id: asset.id, name: assetName }], failed: [] });
  await page.goto(`/app/shorts/${targetProject}/characters`);
  await page.reload();
  await page.getByRole("button", { name: "作品高级工具" }).click();
  for (const name of [shared, assetName]) await expect(page.getByRole("button", { name, exact: true })).toBeVisible();
  const projectResp = await request.get(`${API}/projects/${targetProject}`);
  await expect(projectResp).toBeOK();
  expect(await projectResp.json()).toMatchObject({
    project: {
      characters: {
        [assetName]: {
          description: updatedDescription,
          character_sheet: expect.stringMatching(/^characters\//),
        },
      },
    },
  });

  await expect(await request.delete(`${API}/assets/${asset.id}`)).toBeOK();
  expect((await request.get(`${API}/assets/${asset.id}`)).status()).toBe(404);

  const projectAfterDelete = await request.get(`${API}/projects/${targetProject}`);
  await expect(projectAfterDelete).toBeOK();
  const projectAfterDeleteBody = (await projectAfterDelete.json()) as {
    project: { characters: Record<string, { description: string; character_sheet: string }> };
  };
  expect(projectAfterDeleteBody).toMatchObject({
    project: {
      characters: {
        [assetName]: {
          description: updatedDescription,
          character_sheet: expect.stringMatching(/^characters\//),
        },
      },
    },
  });
  const sheetPath = projectAfterDeleteBody.project.characters[assetName].character_sheet;
  const sheetResp = await request.get(
    `${API}/files/${encodeURIComponent(targetProject)}/${sheetPath.split("/").map(encodeURIComponent).join("/")}`,
  );
  await expect(sheetResp).toBeOK();
  expect(Buffer.from(await sheetResp.body()).equals(readFileSync(PNG))).toBe(true);
});
