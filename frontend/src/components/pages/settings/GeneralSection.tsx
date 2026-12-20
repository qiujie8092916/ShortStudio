import { FormHeading } from "@/components/shared/page-shell/FormSurface";
import { resetNavigation } from "@/components/shorts/rail";
import { defaults, layoutKey } from "@/components/shorts/layout";
import { requestJson } from "@/api/transport";
import { errMsg } from "@/utils/async";
import { tr } from "@/i18n/studioText";
import { useWorkspace } from "@/components/shorts/StudioContext";
import { useState, useId, type ReactNode } from "react";
import {
  Languages,
  Monitor,
  Moon,
  Sun,
  PanelsTopLeft,
  Palette,
  Play,
  ChevronDown,
  RotateCcw,
} from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LANGUAGE_DISPLAY_LABELS, SUPPORTED_LANGUAGES, type SupportedLanguage } from "@/i18n";
import { useOnboardingStore } from "@/stores/onboarding-store";
import { Segmented } from "@/components/shared/Segmented";
import { setThemePreference, THEME_PREFERENCES, useThemePreference } from "@/theme";

const LANGUAGE_ITEMS = SUPPORTED_LANGUAGES.map((lang) => ({
  value: lang,
  label: LANGUAGE_DISPLAY_LABELS[lang],
}));

function isSupportedLanguage(value: unknown): value is SupportedLanguage {
  return SUPPORTED_LANGUAGES.includes(value as SupportedLanguage);
}

export function GeneralSection({ studio = false }: { studio?: boolean }) {
  const { t, i18n } = useTranslation(["dashboard", "onboarding"]);
  const workspace = useWorkspace();
  const [reset, setReset] = useState(false);
  const [error, setError] = useState("");
  async function restore() {
    setError("");
    setReset(false);
    try {
      if (workspace) workspace.resetLayout();
      else {
        const info = await requestJson<{ draft_scope: string }>("/shorts");
        localStorage.setItem(layoutKey(info.draft_scope), JSON.stringify(defaults));
      }
      resetNavigation();
      setReset(true);
    } catch (e) {
      setError(errMsg(e));
    }
  }
  const startTour = useOnboardingStore((s) => s.start);
  const languageLabelId = useId();

  const currentLanguage = i18n.language.split("-")[0];
  const theme = useThemePreference();
  const themeItems = THEME_PREFERENCES.map((value) => {
    const Icon = { light: Sun, dark: Moon, system: Monitor }[value];
    return [
      value,
      <>
        <Icon aria-hidden size={15} />
        {t(`dashboard:settings_theme_${value}`)}
      </>,
    ] as const;
  });

  return (
    <div className="flex flex-col gap-6">
      <FormHeading className="text-lg font-medium">{t("dashboard:settings_general")}</FormHeading>
      <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
        <SettingRow
          label={
            <span id={languageLabelId} className="flex items-center gap-2 text-sm font-medium">
              <Languages size={17} />
              {t("dashboard:settings_interface_language")}
            </span>
          }
        >
          <Select
            items={LANGUAGE_ITEMS}
            value={isSupportedLanguage(currentLanguage) ? currentLanguage : null}
            onValueChange={(value) => {
              if (isSupportedLanguage(value)) void i18n.changeLanguage(value);
            }}
          >
            <SelectTrigger aria-labelledby={languageLabelId} className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LANGUAGE_ITEMS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingRow>
        <SettingRow
          label={
            <span className="flex items-center gap-2 text-sm font-medium">
              <Palette size={17} />
              {t("dashboard:settings_theme")}
            </span>
          }
        >
          <Segmented
            value={theme}
            label={t("dashboard:settings_theme")}
            items={themeItems}
            onChange={setThemePreference}
          />
        </SettingRow>
        {studio && (
          <SettingRow
            label={
              <span className="flex items-center gap-2 font-medium">
                <PanelsTopLeft size={17} />
                {tr("工作区布局")}
              </span>
            }
            description={
              error ||
              (reset
                ? tr("已恢复默认宽度和面板状态，AI 会话已取消固定。")
                : tr("恢复默认侧栏、宽度和会话布局，仅影响当前浏览器。"))
            }
          >
            <Button variant="outline" onClick={() => void restore()}>
              <RotateCcw />
              {tr("重置工作区布局")}
            </Button>
          </SettingRow>
        )}
        {!studio && (
          <SettingRow
            label={<span className="text-sm font-medium">{t("onboarding:replay_title")}</span>}
            description={t("onboarding:replay_desc")}
          >
            <Button variant="outline" onClick={startTour}>
              <Play aria-hidden data-icon="inline-start" />
              {t("onboarding:replay_action")}
            </Button>
          </SettingRow>
        )}
      </div>
      {studio && (
        <details className="group rounded-xl border bg-card p-5 text-sm leading-6">
          <summary className="flex cursor-pointer items-center justify-between font-medium">
            {tr("短视频创作")}
            <ChevronDown size={16} className="transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-4 grid gap-3 text-muted-foreground">
            <p>{tr("在创作页的「生成引擎」选择服务并检查连接。生成帧率、步长和参考类型取决于引擎配置。")}</p>
            <p>{tr("在剪辑页设置当前作品的导出规格。渲染会按该规格缩放画面和转换帧率。")}</p>
            <p>{tr("AI 会话只发送编辑框文字和最近五轮问答。原工程 Agent 使用独立配置和工具权限。")}</p>
            <p>{tr("未保存的内容暂存在当前标签页。关闭前请先保存到作品。")}</p>
          </div>
        </details>
      )}
    </div>
  );
}

function SettingRow({
  label,
  description,
  children,
}: {
  label: ReactNode;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="st-preference flex flex-wrap items-center justify-between gap-4 px-5 py-5">
      <div className="flex min-w-32 flex-1 flex-col gap-0.5">
        {label}
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="min-w-0 max-w-full">{children}</div>
    </div>
  );
}
