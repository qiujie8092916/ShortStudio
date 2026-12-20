export const layoutKey = (scope: string) => "studio.layout." + scope;
export type Preferences = {
  left: "shots" | null;
  right: "prompt" | "chat" | null;
  pinned: boolean;
  library: number;
  inspector: number;
  conversation: number;
  height: number;
};
export type Dimension = "library" | "inspector" | "conversation" | "height";
export type Bounds = { min: number; max: number; value: number };
export const defaults: Preferences = {
  left: "shots",
  right: "prompt",
  pinned: false,
  library: 280,
  inspector: 360,
  conversation: 344,
  height: 320,
};
export function readPreferences(key: string): Preferences {
  const result = { ...defaults };
  try {
    const stored = localStorage.getItem(key);
    if (!stored) return { ...defaults, pinned: localStorage.getItem("studio.split") === "true" };
    const values = JSON.parse(stored) as Partial<Preferences>;
    if (values.left === null || values.left === "shots") result.left = values.left;
    if (values.right === null || values.right === "prompt" || values.right === "chat") result.right = values.right;
    if (typeof values.pinned === "boolean") result.pinned = values.pinned;
    for (const field of ["library", "inspector", "conversation", "height"] as const)
      {
      const value = values[field];
      if (typeof value === "number" && Number.isFinite(value) && value > 0) result[field] = value;
    }
  } catch {
    /* A private window may block storage. */
  }
  return result;
}
function bounds(value: number, min: number, max: number): Bounds {
  return { min, max: Math.max(min, max), value: Math.max(min, Math.min(Math.round(value), max)) };
}

// Keep the preferred widths intact across resizes. Collapse the library first,
// then put instructions in a drawer, keeping the conversation next to the work.
export function arrange(
  width: number,
  height: number,
  prefs: Preferences,
  editor: boolean,
  focus: boolean,
  railWidth = 64,
) {
  const phone = width <= 700;
  const usable = width - (phone ? 0 : railWidth);
  const stage = editor ? 290 : 360;
  const chat = prefs.pinned && !focus;
  const bottom = chat && phone;
  const right = chat && !bottom;
  const showTools = editor && !focus;
  const side = showTools && !!prefs.right && (!chat || prefs.right === "prompt");
  const inlineInspector = !phone && usable >= stage + 300 + (right ? 288 : 0);
  const inspector = side && inlineInspector;
  const inlineLibrary = !phone && usable >= stage + 222 + (right ? 288 : 0) + (inspector ? 300 : 0);
  const left = inlineLibrary && showTools && !!prefs.left;
  const budget = usable - stage;
  const library = bounds(
    prefs.library,
    222,
    Math.min(620, budget - (right ? 288 : 0) - (inspector ? 300 : 0)),
  );
  const rest = budget - (left ? library.value : 0);
  const conversation = bounds(prefs.conversation, 288, Math.min(820, rest - (inspector ? 300 : 0)));
  const panel = bounds(prefs.inspector, 300, Math.min(720, rest - (right ? conversation.value : 0)));
  return {
    phone,
    chat,
    bottom,
    right,
    left,
    inspector,
    inlineLibrary,
    inlineInspector,
    sizes: {
      library,
      conversation,
      inspector: panel,
      height: bounds(prefs.height, 200, Math.min(680, Math.floor(height * 0.58))),
    },
  };
}
