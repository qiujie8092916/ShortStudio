import type { Plan } from "./model";
export type DraftEdit = Partial<Pick<Plan, "prompt" | "markers">>;
export function proposedEdit(answer: string): DraftEdit | null {
  const clean = answer
    .trim()
    .replace(/^```(?:json)?\s*\n?/i, "")
    .replace(/\s*```$/, "");
  try {
    const data: unknown = JSON.parse(clean);
    if (!data || Array.isArray(data) || typeof data !== "object" || !Object.keys(data).length) return null;
    for (const [k, v] of Object.entries(data)) {
      if (
        (k !== "prompt" && k !== "markers") ||
        typeof v !== "string" ||
        !v.trim() ||
        v.length > (k === "prompt" ? 8000 : 3000)
      )
        return null;
    }
    return data;
  } catch {
    return null;
  }
}
export function editInstruction(question: string) {
  return (
    question +
    "\n\nReturn only one JSON object containing prompt (the revised video description) and optionally markers (time notes in seconds). Both values must be plain strings in the requested language. Do not perform actions or include other keys."
  );
}
