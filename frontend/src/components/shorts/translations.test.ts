import { expect, it } from "vitest";
import zh from "@/i18n/zh/studio";
import en from "@/i18n/en/studio";
import ru from "@/i18n/ru/studio";
import vi from "@/i18n/vi/studio";
it.each([en, ru, vi])("matches all studio strings and variables", (strings) => {
  expect(Object.keys(strings).sort()).toEqual(Object.keys(zh).sort());
  for (const [key, value] of Object.entries(strings)) {
    expect(value.trim()).not.toBe("");
    expect(value).not.toMatch(/[一-龥]/);
    expect(value.match(/{{[^}]+}}/g)).toEqual(zh[key as keyof typeof zh].match(/{{[^}]+}}/g));
  }
});
