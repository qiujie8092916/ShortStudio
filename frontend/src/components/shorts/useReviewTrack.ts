import { useEffect, useState } from "react";
import { tr } from "@/i18n/studioText";
import { useMedia } from "./studio";

// Each side owns its playback grant and decoder. A failed track must not
// dismount its healthy partner or renew the partner's access unnecessarily.
export function useReviewTrack(project: string, path?: string, quality = "original", full = false) {
  const [attempt, setAttempt] = useState(0);
  const { url, captions, error, status } = useMedia(project, path, attempt, quality, full);
  const [decoded, setDecoded] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [slow, setSlow] = useState(false);
  const problem = error || (failed ? tr("无法播放，请刷新授权或检查文件格式") : undefined);
  const ready = !!url && decoded === url && !problem;
  useEffect(() => {
    if (!path || ready || problem) return;
    const timer = window.setTimeout(() => setSlow(true), 15000);
    return () => window.clearTimeout(timer);
  }, [path, attempt, ready, problem]);
  return {
    path, url, captions, ready, problem, slow, status,
    loaded() {
      setDecoded(url);
      setSlow(false);
    },
    fail() {
      setFailed(true);
    },
    retry() {
      setFailed(false);
      setSlow(false);
      setDecoded(undefined);
      setAttempt((n) => n + 1);
    },
  };
}
