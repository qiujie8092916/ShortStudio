import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Player } from "./Review";
import type { Studio } from "./studio";

vi.mock("./studio", () => ({
  useMedia: (_project: string, path?: string, attempt = 0) => ({ url: path && path + "?v=" + attempt }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function mount() {
  const fail = vi.fn();
  const state = {
    plan: { motion: "reference.mp4" },
    shot: { unit_id: "clip", generated_assets: { video_clip: "output.mp4" } },
    desk: { drafts: {} },
    fail,
  } as unknown as Studio;
  const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  const { container, unmount } = render(<Player s={state} />);
  const [ref, take] = Array.from(container.querySelectorAll("video"));
  const ready = (v: HTMLVideoElement) => {
    Object.defineProperty(v, "duration", { value: 8 });
    fireEvent.loadedMetadata(v);
    fireEvent.loadedData(v);
  };
  return { fail, pause, play, unmount, ref, take, ready, button: screen.getByRole("button", { name: "同步播放" }) };
}

it("pauses both tracks on waiting and resumes only when both can play", async () => {
  const { ref, take, ready, button, pause, play } = mount();
  ready(ref);
  ready(take);
  await act(async () => fireEvent.click(button));
  pause.mockClear();
  Object.defineProperty(take, "paused", { value: false });
  Object.defineProperty(ref, "paused", { value: false });
  fireEvent.waiting(take);
  expect(pause).toHaveBeenCalledTimes(2);
  Object.defineProperty(ref, "readyState", { value: 4 });
  fireEvent.canPlay(ref);
  expect(play).toHaveBeenCalledTimes(2);
  Object.defineProperty(take, "readyState", { value: 4 });
  await act(async () => fireEvent.canPlay(take));
  expect(play).toHaveBeenCalledTimes(4);
  fireEvent.waiting(ref);
  fireEvent.click(button);
  fireEvent.canPlay(ref);
  expect(play).toHaveBeenCalledTimes(4);
});

it("releases the hidden decoder unless its audio is selected", () => {
  const { ref, take, ready } = mount();
  ready(ref);
  ready(take);
  fireEvent.click(screen.getByRole("button", { name: "作品画面" }));
  expect(ref).not.toBeInTheDocument();
  expect(take.muted).toBe(false);
  fireEvent.change(screen.getByLabelText("监听"), { target: { value: "ref" } });
  expect(screen.getByLabelText("动作参考")).toBeInTheDocument();
});

it("waits for both pictures, including the second decoder, before playing", () => {
  const { ref, take, ready, button } = mount();
  ready(ref);
  expect(button).toBeDisabled();
  ready(take);
  expect(button).toBeEnabled();
});

it("keeps a usable picture visible when its partner fails and lets the user retry", () => {
  const { ref, take, ready, button } = mount();
  ready(ref);
  fireEvent.error(take);
  expect(ref).toBeInTheDocument();
  expect(button).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "重试" }));
  expect(screen.getByLabelText("动作参考")).toBe(ref);
  const retried = screen.getByLabelText("作品画面") as HTMLVideoElement;
  expect(retried.src).toContain("v=1");
  ready(retried);
  expect(button).toBeEnabled();
});

it.each(["seek", "unmount"])("ignores an interrupted play after %s", async (action) => {
  const { ref, take, ready, play, button, fail, unmount } = mount();
  ready(ref);
  ready(take);
  let reject!: (e: Error) => void;
  play.mockReturnValueOnce(new Promise<void>((_, no) => { reject = no; }));
  fireEvent.click(button);
  if (action === "seek") fireEvent.click(screen.getByRole("button", { name: "下一帧" }));
  else unmount();
  await act(async () => reject(new DOMException("interrupted", "AbortError")));
  expect(fail).not.toHaveBeenCalled();
});

it("allows retry of a stalled track without restarting its partner", () => {
  vi.useFakeTimers();
  const { ref, ready, button } = mount();
  ready(ref);
  act(() => vi.advanceTimersByTime(15001));
  fireEvent.click(screen.getByRole("button", { name: "重试" }));
  expect(screen.getByLabelText("动作参考")).toBe(ref);
  expect(button).toBeDisabled();
  ready(screen.getByLabelText("作品画面") as HTMLVideoElement);
  expect(button).toBeEnabled();
});

it("distinguishes a real playback failure from cancellation and clears it on replay", async () => {
  const { ref, take, ready, button, play } = mount();
  ready(ref);
  ready(take);
  play.mockRejectedValueOnce(new DOMException("blocked", "NotAllowedError"));
  await act(async () => { fireEvent.click(button); });
  expect(screen.getByRole("alert")).toHaveTextContent("播放未能开始");
  await act(async () => { fireEvent.click(button); });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "暂停" })).toBeEnabled();
});

it("cannot pause a new playback when a previous start rejects late", async () => {
  const { ref, take, ready, button, play, pause } = mount();
  ready(ref);
  ready(take);
  let reject!: (e: Error) => void;
  play.mockReturnValueOnce(new Promise<void>((_, no) => { reject = no; }));
  fireEvent.click(button);
  fireEvent.click(screen.getByRole("button", { name: "暂停" }));
  await act(async () => { fireEvent.click(button); });
  pause.mockClear();
  await act(async () => reject(new DOMException("interrupted", "AbortError")));
  expect(pause).not.toHaveBeenCalled();
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "暂停" })).toBeEnabled();
});
