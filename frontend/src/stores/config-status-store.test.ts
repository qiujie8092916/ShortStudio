import { beforeEach, describe, expect, it, vi } from "vitest";
import { API } from "@/api";
import type { GetSystemConfigResponse } from "@/types";
import { useConfigStatusStore } from "./config-status-store";

function makeConfigResponse(overrides?: Partial<GetSystemConfigResponse["settings"]>): GetSystemConfigResponse {
  return {
    settings: {
      default_video_backend: "gemini/veo-3",
      default_image_backend: "gemini/imagen-4",
      default_text_backend: "gemini/flash",
      text_backend_simple: "",
      text_backend_complex: "",
      video_generate_audio: true,
      video_poll_timeout_seconds: 3600,
      agent_configured: false,
      agent_session_cleanup_delay_seconds: 300,
      agent_max_concurrent_sessions: 5,
      ...overrides,
    },
    options: {
      video_backends: ["gemini/veo-3"],
      image_backends: ["gemini/imagen-4"],
      text_backends: ["gemini/flash"],
    },
  };
}

describe("config-status-store", () => {
  beforeEach(() => {
    useConfigStatusStore.setState(useConfigStatusStore.getInitialState(), true);
    vi.restoreAllMocks();
    vi.spyOn(API, "getAutoBackends").mockResolvedValue({ text: null, t2i: null, i2i: null, i2v: null, r2v: null });
    vi.spyOn(API, "getSystemConfig").mockResolvedValue(makeConfigResponse());
  });

  it("uses the account model catalog even when the preset has no API key", async () => {
    const config = makeConfigResponse({
      default_text_backend: "codex:7/auto",
      default_image_backend: "codex:7/image_generation",
      default_video_backend: "custom-1/h3",
    });
    config.options = {
      text_backends: ["codex:7/auto"],
      image_backends: ["codex:7/image_generation"],
      video_backends: ["custom-1/h3"],
    };
    vi.spyOn(API, "getSystemConfig").mockResolvedValue(config);
    const { refresh } = useConfigStatusStore.getState();
    await refresh();
    expect(useConfigStatusStore.getState().issues).toEqual([]);
    expect(API.getSystemConfig).toHaveBeenCalledWith({ studio: true });
    config.options.image_backends = [];
    config.options.text_backends = ["codex:7/other"];
    await refresh();
    expect(useConfigStatusStore.getState().issues.map(i => i.key)).toEqual(["no-image-provider", "no-default-text-model"]);
  });

  it("reports only missing providers when there are no enabled models", async () => {
    const config = makeConfigResponse();
    config.options = { image_backends: [], video_backends: [], text_backends: [] };
    vi.mocked(API.getSystemConfig).mockResolvedValue(config);
    await useConfigStatusStore.getState().fetch();
    const state = useConfigStatusStore.getState();
    expect(state.initialized).toBe(true);
    expect(state.isEmbeddedAgentConfigured).toBe(false);
    expect(state.issues.map(i => i.key)).toEqual(["no-video-provider", "no-image-provider", "no-text-provider"]);
  });

  it("accepts enabled presets and exposes agent status independently", async () => {
    vi.mocked(API.getSystemConfig).mockResolvedValue(makeConfigResponse({ agent_configured: true }));
    await useConfigStatusStore.getState().fetch();
    expect(useConfigStatusStore.getState().isEmbeddedAgentConfigured).toBe(true);
    expect(useConfigStatusStore.getState().issues).toEqual([]);
  });

  it("checks auto resolution per bucket and respects explicit overrides", async () => {
    const config = makeConfigResponse({ default_video_backend: "", default_image_backend: "" });
    vi.mocked(API.getSystemConfig).mockResolvedValue(config);
    vi.mocked(API.getAutoBackends).mockResolvedValue({
      text: null, i2v: "custom-1/h3", r2v: "custom-1/h3", t2i: "gemini/imagen-4", i2i: null,
    });
    const { refresh } = useConfigStatusStore.getState();
    await refresh();
    expect(useConfigStatusStore.getState().issues.map(i => i.key)).toEqual(["no-default-image-model"]);
    config.settings.default_image_backend_i2i = "gemini/imagen-4";
    await refresh();
    expect(useConfigStatusStore.getState().issues).toEqual([]);
  });

  it("does not mistake failed auto resolution requests for missing providers", async () => {
    vi.mocked(API.getAutoBackends).mockRejectedValue(new Error("offline"));
    vi.mocked(API.getSystemConfig).mockResolvedValue(makeConfigResponse({ default_text_backend: "" }));
    await useConfigStatusStore.getState().fetch();
    expect(useConfigStatusStore.getState().issues).toEqual([]);
  });

  it("allows fetch to retry after a transient error", async () => {
    vi.mocked(API.getSystemConfig).mockRejectedValueOnce(new Error("temporary failure"));
    const { fetch } = useConfigStatusStore.getState();
    await fetch();
    expect(useConfigStatusStore.getState().initialized).toBe(false);
    await fetch();
    expect(useConfigStatusStore.getState().initialized).toBe(true);
  });

  it.each(["custom-1/voice", "dashscope/voice"])("detects %s and drops stale capabilities on failure", async model => {
    const config = makeConfigResponse({ agent_configured: true });
    config.options.audio_backends = [model];
    vi.mocked(API.getSystemConfig).mockResolvedValueOnce(config).mockRejectedValueOnce(new Error("offline"));
    const { refresh } = useConfigStatusStore.getState();
    await refresh();
    expect(useConfigStatusStore.getState().hasMediaType("audio")).toBe(true);
    await refresh();
    expect(useConfigStatusStore.getState().initialized).toBe(false);
    expect(useConfigStatusStore.getState().availableMediaTypes).toEqual([]);
    expect(useConfigStatusStore.getState().isEmbeddedAgentConfigured).toBe(false);
  });

  it("does not require audio", async () => {
    await useConfigStatusStore.getState().fetch();
    expect(useConfigStatusStore.getState().hasMediaType("audio")).toBe(false);
    expect(useConfigStatusStore.getState().issues).toEqual([]);
  });

  it("coalesces a refresh requested while one is in flight instead of dropping it", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.mocked(API.getSystemConfig).mockImplementationOnce(async () => {
      await gate;
      return makeConfigResponse({ default_text_backend: "" });
    });

    const store = useConfigStatusStore.getState();
    const first = store.refresh();
    const second = store.refresh();
    expect(useConfigStatusStore.getState().pendingRefresh).toBe(true);

    release();
    await first;
    await second;

    expect(API.getSystemConfig).toHaveBeenCalledTimes(2);
    expect(useConfigStatusStore.getState().issues).toHaveLength(0);
    expect(useConfigStatusStore.getState().isComplete).toBe(true);
    expect(useConfigStatusStore.getState().pendingRefresh).toBe(false);
  });
});
