import { useConfigStatusStore } from "@/stores/config-status-store";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Activity, RefreshCw } from "lucide-react";
import { tr } from "@/i18n/studioText";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Link } from "wouter";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { post, useLoad } from "./studio";
import type { Grid } from "./model";

type StudioServices = {
  defaults?: { video: string; image: boolean; text: boolean };
  image?: boolean;
  catalog: "manual" | "auto" | "blocked";
  label: string;
  text: boolean;
  invalidEngines?: boolean;
  scope: string;
  free: number;
  engines: (Grid & { key: string; name: string; ready: boolean; adapter: string })[];
};
export function Services({compact=false}:{compact?:boolean}={}) {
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
  const key = "studio.engine." + data?.scope;
  const [saving, save] = useState(false);
  const prefs = data?.defaults ?? {video:"",image:true,text:true};
  const selected = prefs.video || localStorage.getItem(key) || data?.engines[0]?.key;
  async function change(partial: Partial<typeof prefs>) {
    save(true);
    state("");
    try {
      await post("/shorts/services/defaults",{...prefs,...partial},"PUT");
      if (partial.video) localStorage.setItem(key,partial.video);
      reload(n=>n+1);
      await useConfigStatusStore.getState().refresh();
    } catch {state("保存失败，请重试");}
    finally {save(false);}
  }
  return (
    <section className="st-panel @container mb-6 space-y-3 text-sm">
      <div className="st-panel-caption flex flex-wrap items-center gap-2">
        <Activity aria-hidden className="size-4 shrink-0 text-primary" />
        <h2 className="mr-auto font-semibold">{compact ? "ShortStudio · 本机供应商与默认模型" : tr("AI 能力")}</h2>
        <Button variant="outline" size="sm" onClick={() => {reload((n) => n + 1);void useConfigStatusStore.getState().refresh();}}>
          <RefreshCw />
          {tr("检查连接")}
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      {data ? (
        <>
          {!compact && <>
          <div className="flex flex-wrap items-center gap-2">
            {tr("剪辑、字幕与导出")} <Badge variant="secondary">{tr("无需模型")}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {tr("在供应商或默认模型页管理本机服务。下方可检查连接并查看部署参数。")}
          </p>
          <div className="flex flex-wrap gap-4 text-primary underline">
            <Link href="~/app/settings?section=providers">{t("dashboard:providers")}</Link>
            <Link href="~/app/settings?section=default-models">{t("dashboard:settings_default_models")}</Link>
          </div>
          <AdapterSetup />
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
          </>}
          {compact && sync && <p role="status">{sync}</p>}
          {data.invalidEngines && <p role="alert">{tr("服务配置有误，请检查地址、协议和帧数范围。")}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <strong>文本 · {data.label || tr("文字助手")}</strong>
            <label><input type="checkbox" checked={prefs.text} disabled={saving || !data.defaults} onChange={e=>void change({text:e.target.checked})}/> 用于作品文字助手</label>
            <Badge variant="secondary">{tr(data.text ? "服务在线" : "未配置或离线")}</Badge>
            <span className="ml-auto text-xs text-muted-foreground">
              {tr("服务磁盘可用")} {(data.free / 1073741824).toFixed(1)} GiB
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <strong>图片 · Codex OAuth</strong>
            <label><input type="checkbox" checked={prefs.image} disabled={saving || !data.defaults} onChange={e=>void change({image:e.target.checked})}/> 用于作品图片生成</label>
            <Badge variant="secondary">{data.image ? "已检测到图片工具" : "未配置或未登录"}</Badge>
            <Link className="ml-auto text-primary underline" href="~/app/settings?section=arcreel-agent">管理 OAuth</Link>
          </div>
          {!data.engines.length && <p>{tr("本机视频引擎未配置")}</p>}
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

function AdapterSetup() {
  const [adapter, set] = useState("tela");
  const [port, change] = useState("8765");
  const [host, select] = useState("host.docker.internal");
  const url = "http://" + host + ":" + port;
  const config =
    adapter === "text"
      ? "SHORT_TEXT_URL=" + url + "\nSHORT_TEXT_KEY=<secret>"
      : "SHORT_VIDEO_ENGINES='" + JSON.stringify({ local: { adapter, url } }) + "'";
  return (
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer font-medium">{tr("配置本机服务")}</summary>
      <p className="my-2 text-muted-foreground">
        {tr("选择服务协议，将配置合并到服务器的 private.env 后重建容器。密钥只在服务器填写。")}
      </p>
      <div className="grid gap-2 @md:grid-cols-3">
        <label>
          {tr("协议")}
          <NativeSelect value={adapter} onChange={(e) => set(e.target.value)}>
            <option value="tela">tela · {tr("支持参考和声音")}</option>
            <option value="text-video-json">text-video-json · {tr("仅文字 · 静音")}</option>
            <option value="text">/text · {tr("文字助手")}</option>
          </NativeSelect>
        </label>
        <label>
          {tr("主机")}
          <NativeSelect value={host} onChange={(e) => select(e.target.value)}>
            <option>host.docker.internal</option>
            <option>127.0.0.1</option>
          </NativeSelect>
        </label>
        <label>
          {tr("端口")}
          <Input type="number" value={port} min={1} max={65535} onChange={(e) => change(e.target.value)} />
        </label>
      </div>
      {/^[1-9]\d{0,4}$/.test(port) && Number(port) <= 65535 ? (
        <pre className="mt-2 whitespace-pre-wrap break-all rounded bg-muted p-2 text-xs">{config}</pre>
      ) : (
        <p role="alert">1–65535</p>
      )}
    </details>
  );
}
