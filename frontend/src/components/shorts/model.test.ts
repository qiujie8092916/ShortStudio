import { expect, it } from "vitest";
import {
  addReference,
  withActor,
  isAdopted,
  type Version,
  initialPlan,
  changeEngine,
  payload,
  unitText,
  pictureMap,
  type Overview,
  type Desk,
} from "./model";
const info: Overview = {
  projects: [],
  draft_scope: "a",
  engines: { one: "One" },
  capabilities: { one: { fps: 24, minimum: 9, maximum: 721, step: 8, references: true, audio: true } },
};
const desk: Desk = {
  shots: [],
  drafts: {},
  actors: { A: { character_sheet: "a.png", derivatives: { B: { character_sheet: "b.png" } } } },
  episodes: [1, 2],
  media: [],
  single: true,
  aspect: "16:9",
};
const shot = { episode: 2, unit_id: "E2U1", duration_seconds: 3, text: "Test" };
const plan = initialPlan(desk, info, 2, shot);

it("uses engine sizes for new shots and preserves an existing high-resolution draft", () => {
  const grid = { ...info.capabilities.one, default_sizes: { "9:16": "768x1344", "16:9": "1344x768" } };
  const h3 = { ...info, capabilities: { one: grid } };
  expect(initialPlan(desk, h3, 2, shot).size).toBe("1344x768");
  const portrait = { ...desk, aspect: "9:16" };
  expect(initialPlan(portrait, h3, 1).size).toBe("768x1344");
  expect(initialPlan(portrait, info, 1).size).toBe("736x1280");
  const saved = { ...plan, size: "1088x1920" };
  const work = { ...portrait, drafts: { E2U1: { text: shot.text, plan: saved } } };
  expect(initialPlan(work, h3, 2, shot).size).toBe("1088x1920");
});

it("does not silently switch a missing preferred engine to the first available model", () => {
  const unavailable = initialPlan(desk, { ...info, preferred_engine: "removed" }, 2, shot);
  expect(unavailable.engine).toBe("removed");
  expect(initialPlan(desk, info, 2, shot).engine).toBe("one");
});

it("keeps the saved plan only while the underlying unit still matches", () => {
  const saved = { ...plan, prompt: "Revised", cfg: 0.5, frames: 33 };
  const work = { ...desk, drafts: { E2U1: { text: "Test", plan: saved } } };
  expect(initialPlan(work, info, 2, shot)).toEqual(saved);
  expect(initialPlan(work, info, 2, { ...shot, text: "Externally changed" }).prompt).toBe(
    "Externally changed",
  );
  expect(initialPlan(work, info, 1).unit).toBeUndefined();
});
it("serializes image slots in the same order as the reference legend", () => {
  const p = payload({ ...plan, slots: { setting: "room.png", face: "a.png", body: "b.png" } });
  expect(p.images).toEqual(["b.png", "a.png", "room.png"]);
  expect(pictureMap(p)).toContain("图 3 · 场景或道具");
  expect(unitText(p, desk)).toBe("@[A/B] 的身形，面部参照 @[A]。Test");
});
it("switches to a silent text-only adapter without retaining references", () => {
  const p = changeEngine({ ...plan, voice: "audio", motion: "clip", scene: "参考跟拍" }, "two", {
    fps: 30,
    minimum: 15,
    maximum: 180,
    step: 15,
    references: false,
    audio: false,
  });
  expect(payload(p)).toMatchObject({
    images: [],
    actor: "",
    voice: "",
    motion: "",
    audio: "none",
    scene: "自由创作",
    fps: 30,
    frames: 105,
  });
});
it("rejects invalid draft parameters before any unit write", () => {
  for (const override of [
    { seed: -1 },
    { frames: 0 },
    { prompt: " " },
    { episode: 0 },
    { steps: 101 },
    { cfg: 31 },
    { size: "720" },
  ])
    expect(() => payload({ ...plan, ...override })).toThrow();
});

