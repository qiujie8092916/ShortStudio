import { framesFor } from "./model";
import { test, expect } from "vitest";
import { scratchpad, validateRequest, contextText } from "./editor";

test("frame grid clamps and rounds up, including non-24-fps adapters", () => {
  const grid = { minimum: 9, maximum: 721, step: 8, fps: 24, references: true };
  expect(framesFor(3, grid)).toBe(73);
  expect(framesFor(500, grid)).toBe(721);
  expect(framesFor(2, { minimum: 30, maximum: 120, step: 15, fps: 30 })).toBe(60);
  const plan = { frames: 73, fps: 24, audio: "none", images: [], size: "736x1280" };
  validateRequest(plan, grid);
  for (const change of [{ frames: 72 }, { fps: 30 }, { audio: "forced" }, { size: "721x1280" }])
    expect(() => validateRequest({ ...plan, ...change }, grid)).toThrow();
  expect(() => validateRequest({ ...plan, images: ["test"] }, { ...grid, references: false })).toThrow();
});

test("scratchpad isolates project, shot, unsaved new shots and user", () => {
  const records = new Map();
  const storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> = {
    getItem: (k) => records.get(k),
    setItem: (k, v) => records.set(k, v),
    removeItem: (k) => records.delete(k),
  };
  const pad = scratchpad(storage, "a");
  pad.open("A", 1, null, {});
  pad.change({ prompt: "new" });
  expect(pad.open("B", 1, null, {})).toBeFalsy();
  expect(pad.open("A", 1, "E1U1", {})).toBeFalsy();
  expect(scratchpad(storage, "b").open("A", 1, null, {})).toBeFalsy();
  expect(pad.open("A", 1, null, {})?.prompt).toBe("new");
  pad.change({});
  expect(pad.read()).toBeFalsy();
  pad.open("A", 1, "E1U1", {}, "old");
  pad.change({ prompt: "pending" });
  const restored = scratchpad(storage, "a");
  expect(restored.open("A", 1, "E1U1", {}, "new")?.prompt).toBe("pending");
  expect(restored.revision).toBe("old");
  restored.clear();
  restored.open("A", 1, "E1U1", {}, "new");
  expect(restored.revision).toBe("new");
});

test("only selected context text enters the preview", () => {
  const input = { shot: "one", actor: false as const, images: ["secret"], intent: "draft" };
  expect(contextText(input)).toBe("draft\none");
});
