import { FormHeading } from "@/components/shared/page-shell/FormSurface";
import type { ReactNode } from "react";

export function TabHeader({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <header className="flex flex-col gap-1">
      <FormHeading className="text-lg font-medium">{title}</FormHeading>
      {description && <p className="max-w-[40em] text-sm text-muted-foreground">{description}</p>}
    </header>
  );
}

export function SettingsBlock({
  title,
  titleId,
  description,
  aside,
  children,
}: {
  title: string;
  titleId?: string;
  description?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="st-panel flex flex-col gap-4">
      <div className="st-panel-caption flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 id={titleId} className="text-sm font-medium text-foreground">
            {title}
          </h3>
          {aside}
        </div>
        {description && <p className="max-w-[40em] text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}
