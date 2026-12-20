import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";


import { Bot, Sparkles } from "lucide-react";
import { ApiRequestError } from "@/api";
import { enqueueAdScript, promptAuthoringResourceId } from "@/actions/generation";
import { ScriptOverwriteConfirmDialog } from "@/components/shared/ScriptOverwriteConfirmDialog";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";


import { useEpisodeLedger } from "@/hooks/useEpisodeLedger";
import { useAdScriptStore, type AdScriptOpenRequest } from "@/stores/ad-script-store";
import { useAppStore } from "@/stores/app-store";
import { useAssistantStore } from "@/stores/assistant-store";
import { isResourceBusy } from "@/stores/tasks-store";
import type { ScriptOverwrite } from "@/types";
import { errMsg } from "@/utils/async";
import { episodeAgentRef } from "@/utils/episode-display";


function readScriptOverwrite(err: unknown): ScriptOverwrite | null {
  if (!(err instanceof ApiRequestError) || err.status !== 409) return null;
  const diagnostic = err.diagnostic as { script_overwrite?: ScriptOverwrite } | undefined;
  return diagnostic?.script_overwrite ?? null;
}

export function AdScriptHost({ projectName, episode }: { projectName: string; episode: number }) {
  const request = useAdScriptStore((s) => s.request);
  const close = useAdScriptStore((s) => s.close);
  useEffect(() => close, [close, projectName, episode]);
  if (!request || request.projectName !== projectName || request.episode !== episode) return null;
  return (
    <AdScriptDialog
      key={`${projectName}:${episode}:${request.regenerate}`}
      request={request}
      onClose={close}
    />
  );
}

interface DialogProps {
  request: AdScriptOpenRequest;
  onClose: () => void;
}

export function AdScriptDialog({ request, onClose }: DialogProps) {
  const { t } = useTranslation(["dashboard", "workflow"]);
  const episodeLedger = useEpisodeLedger();
  const fieldId = useId();
  const { projectName, episode, regenerate } = request;
  const [instructions, setInstructions] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [overwrite, setOverwrite] = useState<ScriptOverwrite | null>(null);

  const submit = async (overwriteRevision: string | null) => {
    if (submitting) return;
    if (isResourceBusy("text_episode_script", projectName, promptAuthoringResourceId(episode))) {
      useAppStore.getState().pushToast(t("ad_script_busy"), "error");
      return;
    }
    setSubmitting(true);
    try {
      await enqueueAdScript(projectName, episode, {
        instructions: instructions.trim() || null,
        regenerate,
        overwrite_revision: overwriteRevision,
      });
      setOverwrite(null);
      onClose();
    } catch (err) {
      const loss = readScriptOverwrite(err);
      setOverwrite(loss);
      if (!loss) useAppStore.getState().pushToast(errMsg(err), "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handOff = () => {
    const episodeRef = episodeAgentRef(episodeLedger, episode, t);
    const lines = [
      regenerate
        ? t("ad_script_agent_prefill_regenerate", { episodeRef })
        : t("workflow:agent_prefill_generate_script", { episodeRef }),
    ];
    const extra = instructions.trim();
    if (extra) lines.push(t("workflow:agent_prefill_instructions", { instructions: extra }));
    useAssistantStore.getState().setInput(lines.join("\n"));
    useAppStore.getState().setAssistantPanelOpen(true);
    onClose();
  };

  const actionLabel = regenerate ? t("ad_script_regenerate") : t("ad_script_generate");

  return (
    <>
      <Dialog
        open={overwrite === null}
        onOpenChange={(next) => {
          if (!next && !submitting) onClose();
        }}
      >
        <DialogContent showCloseButton={!submitting}>
          <DialogHeader>
            <DialogTitle>{actionLabel}</DialogTitle>
            <DialogDescription>{regenerate ? t("ad_script_regenerate_desc") : t("ad_script_desc")}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={fieldId}>{t("ad_script_instructions_label")}</Label>
              <Textarea
                id={fieldId}
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
                maxLength={4000}
                placeholder={t("ad_script_instructions_placeholder")}
                disabled={submitting}
              />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => void submit(null)} disabled={submitting}>
              <Sparkles aria-hidden data-icon="inline-start" />
              {actionLabel}
            </Button>
            <Button onClick={handOff} disabled={submitting}>
              <Bot aria-hidden data-icon="inline-start" />
              {t("script_plan_hand_to_agent")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {overwrite && (
        <ScriptOverwriteConfirmDialog
          open
          overwrite={overwrite}
          loading={submitting}
          title={t("ad_script_overwrite_title")}
          confirmLabel={t("ad_script_overwrite_confirm")}
          loadingLabel={t("ad_script_overwrite_confirm")}
          onConfirm={() => void submit(overwrite.revision)}
          onCancel={() => setOverwrite(null)}
        />
      )}
    </>
  );
}
