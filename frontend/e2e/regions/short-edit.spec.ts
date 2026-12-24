import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { FIXED_NOW, recorded } from "../support/recorded.ts";
import { defineViewportContracts, type ViewportContractScenario } from "../support/scenarios.ts";
import { expect, type ApiOverrides } from "../support/test.ts";
import { DESKTOP_VIEWPORT, COMPACT_VIEWPORT } from "../support/viewports.ts";

const workspace = "/app/shorts/demo";
const edit = workspace + "/episodes/1?view=edit";
const review = workspace + "?review=beach";
const api = "/api/v1/shorts/demo";
const desk = recorded<{ shots: { unit_id: string; text: string }[] }>("short-desk.json");
const draft = recorded<{ plan: { unit: string }; text: string }>("short-draft-save.json");
const playback = {
  status: 200,
  body: {
    url: "data:video/webm;base64," + readFileSync(new URL("../fixtures/landscape.webm", import.meta.url)).toString("base64"),
  },
};
const video = "source/shorts/beach.webm";
const reference = "source/shorts/reference.webm";
const take = {
  id: "beach", file: video, text: draft.text, plan: { ...draft.plan, frames: 48 },
  created: 1767254200, started: 1767254201, finished: 1767254211,
  status: "succeeded", phase: "已完成", progress: 100, duration: 2, frames: 48,
  measured_size: "32x18", measured_fps: 24,
};
const takes: ApiOverrides = {
  [`GET ${api}/versions`]: { status: 200, body: [take] },
  [`POST ${api}/playback?path=${video}`]: playback,
  [`POST ${api}/playback?path=${video}&quality=poster`]: {
    status: 200,
    body: { url: "/favicon-32x32.png" },
  },
};
const ready = async (page: Page) => {
  await expect(page.getByRole("heading", { name: "还没有剪辑时间线" })).toBeVisible();
};
const decoded = async (page: Page) => {
  await expect(page.getByRole("slider", { name: "同步定位" })).toBeEnabled();
};
const timeline = { id: "tl-00000001", episode: 1, name: "海岸剪辑" };
const timelinePath = "/api/v1/projects/demo/edit-timelines/" + timeline.id;
const cut = {
  timeline, revision: 3, latest_revision: 3, duration: 2, bgm: [], issues: [],
  clips: [{
    id: "c1", unit_id: draft.plan.unit, take: take.id, status: "ready", start: 0, duration: 2,
    source_duration: 2, source_volume: 1, video_version: null, trim: null, hold: 0,
    carries_narration: false, narration: null, transition_to_next: null, reason: null,
  }],
};
const cases: Omit<ViewportContractScenario, "viewport">[] = [
  {
    name: "时间线调整吸附和缩放，按播放位置分割时校验基础修订",
    path: edit + "&tl=" + timeline.id + "&t=1",
    ready: async (page) => {
      await expect(page.getByRole("button", { name: "在播放位置分割" })).toBeEnabled();
    },
    api: {
      ...takes,
      "GET /api/v1/projects/demo/edit-timelines?episode=1": {
        status: 200, body: { timelines: [{
          ...timeline, revision: cut.revision, clip_count: 1, created_at: FIXED_NOW, updated_at: FIXED_NOW,
          updated_by: { kind: "creator", user_id: null }, update_summary: "更新剪点", agent_turn: null,
        }] },
      },
      [`GET ${api}/notes/beach`]: { status: 200, body: [{ seconds: 1, text: "日落处切换" }] },
      [`GET ${timelinePath}`]: { status: 200, body: cut },
      [`GET ${timelinePath}/preview-media`]: {
        status: 200, body: {
          timeline_id: timeline.id, revision: cut.revision, narration: "without_narration", bgm: [],
          units: [{ unit_id: draft.plan.unit, provider_audio: true, narration_audio: null,
            subtitles_follow_narration: false, subtitles: [] }],
        },
      },
      [`POST ${api}/playback?path=source/shorts/beach.mp4`]: playback,
      [`POST ${timelinePath}/operations`]: { status: 409, body: { detail: "剪辑方案已更新" } },
    },
    act: async (page) => {
      const magnet = page.getByRole("button", { name: "吸附" });
      await expect(magnet).toHaveAttribute("aria-pressed", "true");
      await magnet.click();
      await expect(magnet).toHaveAttribute("aria-pressed", "false");
      const out = page.getByRole("button", { name: "缩小时间轴" });
      await expect(out).toBeDisabled();
      await page.getByRole("button", { name: "放大时间轴" }).click();
      await expect(out).toBeEnabled();
      await out.click();
      await expect(page.getByRole("button", { name: "从方案移除" })).toBeDisabled();
      const request = page.waitForRequest((r) =>
        r.method() === "POST" && new URL(r.url()).pathname === timelinePath + "/operations");
      await page.getByRole("button", { name: "在播放位置分割" }).click();
      expect((await request).postDataJSON()).toEqual({
        base_revision: 3, operations: [{ op: "split", clip: "c1", offset: 1 }],
      });
      await expect(page.getByRole("alert").filter({ hasText: "剪辑方案已更新" })).toBeVisible();
      await expect(page.getByRole("button", { name: "撤销", exact: true })).toBeDisabled();
    },
  },
  {
    name: "剪辑按作品顺序选片，跳过未生成草稿，重名时保留所选片段",
    path: edit,
    ready,
    api: {
      [`GET ${api}`]: {
        status: 200,
        body: {
          ...desk,
          shots: ["清晨", "未生成", "日落"].map((text, i) => ({
            ...desk.shots[0], text, unit_id: "E1U" + (i + 1),
            generated_assets: i === 1 ? {} : { video_clip: `videos/shot-${i}.mp4` },
          })),
        },
      },
      "POST /api/v1/projects/demo/episodes/1/edit-timelines": { status: 409, body: { detail: "方案名称已存在" } },
    },
    act: async (page) => {
      await page.getByRole("button", { name: "新建剪辑方案" }).click();
      const dialog = page.getByRole("dialog", { name: "新建剪辑方案" });
      const create = dialog.getByRole("button", { name: "创建方案" });
      await expect(dialog.getByRole("checkbox")).toHaveCount(2);
      await expect(dialog.getByText("未生成")).toHaveCount(0);
      await expect(create).toBeDisabled();
      await dialog.getByRole("textbox", { name: "方案名称" }).fill("  海岸剪辑  ");
      await dialog.getByRole("button", { name: "全选", exact: true }).click();
      await dialog.getByRole("checkbox", { name: /清晨/ }).uncheck();
      const request = page.waitForRequest((r) =>
        r.method() === "POST" && new URL(r.url()).pathname === "/api/v1/projects/demo/episodes/1/edit-timelines");
      await create.click();
      expect((await request).postDataJSON()).toEqual({
        name: "海岸剪辑", from: "script", available_only: true, unit_ids: ["E1U3"],
      });
      await expect(dialog.getByRole("alert")).toContainText("方案名称已存在");
      await expect(dialog.getByRole("checkbox", { name: /日落/ })).toBeChecked();
      await expect(create).toBeEnabled();
      await expect(create).toBeInViewport();
    },
  },
  {
    name: "输出规格仅提交短边和帧率，服务未应用时给出提示且保留修改",
    path: edit,
    ready,
    api: { "PATCH /api/v1/projects/demo": { status: 200, body: { project: { cut_short_edge: 1080, cut_fps: 30 } } } },
    act: async (page) => {
      await page.getByRole("button", { name: /导出规格 · 1080p . 30 fps/ }).click();
      const dialog = page.getByRole("dialog", { name: "作品导出规格" });
      const edge = dialog.getByRole("combobox", { name: "画面短边" });
      const fps = dialog.getByRole("combobox", { name: "输出帧率" });
      await edge.selectOption("720");
      await fps.selectOption("24");
      const request = page.waitForRequest((r) =>
        r.method() === "PATCH" && new URL(r.url()).pathname === "/api/v1/projects/demo");
      await dialog.getByRole("button", { name: "保存并刷新" }).click();
      expect((await request).postDataJSON()).toEqual({ cut_short_edge: 720, cut_fps: 24 });
      await expect(dialog.getByRole("alert")).toContainText("服务未保存规格");
      await expect(edge).toHaveValue("720");
      await expect(fps).toHaveValue("24");
      await expect(dialog.getByRole("button", { name: "取消" })).toBeInViewport();
    },
  },
  {
    name: "并排审片切换监听、半速播放、前后逐帧和放大还原",
    path: review,
    ready: decoded,
    api: {
      ...takes,
      [`GET ${api}/versions`]: { status: 200, body: [{ ...take, plan: { ...take.plan, motion: reference } }] },
      [`POST ${api}/playback?path=${reference}`]: playback,
    },
    act: async (page) => {
      const left = page.locator('video[aria-label="动作参考"]');
      const right = page.locator('video[aria-label="作品画面"]');
      await expect(left).toBeVisible();
      await expect(right).toBeVisible();
      await page.getByRole("combobox", { name: "监听" }).selectOption("take");
      await expect(left).toHaveJSProperty("muted", true);
      await expect(right).toHaveJSProperty("muted", false);
      await page.getByRole("combobox", { name: "速度" }).selectOption(".5");
      for (const video of [left, right]) await expect(video).toHaveJSProperty("playbackRate", 0.5);
      await page.getByRole("button", { name: "下一帧" }).click();
      for (const video of [left, right]) {
        await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(1 / 24, 3);
      }
      await page.getByRole("button", { name: "上一帧" }).click();
      await expect(left).toHaveJSProperty("currentTime", 0);
      await page.getByRole("button", { name: "同步播放" }).click();
      await expect.poll(() => right.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0.1);
      await page.getByRole("button", { name: "暂停", exact: true }).click();
      for (const video of [left, right]) await expect(video).toHaveJSProperty("paused", true);
      await page.getByRole("button", { name: "2×" }).click();
      await expect(right).toHaveAttribute("data-zoom", "true");
      await page.getByRole("button", { name: "还原画面" }).click();
      await expect(right).toHaveAttribute("data-zoom", "false");
    },
  },
  {
    name: "候选裁切更改后重新核对，单独导出不替换当前版本",
    path: review,
    ready: decoded,
    api: {
      ...takes,
      [`POST ${api}/publish/beach?intent=export&crop=true&original=false&trim=false`]: { status: 200, body: {} },
    },
    act: async (page) => {
      await page.getByRole("button", { name: "导出", exact: true }).click();
      const dialog = page.getByRole("dialog", { name: /· 导出/ });
      const submit = dialog.getByRole("button", { name: "导出视频" });
      const approved = dialog.getByRole("checkbox", { name: "已核对画面与声音" });
      await expect(submit).toBeDisabled();
      await approved.check();
      await expect(submit).toBeEnabled();
      await dialog.getByRole("checkbox", { name: /居中裁成/ }).check();
      await expect(approved).not.toBeChecked();
      await expect(submit).toBeDisabled();
      await expect(dialog.getByText(/预计导出 10×18/)).toBeVisible();
      await approved.check();
      await expect(dialog.getByRole("button", { name: "另存并选用处理版" })).toBeEnabled();
      const request = page.waitForRequest((r) =>
        r.method() === "POST" && new URL(r.url()).pathname === api + "/publish/beach");
      await submit.click();
      expect(Object.fromEntries(new URL((await request).url()).searchParams)).toEqual({
        intent: "export", crop: "true", trim: "false", original: "false",
      });
      await expect(dialog.getByRole("status")).toContainText("已导出");
      await expect(submit).toBeInViewport();
    },
  },
  {
    name: "导出历史区分修订与单段成片，播放正确版本并收起",
    path: workspace,
    ready: async (page) => { await expect(page.getByRole("button", { name: "导出记录" })).toBeVisible(); },
    api: {
      [`GET ${api}/deliveries`]: { status: 200, body: [
        { kind: "cut", name: "海边剪辑", version: 3, revision: 4, current: false, file: video,
          bytes: 1048576, at: 1767254400, fps: 24, size: "32x18", seconds: 2, original: true },
        { kind: "clip", unit: "E1U1", number: 2, version: 1, file: "source/shorts/second.mp4",
          bytes: 2097152, at: 1767254000 },
      ] },
      [`POST ${api}/playback?path=${video}`]: playback,
    },
    act: async (page) => {
      await page.getByRole("button", { name: "导出记录" }).click();
      const dialog = page.getByRole("dialog", { name: "导出记录" });
      await expect(dialog.getByText(/成片合计 · 2 · 3.0 MiB/)).toBeVisible();
      await expect(dialog.getByText("片段 01 · V2 · #1")).toBeVisible();
      const cut = dialog.locator("section").filter({ hasText: "海边剪辑 · #3" });
      await expect(cut.getByText("历史成片 #4")).toBeVisible();
      await cut.getByRole("button", { name: "预览" }).click();
      await expect(cut.locator("video")).toHaveJSProperty("duration", 2);
      await cut.getByRole("button", { name: "收起" }).click();
      await expect(dialog.locator("video")).toHaveCount(0);
      await expect(cut.getByRole("button", { name: "下载" })).toBeInViewport();
    },
  },
];

defineViewportContracts("短视频剪辑、审片与导出",
  [DESKTOP_VIEWPORT, COMPACT_VIEWPORT, { width: 390, height: 844 }].flatMap((viewport) =>
    cases.map((scenario) => ({ ...scenario, viewport, a11y: true })),
  ),
  { spec: "short-edit.spec.ts" },
);
