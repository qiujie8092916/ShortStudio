import { fireEvent, render, screen } from "@testing-library/react";
import { it, vi, expect } from "vitest";
import type { Studio } from "./studio";
import { StudioContext } from "./StudioContext";
import { UseAsset } from "./UseAsset";
vi.mock("./Preview", () => ({ Preview: () => null }));

it("keeps shot order and voice when applying the same character from the gallery", () => {
  const side = { path: "side", kind: "face", angle: "侧面" };
  const back = { path: "back", kind: "body", angle: "背面" };
  const plan = {
    actor: "hero",
    slots: { body: "body", face: "face", outfit: "outfit" },
    voice: "clip",
    extra_views: [back, side],
  };
  const studio = {
    plan,
    applyLabel: "用于作品",
    grid: { references: true },
    desk: {
      actors: {
        hero: {
          character_sheet: "face",
          derivatives: { full: { character_sheet: "body" } },
          studio_views: [side, back],
        },
      },
      media: ["face", "body", "side", "back"],
    },
  } as unknown as Studio;
  const useAsset = vi.fn();
  render(
    <StudioContext.Provider
      value={{ studio, useAsset, back: vi.fn(), resetLayout: vi.fn(), backLabel: "返回" }}
    >
      <UseAsset
        asset={{
          name: "hero",
          description: "",
          type: "character",
          sheetPath: "face",
          aliasCount: 0,
          derivativeCount: 1,
          referenceCount: 0,
        }}
      />
    </StudioContext.Provider>,
  );
  fireEvent.click(screen.getByText("用于作品"));
  expect(useAsset).toHaveBeenCalledWith(plan);
});
