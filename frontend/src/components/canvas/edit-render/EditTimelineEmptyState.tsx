import { NewStudioTimeline } from "../edit/NewStudioTimeline";
import { tr } from "@/i18n/studioText";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bot, Loader2, Plus, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEpisodeLedger } from "@/hooks/useEpisodeLedger";
import { useAppStore } from "@/stores/app-store";
import { useAssistantStore } from "@/stores/assistant-store";
import { useWorkflowStore, workflowPlanKey } from "@/stores/workflow-store";
import { refusalReason } from "@/components/workflow/step-list";
import type { EditTimelineReadout } from "@/types/edit-timeline";
import { errMsg } from "@/utils/async";
import { episodeAgentRef } from "@/utils/episode-display";
import { createScriptEditTimeline } from "./create-script-timeline";

interface EditTimelineEmptyStateProps {
  projectName: string;
  episode: number;
  onCreated: (created: EditTimelineReadout) => void;
}

export function EditTimelineEmptyState({ projectName, episode, onCreated }: EditTimelineEmptyStateProps) {
  const { t } = useTranslation(["dashboard", "workflow"]);
  const ledger = useEpisodeLedger();
  const [creating, setCreating] = useState(false);
  const operation = useWorkflowStore((s) =>
    s.planKey === workflowPlanKey(projectName, episode)
      ? s.plan?.status.operations.create_edit_timeline
      : undefined,
  );
  const blockedReason = refusalReason(t, operation) ?? undefined;
  const shorts = window.location.pathname.startsWith("/app/shorts/");
  const blocked = blockedReason !== undefined;

  const handleHandToAgent = useCallback(() => {
    const episodeRef = episodeAgentRef(ledger, episode, t);
    useAssistantStore.getState().setInput(t("workflow:agent_prefill_create_edit_timeline", { episodeRef }));
    useAppStore.getState().setAssistantPanelOpen(true);
  }, [episode, ledger, t]);

  const handleCreate = async () => {
    if (creating || blocked) return;
    setCreating(true);
    try {
      onCreated((await createScriptEditTimeline(projectName, episode, t, shorts)).created);
    } catch (err) {
      useAppStore.getState().pushToast(t("edit_timeline_create_failed", { message: errMsg(err) }), "error");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-8">
      <div className="flex max-w-md flex-col items-center gap-4 text-center">
        <span
          aria-hidden="true"
          className="grid size-11 place-items-center rounded-xl border border-primary/25 bg-primary/10 text-primary"
        >
          <Scissors className="size-5" />
        </span>
        <div className="flex flex-col gap-1.5">
          <h2 className="text-base font-semibold text-foreground">
            {shorts ? tr("还没有剪辑时间线") : t("edit_view_empty_title")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {shorts
              ? tr("按作品顺序加入已有视频的片段。跳过的草稿可在有视频后补入。")
              : t("edit_view_empty_description")}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2" title={blockedReason}>
          {!shorts && (
            <Button size="sm" onClick={handleHandToAgent} disabled={blocked}>
              <Bot data-icon="inline-start" aria-hidden />
              {t("workflow:act_agent_edit")}
            </Button>
          )}
          {shorts && !blocked && !creating && (
            <NewStudioTimeline empty projectName={projectName} episode={episode} onCreated={onCreated} />
          )}
          <Button
            variant={shorts ? "default" : "outline"}
            size="sm"
            onClick={() => void handleCreate()}
            disabled={blocked || creating}
          >
            {creating ? (
              <Loader2 data-icon="inline-start" className="animate-spin" aria-hidden />
            ) : (
              <Plus data-icon="inline-start" aria-hidden />
            )}
            {t("workflow:act_create_edit_timeline")}
          </Button>
        </div>
        {blocked && <p className="text-xs text-muted-foreground">{blockedReason}</p>}
      </div>
    </div>
  );
}
