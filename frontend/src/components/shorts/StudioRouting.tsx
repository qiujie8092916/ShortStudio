import { useCallback, type ReactNode } from "react";
import { Router, useRouter, type AroundNavHandler } from "wouter";
import { ROUTE_APP_SETTINGS } from "@/app-routes";

// Shared settings tools use application URLs. Wouter resolves links and navigation
// against the nested base before invoking these two hooks. Scope both paths alike.
export function scopeSettings(base: string, url: string) {
  for (const prefix of [base + ROUTE_APP_SETTINGS, ROUTE_APP_SETTINGS]) {
    if (url === prefix || url.startsWith(prefix + "?") || url.startsWith(prefix + "#")) {
      return base + "/settings" + url.slice(prefix.length);
    }
  }
  return url;
}

export function StudioRouting({ children }: { children: ReactNode }) {
  const parent = useRouter();
  const hrefs = useCallback((url: string) => parent.hrefs(scopeSettings(parent.base, url), parent), [parent]);
  const aroundNav = useCallback<AroundNavHandler>(
    (go, to, options) => {
      parent.aroundNav(go, scopeSettings(parent.base, to), options);
    },
    [parent],
  );
  return (
    <Router hrefs={hrefs} aroundNav={aroundNav}>
      {children}
    </Router>
  );
}
