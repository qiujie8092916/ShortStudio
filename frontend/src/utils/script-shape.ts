


export type EditorContentMode = "narration" | "drama" | "ad";

export type CharactersField =
  | "characters_in_segment"
  | "characters_in_scene"
  | "characters_in_shot";

export function charactersFieldFor(mode: EditorContentMode): CharactersField {
  if (mode === "drama") return "characters_in_scene";
  if (mode === "ad") return "characters_in_shot";
  return "characters_in_segment";
}

export function sumItemDuration(
  items: readonly { duration_seconds?: number | null }[],
): number {
  return items.reduce((sum, item) => {
    const d = item.duration_seconds;
    return sum + (typeof d === "number" && Number.isFinite(d) ? d : 0);
  }, 0);
}
