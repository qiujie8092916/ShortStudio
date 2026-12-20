
import { Lock } from "lucide-react";
import { useTranslation } from "react-i18next";





export function RouteLockBadge() {
  const { t } = useTranslation("dashboard");
  return (
    <span className="inline-flex items-center gap-1 rounded-sm border border-warn/30 bg-warn/5 px-1.5 py-0.5 text-xs text-warn">
      <Lock aria-hidden className="size-3" />
      {t("generation_route_locked")}
    </span>
  );
}
