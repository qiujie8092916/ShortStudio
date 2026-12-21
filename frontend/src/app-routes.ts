
export const ROUTE_APP = "/app";
export const ROUTE_APP_PROJECTS = "/app/projects";
export const ROUTE_APP_SETTINGS = "/app/settings";
export const ROUTE_APP_ASSETS = "/app/assets";

export const SETTINGS_SECTIONS = [
  "capabilities",
  "providers",
  "default-models",
  "endpoints",
  "media-storage",
  "asset-library",
  "arcreel-agent",
  "mcp-servers",
  "agent-memory",
  "external-agent",
  "access-tokens",
  "market",
  "usage",
  "general",
  "prompt-templates",
  "about",
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export function settingsSectionPath(section: SettingsSection, params: Record<string, string> = {}): string {
  return `${ROUTE_APP_SETTINGS}?${new URLSearchParams({ section, ...params }).toString()}`;
}

export type MarketTab = "browse" | "shared" | "settings";

export const MARKET_MEDIA_TYPES = ["image", "video"] as const;
export type MarketMediaType = (typeof MARKET_MEDIA_TYPES)[number];

export function parseMarketMedia(value: string | null | undefined): MarketMediaType | null {
  return MARKET_MEDIA_TYPES.find((media) => media === value) ?? null;
}

export function marketSettingsPath(tab: MarketTab = "browse", options: { media?: string | null } = {}): string {
  const params: Record<string, string> = tab === "browse" ? {} : { tab };
  const media = parseMarketMedia(options.media);
  if (media) params.media = media;
  return settingsSectionPath("market", params);
}

export type ProviderTarget =
  | { preset: string; model?: string }
  | { custom: number; model?: string }
  | { newCustom: { endpoint?: string; baseUrl?: string } };

export function providerSettingsPath(target: ProviderTarget): string {
  if ("preset" in target) {
    const params: Record<string, string> = { provider: target.preset };
    if (target.model) params.model = target.model;
    return settingsSectionPath("providers", params);
  }
  if ("custom" in target) {
    const params: Record<string, string> = { custom: String(target.custom) };
    if (target.model) params.model = target.model;
    return settingsSectionPath("providers", params);
  }
  const params: Record<string, string> = { custom: "new" };
  if (target.newCustom.endpoint) params.endpoint = target.newCustom.endpoint;
  if (target.newCustom.baseUrl) params.base_url = target.newCustom.baseUrl;
  return settingsSectionPath("providers", params);
}

export function endpointSettingsPath(endpointKey?: string, options: { fromCustomProvider?: number } = {}): string {
  const params: Record<string, string> = {};
  if (endpointKey) params.endpoint = endpointKey;
  if (options.fromCustomProvider !== undefined) params.from = String(options.fromCustomProvider);
  return settingsSectionPath("endpoints", params);
}

export const WORKSPACE_ROUTE_SETTINGS = "settings";

export const PROJECT_SETTINGS_TABS = ["basics", "style", "models", "voice", "memory", "mcp", "files"] as const;
export type ProjectSettingsTab = (typeof PROJECT_SETTINGS_TABS)[number];

const PROJECT_SETTINGS_TAB_ALIASES = new Map<string, ProjectSettingsTab>([["agent", "memory"]]);

export function parseProjectSettingsTab(search: string): ProjectSettingsTab {
  const value = new URLSearchParams(search).get("tab") ?? "";
  return PROJECT_SETTINGS_TABS.find((tab) => tab === value) ?? PROJECT_SETTINGS_TAB_ALIASES.get(value) ?? "basics";
}

export function projectSettingsPath(
  projectName: string,
  tab?: ProjectSettingsTab,
  params: Record<string, string> = {},
): string {
  const path = `${ROUTE_APP_PROJECTS}/${encodeURIComponent(projectName)}/${WORKSPACE_ROUTE_SETTINGS}`;
  const query = new URLSearchParams({ ...(tab ? { tab } : {}), ...params }).toString();
  return query ? `${path}?${query}` : path;
}

export function projectWorkspacePath(projectName: string, subpath = ""): string {
  return `${ROUTE_APP_PROJECTS}/${encodeURIComponent(projectName)}${subpath === "/" ? "" : subpath}`;
}

export const WORKSPACE_ROUTE_CHARACTERS = "characters";
export const WORKSPACE_ROUTE_SCENES = "scenes";
export const WORKSPACE_ROUTE_PROPS = "props";
export const WORKSPACE_ROUTE_PRODUCTS = "products";
export const WORKSPACE_ROUTE_EPISODES = "episodes";
export const WORKSPACE_ROUTE_FILES = "files";

export const EPISODE_VIEW_PARAM = "view";
export const EPISODE_VIEW_EDIT = "edit";
export const EPISODE_VIEW_TIMELINE_PARAM = "tl";

export function episodeEditViewPath(episode: number, timelineId?: string): string {
  const query = new URLSearchParams({ [EPISODE_VIEW_PARAM]: EPISODE_VIEW_EDIT });
  if (timelineId) query.set(EPISODE_VIEW_TIMELINE_PARAM, timelineId);
  return `/${WORKSPACE_ROUTE_EPISODES}/${episode}?${query.toString()}`;
}
