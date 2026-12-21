import { render, screen, fireEvent } from "@testing-library/react";
import { vi, it, expect, afterEach } from "vitest";
import { CCImport } from "./CCImport";
import { readDatabase } from "./ccDatabase";
vi.mock("./ccDatabase", () => ({readDatabase:vi.fn()}));
import { post } from "./studio";

vi.mock("./studio", () => ({ post: vi.fn() }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function setup(kind: "mcp" | "prompts", entry: object) {
  vi.mocked(readDatabase).mockResolvedValue([{key:"a",app:"demo",name:"example",...entry}]);
  const refresh = vi.fn();
  render(<CCImport kind={kind} refresh={refresh} existing={["example"]} />);
  fireEvent.click(screen.getByText("从 CC Switch 导入"));
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: {files: [new File([], "example.db")]} });
  return refresh;
}
async function preview() {
  fireEvent.click(await screen.findByRole("checkbox"));
  fireEvent.click(screen.getByText("预览所选"));
  const submit = await screen.findByRole("button", { name: "确认导入" });
  expect(post).not.toHaveBeenCalled();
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
