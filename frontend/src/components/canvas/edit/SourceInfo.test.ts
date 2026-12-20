import { expect, it } from "vitest";
import type { EditClip } from "@/types/edit-timeline";
import type { Version } from "@/components/shorts/model";
import { takeLabel, takePath, sourceFor } from "@/components/shorts/cutModel";

it("区分同一片段的生成序号、选用素材版本和单次导出序号", () => {
  const plan = { unit: "E1U7", episode: 1 };
  const ticket = "a".repeat(32);
  const output = "b".repeat(32);
  const take = ticket + ":" + output;
  const list = [
    { id: "new", plan: { ...plan, unit: "E1U8" } },
    { id: ticket, plan, exports: [{ file: takePath(take), version: 1, intent: "export" }] },
    { id: "old", plan, selections: [1] },
  ] as unknown as Version[];
  const clip = { unit_id: "E1U7", video_version: 1 } as EditClip;
  expect(takeLabel(list, 1, clip)).toBe("V1");
  expect(takeLabel(list, 1, { ...clip, take: ticket })).toBe("V2");
  expect(takeLabel(list, 1, { ...clip, take })).toMatch(/^V2 .*#1$/);
  expect(takePath(take)).toBe("source/shorts/cut-" + output + ".mp4");
  expect(sourceFor(list, 2, { ...clip, take })).toBeUndefined();
  expect(sourceFor(list, 1, { ...clip, take: "missing" })).toBeUndefined();
});
