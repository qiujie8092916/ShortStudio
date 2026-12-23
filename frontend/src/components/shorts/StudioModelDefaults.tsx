import { useConfigStatusStore } from "@/stores/config-status-store";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Activity, RefreshCw } from "lucide-react";
import { tr } from "@/i18n/studioText";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Link } from "wouter";
import { post, useLoad } from "./studio";
import type { Grid } from "./model";

type StudioServices = {
  defaults?: { video: string; image: boolean; text: boolean; };
  catalog: "manual" | "auto" | "blocked";
  free: number;
  engines: (Grid & { key: string; name: string; ready: boolean; adapter: string })[];
};
export function StudioModelDefaults() {
  const { t } = useTranslation(["studio", "dashboard"]);
  const [sync, state] = useState("");
  async function check() {
    state("…");
    try {
      const result = await post<{ ok: boolean }>("/shorts/services/catalog");
      state(result.ok ? "目录已检查" : "同步失败，请检查网络");
    } catch {
      state("同步失败，请检查网络");
    }
  }
  const [rev, reload] = useState(0);
  const { data, error } = useLoad<StudioServices>("/shorts/services/status", rev);
  const [saving, save] = useState(false);
  const prefs = data?.defaults ?? {video:"",image:true,text:true};
  const selected = prefs.video || (data?.engines.length === 1 ? data.engines[0]?.key : "");
  async function change(partial: Partial<typeof prefs>) {
    save(true);
    state("");
    try {
      await post("/shorts/services/defaults",{...prefs,...partial},"PUT");
      reload(n=>n+1);
      await useConfigStatusStore.getState().refresh();
    } catch {state("保存失败，请重试");}
    finally {save(false);}
  }
  return (
    <section className="st-panel @container mb-6 space-y-3 text-sm">
      <div className="st-panel-caption flex flex-wrap items-center gap-2">
        <Activity aria-hidden className="size-4 shrink-0 text-primary" />
        <h2 className="mr-auto font-semibold">短视频创作</h2>
        <Button variant="outline" size="sm" onClick={() => {reload((n) => n + 1);void useConfigStatusStore.getState().refresh();}}>
          <RefreshCw />
          {tr("检查连接")}
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      {data ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {tr("剪辑、字幕与导出")} <Badge variant="secondary">{tr("无需模型")}</Badge>
          </div>

          <div className="flex flex-wrap gap-4 text-primary underline">
            <Link href="~/app/settings?section=providers">{t("dashboard:providers")}</Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span>
              {tr(
                data.catalog === "blocked"
                  ? "已禁止目录联网"
                  : data.catalog === "auto"
                    ? "模型目录每天自动检查"
                    : "模型目录自动同步已关闭",
              )}
            </span>
            {data.catalog !== "blocked" && (
              <Button
                size="sm"
                variant="outline"
                className="h-auto max-w-full whitespace-normal break-all"
                disabled={sync === "…"}
                onClick={() => void check()}
              >
                {tr("联网检查目录")} · GitHub (ArcReel/arcreel-catalog)
              </Button>
            )}
            <span role="status">{sync && tr(sync)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <strong>文字助手</strong>
            <label><input type="checkbox" checked={prefs.text} disabled={saving || !data.defaults} onChange={e=>void change({text:e.target.checked})}/> 用于作品文字助手</label>
            <span className="ml-auto text-xs text-muted-foreground">
              {tr("服务磁盘可用")} {(data.free / 1073741824).toFixed(1)} GiB
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <strong>图片生成</strong>
            <label><input type="checkbox" checked={prefs.image} disabled={saving || !data.defaults} onChange={e=>void change({image:e.target.checked})}/> 用于作品图片生成</label>
          </div>
          {!data.engines.length && <p>{tr("请在供应商中添加 Tela 视频模型")}</p>}
          {data.engines.map((e) => (
            <div key={e.key} className="flex flex-wrap items-center gap-2 border-t pt-3">
              <div className="mr-auto min-w-0 break-words">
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
                disabled={saving || e.key === selected}
                onClick={() => void change({video:e.key})}
              >
                {tr(e.key === selected ? "默认引擎" : "设为默认")}
              </Button>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">
            {tr("短视频默认设置保存至当前账号。已有作品保留原方案。连接检查不消耗生成额度。")}
          </p>
        </>
      ) : (
        "…"
      )}
    </section>
  );
}
