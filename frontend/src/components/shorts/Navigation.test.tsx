import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { resetNavigation, useRail } from "./rail";
import { Segmented } from "@/components/shared/Segmented";
import { arrange, defaults } from "./layout";

it("remembers an explicit rail choice on navigation, without changing mobile navigation", () => {
  resetNavigation();
  const home = renderHook(() => useRail(1380, true));
  expect(home.result.current.expanded).toBe(true);
  act(() => home.result.current.toggle());
  const other = renderHook(({ width }) => useRail(width, true), { initialProps: { width: 1300 } });
  expect(other.result.current.width).toBe(64);
  act(() => other.result.current.toggle());
  other.rerender({ width: 390 });
  expect(other.result.current.width).toBe(0);
  other.rerender({ width: 900 });
  expect(other.result.current.width).toBe(188);
  act(() => resetNavigation());
  expect(other.result.current.width).toBe(64);
});
it("keeps a usable player with a pinned chat and expanded navigation", () => {
  for (const width of [820, 1024, 1200, 1366, 1600]) {
    const { left, inspector, sizes, chat } = arrange(
      width,
      840,
      { ...defaults, pinned: true },
      true,
      false,
      188,
    );
    expect(chat).toBe(true);
    expect(
      width -
        188 -
        sizes.conversation.value -
        (left ? sizes.library.value : 0) -
        (inspector ? sizes.inspector.value : 0),
    ).toBeGreaterThanOrEqual(290);
  }
});
it("separates independent radio groups and updates the selected label", () => {
  const change = vi.fn();
  const items = [
    ["all", "All"],
    ["archive", "Archive"],
  ] as const;
  const controls = (value: string) => (
    <>
      <Segmented label="Works" value={value} items={items} onChange={change} />
      <Segmented label="Assets" value="all" items={items} onChange={change} />
    </>
  );
  const view = render(controls("all"));
  const choices = screen.getAllByRole("radio", { name: "Archive" });
  fireEvent.click(choices[0]);
  expect(change).toHaveBeenCalledWith("archive");
  view.rerender(controls("archive"));
  expect(choices[0]).toBeChecked();
  expect(choices[1]).not.toBeChecked();
});
