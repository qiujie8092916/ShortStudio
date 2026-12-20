import { useEffect, useRef, useState } from "react";
import { Check, Download, Film } from "lucide-react";
import { tr } from "@/i18n/studioText";
import { isAdopted, versionsFor } from "./model";
import { useMedia, type Studio } from "./studio";
export function VideoPoster({ project, path }: { project: string; path: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [seen, show] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        show(true);
        io.disconnect();
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const { url } = useMedia(project, seen ? path : undefined);
  return (
    <span
      ref={ref}
      className="grid h-full min-h-8 w-full place-items-center overflow-hidden rounded bg-black/70"
    >
      {url ? (
        <video
          className="size-full object-cover"
          aria-hidden
          muted
          playsInline
          preload="metadata"
          src={url + "#t=0.04"}
        />
      ) : (
        <Film className="size-4 text-white/65" />
      )}
    </span>
  );
}
export function TakeStrip({ s }: { s: Studio }) {
  const list = versionsFor(s.versions, s.plan);
  const strip = useRef<HTMLDivElement>(null);
  const active = s.selected?.id;
  useEffect(() => {
    const root = strip.current;
    const selected = root?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (root && selected)
      root.scrollLeft = selected.offsetLeft - (root.clientWidth - selected.clientWidth) / 2;
  }, [active]);
  if (!list.some((v) => v.file)) return null;
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-2 border-t bg-card px-3 py-2">
      <div className="grid shrink-0 text-xs text-muted-foreground">
        <strong className="text-foreground">{tr("生成版本")}</strong>
        {active ? tr("正在预览") : tr("作品预览")}
      </div>
      <div
        ref={strip}
        role="group"
        aria-label={tr("切换生成版本")}
        className="relative flex min-w-0 flex-1 gap-2 overflow-x-auto py-1"
      >
        {list.map((v, index) => {
          if (!v.file) return null;
          const current = isAdopted(v, s.shot?.current_version);
          const name = "V" + (list.length - index);
          const label = [name, current && tr("已选用"), v.exports?.length && tr("已导出")]
            .filter(Boolean)
            .join(" · ");
          return (
            <button
              key={v.id}
              type="button"
              data-size="icon-take"
              aria-label={label}
              title={label}
              aria-pressed={active === v.id}
              onClick={() => s.select(v)}
              className="relative h-16 w-16 shrink-0 rounded-lg border-2 border-transparent bg-muted p-0.5 text-white aria-pressed:border-primary focus-visible:outline-2 focus-visible:-outline-offset-2"
            >
              <VideoPoster project={s.project} path={v.file} />
              <span className="absolute inset-x-0.5 bottom-0.5 flex items-center justify-between rounded-b bg-black/75 px-1 text-xs font-semibold">
                {name}
                {current && <Check className="size-3.5 text-stage-check" />}
                {!!v.exports?.length && <Download className="size-3" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
