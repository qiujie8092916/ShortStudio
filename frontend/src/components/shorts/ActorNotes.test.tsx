import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ActorNotes } from "./ActorNotes";

it("shows legacy notes but adds only an explicitly approved, editable excerpt", () => {
  const change = vi.fn();
  render(<ActorNotes actor={{ description: "Private note\nNatural lighting" }} name="Actor" prompt="Walk" change={change} />);
  fireEvent.click(screen.getByRole("button", { name: /人物设定/ }));
  fireEvent.click(screen.getAllByRole("button", { name: "选用此段" })[1]);
  const field = screen.getByLabelText("本次补充");
  expect(field).toHaveValue("Natural lighting");
  fireEvent.change(field, { target: { value: "Window light" } });
  expect(change).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "加入创作描述" }));
  expect(change).toHaveBeenCalledWith("Walk\nWindow light");
});

it("keeps profile fields separate and discards the selection on cancel", () => {
  const change = vi.fn();
  const profile = { identity: "", personality: "Quiet", style: "Denim", changes: "", body: "", face: "" };
  render(<ActorNotes actor={{ studio_profile: profile }} name="Actor" prompt="Walk" change={change} />);
  fireEvent.click(screen.getByRole("button", { name: /人物设定/ }));
  expect(screen.getByText("造型偏好")).toBeVisible();
  fireEvent.click(screen.getAllByRole("button", { name: "选用此段" })[0]);
  fireEvent.click(screen.getByRole("button", { name: "取消" }));
  fireEvent.click(screen.getByRole("button", { name: /人物设定/ }));
  expect(screen.getByLabelText("本次补充")).toHaveValue("");
  expect(change).not.toHaveBeenCalled();
});
