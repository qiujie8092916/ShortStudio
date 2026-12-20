import { expect, test } from "@playwright/test";
import { shortWork } from "./short-work.ts";

for (const initial of ["ready", "missing"] as const) {
  test(`first workspace read with ${initial} clip protects concurrent writes during subscription`, async ({ page, request }) => {
    const work = await shortWork(request, "baseline-" + initial);
    const first = initial === "ready" ? await work.add("初始描述") : null;
    const stream = page.waitForResponse(r => r.url().includes("/events/stream") && r.ok());
    await page.route("**" + work.api, async route => {
      const response = await route.fetch();
      if (first) await expect(await work.update(first.unit_id, first.revision, "其他窗口已保存")).toBeOK();
      else await work.add("其他窗口已保存");
      await route.fulfill({ response });
    }, { times: 1 });
    const field = await work.open(page);
    await stream;
    await field.fill("本窗口的独立修改");
    await work.save(page, first ? 409 : 200);
    const desk = await work.read();
    expect(desk.shots.map(s => s.text)).toEqual(first ? ["其他窗口已保存"] : ["其他窗口已保存", "本窗口的独立修改"]);
    if (first) {
      await expect(page.getByText(/其他窗口已更新此片段/)).toBeVisible();
      await expect(field).toHaveValue("本窗口的独立修改");
      expect(desk.drafts[first.unit_id].plan.prompt).toBe("其他窗口已保存");
    }
    const fresh = await page.context().newPage();
    await expect(await work.open(fresh, desk.shots[0].unit_id)).toHaveValue("其他窗口已保存");
  });
}
