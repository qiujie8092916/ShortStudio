import { expect, it } from "vitest";
import {
  removalPlan,
  assign,
  memberships,
  categoryFilters,
  categoryTree,
  parentOptions,
  reorder,
} from "./categories";
import { searchEntries, type Entry } from "./catalog";

it("preserves mixed membership when adding another category in bulk", () => {
  const groups = [
    { id: "one", items: ["a"], name: "First" },
    { id: "two", items: ["b"], name: "Second" },
  ];
  const updated = assign(groups, ["a", "b"], { two: true });
  expect(updated[0].items).toEqual(["a"]);
  expect(memberships(updated).get("a")).toHaveLength(2);
  expect(memberships(updated).get("b")).toHaveLength(1);
  expect(assign(updated, ["a"], { one: false })[0].items).toEqual([]);
  expect(groups[1].items).toEqual(["b"]);
});

it("searches asset names and descriptions without matching linked work titles", () => {
  const item = {
    kind: "image",
    works: ["Example work"],
    details: { name: "Logo", description: "Purple" },
  } as Entry;
  expect(searchEntries([item], "image", "Example work", "")).toEqual([]);
  expect(searchEntries([item], "audio", "logo", "")).toEqual([]);
  expect(searchEntries([item], "image", "LOGO", "")).toEqual([item]);
  expect(searchEntries([item], "image", "purple", "")).toEqual([item]);
});

const root = { id: "r", name: "Root", items: ["a"] };
const sub = { id: "s", name: "Same", parent: "r", items: ["a", "b"] };
const leaf = { id: "l", name: "Leaf", parent: "s", items: ["b", "c", "hidden"] };
const sibling = { id: "t", name: "Second", parent: "r", items: ["a"] };
const independent = { id: "o", name: "Same", items: [] };
const groups = [leaf, root, independent, sub, sibling];
it("sorts by branch and rules out moving into a descendant", () => {
  const { rows } = categoryTree(groups);
  expect(rows.map((r) => r.path)).toEqual([
    "Root",
    "Root / Same",
    "Root / Same / Leaf",
    "Root / Second",
    "Same",
  ]);
  expect(parentOptions(rows, "r").map((r) => r.group.id)).toEqual(["o"]);
  expect(parentOptions(rows, "s").map((r) => r.group.id)).toEqual(["r", "t", "o"]);
  expect(categoryTree(reorder(groups, sub, 1)).rows.map((r) => r.group.id)).toEqual([
    "r",
    "t",
    "s",
    "l",
    "o",
  ]);
  expect(reorder(groups, sub, -1)).toBe(groups);
});
it("keeps items without a category in All", () => {
  const { filters } = categoryFilters(groups, ["a", "b", "c", "free"]);
  expect(filters.map((f) => f.id)).toEqual(["", "r", "s", "l", "t", "o"]);
  expect(filters[0].count).toBe(4);
  expect(memberships(groups).get("c")).toEqual([leaf]);
});

it("aggregates visible descendants once per parent without changing direct membership", () => {
  const { filters, byGroup } = categoryFilters(groups, ["a", "a", "b", "c", "free"]);
  expect(filters.map((f) => f.count)).toEqual([4, 3, 3, 2, 1, 0]);
  expect([...byGroup.get("r")!]).toEqual(["a", "b", "c"]);
  expect(root.items).toEqual(["a"]);
  expect(categoryFilters(groups, ["c"]).filters.map((f) => f.count)).toEqual([1, 1, 1, 1, 0, 0]);
});
it("promotes only immediate children in place and reports sibling collisions", () => {
  const plan = removalPlan(groups, root);
  expect(plan.conflict?.id).toBe("s");
  const clean = removalPlan(
    groups.filter((g) => g !== independent),
    root,
  );
  expect(clean.conflict).toBeUndefined();
  expect(categoryTree(clean.next).rows.map((row) => row.path)).toEqual(["Same", "Same / Leaf", "Second"]);
  expect(clean.next.find((g) => g.id === "l")).toEqual(leaf);
  const mid = removalPlan(groups, sub);
  expect(categoryTree(mid.next).rows.map((row) => row.path)).toEqual([
    "Root",
    "Root / Leaf",
    "Root / Second",
    "Same",
  ]);
  expect(mid.next.find((g) => g.id === "r")?.items).toEqual(["a"]);
  expect(removalPlan(groups, leaf).count).toBe(0);
});
