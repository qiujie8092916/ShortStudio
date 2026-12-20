import i18n from "i18next";

// Use complete source strings as natural keys. Unrecognized external messages stay verbatim.
export function tr(source: string): string {
  if (!source || !i18n.isInitialized) return source;
  return i18n.t(source, { ns: "studio", defaultValue: source, keySeparator: false, nsSeparator: false });
}

export function inStudio() {
  return typeof window !== "undefined" && /^\/app\/shorts(?:\/|$)/.test(window.location.pathname);
}

export function clipName(position: number) {
  return tr("片段 ") + String(position).padStart(2, "0");
}
