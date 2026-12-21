import { useEffect, useMemo, useState } from "react";
import { useSearch } from "wouter";
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Brain,
  Cable,
  Film,
  HardDrive,
  Info,
  KeyRound,
  Library,
  Plug,
  ScrollText,
  Server,
  SlidersHorizontal,
  Store,
  Waypoints,
  type LucideIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { SETTINGS_SECTIONS, settingsSectionPath, type SettingsSection } from "@/app-routes";
import { AgentMemorySection } from "@/components/agent-memory/AgentMemorySection";
import { McpServersSection } from "@/components/agent-settings/McpServersSection";
import { SettingsFrame } from "../shorts/SettingsFrame";
import type { ContainerTier } from "@/components/shared/page-shell/PageShell";
import type { PageSidebarGroup } from "@/components/shared/page-shell/PageSidebar";
import { useReturnTo } from "@/components/shared/page-shell/return-to";
import { ONBOARDING_ANCHORS } from "@/onboarding/anchors";
import { useConfigStatusStore, useSectionConfigIssues } from "@/stores/config-status-store";
import { LegacyUsage } from "../shorts/Activity";
import { AgentConfigTab } from "./AgentConfigTab";
import { ProviderSection } from "./ProviderSection";
import { AboutSection } from "./settings/AboutSection";
import { AssetLibrarySection } from "./settings/asset-library/AssetLibrarySection";
import { Services } from "../shorts/Services";
import { MediaStorageSection } from "./settings/media-storage/MediaStorageSection";
import { AccessTokensSection } from "./settings/agent-access/AccessTokensSection";
import { ExternalAgentSection } from "./settings/agent-access/ExternalAgentSection";
import { ConfigIssueNotice } from "./settings/ConfigIssueNotice";
import { EndpointsSection } from "./settings/endpoints/EndpointsSection";
import { Redirect } from "wouter";
import { GeneralSection } from "./settings/GeneralSection";
import { MarketSection } from "./settings/market/MarketSection";
import { MediaModelSection } from "./settings/MediaModelSection";
import { PromptTemplatesSection } from "./settings/PromptTemplatesSection";

interface SectionDef {
  labelKey: string;
  icon: LucideIcon;
  tier: ContainerTier;
}

const SECTIONS: Record<SettingsSection, SectionDef> = {
  capabilities: { labelKey: "dashboard:settings_capabilities", icon: SlidersHorizontal, tier: "constrained" },
  providers: { labelKey: "dashboard:providers", icon: Plug, tier: "bleed" },
  "default-models": { labelKey: "dashboard:settings_default_models", icon: Film, tier: "constrained" },
  endpoints: { labelKey: "dashboard:ce_section_title", icon: Waypoints, tier: "bleed" },
  "media-storage": { labelKey: "dashboard:settings_media_storage", icon: HardDrive, tier: "constrained" },
  "asset-library": { labelKey: "dashboard:settings_asset_library", icon: Library, tier: "constrained" },
  "arcreel-agent": { labelKey: "dashboard:settings_arcreel_agent", icon: Bot, tier: "constrained" },
  "mcp-servers": { labelKey: "dashboard:settings_mcp_servers", icon: Server, tier: "constrained" },
  "agent-memory": { labelKey: "dashboard:settings_agent_memory", icon: Brain, tier: "bleed" },
  "external-agent": { labelKey: "dashboard:settings_external_agent", icon: Cable, tier: "constrained" },
  "access-tokens": { labelKey: "dashboard:settings_access_tokens", icon: KeyRound, tier: "constrained" },
  market: { labelKey: "dashboard:market_section_title", icon: Store, tier: "full" },
  usage: { labelKey: "dashboard:usage", icon: BarChart3, tier: "full" },
  general: { labelKey: "dashboard:settings_general", icon: SlidersHorizontal, tier: "constrained" },
  "prompt-templates": { labelKey: "dashboard:prompt_templates", icon: ScrollText, tier: "constrained" },
  about: { labelKey: "dashboard:about", icon: Info, tier: "constrained" },
};

const ADVANCED_GROUP_ID = "advanced";

const SECTION_GROUPS: { id: string; labelKey?: string; sections: SettingsSection[] }[] = [
  { id: "system", sections: ["general"] },
  {
    id: "generation",
    labelKey: "dashboard:settings_group_generation",
    sections: ["capabilities", "providers", "default-models"],
  },
  {
    id: "agent",
    labelKey: "dashboard:settings_group_agent",
    sections: ["arcreel-agent", "mcp-servers", "prompt-templates", "agent-memory", "external-agent"],
  },
  { id: "standalone", sections: ["market"] },
  { id: "about", sections: ["about"] },
  {
    id: ADVANCED_GROUP_ID,
    labelKey: "dashboard:settings_group_advanced",
    sections: ["endpoints", "media-storage", "asset-library", "access-tokens"],
  },
];

