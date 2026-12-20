import { it, expect } from "vitest";
import { proposedEdit } from "./assistantEdit";
it("accepts only reversible text changes", () => {
  expect(proposedEdit('{"prompt":"rain","markers":"1.2"}')).toEqual({ prompt: "rain", markers: "1.2" });
  for (const input of [
    { prompt: "ok", submit: true },
    { prompt: "", markers: "2" },
    { engine: "remote" },
    { file: "x" },
    { prompt: 3 },
    { prompt: "a".repeat(8001) },
    {},
    [],
  ])
    expect(proposedEdit(JSON.stringify(input))).toBeNull();
});
