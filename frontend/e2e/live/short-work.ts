import { expect, type APIRequestContext, type Page } from "@playwright/test";

export async function shortWork(request: APIRequestContext, name: string) {
  await expect(await request.post("/api/v1/onboarding/seen", { data: {} })).toBeOK();
  await expect(await request.post("/api/v1/projects", { data: { name, title: name } })).toBeOK();
  await expect(await request.post("/api/v1/projects/" + name + "/episodes/1/blank-script")).toBeOK();
  const api = "/api/v1/shorts/" + name;
  const url = "/app/shorts/" + name;
  const read = async () => {
    const response = await request.get(api);
    await expect(response).toBeOK();
    return await response.json() as { single: boolean; shots: { unit_id: string; text: string; edit_revision: string }[]; drafts: Record<string, { plan: { prompt: string } }> };
  };
  const units = api + "/episodes/1/units";
  const add = async (prompt: string) => {
    const response = await request.post(units, { data: { prompt, duration_seconds: 5 } });
    expect(response.status(), await response.text()).toBe(201);
    return await response.json() as { unit_id: string; revision: string };
  };
  const update = (unit: string, revision: string, prompt: string) => request.put(api + "/draft", {
    data: {
      plan: { unit, episode: 1, prompt, size: "720x1280", frames: 121, seed: 1, audio: "none" }, revision, update: { prompt }
    }
  });
  const open = async (page: Page, id?: string) => {
    await page.goto(url + (id ? "?clip=" + id : ""));
    const field = page.locator("#studio-prompt");
    await expect(field).toBeVisible({ timeout: 15000 });
    return field;
  };
  const save = async (page: Page, status = 200) => {
    const response = page.waitForResponse(r => new URL(r.url()).pathname === api + "/draft" && r.request().method() === "PUT");
    await page.getByRole("button", { name: "保存草稿" }).click();
    const result = await response;
    expect(result.status(), await result.text()).toBe(status);
    if (status === 200) await expect(page.getByText("草稿已保存")).toBeVisible();
    return result.request().postDataJSON() as unknown;
  };
  return { api, url, read, units, add, update, open, save };
}
