import { render, screen, fireEvent } from "@testing-library/react";
import { vi, it, expect, afterEach } from "vitest";
import { CCImport, approvedRows } from "./CCImport";
import { post } from "./studio";

vi.mock("./studio", () => ({ post: vi.fn() }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function setup(kind: "mcp" | "prompts", entry: object) {
  vi.spyOn(document, "URL", "get").mockReturnValue("http://127.0.0.1/");
  vi.mocked(post).mockResolvedValue({ port: 18769, ticket: "test", body: "{}" });
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({ ok: true, json: async () => [{ key: "a", name: "example", ...entry }] }),
  );
  const refresh = vi.fn();
  render(<CCImport kind={kind} refresh={refresh} existing={["example"]} />);
  fireEvent.click(screen.getByText("从 CC Switch 导入"));
  return refresh;
}
async function preview() {
  fireEvent.click(await screen.findByRole("checkbox"));
  fireEvent.click(screen.getByText("预览所选"));
  const submit = await screen.findByRole("button", { name: "确认导入" });
  expect(post).toHaveBeenCalledTimes(2);
  expect(post).toHaveBeenLastCalledWith(
    "/shorts/personal/cc-switch",
    expect.objectContaining({ selected: ["a"] }),
  );
  return submit;
}
it("requires confirmation and permits fixing conflicting service names", async () => {
  const refresh = setup("mcp", {
    transport: "stdio",
    command: "example",
    args: ["--demo"],
    env: { DEMO: "value" },
  });
  const submit = await preview();
  expect(submit).toBeDisabled();
  const field = screen.getByLabelText("服务标识");
  fireEvent.change(field, { target: { value: "bad name" } });
  expect(submit).toBeDisabled();
  fireEvent.change(field, { target: { value: "safe" } });
  fireEvent.click(submit);
  await screen.findByText(/已导入，暂未启用/);
  expect(post).toHaveBeenLastCalledWith("/mcp-servers/cc-switch", {
    name: "safe",
    command: "example",
    transport: "stdio",
    args: ["--demo"],
  });
  expect(refresh).toHaveBeenCalledOnce();
});
it("only saves the reviewed prompt copy", async () => {
  setup("prompts", { app: "demo", content: "first draft" });
  const submit = await preview();
  fireEvent.change(screen.getByLabelText("待导入的提示词"), { target: { value: "edited copy" } });
  fireEvent.click(submit);
  await screen.findByText(/已加入个人提示词/);
  expect(post).toHaveBeenLastCalledWith("/shorts/personal/prompts", {
    name: "example",
    app: "demo",
    content: "edited copy",
  });
});
it("rejects remote readers before requesting a ticket", async () => {
  vi.spyOn(document, "URL", "get").mockReturnValue("http://example.invalid/");
  render(<CCImport kind="mcp" refresh={vi.fn()} />);
  fireEvent.click(screen.getByText("从 CC Switch 导入"));
  expect(await screen.findByRole("alert")).toHaveTextContent("127.0.0.1");
  expect(post).not.toHaveBeenCalled();
});

it("only sends a domain ticket to the paired window and loopback origin", async () => {
  const popup = { location: { replace: vi.fn() }, close: vi.fn(), postMessage: vi.fn() } as unknown as Window;
  const request = { port: 18364, ticket: "demo", body: "{}" };
  const result = approvedRows(popup, request);
  const origin = "http://127.0.0.1:18364";
  function deliver(source: Window, host: string, type: string) {
    const e = new MessageEvent("message", { origin: host, data: { type, rows: [] } });
    Object.defineProperty(e, "source", { value: source });
    window.dispatchEvent(e);
  }
  deliver(window, origin, "studio:ready");
  deliver(popup, "https://example.invalid", "studio:ready");
  expect(popup.postMessage).not.toHaveBeenCalled();
  deliver(popup, origin, "studio:ready");
  deliver(popup, origin, "studio:ready");
  expect(popup.postMessage).toHaveBeenCalledExactlyOnceWith(
    { type: "studio:request", ticket: "demo", body: "{}" },
    origin,
  );
  deliver(popup, origin, "studio:reply");
  await expect(result).resolves.toEqual([]);
});
