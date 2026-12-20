import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Activity, RefreshCw } from "lucide-react";
import { tr } from "@/i18n/studioText";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useLoad } from "./studio";
import type { Grid } from "./model";

type Status = {
  label: string;
  text: boolean;
  scope: string;
  free: number;
  engines: (Grid & { key: string; name: string; ready: boolean; adapter: string })[];
};
export function Services() {
  useTranslation("studio");
  const [rev, reload] = useState(0);
  const { data, error } = useLoad<Status>("/shorts/services/status", rev);
  const key = "studio.engine." + data?.scope;
  const [choice, set] = useState<string>();
  const selected = choice ?? localStorage.getItem(key) ?? data?.engines[0]?.key;
  return (
    <section className="st-panel mb-6 space-y-3 text-sm">
      <div className="st-panel-caption flex flex-wrap items-center gap-2">
        <Activity aria-hidden className="size-4 shrink-0 text-primary" />
        <h2 className="mr-auto font-semibold">{tr("本地创作服务")}</h2>
        <Button variant="outline" size="sm" onClick={() => reload((n) => n + 1)}>
          <RefreshCw />
          {tr("检查连接")}
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      {data ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {data.label || tr("文字助手")}
            <Badge variant="secondary">{tr(data.text ? "服务在线" : "未配置或离线")}</Badge>
            <span className="ml-auto text-xs text-muted-foreground">
              {tr("服务磁盘可用")} {(data.free / 1073741824).toFixed(1)} GiB
            </span>
          </div>
          {!data.engines.length && <p>{tr("本机视频引擎未配置")}</p>}
          {data.engines.map((e) => (
            <div key={e.key} className="flex flex-wrap items-center gap-2 border-t pt-3">
              <div className="mr-auto">
                <strong>{e.name}</strong> · {e.adapter}
                <p className="text-xs text-muted-foreground">
                  {e.fps} fps · {(e.minimum / e.fps).toFixed(1)}–{(e.maximum / e.fps).toFixed(1)} s ·{" "}
                  {tr(e.references ? "支持参考和声音" : "仅文字 · 静音")}
                </p>
              </div>
              <Badge variant={e.ready ? "secondary" : "outline"}>
                {tr(e.ready ? "服务在线" : "未配置或离线")}
              </Badge>
              <Button
                size="sm"
                variant="outline"
                disabled={e.key === selected}
                onClick={() => {
                  localStorage.setItem(key, e.key);
                  set(e.key);
                }}
              >
                {tr(e.key === selected ? "默认引擎" : "设为默认")}
              </Button>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            {tr("默认引擎仅用于此浏览器的新内容。连接检查不会提交生成任务。")}
          </p>
        </>
      ) : (
        "…"
      )}
    </section>
  );
}
