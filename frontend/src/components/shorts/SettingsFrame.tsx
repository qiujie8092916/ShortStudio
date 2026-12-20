import {SettingsScope} from "@/utils/form-scope";
import { useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, Search, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { tr } from "@/i18n/studioText";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { PageShell, type ContainerTier } from "@/components/shared/page-shell/PageShell";
import { PageSidebar, type PageSidebarGroup } from "@/components/shared/page-shell/PageSidebar";

type Props = {
  title: string;
  subtitle?: string;
  groups: PageSidebarGroup[];
  activeId: string;
  tier: ContainerTier;
  back?: () => void;
  children: ReactNode;
};

export function SettingsFrame({ title, subtitle, groups, activeId, tier, back, children }: Props) {
  const { t } = useTranslation(["common", "studio"]);
  const [, navigate] = useLocation();
  const [query, search] = useState("");
  const q = query.trim().toLocaleLowerCase();
  const visible = q
    ? groups
        .map((group) => ({
          ...group,
          collapse: undefined,
          items: group.items.filter((item) =>
            ((group.label ?? "") + " " + item.label).toLocaleLowerCase().includes(q),
          ),
        }))
        .filter((group) => group.items.length)
    : groups;
  const icon=groups.flatMap(group=>group.items).find(item=>item.id===activeId)?.icon??null;
  return (
   <SettingsScope.Provider value={icon}>
    <PageShell
      className="st-settings"
      sectionKey={activeId}
      tier={tier}
      header={
        <div className="st-settings-heading">
          {back && (
            <Button
              variant="outline"
              size="icon"
              aria-label={t("common:back")}
              title={t("common:back")}
              onClick={back}
            >
              <ArrowLeft />
            </Button>
          )}
          <h1>{title}</h1>
          {subtitle && (
            <span className="min-w-0 truncate text-sm text-muted-foreground" title={subtitle}>
              {subtitle}
            </span>
          )}
          <div className="st-settings-compact">
            <NativeSelect
              className="st-settings-picker"
              aria-label={tr("设置分类")}
              value={activeId}
              onChange={(e) => {
                const item = groups.flatMap((group) => group.items).find((o) => o.id === e.target.value);
                if (item) navigate(item.href, { replace: true });
              }}
            >
              {groups.map((group) => {
                const options = group.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ));
                return group.label ? (
                  <optgroup key={group.id} label={group.label}>
                    {options}
                  </optgroup>
                ) : (
                  options
                );
              })}
            </NativeSelect>
          </div>
        </div>
      }
      sidebar={
        <aside className="st-settings-menu">
          <div className="relative mx-3 mb-3">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-2.5 left-3 size-4 text-muted-foreground"
            />
            <Input
              aria-label={tr("搜索设置分类")}
              placeholder={tr("搜索设置分类")}
              value={query}
              onChange={(e) => search(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") search("");
              }}
              inset="both" className="h-9 bg-background"
            />
            {query && (
              <Button
                size="icon-sm"
                variant="ghost"
                className="absolute top-1 right-1"
                aria-label={tr("清空搜索")}
                onClick={() => search("")}
              >
                <X />
              </Button>
            )}
          </div>
          {visible.length ? (
            <PageSidebar label={title} groups={visible} activeId={activeId} replace />
          ) : (
            <p role="status" className="px-4 py-3 text-sm text-muted-foreground">
              {tr("未找到匹配的设置分类")}
            </p>
          )}
        </aside>
      }
    >
      {children}
    </PageShell></SettingsScope.Provider>
  );
}