const ADVANCED_SECTIONS: readonly SettingsSection[] =
  SECTION_GROUPS.find((group) => group.id === ADVANCED_GROUP_ID)?.sections ?? [];

const SECTION_ONBOARDING_ANCHORS: Partial<Record<SettingsSection, string>> = {
  providers: ONBOARDING_ANCHORS.settingsProviders,
  "arcreel-agent": ONBOARDING_ANCHORS.settingsAgent,
};

function parseSection(search: string): SettingsSection {
  const value = new URLSearchParams(search).get("section");
  return SETTINGS_SECTIONS.find((section) => section === value) ?? "providers";
}

export function SystemConfigPage({ embeddedProject: studio }: { embeddedProject?: string } = {}) {
  const { t } = useTranslation(["common", "dashboard"]);
  const search = useSearch();
  const activeSection = parseSection(search);
  const previous = new URLSearchParams(search).get("studio");

  const goBack = useReturnTo();
  const advancedActive = ADVANCED_SECTIONS.includes(activeSection);
  const [advancedOpen, setAdvancedOpen] = useState(advancedActive);
  const [openedFor, setOpenedFor] = useState(activeSection);
  if (openedFor !== activeSection) {
    setOpenedFor(activeSection);
    if (advancedActive) setAdvancedOpen(true);
  }

  const configIssues = useSectionConfigIssues();
  const fetchConfigStatus = useConfigStatusStore((s) => s.fetch);

  useEffect(() => {
    void fetchConfigStatus();
  }, [fetchConfigStatus]);

  const issueSections = useMemo(() => new Set(configIssues.map((issue) => issue.section)), [configIssues]);
  const activeIssues = useMemo(
    () => configIssues.filter((issue) => issue.section === activeSection),
    [configIssues, activeSection],
  );
  const groups = useMemo<PageSidebarGroup[]>(() => {
    const issueBadge = (
      <span role="img" aria-label={t("dashboard:config_incomplete")} className="text-warn">
        <AlertTriangle aria-hidden className="size-3.5" />
      </span>
    );
    return SECTION_GROUPS.map((group) => ({
      id: group.id,
      label: group.labelKey ? t(group.labelKey) : undefined,
      items: group.sections.map((id) => ({
        id,
        label: t(SECTIONS[id].labelKey),
        icon: SECTIONS[id].icon,
        href: settingsSectionPath(id),
        onboardingAnchor: SECTION_ONBOARDING_ANCHORS[id],
        badge: issueSections.has(id) ? issueBadge : undefined,
      })),
      collapse:
        group.id === ADVANCED_GROUP_ID
          ? {
              open: advancedOpen,
              onOpenChange: setAdvancedOpen,
              collapsedBadge: group.sections.some((id) => issueSections.has(id)) ? issueBadge : undefined,
            }
          : undefined,
    }));
  }, [t, issueSections, advancedOpen]);

  if (previous && !studio) {
    const params = new URLSearchParams(search);
    params.delete("studio");
    return (
      <Redirect
        replace
        to={"/app/shorts/" + encodeURIComponent(previous) + "/settings?" + params.toString()}
      />
    );
  }
  return (
    <SettingsFrame
      title={t("common:settings")}
      groups={groups}
      activeId={activeSection}
      back={studio ? undefined : goBack}
      tier={SECTIONS[activeSection].tier}
    >
      {SECTIONS[activeSection].tier === "bleed" && activeIssues.length > 0 && (
        <div className="st-issues shrink-0 px-6 pt-4">
          <ConfigIssueNotice issues={activeIssues} compact />
        </div>
      )}
      {activeSection === "general" ? (
        <GeneralSection studio />
      ) : activeSection === "usage" ? (
        <LegacyUsage project={studio} />
      ) : (
        <SectionContent section={activeSection} />
      )}
    </SettingsFrame>
  );
}

function SectionContent({ section }: { section: SettingsSection }) {
  switch (section) {
    case "providers":
      return <><details className="relative mx-5 my-2 max-h-[50vh] shrink-0 overflow-auto rounded-lg border p-3" open>
        <summary className="cursor-pointer text-sm font-medium">本机服务 · Tela / Codex</summary>
        <Services compact />
      </details><ProviderSection /></>;
    case "capabilities":
      return <Services />;
    case "default-models":
      return <MediaModelSection />;
    case "endpoints":
      return <EndpointsSection />;
    case "media-storage":
      return <MediaStorageSection />;
    case "asset-library":
      return <AssetLibrarySection />;
    case "arcreel-agent":
      return <AgentConfigTab />;
    case "mcp-servers":
      return <McpServersSection />;
    case "agent-memory":
      return <AgentMemorySection />;
    case "external-agent":
      return <ExternalAgentSection />;
    case "access-tokens":
      return <AccessTokensSection />;
    case "market":
      return <MarketSection />;
    case "usage":
      return <LegacyUsage />;
    case "general":
      return <GeneralSection />;
    case "prompt-templates":
      return <PromptTemplatesSection />;
    case "about":
      return <AboutSection />;
  }
}
