import { expect, it } from "vitest";
import { usageDestination } from "./usage-navigation";

const source = "panel=stats&u_project=test&u_provider=p&u_model=m&u_media=video&u_range=7d";
it("drills through with dimensions and clears inapplicable row filters", () => {
  const q = usageDestination(source, "generation", { status: "failed" });
  expect(Object.fromEntries(q)).toEqual({
    u_project: "test",
    u_provider: "p",
    u_model: "m",
    u_media: "video",
    u_range: "7d",
    u_status: "failed",
  });
  q.set("record", "3");
  q.set("task", "example");
  expect(Object.fromEntries(usageDestination(q.toString(), "stats"))).toEqual(
    Object.fromEntries(new URLSearchParams(source)),
  );
  expect(Object.fromEntries(usageDestination(source, "agent"))).toEqual({
    u_project: "test",
    u_provider: "p",
    u_model: "m",
    u_range: "7d",
    u_view: "agent",
  });
});

it("does not carry task call or paging IDs into unrelated panels", () => {
  const from = "panel=queue&calls=abcd&queueStatus=failed&queuePage=2&callRecord=4&callStatus=success";
  expect(usageDestination(from, "stats").toString()).toBe("panel=stats");
});
