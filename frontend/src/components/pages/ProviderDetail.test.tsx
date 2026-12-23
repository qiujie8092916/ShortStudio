import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "@/i18n";
import { API } from "@/api";
import { ProviderModelList } from "./settings/ProviderModelList";
import type { ProviderConfigDetail } from "@/types";
import { ProviderDetail } from "./ProviderDetail";

function detailFor(language: string, maxWorkers = "2"): ProviderConfigDetail {
  return {
    id: "gemini-aistudio",
    display_name: language === "en" ? "Gemini AI Studio (EN)" : "Gemini AI Studio（中文）",
    description: "",
    status: "ready",
    media_types: ["video"],
    fields: [
      {
        key: "max_workers",
        label: "Max Workers",
        type: "number",
        required: false,
        is_set: true,
        value: maxWorkers,
      },
    ],
    supports_base_url: false,
    secret_fields: [],
    secret_field_groups: [],
  };
}

describe("ProviderDetail", () => {
  beforeEach(async () => {
    await act(async () => i18n.changeLanguage("zh"));
    vi.spyOn(API, "listCredentials").mockResolvedValue({ credentials: [] });
    vi.spyOn(API, "getProviderMultiplier").mockResolvedValue({ multiplier: 1, default: 1 });
    vi.spyOn(API, "listProviderModels").mockResolvedValue({ models: [], discoverable: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("refreshes and disables subscription models without an API key", async () => {
    const model = {model_id:"demo", display_name:"Demo", api_model_name:"demo", media_type:"text", enabled:true, flags:[], min_app_version_satisfied:true, official:true, is_default:false, endpoint:null, min_app_version:null, price:null, lifecycle:{status:"available",shutdown_date:null,successor:null}} satisfies import("@/types").ProviderModelItem;
    const request = vi.spyOn(API, "subscriptionModels").mockResolvedValueOnce({models:[], discoverable:true})
      .mockResolvedValueOnce({models:[model],discoverable:true})
      .mockResolvedValueOnce({models:[{...model, enabled:false}],discoverable:true});
    render(<ProviderModelList providerId="openai" providerName="OpenAI" subscriptionId={7}/>);
    fireEvent.click(await screen.findByRole("button",{name:"获取模型"}));
    expect(await screen.findByText("Demo")).toBeVisible();
    fireEvent.click(screen.getByRole("switch"));
    await waitFor(()=>expect(screen.getByRole("switch")).not.toBeChecked());
    expect(request).toHaveBeenLastCalledWith(7, {model_id:"demo",enabled:false});
    expect(screen.queryByRole("button",{name:"添加模型"})).not.toBeInTheDocument();
  });

  it("requires an active credential for discovery but allows manual model setup", async () => {
    vi.spyOn(API, "getProviderConfig").mockResolvedValue({ ...detailFor("zh"), status: "unconfigured" });
    vi.mocked(API.listProviderModels).mockResolvedValue({ models: [], discoverable: true });
    render(<ProviderDetail providerId="gemini-aistudio" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "获取模型" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "添加模型" })).toBeEnabled();
  });

  it("keeps the saved detail when a slower language refetch lands last", async () => {
    let resolveLanguage: (detail: ProviderConfigDetail) => void = () => {};
    vi.spyOn(API, "getProviderConfig")
      .mockResolvedValueOnce(detailFor("zh"))
      .mockImplementationOnce(() => new Promise((resolve) => (resolveLanguage = resolve)))
      .mockResolvedValueOnce(detailFor("en", "7"));
    vi.spyOn(API, "patchProviderConfig").mockResolvedValue(undefined);

    render(<ProviderDetail providerId="gemini-aistudio" />);
    await screen.findByText("Gemini AI Studio（中文）");
    fireEvent.change(screen.getByRole("spinbutton", { name: "Max Workers" }), {
      target: { value: "7" },
    });

    await act(async () => i18n.changeLanguage("en"));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Gemini AI Studio (EN)");

    await act(async () => resolveLanguage(detailFor("en")));
    expect(screen.getByRole("spinbutton", { name: "Max Workers" })).toHaveValue(7);
  });

  it("patches only the changed fields and clears emptied ones", async () => {
    const detail = detailFor("zh");
    detail.fields.push({ key: "gcs_bucket", label: "GCS Bucket", type: "text", required: false, is_set: true, value: "old" });
    vi.spyOn(API, "getProviderConfig").mockResolvedValue(detail);
    const patch = vi.spyOn(API, "patchProviderConfig").mockResolvedValue(undefined);

    render(<ProviderDetail providerId="gemini-aistudio" />);
    fireEvent.change(await screen.findByRole("textbox", { name: "GCS 存储桶" }), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(patch).toHaveBeenCalledWith("gemini-aistudio", { gcs_bucket: null }));
  });

  it("completes the save bookkeeping when the post-save refetch is superseded", async () => {
    vi.spyOn(API, "patchProviderConfig").mockResolvedValue(undefined);
    vi.spyOn(API, "getProviderConfig")
      .mockResolvedValueOnce(detailFor("zh"))
      .mockImplementationOnce(
        (_id, options) =>
          new Promise((_resolve, reject) => {
            options?.signal?.addEventListener("abort", () =>
              reject(new DOMException("Aborted", "AbortError")),
            );
          }),
      )
      .mockImplementation(() => Promise.resolve(detailFor(i18n.language)));
    const onSaved = vi.fn();

    render(<ProviderDetail providerId="gemini-aistudio" onSaved={onSaved} />);
    await screen.findByText("Gemini AI Studio（中文）");
    fireEvent.change(screen.getByRole("spinbutton", { name: "Max Workers" }), {
      target: { value: "7" },
    });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    await waitFor(() => expect(API.getProviderConfig).toHaveBeenCalledTimes(2));

    await act(async () => i18n.changeLanguage("en"));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save" })).toBeDisabled());
    expect(screen.getByRole("spinbutton", { name: "Max Workers" })).toHaveValue(7);
  });

  it("blocks saving an invalid multiplier", async () => {
    vi.spyOn(API, "getProviderConfig").mockImplementation(() => Promise.resolve(detailFor(i18n.language)));
    const setMultiplier = vi.spyOn(API, "setProviderMultiplier");

    render(<ProviderDetail providerId="gemini-aistudio" />);
    const input = await screen.findByRole("textbox", { name: "倍率" });
    fireEvent.change(input, { target: { value: "-1" } });
    fireEvent.click(screen.getByRole("button", { name: "保存" }));

    await waitFor(() => expect(input).toHaveAttribute("aria-invalid", "true"));
    expect(setMultiplier).not.toHaveBeenCalled();
  });
});
