import { useEffect, useState } from "react";

const key = "studio.navigation.expanded";
const categoriesKey = "studio.categories.collapsed";
const resetEvent = "studio:reset-navigation";

function preference() {
  try {
    const value = localStorage.getItem(key);
    return value === "yes" ? true : value === "no" ? false : undefined;
  } catch {
    return undefined;
  }
}
export function resetNavigation() {
  localStorage.removeItem(key);
  localStorage.removeItem(categoriesKey);
  window.dispatchEvent(new Event(resetEvent));
}

export function useRail(width: number, home = false) {
  const [choice, set] = useState(preference);
  useEffect(() => {
    const sync = () => set(preference());
    window.addEventListener(resetEvent, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(resetEvent, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const mobile = width <= 700;
  const expanded = !mobile && (choice ?? (home && width >= 1050));
  return {
    mobile,
    expanded,
    width: mobile ? 0 : expanded ? 188 : 64,
    toggle() {
      set(!expanded);
      try {
        localStorage.setItem(key, expanded ? "no" : "yes");
      } catch {
        /* Session only. */
      }
    },
  };
}

export function useCategoryRail() {
  function read() {
    try {
      return localStorage.getItem(categoriesKey) === "yes";
    } catch {
      return false;
    }
  }
  const [collapsed, set] = useState(read);
  useEffect(() => {
    const sync = () => set(read());
    window.addEventListener(resetEvent, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(resetEvent, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  function collapse(value: boolean) {
    set(value);
    try {
      localStorage.setItem(categoriesKey, value ? "yes" : "no");
    } catch {
      // The current tab still retains its choice.
    }
  }
  return { collapsed, collapse };
}
