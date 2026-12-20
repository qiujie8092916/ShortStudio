import { CaptionTrack } from "./CaptionTrack";
import { useEffect, useState } from "react";
import { API } from "@/api";
import { API_BASE, withAuth } from "@/api/transport";
import { ImageIcon, Music, Film } from "lucide-react";
import { library, type Entry } from "./catalog";
import { useWorkspace } from "./StudioContext";
import { api } from "./model";
import { tr } from "@/i18n/studioText";

export function CatalogPreview({
  row,
  path,
  alt = "",
  play = false,
  captions,
}: {
  row?: Entry;
  path?: string;
  alt?: string;
  play?: boolean;
  captions?: string;
}) {
  const project = useWorkspace()?.studio.project || "";
  const audio = /\.(wav|mp3|m4a)$/i.test(path || ""),
    video = /\.(mp4|mov|webm)$/i.test(path || "");
  const source =
    path &&
    row &&
    (row.details.photos.some((v) => v.path === path) ||
      row.details.file === path ||
      row.details.profile.voice === path)
      ? row.origin
      : "";
  const url =
    !path || (!play && (audio || video))
      ? ""
      : source === "@favorite"
        ? API.getGlobalAssetUrl(path) || ""
        : API_BASE +
          (source ? api(source) : library) +
          "/media?project=" +
          encodeURIComponent(project) +
          "&path=" +
          encodeURIComponent(path);
  const [item, set] = useState<{ key: string; url?: string }>();
  useEffect(() => {
    if (!url) return;
    const ctl = new AbortController();
    let blob = "";
    void fetch(url, withAuth(url, { signal: ctl.signal }))
      .then(async (res) => {
        if (!res.ok) throw Error();
        const file = await res.blob();
        if (!ctl.signal.aborted) {
          blob = URL.createObjectURL(file);
          set({ key: url, url: blob });
        }
      })
      .catch(() => {
        if (!ctl.signal.aborted) set({ key: url });
      });
    return () => {
      ctl.abort();
      if (blob) URL.revokeObjectURL(blob);
    };
  }, [url]);
  const Icon = audio ? Music : video ? Film : ImageIcon;
  if (!url || item?.key !== url) return <Icon aria-hidden size={23} className="opacity-45" />;
  if (!item.url) return <span className="text-xs">{tr("不可用")}</span>;
  if (audio) return (
    <audio aria-label={alt || path} controls preload="metadata" src={item.url} className="w-full">
      <CaptionTrack kind="captions" src={captions} />
    </audio>
  );
  if (video)
    return (
      <video aria-label={alt || path} controls playsInline preload="metadata" src={item.url} className="max-h-64 w-full">
        <CaptionTrack kind="captions" src={captions} />
      </video>
    );
  return <img alt={alt} src={item.url} className="size-full object-contain" />;
}
