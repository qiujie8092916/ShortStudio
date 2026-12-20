import { SettingsScope } from "@/utils/form-scope";
import { createElement, useContext, type ComponentProps, type ReactNode } from "react";
import { type LucideIcon, Video, Image, Mic2, Text, Settings2 } from "lucide-react";
import { cn } from "cn";

export function FormHeading({ children, icon, ...props }: ComponentProps<"h2"> & { icon?: LucideIcon }) {
  const scope = useContext(SettingsScope);
  const Icon = icon ?? scope;
  return (
    <h2 {...props} className={cn("st-form-heading", props.className)}>
      {Icon && (
        <span aria-hidden className="st-heading-icon">
          {createElement(Icon)}
        </span>
      )}
      <span>{children}</span>
    </h2>
  );
}

const mediaIcons = { video: Video, image: Image, text: Text, audio: Mic2 };
export function ChannelPanel({
  title,
  description,
  source,
  channel,
  children,
}: {
  title: string;
  description?: ReactNode;
  source?: ReactNode;
  channel: keyof typeof mediaIcons;
  children: ReactNode;
}) {
  const Icon = mediaIcons[channel];
  return (
    <section className="st-panel flex min-w-0 flex-col gap-4">
      <div className="st-panel-caption">
        <div className="flex flex-wrap items-center gap-2">
          <Icon aria-hidden className="size-4 shrink-0 text-primary" />
          <h3 className="mr-auto text-sm font-semibold">{title}</h3>
          {source}
        </div>
        {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}
export function FormLabel({
  children,
  icon: Icon = Settings2,
  ...props
}: ComponentProps<"h3"> & { icon?: LucideIcon }) {
  return (
    <h3 {...props} className={cn("st-panel-label", props.className)}>
      <Icon aria-hidden className="size-4 shrink-0 text-primary" />
      {children}
    </h3>
  );
}
