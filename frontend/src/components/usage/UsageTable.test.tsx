import { formatTableDateTime } from "@/utils/date-format";
import { reportedCost } from "./reporting-currency";
import { moveColumn, orderedColumns } from "./table-layout";
import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { API } from "@/api";
import { decodeLayout } from "./UsageTable";
import { TaskCalls } from "./TaskCalls";
import { preferenceOwner } from "./usage-preferences";
import { makeUsageRecord } from "./usage-fixtures";

afterEach(() => {
  vi.restoreAllMocks();
});

it("discards malformed preferences and bounds saved widths", () => {
  expect(
    decodeLayout({
      widths: { model: 10000, name: -10, task: "200" },
      visible: { model: false, name: "False" },
    }),
  ).toEqual({ order: [], pins: {}, widths: { model: 640, name: 64 }, visible: { model: false } });
  expect(decodeLayout(null)).toEqual({ order: [], pins: {}, widths: {}, visible: {} });
});

it("separates layouts by account, not by login session", () => {
  const token = (sub: string, iat: number) => "token." + btoa(JSON.stringify({ sub, iat })) + ".sig";
  expect(preferenceOwner(token("one", 1), null)).toBe(preferenceOwner(token("one", 2), "one"));
  expect(preferenceOwner(token("one", 1), null)).not.toBe(preferenceOwner(token("two", 1), null));
  expect(preferenceOwner("invalid", null)).toBeNull();
});

it("shows totals for the entire task even when only one row is visible", async () => {
  const spy = vi.spyOn(API, "getUsageRecords").mockResolvedValue({
    items: [makeUsageRecord({ task_id: "one" })],
    next_cursor: "another",
    total: 21,
    task_summary: {
      calls: 20,
      pending: 1,
      success: 17,
      failed: 2,
      cancelled: 1,
      success_rate: 17 / 19,
      unpriced_calls: 1,
      cost: { USD: 0.004, CNY: 3 },
    },
  });
  render(<TaskCalls id="one" title="Example" onBack={() => {}} />);
  const total = await screen.findByText(/0\.004/);
  expect(total).toHaveTextContent("3.00");
  const query = spy.mock.calls[0][0];
  expect(query?.taskId).toBe("one");
  expect(query?.since).toBeUndefined();
  expect(query?.statuses).toBeUndefined();
});

it("orders pinned columns and drops invalid or duplicate keys", () => {
  const cols = ["a", "b", "c", "d"].map((id) => ({ id, width: 100, label: id }));
  const prefs = decodeLayout({
    order: ["a", "a", "b", false, "c"],
    pins: { a: "right", b: "invalid", d: "left" },
  });
  expect(prefs.order).toEqual(["a", "b", "c"]);
  expect(prefs.pins).toEqual({ a: "right", d: "left" });
  expect(orderedColumns(cols, prefs).map((c) => c.id)).toEqual(["d", "b", "c", "a"]);
  const moved = moveColumn(prefs, cols, "b", "a");
  expect(moved.pins.b).toBe("right");
  expect(orderedColumns(cols, moved).map((c) => c.id)).toEqual(["d", "c", "a", "b"]);
});
it("reports mixed amounts in USD without mutating original charges", () => {
  const cost = { USD: 0.004, CNY: 3 };
  expect(reportedCost(cost, 7)).toBe("$0.432571");
  expect(reportedCost(cost, 6)).toBe("$0.504");
  expect(cost).toEqual({ USD: 0.004, CNY: 3 });
});

it("uses the full local year and seconds with stable empty cells", () => {
  expect(formatTableDateTime(new Date(2024, 1, 3, 4, 5, 6))).toBe("2024-02-03 04:05:06");
  expect(formatTableDateTime("invalid")).toBe("—");
  expect(formatTableDateTime(null, "never")).toBe("never");
});
