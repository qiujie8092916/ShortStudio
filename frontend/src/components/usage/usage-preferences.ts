import { useCallback, useEffect, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";

// The JWT subject namespaces visual preferences only. Never persist the token.
export function preferenceOwner(token: string | null, username: string | null) {
  if (!token) return "local";
  try {
    const data = atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"));
    const { sub } = JSON.parse(new TextDecoder().decode(Uint8Array.from(data, (c) => c.charCodeAt(0)))) as { sub?: unknown };
    if (typeof sub === "string" && sub) return "account:" + sub;
  } catch {
    /* Non-JWT login. */
  }
  return username ? "account:" + username : null;
}

export function useUsagePreference<T>(name: string, initial: T, decode: (value: unknown) => T) {
  const owner = useAuthStore((s) => preferenceOwner(s.token, s.username));
  const key = owner && "studio.usage.v1." + encodeURIComponent(owner) + "." + name;
  const read = useCallback(() => {
    try {
      return key ? decode(JSON.parse(localStorage.getItem(key) ?? "null")) : initial;
    } catch {
      return initial;
    }
  }, [key, decode, initial]);
  const [stored, set] = useState(() => ({ key, value: read() }));
  const value = stored.key === key ? stored.value : read();
  useEffect(() => {
    function update(event: StorageEvent) {
      if (event.key === key) set({ key, value: read() });
    }
    window.addEventListener("storage", update);
    return () => window.removeEventListener("storage", update);
  }, [key, read]);
  return [
    value,
    (next: T) => {
      set({ key, value: next });
      try {
        if (key) localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* Keep the current view in memory. */
      }
    },
  ] as const;
}
