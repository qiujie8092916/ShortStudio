import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";

import { projectSettingsPath } from "@/app-routes";
import { useSearch } from "wouter";
import { SecondaryPicker, SecondaryRailList } from "@/components/shared/master-detail/SecondaryRail";
import type { AgentMemoryScope } from "@/types/agent/agent-memory";

import { MemorySearchPanel } from "./MemorySearchPanel";
import { MemoryDetail, MemoryLoadState, useMemoryWorkspace } from "./MemoryWorkspace";
import { MEMORY_FILE_PARAM } from "./memory-files";

export function ProjectMemoryFiles({ projectName }: { projectName: string }) {
  const { t } = useTranslation("dashboard");
  const scope = useMemo<AgentMemoryScope>(() => ({ level: "project", projectName }), [projectName]);
  const fromGallery = new URLSearchParams(useSearch()).get("from") === "works";
  const hrefFor = useCallback(
    (file: string) =>
      projectSettingsPath(projectName, "memory", {
        [MEMORY_FILE_PARAM]: file,
        ...(fromGallery ? { from: "works" } : {}),
      }),
    [projectName, fromGallery],
  );
  const workspace = useMemoryWorkspace(scope, hrefFor);
  const loadState = <MemoryLoadState workspace={workspace} />;
  if (workspace.overview === null) return loadState;

  return (
    <div className="st-project-memory flex items-start gap-6">
      <SecondaryPicker
        label={t("agent_memory_files")}
        groups={[workspace.group]}
        activeId={workspace.activeId}
        replace
      />
      <nav aria-label={t("agent_memory_files")} className="w-52 shrink-0">
        <SecondaryRailList group={workspace.group} activeId={workspace.activeId} replace />
      </nav>
      <div className="sticky top-6 flex min-w-0 flex-1 flex-col gap-4">
        {loadState}
        <MemorySearchPanel workspace={workspace} layout="flow" />
        <MemoryDetail workspace={workspace} layout="flow" />
      </div>
    </div>
  );
}
