import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useConversation } from "./Chat";
import { useCategories } from "./categories";
import { useListChoice } from "./location";
import type { Studio } from "./studio";
import { requestJson } from "@/api/transport";

vi.mock(import("@/api/transport"), async (original) => ({
  ...await original(),
  requestJson: vi.fn(),
}));
afterEach(() => {
  history.replaceState(null, "", "/");
  sessionStorage.clear();
  vi.resetAllMocks();
});

it("opens a known conversation and switches without writing draft text into links", async () => {
  history.replaceState(null, "", "/app/shorts/demo?clip=E1U5&chat=second");
  vi.mocked(requestJson).mockResolvedValue({
    threads: [{ id: "first", messages: [] }, { id: "second", messages: [] }],
  });
  const s = { project: "demo", info: { draft_scope: "test" } } as unknown as Studio;
  const { result } = renderHook(() => useConversation(s, true));
  await waitFor(() => expect(result.current.current?.id).toBe("second"));
  act(() => result.current.change("private question"));
  act(() => result.current.switchTo("first"));
  expect(location.search).toBe("?clip=E1U5&chat=first");
  expect(result.current.question).toBe("");
  act(() => result.current.switchTo("second"));
  expect(result.current.question).toBe("private question");
  act(() => result.current.switchTo(""));
  expect(location.search).toBe("?clip=E1U5");
});

it("keeps category, shelf and sort independent from dialogs", async () => {
  history.replaceState(null, "", "/app/shorts?shelf=archive&category=cat&sort=name");
  vi.mocked(requestJson).mockResolvedValue({ revision: 1, groups: [{ id: "cat", name: "private", items: ["a"] }] });
  const { result } = renderHook(() => ({
    modal: useCategories("character", []),
    gallery: useCategories("work", ["a"], true),
    shelf: useListChoice("shelf", "all", ["all", "archive"]),
  }));
  await waitFor(() => expect(result.current.gallery.selected).toBe("cat"));
  expect(result.current.modal.selected).toBe("");
  act(() => result.current.shelf[1]("all"));
  expect(location.search).toBe("?category=cat&sort=name");
  act(() => result.current.gallery.filter(""));
  expect(location.search).toBe("?sort=name");
});
