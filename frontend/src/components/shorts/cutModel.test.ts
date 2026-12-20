import { it, expect } from "vitest";
import { matches, editScope, nextName, cutUrl } from "./cutModel";
import type { EditClip, EditTimelineReadout } from "@/types/edit-timeline";

it("only expands the clip list when working with multiple parts", () => {
  const desk = { episodes: [1] };
  expect(editScope(desk, 1, true)).toBe(false);
  expect(editScope(desk, 1, false)).toBe(true);
  expect(editScope(desk, 2, true)).toBe(true);
});
it("resumes an exact source at the right point without changing its name", () => {
  const clip = { unit_id: "E1U2", take: "raw", start: 3.25 } as EditClip;
  const target = { episode: 1, unit: "E1U2", take: "raw", label: "demo" };
  expect(matches(clip, target)).toBe(true);
  expect(matches(clip, { ...target, take: null })).toBe(false);
  expect(matches(clip, { ...target, unit: "E1U1" })).toBe(false);
  expect(cutUrl({ timeline: { episode: 1, id: "demo" } } as EditTimelineReadout, clip)).toBe(
    "/episodes/1?view=edit&tl=demo&t=3.25",
  );
  expect(nextName("demo", ["demo", "demo 2"])).toBe("demo 3");
});
