import { it, expect, vi } from "vitest";
import { arrange, defaults, readPreferences } from "./layout";

it.each([1024, 1152, 1280, 1366, 1440, 1920])("pins chat alongside instructions at %i", (width) => {
  const layout = arrange(width, 768, { ...defaults, pinned: true }, true, false);
  expect(layout.chat && layout.inspector).toBe(true);
  expect(
    layout.sizes.inspector.value +
      layout.sizes.conversation.value +
      (layout.left ? layout.sizes.library.value : 0) +
      64 +
      290,
  ).toBeLessThanOrEqual(width);
});
it("preserves requested sizes through portrait rotation and tool switches", () => {
  const prefs = { ...defaults, pinned: true, conversation: 392, library: 320, inspector: 380 };
  expect(arrange(768, 1024, prefs, true, false)).toMatchObject({ left: false, chat: true, inspector: false });
  expect(arrange(390, 844, prefs, true, false).bottom).toBe(true);
  expect(arrange(1060, 720, prefs, false, false).right).toBe(true);
  expect(arrange(1600, 960, prefs, true, false).sizes).toMatchObject({
    library: { value: 320 },
    inspector: { value: 380 },
    conversation: { value: 392 },
  });
  expect(arrange(1600, 960, prefs, true, true).chat).toBe(false);
});
it("reserves space at extreme saved widths", () => {
  for (let w = 701; w <= 2000; w += 11) {
    const resulting = arrange(
      w,
      700,
      { ...defaults, pinned: true, library: 9999, conversation: 9999, inspector: 9999 },
      true,
      false,
    );
    const { sizes, left, inspector } = resulting;
    expect(
      sizes.conversation.value + (left ? sizes.library.value : 0) + (inspector ? sizes.inspector.value : 0),
    ).toBeLessThanOrEqual(w - 354);
  }
});

it("loads only valid panel settings from the current user's layout", () => {
  const getItem = vi.fn((key: string) =>
    key === "my-layout"
      ? JSON.stringify({
          left: "assets",
          right: null,
          pinned: true,
          library: 315,
          inspector: -20,
          conversation: "big",
        })
      : null,
  );
  vi.stubGlobal("localStorage", { getItem });
  try {
    expect(readPreferences("my-layout")).toEqual({
      ...defaults,
      left: "shots",
      right: null,
      pinned: true,
      library: 315,
    });
    expect(readPreferences("other-layout")).toEqual(defaults);
    getItem.mockReturnValue("{");
    expect(readPreferences("broken")).toEqual(defaults);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("reserves the left panel for shots and frees the full tool canvas", () => {
  expect(arrange(1280, 800, defaults, true, false).left).toBe(true);
  expect(arrange(1280, 800, defaults, false, false).left).toBe(false);
});
