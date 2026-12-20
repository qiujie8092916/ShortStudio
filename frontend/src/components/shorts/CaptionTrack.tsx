import { tr } from "@/i18n/studioText";

// 原始素材可能没有字幕，避免播放器为无源的 track 显示空字幕选项。
export function CaptionTrack({ kind, src }: { kind: "captions"; src?: string }) {
  return src ? <track kind={kind} src={src} srcLang="und" label={tr("字幕")} /> : null;
}
