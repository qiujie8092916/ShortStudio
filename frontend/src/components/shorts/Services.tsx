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

type Status = {
  catalog: "manual" | "auto" | "blocked";
  label: string;
  text: boolean;
  invalidEngines?: boolean;
  scope: string;
  free: number;
  engines: (Grid & { key: string; name: string; ready: boolean; adapter: string })[];
};
export function Services() {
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
  const { data, error } = useLoad<Status>("/shorts/services/status", rev);
  const key = "studio.engine." + data?.scope;
  const [choice, set] = useState<string>();
  const selected = choice ?? localStorage.getItem(key) ?? data?.engines[0]?.key;
  return (
    <section className="st-panel @container mb-6 space-y-3 text-sm">
      <div className="st-panel-caption flex flex-wrap items-center gap-2">
        <Activity aria-hidden className="size-4 shrink-0 text-primary" />
        <h2 className="mr-auto font-semibold">{tr("AI 能力")}</h2>
        <Button variant="outline" size="sm" onClick={() => reload((n) => n + 1)}>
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
          <p className="text-sm text-muted-foreground">
            {tr("普通供应商的默认模型与短视频引擎独立。配置后请在这里检查连接。")}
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
          {data.invalidEngines && <p role="alert">{tr("服务配置有误，请检查地址、协议和帧数范围。")}</p>}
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
