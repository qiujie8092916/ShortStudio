import { expect, test } from "@playwright/test";
import { shortWork } from "./short-work.ts";

for (const mode of ["drama", "narration"]) {
  test(`rejects ${mode} storyboard creation and opens a single short instead`, async ({ request, page }) => {
    const name = "reject-" + mode;
    const invalid = await request.post("/api/v1/projects", { data: { name, title: name, content_mode: mode, generation_mode: "storyboard" } });
    expect(invalid.status()).toBe(422);
    expect(await invalid.json()).toMatchObject({ detail: expect.arrayContaining(["content_mode", "generation_mode"].map(field => expect.objectContaining({ loc: ["body", field], type: "literal_error" }))) });
    const work = await shortWork(request, name);
    expect(await work.read()).toMatchObject({ single: true, shots: [] });
    const field = await work.open(page);
    await expect(page.getByRole("button", { name: /生成分镜|确认剧本/ })).toHaveCount(0);
    await field.fill("镜头中的雨夜书店");
    await work.save(page);
    await page.reload();
    await expect(field).toHaveValue("镜头中的雨夜书店");
    expect((await work.read()).shots).toMatchObject([{ text: "镜头中的雨夜书店" }]);
  });
}

test("invalid duration cannot create a unit and a corrected clip can be edited and persisted", async ({ page, request }) => {
  const work = await shortWork(request, "unit-validation");
  const bad = await request.post(work.units, { data: { prompt: "逆光", duration_seconds: 0 } });
  expect(bad.status()).toBe(422);
  expect((await work.read()).shots).toHaveLength(0);
  const clip = await work.add("逆光");
  const field = await work.open(page, clip.unit_id);
  await expect(field).toHaveValue("逆光");
  await field.fill("雨后街道上的逆光");
  const sent = await work.save(page);
  expect(sent).toMatchObject({ revision: clip.revision, plan: { unit: clip.unit_id, prompt: "雨后街道上的逆光" } });
  await page.reload();
  await expect(field).toHaveValue("雨后街道上的逆光");
  expect((await work.read()).shots).toMatchObject([{ unit_id: clip.unit_id, text: "雨后街道上的逆光" }]);
});

test("a stale clip link recovers after another client adds the missing unit", async ({ page, request }) => {
  const work = await shortWork(request, "late-clip");
  const field = await work.open(page, "E1U1");
  await expect(page.getByText(/链接中的片段或版本已不可用/)).toBeVisible();
  const clip = await work.add("迟到的片段");
  await page.goto(work.url + "?clip=" + clip.unit_id);
  await page.reload();
  await expect(field).toHaveValue("迟到的片段");
  await expect(page.getByText(/链接中的片段或版本已不可用/)).toHaveCount(0);
});

test("draft retry after a real validation failure retains the assigned clip without duplicating it", async ({ page, request }) => {
  const work = await shortWork(request, "retry-clip");
  const field = await work.open(page);
  await field.fill("第一次保存");
  await page.route("**" + work.api + "/draft", route => {
    const data = route.request().postDataJSON() as Record<string, unknown>;
    return route.continue({ postData: JSON.stringify({ ...data, revision: "invalid" }) });
  }, { times: 1 });
  await work.save(page, 422);
  const before = await work.read();
  expect(before.shots).toHaveLength(1);
  expect(before.drafts).toEqual({});
  await field.fill("重试保存");
  await work.save(page);
  await page.reload();
  await expect(field).toHaveValue("重试保存");
  const after = await work.read();
  expect(after.shots).toMatchObject([{ unit_id: before.shots[0].unit_id, text: "重试保存" }]);
  expect(after.drafts[before.shots[0].unit_id].plan.prompt).toBe("重试保存");
});

test("switching clips keeps unsaved changes separate and commits only the target clip", async ({ page, request }) => {
  const work = await shortWork(request, "switch-clips");
  const a = await work.add("街景");
  const b = await work.add("夜景");
  const field = await work.open(page, a.unit_id);
  await field.fill("街景修改中");
  await page.locator("button.st-shot").filter({ hasText: "夜景" }).click();
  await expect(field).toHaveValue("夜景");
  await field.fill("月下夜景");
  expect(await work.save(page)).toMatchObject({ plan: { unit: b.unit_id } });
  await page.locator("button.st-shot").filter({ hasText: "街景" }).click();
  await expect(field).toHaveValue("街景修改中");
  expect((await work.read()).shots).toMatchObject([{ unit_id: a.unit_id, text: "街景" }, { unit_id: b.unit_id, text: "月下夜景" }]);
});
