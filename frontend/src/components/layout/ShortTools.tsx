import { tr } from "@/i18n/studioText";
import { UsagePage } from "../shorts/Activity";
import { Workspace } from "../shorts/Workspace";
import { assetTypes, AssetNavigation, ProjectFiles } from "../shorts/Assets";
import { AssetDirectory } from "../shorts/AssetDirectory";
import type { Kind } from "../shorts/catalog";
import { Button } from "../ui/button";
import { lazy, useState } from "react";
import { Redirect, useLocation, useSearch } from "wouter";
import { StudioRouting } from "../shorts/StudioRouting";
import { OutputSettings } from "@/components/canvas/edit-render/OutputSettings";

import { useProjectEventsSSE } from "@/hooks/useProjectEventsSSE";
import { useProjectsStore } from "@/stores/projects-store";
import { StudioCanvasRouter } from "@/components/canvas/StudioCanvasRouter";
import { AgentCopilot } from "@/components/copilot/AgentCopilot";

import { TaskFailureListener } from "./TaskFailureListener";

const SystemConfigPage = lazy(async () => ({
  default: (await import("../pages/SystemConfigPage")).SystemConfigPage,
}));

export function ShortTools({ projectName }: { projectName: string }) {
  const [path] = useLocation();
  const [advanced, show] = useState("");
  const route = JSON.stringify([projectName, path]);
  if (advanced && advanced !== route) show("");
  const search = useSearch();
  const data = useProjectsStore((s) => (s.currentProjectName === projectName ? s.currentProjectData : null));
  // Keep creation and review in place while background updates refresh project data.
  useProjectEventsSSE(projectName, { followChanges: false });
  const timeline = /^\/episodes\/[1-9]\d*$/.test(path);
  const asset = assetTypes.some(([key]) => path === "/" + key);
  if (path === "/app/settings") return <Redirect replace to={"/settings" + (search ? "?" + search : "")} />;
  return (
    <StudioRouting>
      <TaskFailureListener projectName={projectName} />
      <Workspace
        key={projectName}
        project={projectName}
        actions={timeline && data ? <OutputSettings name={projectName} data={data} /> : null}
      >
        {asset && <AssetNavigation path={path} />}
        {path === "/settings" ? (
          <SystemConfigPage embeddedProject={projectName} />
        ) : path === "/assistant" ? (
          <main className="@container-size/agent mx-auto min-h-0 w-full max-w-5xl flex-1">
            {data && <AgentCopilot standalone />}
          </main>
        ) : path === "/tasks" ? (
          <Redirect replace to={"/usage?panel=queue&u_project=" + encodeURIComponent(projectName)} />
        ) : path === "/usage" ? (
          <UsagePage project={projectName} />
        ) : path === "/media" ? (
          <ProjectFiles />
        ) : asset && advanced !== route ? (
          <AssetDirectory
            key={path}
            kind={path.slice(1, -1) as Kind}
            advanced={
              ["/characters", "/products", "/scenes", "/props"].includes(path) ? () => show(route) : undefined
            }
          />
        ) : timeline || asset ? (
          <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {asset && (
              <Button className="mx-4 my-2 self-start" variant="outline" size="sm" onClick={() => show("")}>
                {tr("返回资产库")}
              </Button>
            )}
            <StudioCanvasRouter />
          </main>
        ) : (
          <a className="p-6 text-primary" href={"/app/shorts/" + encodeURIComponent(projectName)}>
            {tr("返回创作")}
          </a>
        )}
      </Workspace>
    </StudioRouting>
  );
}
