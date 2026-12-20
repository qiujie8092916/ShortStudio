import { CaptionTrack } from "./CaptionTrack";
import { tr } from "@/i18n/studioText";
import { ImageIcon } from "lucide-react";
import { useMedia } from "./studio";

export function Preview({
  project,
  path,
  label = "",
  audio = false,
}: {
  project: string;
  path?: string;
  label?: string;
  audio?: boolean;
}) {
  const { url, captions, error } = useMedia(project, path);
  if (error)
    return (
      <span title={error} className="text-xs text-destructive">
        {tr("不可用")}
      </span>
    );
  if (!url) return <ImageIcon aria-hidden className="m-auto size-4 text-muted-foreground" />;
  return audio ? (
    <audio className="h-9 w-full" controls src={url} aria-label={label}>
      <CaptionTrack kind="captions" src={captions} />
    </audio>
  ) : (
    <img alt={label} className="size-full object-contain" src={url} />
  );
}
