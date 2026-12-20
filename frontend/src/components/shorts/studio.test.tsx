import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useStudio } from "./studio";
import type { Desk, Overview, Version } from "./model";
const info: Overview = { projects: [], draft_scope: "test", engines: {}, capabilities: {} };
vi.mock("@/stores/tasks-store", () => ({ useTasksStore: { getState: () => ({ refreshTasks: vi.fn() }) } }));
const desk: Desk = {
  shots: [],
  drafts: {},
  episodes: [1],
  actors: {},
  media: [],
  single: true,
  aspect: "9:16",
};
const stub = vi.fn<typeof fetch>();
afterEach(() => vi.unstubAllGlobals());
beforeEach(() => {
  stub.mockReset();
  vi.stubGlobal("fetch", stub);
  sessionStorage.clear();
});
it("recovers local drafts after leaving a project without crossing into another project", () => {
  const hook = renderHook(() => useStudio("one", info, desk, []));
  act(() => hook.result.current.patch({ prompt: "first draft" }));
  hook.unmount();
  const other = renderHook(() => useStudio("two", info, desk, []));
  expect(other.result.current.plan.prompt).toBe("");
  other.unmount();
  const restored = renderHook(() => useStudio("one", info, desk, []));
  expect(restored.result.current.plan.prompt).toBe("first draft");
  expect(restored.result.current.dirty).toBe(true);
  expect(stub).not.toHaveBeenCalled();
});
it("retries a failed parameter save against the assigned unit without creating another", async () => {
  const { result } = renderHook(() => useStudio("one", info, desk, []));
  act(() => result.current.patch({ prompt: "example" }));
  stub.mockResolvedValueOnce(Response.json({ unit_id: "E1U1", revision: "base" })).mockRejectedValueOnce(Error("offline"));
  await act(async () => {
    await result.current.save();
  });
  expect(result.current.error).toContain("offline");
  expect(result.current.plan.unit).toBe("E1U1");
  expect(result.current.dirty).toBe(true);
  stub
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json({ ...desk, shots: [{ unit_id: "E1U1", episode: 1, text: "example" }] }));
  await act(async () => {
    await result.current.save();
  });
  expect(stub.mock.calls[2][0]).toMatch(/draft$/);
  expect(stub.mock.calls[2][1]?.method).toBe("PUT");
  expect(JSON.parse(String(stub.mock.calls[2][1]?.body))).toMatchObject({
    revision: "base",
    plan: { unit: "E1U1" },
  });
  expect(result.current.dirty).toBe(false);
});

it("starts with the whole video, then scopes assets to the new clip", () => {
  const saved = { ...desk, shots: [{ episode: 1, unit_id: "E1U1", text: "Intro", duration_seconds: 2 }] };
  const { result } = renderHook(() => useStudio("sample", info, saved, []));
  expect(result.current.multipart).toBe(false);
  expect(result.current.applyLabel).toBe("用于作品");
  act(() => result.current.choose(1));
  expect(result.current.applyLabel).toBe("用于片段 02");
  act(() => result.current.patch({ prompt: "Outro" }));
  act(() => result.current.choose(1, "E1U1"));
  expect(result.current.plan.prompt).toBe("Intro");
  act(() => result.current.choose(1));
  expect(result.current.plan.prompt).toBe("Outro");
});

afterEach(() => { window.history.replaceState(null, "", "/"); });

const linkedDesk = {
  ...desk,
  shots: ["E1U8", "E1U2"].map((unit_id) => ({ episode: 1, unit_id, text: unit_id, duration_seconds: 2 })),
};

it("opens the stable clip ID ahead of the tab cache, then replaces just the location", () => {
  history.replaceState({ saved: true }, "", "/app/shorts/sample?keep=1&clip=E1U2#top");
  sessionStorage.setItem("shorts.unit.sample", "E1U8");
  const length = history.length;
  const { result, unmount } = renderHook(() => useStudio("sample", info, linkedDesk, []));
  expect(result.current.plan.unit).toBe("E1U2");
  act(() => result.current.choose(1, "E1U8"));
  expect(location.search).toBe("?keep=1&clip=E1U8");
  expect(history.state).toMatchObject({ saved: true });
  expect(location.hash).toBe("#top");
  expect(history.length).toBe(length);
  act(() => result.current.choose(1));
  expect(location.search).toBe("?keep=1");
  expect(stub).not.toHaveBeenCalled();
  unmount();
});

it("keeps review links reloadable and removes the review only when returning to preview", () => {
  history.replaceState(null, "", "/app/shorts/sample?review=take1");
  const version = { id: "take1", file: "take.mp4",
    plan: { episode: 1, unit: "E1U2", slots: {}, images: [] } } as unknown as Version;
  const { result } = renderHook(() => useStudio("sample", info, linkedDesk, [version]));
  expect(result.current.selected?.id).toBe("take1");
  expect(location.search).toContain("review=take1");
  expect(location.search).toContain("clip=E1U2");
  act(() => result.current.select(undefined));
  expect(location.search).toBe("?clip=E1U2");
});

it("does not write a selection into other tools and restores the requested clip on back", () => {
  history.replaceState(null, "", "/app/shorts/sample/usage?panel=queue");
  const { result } = renderHook(() => useStudio("sample", info, linkedDesk, []));
  expect(location.search).toBe("?panel=queue");
  act(() => {
    history.replaceState(null, "", "/app/shorts/sample?clip=E1U2");
    window.dispatchEvent(new PopStateEvent("popstate"));
  });
  expect(result.current.plan.unit).toBe("E1U2");
});

it("warns on stale links and removes obsolete IDs without creating a new draft", () => {
  history.replaceState(null, "", "/app/shorts/sample?clip=missing&review=gone");
  const { result } = renderHook(() => useStudio("sample", info, linkedDesk, []));
  expect(result.current.plan.unit).toBe("E1U8");
  expect(result.current.message).toBeTruthy();
  expect(location.search).toBe("?clip=E1U8");
  expect(stub).not.toHaveBeenCalled();
});
