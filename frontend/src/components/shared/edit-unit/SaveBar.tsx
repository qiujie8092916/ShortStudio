import { Loader2, Save, Undo2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "cn";

import { Button } from "@/components/ui/button";

import { SaveStatus, type EditUnitControls } from "./SaveStatus";

export function SaveBar({ unit, className }: { unit: EditUnitControls; className?: string }) {
  const { t } = useTranslation("common");
  const saving = unit.status === "saving";

  return (
    <div
      data-dirty={unit.dirty}
      aria-busy={saving}
      className={cn("st-save-bar flex items-center gap-4", className)}
    >
      <div className="min-w-0 flex-1">
        <SaveStatus unit={unit} />
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Button variant="outline" disabled={!unit.dirty || saving} onClick={unit.discard}>
          <Undo2 aria-hidden data-icon="inline-start" />
          {t("discard_changes")}
        </Button>
        <Button disabled={!unit.dirty || saving} onClick={() => void unit.save()}>
          {saving ? (
            <Loader2 aria-hidden data-icon="inline-start" className="animate-spin" />
          ) : (
            <Save aria-hidden data-icon="inline-start" />
          )}
          {t("save")}
        </Button>
      </div>
    </div>
  );
}
