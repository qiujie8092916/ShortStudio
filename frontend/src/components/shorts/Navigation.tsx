import type { ReactNode, CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "wouter";
import {
  PanelLeftClose,
  PanelLeftOpen,
  type LucideIcon,
  Clapperboard,
  FolderOpen,
  LayoutGrid,
  ChartNoAxesColumn,
  Settings2,
} from "lucide-react";
import { tr } from "@/i18n/studioText";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useViewport } from "./Resize";
import { useRail } from "./rail";
import { Activity } from "./Activity";

type Area = "works" | "assets" | "usage" | "settings";
type RailEntry = { label: string; icon: LucideIcon; active: boolean } & (
  { href: string } | { action: () => void }
);
export function StudioRail({
  items,
  settings,
  active,
  rail,
}: {
  items: RailEntry[];
  settings: string;
  active: boolean;
  rail: ReturnType<typeof useRail>;
}) {
  const label = tr(rail.expanded ? "收起主导航" : "展开主导航");
  const Toggle = rail.expanded ? PanelLeftClose : PanelLeftOpen;
  const links: RailEntry[] = [...items, { label: tr("设置"), icon: Settings2, href: settings, active }];
  return (
    <nav
      className="st-rail"
      aria-label={tr("创作导航")}
      data-expanded={rail.expanded}
      style={{ "--rail-size": rail.width + "px" } as CSSProperties}
    >
      {!rail.mobile && (
        <button
          type="button"
          aria-expanded={rail.expanded}
          aria-label={label}
          title={label}
          onClick={() => rail.toggle()}
          className="st-rail-toggle"
        >
          <Toggle aria-hidden />
          {rail.expanded && <span>{label}</span>}
        </button>
      )}
      {links.map((item, i) => {
        const Icon = item.icon;
        const content = (
          <>
            <Icon aria-hidden />
            {(rail.expanded || rail.mobile) && <span>{item.label}</span>}
          </>
        );
        const props = { "aria-label": item.label, className: i === links.length - 1 ? "mt-auto" : undefined };
        const element =
          "href" in item ? (
            <Link {...props} href={item.href} aria-current={item.active ? "page" : undefined}>
              {content}
            </Link>
          ) : (
            <button {...props} type="button" aria-pressed={item.active} onClick={item.action}>
              {content}
            </button>
          );
        return (
          <Tooltip key={i} disabled={rail.mobile || rail.expanded}>
            <TooltipTrigger render={element} />
            <TooltipContent side="right">{item.label}</TooltipContent>
          </Tooltip>
        );
      })}
    </nav>
  );
}
export function StudioBrand() {
  return (
    <span className="flex min-w-0 items-center gap-2 font-semibold">
      <span className="rounded-lg bg-primary p-1.5 text-primary-foreground">
        <Clapperboard size={20} />
      </span>
      <span className="truncate">{tr("短视频工作台")}</span>
    </span>
  );
}
export function StudioFooter({ children }: { children?: ReactNode }) {
  return (
    <footer className="flex shrink-0 items-center justify-between gap-2 border-t bg-card px-3 py-1 text-xs text-muted-foreground">
      <span className="truncate" role="status">
        {children}
      </span>
      <a className="shrink-0 hover:underline" href="https://github.com/ArcReel/ArcReel" rel="noreferrer">
        Powered by ArcReel<span className="hidden @2xl/studio:inline"> — https://github.com/ArcReel/ArcReel</span>
      </a>
    </footer>
  );
}
export function LibraryLayout({ area, children }: { area: Area; children: ReactNode }) {
  useTranslation("studio");
  const rail = useRail(useViewport().width, true);
  return (
    <div className="@container/studio st-workspace st-home-shell flex h-dvh flex-col overflow-hidden bg-background text-sm text-foreground">
      <header className="flex min-h-14 shrink-0 items-center gap-4 border-b bg-card px-3">
        <StudioBrand />
        <div className="ml-auto">
          <Activity />
        </div>
      </header>
      <div className="st-body flex min-h-0 flex-1">
        <StudioRail
          settings="~/app/settings?section=general"
          active={area === "settings"}
          rail={rail}
          items={[
            { icon: LayoutGrid, label: tr("作品"), href: "~/app/shorts", active: area === "works" },
            { icon: FolderOpen, label: tr("资产库"), href: "~/app/assets", active: area === "assets" },
            { icon: ChartNoAxesColumn, label: tr("使用记录"), href: "~/app/usage", active: area === "usage" },
          ]}
        />
        <div className="st-tool flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{children}</div>
      </div>
      <StudioFooter />
    </div>
  );
}