it("opens legacy shots with ordered images but no slots, actor or fps", () => {
  const old: Partial<typeof plan> = { ...plan };
  delete old.slots;
  delete old.actor;
  delete old.fps;
  const legacy = { ...old, images: ["b.png", "a.png"] } as typeof plan;
  const work = { ...desk, drafts: { E2U1: { text: shot.text, plan: legacy } } };
  const restored = initialPlan(work, info, 2, shot);
  expect(payload(restored).images).toEqual(legacy.images);
  expect(restored).toMatchObject({ actor: "A", fps: 24, slots: { body: "b.png", face: "a.png" } });
  expect(legacy).not.toHaveProperty("slots");
});

it("keeps historical picture numbers without guessing roles for unrelated files", () => {
  const raw = { ...plan, slots: undefined, actor: undefined, images: ["x.png", "b.png", "a.png"] };
  const loaded = initialPlan(
    { ...desk, drafts: { E2U1: { text: shot.text, plan: JSON.parse(JSON.stringify(raw)) } } },
    info,
    2,
    shot,
  );
  expect(payload(loaded).images).toEqual(raw.images);
  expect(loaded.actor).toBe("");
  expect(loaded.slots).toEqual({});
});
it("preserves additional angles through review and enforces the image budget", () => {
  const extra_views = ["left", "right", "back", "profile"].map((angle) => ({
    kind: "face" as const,
    angle,
    path: angle + ".png",
  }));
  const full = payload({ ...plan, slots: { ...plan.slots, body: "b.png" }, extra_views });
  expect(full.images).toEqual(["b.png", "a.png", "left.png", "right.png", "back.png", "profile.png"]);
  expect(pictureMap(full)).toContain("图 6 · 面部 · profile");
  expect(() => payload({ ...full, slots: { ...full.slots, setting: "s.png" } })).toThrow("6 张");
  expect(() => payload({ ...plan, extra_views: [{ kind: "face", angle: "front", path: "a.png" }] })).toThrow(
    "重复",
  );
  expect(
    payload(changeEngine(full, "silent", { ...info.capabilities.one, references: false })).images,
  ).toEqual([]);
});

it("never treats an arbitrary derivative as a default body", () => {
  expect(plan.slots.body).toBe("");
  const profile = { face: "side.png", body: "b.png", identity: "", style: "", changes: "", personality: "" };
  const work = { ...desk, actors: { A: { ...desk.actors.A, studio_profile: profile } } };
  expect(initialPlan(work, info, 1).slots).toMatchObject({ face: "side.png", body: "b.png" });
  expect(plan.slots.face).toBe("a.png");
});

it("preserves legacy explicit references even when defaults have changed", () => {
  const work = { ...desk, actors: { Other: { character_sheet: "new.png" }, ...desk.actors } };
  const text = "@[A/B] 的身形，面部参照 @[A]。Test";
  const original = initialPlan(work, info, 2, { ...shot, text });
  expect(original.actor).toBe("A");
  expect(payload(original).images).toEqual(["b.png", "a.png"]);
  expect(unitText(original, work)).toBe(text);
  const missing = initialPlan(work, info, 2, { ...shot, text: text.replace("A/B", "A/old") });
  expect(missing.prompt).toContain("@[A/old]");
  expect(payload(missing).images).toEqual([]);
});

it("keeps general references independent of the product and person", () => {
  const first = { ...plan, slots: { outfit: "pack.png" }, ...addReference(plan, "logo.png") };
  const hero = withActor(first, "A", desk.actors.A);
  expect(payload(hero).images).toEqual(["a.png", "pack.png", "logo.png"]);
  expect(payload({ ...hero, ...addReference(hero, "art.png") }).images).toEqual([
    "a.png",
    "pack.png",
    "logo.png",
    "art.png",
  ]);
});
it("does not confuse an export ordinal with an adopted video version", () => {
  const v = {
    selections: [2],
    exports: [
      { version: 1, intent: "export" },
      { version: 3, intent: "both" },
    ],
  } as Version;
  expect(isAdopted(v, 1)).toBe(false);
  expect(isAdopted(v, 2)).toBe(true);
  expect(isAdopted(v, 3)).toBe(true);
});
