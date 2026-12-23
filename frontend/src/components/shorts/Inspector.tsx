import { Link } from "wouter";
import { ActorNotes } from "./ActorNotes";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { tr } from "@/i18n/studioText";
import { SnippetPicker } from "./PersonalPrompts";
import { useState } from "react";
import { BookText, RefreshCw, RotateCcw, Save, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogHeader, DialogTitle, DialogContent } from "@/components/ui/dialog";
import {
  framesFor,
  api,
  changeEngine,
  duration,
  pictures,
  mediaName,
  topics,
  generationPrompt,
  type Plan,
  running,
  versionsFor,
} from "./model";
import { post, useLoad, type Studio } from "./studio";
import { MediaField, ShotReferences } from "./Assets";
import { Preview } from "./Preview";

export function Inspector({ s, openAssets }: { s: Studio; openAssets: () => void }) {
  const { plan: p, desk, info, grid, patch } = s;
  const subscriptionImage = !desk.project_image_model && info.image_configured === false;
  const versions = versionsFor(s.versions, p);
  const pending = versions.find(running);
  const [imageRatio, setImageRatio] = useState("9:16");
  const [picturePrompt, describe] = useState("");
  const [refresh, setRefresh] = useState(0);
  const status = useLoad<{ ready: boolean; adapter: string; host?: string }>(
    grid ? "/shorts/engine/" + encodeURIComponent(p.engine) + "/status" : "",
    refresh,
  );
  function engine(next: string) {
    const spec = info.capabilities[next];
    if (
      !spec.references &&
      (p.voice || p.motion || pictures(p).length) &&
      !confirm(tr("纯文字引擎会清空本次参考和声音选择，继续吗？"))
    )
      return;
    patch(changeEngine(p, next, spec));
  }
  function scene(scene: string) {
    const follow = scene === "参考跟拍";
    patch({
      scene,
      motion: follow ? p.motion : "",
      audio: !grid?.audio ? "none" : follow ? "forced" : "generate",
      voice:
        scene === "口播"
          ? (desk.actors[p.actor]?.studio_profile?.voice ?? desk.actors[p.actor]?.reference_audio) || ""
          : "",
    });
  }
  function outline() {
    const prefix = pictures(p)
      .map(({ purpose }, i) => "<Picture " + (i + 1) + tr("> 参考") + purpose + "。")
      .join("");
    patch({ prompt: prefix + tr(topics[p.scene] || "") + "\n" + p.prompt });
  }
  return (
    <>
      <div className="relative st-fields min-h-0 flex-1 space-y-4 overflow-auto p-4">
        {info.images_enabled && (
          <details className="rounded-lg border p-3 text-sm">
            <summary className="cursor-pointer">生成图片 · {desk.project_image_model ? "作品图片模型" : subscriptionImage ? "Codex Image · 订阅" : "默认图片模型"}</summary>
            <NativeSelect aria-label="图片比例" value={imageRatio} onChange={e=>setImageRatio(e.target.value)}>
              {["9:16", "16:9", "1:1"].map(ratio=><option key={ratio}>{ratio}</option>)}
            </NativeSelect>
            <Textarea aria-label="图片描述" placeholder="输入图片描述，生成结果将保存到本作品素材" maxLength={4000}
              value={picturePrompt} onChange={e=>describe(e.target.value)} />
            <Button size="sm" disabled={!!s.busy || !picturePrompt.trim()} onClick={()=>void s.run("生成图片", async()=>{
              await post(api(s.project)+"/image",{prompt:picturePrompt.trim(), aspect_ratio:imageRatio});
              await s.reload();
              s.tell("图片已保存至作品素材");
            })}>{subscriptionImage ? "生成图片（使用订阅额度）" : "生成图片"}</Button>
          </details>
        )}
        <div className="flex items-end gap-2">
          <label className="min-w-0 flex-1">
            {tr("创作类型")}
            <NativeSelect className="st-field" value={p.scene} onChange={(e) => scene(e.target.value)}>
              {!Object.hasOwn(topics, p.scene) && <option value={p.scene}>{tr(p.scene)}</option>}
              {Object.keys(topics).map((t) => (
                <option key={t} value={t} disabled={t === "参考跟拍" && !grid?.references}>
                  {tr(t)}
                </option>
              ))}
            </NativeSelect>
          </label>
          <Button variant="outline" onClick={outline}>
            <BookText />
            {tr("插入提纲")}
          </Button>
        </div>
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="studio-prompt">{tr("创作描述")}</label>
            <SnippetPicker value={p.prompt} change={(prompt) => patch({ prompt })} />
          </div>
          <Textarea
            id="studio-prompt"
            className="st-field min-h-36 leading-6"
            rows={6}
            maxLength={8000}
            placeholder={tr("写下主体、场景、动作与镜头语言…")}
            value={p.prompt}
            onChange={(e) => patch({ prompt: e.target.value })}
          />
        </div>
        {p.actor && Object.hasOwn(desk.actors, p.actor) && (
          <ActorNotes
            key={JSON.stringify([p.episode, p.unit, p.actor])}
            actor={desk.actors[p.actor]}
            name={p.actor}
            prompt={p.prompt}
            change={(prompt) => patch({ prompt })}
          />
        )}
        {grid?.references && <ShotReferences s={s} openAssets={openAssets} />}
        <details key={p.scene + !!p.motion} open={p.scene === "参考跟拍" || !!p.motion}>
          <summary>{tr("动作参考与拍点")}</summary>
          <div className="mt-2 space-y-2">
            <MediaField s={s} kind="motion" />
            <Button variant="outline" disabled={!p.motion} onClick={() => void s.analyse()}>
              {tr("分析动作片与拍点")}
            </Button>
            <label>
              {tr("时间点与动作")}
              <Textarea
                className="st-field"
                rows={2}
                maxLength={3000}
                placeholder={tr("秒数 + 动作说明，逗号分隔")}
                value={p.markers}
                onChange={(e) => patch({ markers: e.target.value })}
              />
            </label>
          </div>
        </details>
        {!Object.keys(info.engines).length ? (
          <section className="space-y-2 rounded-lg border bg-muted/25 p-3 text-sm">
            <p>{tr("尚未配置视频引擎。可先导入视频或保存草稿。")}</p>
            <Link className="text-primary underline" href="~/app/settings?section=providers">
              {tr("连接创作服务")}
            </Link>
          </section>
        ) : (
          <>
            <label>
              {tr("音轨")}
              <NativeSelect
                className="st-field"
                value={p.audio}
                disabled={!grid?.audio}
                onChange={(e) => patch({ audio: e.target.value })}
              >
                <option value="forced">{tr("原声锁定 · 跟拍")}</option>
                <option value="generate">{tr("生成声音")}</option>
                <option value="none">{tr("静音")}</option>
              </NativeSelect>
            </label>
            {grid?.references && (
              <details key={"voice" + p.scene + !!p.voice} open={p.scene === "口播" || !!p.voice}>
                <summary>{tr("对白与声线")}</summary>
                <MediaField s={s} kind="voice" />
                {p.voice && <Preview project={s.project} path={p.voice} audio label={tr("独立声线")} />}
              </details>
            )}
            <div className="space-y-3 border-t pt-4">
              <div className="flex items-end gap-2">
                <label className="min-w-0 flex-1">
                  {tr("生成引擎")}
                  <NativeSelect
                    className="st-field"
                    value={p.engine}
                    onChange={(e) => engine(e.target.value)}
                  >
                    {!grid && <option value={p.engine}>{tr("引擎不可用")}</option>}
                    {Object.entries(info.engines).map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </NativeSelect>
                </label>
                <Button
                  size="icon"
                  variant="outline"
                  title={tr("检查供应商连接")}
                  aria-label={tr("检查供应商连接")}
                  onClick={() => setRefresh(refresh + 1)}
                >
                  <RefreshCw />
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                {!grid
                  ? tr("请选择已配置的引擎")
                  : status.error ||
                    (!status.data
                      ? tr("连接中…")
                      : (status.data.ready ? tr("可连接") : tr("未就绪或不支持模型列表")) +
                        " · " +
                        status.data.adapter + (status.data.host ? " · " + status.data.host : "") +
                        " · " +
                        (grid.references ? tr("支持参考和声音") : tr("仅文字 · 静音")))}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <label>
                  {tr("生成尺寸")}
                  <Input
                    className="st-field"
                    value={p.size}
                    onChange={(e) => patch({ size: e.target.value })}
                  />
                </label>
                {grid && (
                  <label>
                    {tr("目标时长（秒）")}
                    <Input
                      type="number"
                      className="st-field"
                      key={p.engine + ":" + p.frames}
                      step="any"
                      min={grid.minimum / grid.fps}
                      max={grid.maximum / grid.fps}
                      defaultValue={Number((p.frames / grid.fps).toFixed(3))}
                      onBlur={(e) => {
                        const t = e.currentTarget.valueAsNumber;
                        if (t > 0 && t <= grid.maximum / grid.fps) {
                          const n = framesFor(t, grid);
                          if (n !== p.frames) patch({ frames: n });
                        }
                        e.currentTarget.value = String(p.frames / grid.fps);
                      }}
                    />
                  </label>
                )}
                <label>
                  {tr("帧数")}
                  <Input
                    className="st-field"
                    type="number"
                    min={grid?.minimum}
                    max={grid?.maximum}
                    step={grid?.step}
                    value={p.frames || ""}
                    onChange={(e) => patch({ frames: Number(e.target.value) })}
                  />
                </label>
              </div>
              {grid && (
                <p className="text-xs text-muted-foreground">
                  {grid.fps} fps · {grid.minimum}–{grid.maximum} {tr("帧 · 步长")} {grid.step}
                </p>
              )}
              <details>
                <summary>{tr("高级采样参数")}</summary>
                {(["seed", "steps", "cfg"] as const).map((key, i) => (
                  <label key={key}>
                    {[tr("种子"), tr("步数 · 0 跟随引擎"), "CFG · 0 跟随引擎"][i]}
                    <Input
                      className="st-field"
                      type="number"
                      min={0}
                      max={[2147483647, 100, 30][i]}
                      step={i === 2 ? 0.1 : 1}
                      disabled={i !== 0 && !grid?.references}
                      value={p[key]}
                      onChange={(e) => patch({ [key]: Number(e.target.value) })}
                    />
                  </label>
                ))}
              </details>
            </div>
          </>
        )}
      </div>
      <div className="shrink-0 space-y-2 border-t bg-muted/25 p-4">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {grid && (
              <>
                {duration(p)}
              </>
            )}
          </span>
          {s.dirty && (
            <Button variant="ghost" size="xs" onClick={s.reset}>
              <RotateCcw />
              {tr("放弃修改")}
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={!p.episode}
            className="flex-1"
            size="lg"
            variant="outline"
            onClick={() => void s.save()}
            title="Ctrl + S"
          >
            <Save />
            {tr("保存草稿")}
          </Button>
          {(grid || pending || Object.keys(info.engines).length > 0) && (
            <Button
              disabled={!p.episode || !grid || !!pending || !!s.busy}
              className="flex-1"
              size="lg"
              onClick={s.check}
            >
              <Sparkles />
              {pending
                ? tr(pending.started ? "生成中" : "排队中")
                : versions.length
                  ? tr("再生成一版")
                  : tr("生成视频")}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
export function ConfirmRender({ s }: { s: Studio }) {
  const draft = s.review;
  const { data: quote } = useLoad<{ amount: number | null; currency?: string; billing_mode?: string }>(
    draft ? `/shorts/engine/${encodeURIComponent(draft.engine)}/quote?frames=${draft.frames}&fps=${draft.fps}&size=${draft.size}&audio=${draft.audio !== "none"}&images=${draft.images.length}&motion=${Boolean(draft.motion)}` : "",
  );
  const { data: motion, error } = useLoad<{ audio: boolean; video_seconds?: number; size?: string }>(
    draft?.motion ? api(s.project) + "/facts?summary_only=true&path=" + encodeURIComponent(draft.motion) : "",
  );
  const needsAudio = draft?.audio === "forced" && !!draft.motion && !motion?.audio;
  const [consent, setConsent] = useState<Plan>();
  const include = !!draft && consent === draft;
  const prompt = draft ? generationPrompt(draft, include) : "";
  return (
    <Dialog
      open={!!draft}
      onOpenChange={(open) => {
        if (!open) s.setReview(undefined);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr("核对生成请求")}</DialogTitle>
        </DialogHeader>
        {draft && (
          <>
            <div className="@container relative overflow-auto px-5 py-3">
              <p>
                {s.info.engines[draft.engine]} · {duration(draft)}
              </p>
              {draft.motion && (
                <div className="mt-2 text-xs text-muted-foreground">
                  {motion && (
                    <p>
                      {tr("动作片")} · {motion.size} · {motion.video_seconds?.toFixed(3)} s ·{" "}
                      {motion.audio ? tr("音轨") : tr("静音")}
                    </p>
                  )}
                  {motion?.video_seconds &&
                  Math.abs(motion.video_seconds - draft.frames / draft.fps) > 0.001 ? (
                    <p>
                      {tr("按引擎帧步长对齐")} · {motion.video_seconds.toFixed(3)} s →{" "}
                      {(draft.frames / draft.fps).toFixed(3)} s
                    </p>
                  ) : null}
                  {error ? (
                    <p role="alert">{error}</p>
                  ) : (
                    needsAudio &&
                    (motion ? (
                      <p role="alert" className="text-destructive">
                        {tr("参考视频没有音轨，请选择静音、生成声音或更换视频。")}
                      </p>
                    ) : (
                      <p role="status">{tr("正在分析音轨…")}</p>
                    ))
                  )}
                </div>
              )}
              {draft.markers && (
                <label className="my-3 flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={include}
                    onChange={(e) => setConsent(e.target.checked ? draft : undefined)}
                  />
                  {tr("本次将时间点与动作加入提示词")}
                </label>
              )}
              <h4 className="mt-3 text-xs text-muted-foreground">{tr("最终生成提示词")}</h4>
              <p className="my-2 whitespace-pre-wrap break-words rounded-md bg-muted p-3">{prompt}</p>
              {prompt.length > 8000 && <p role="alert">{tr("请缩短指令、拍点或来源链接")}</p>}
              {pictures(draft).length > 0 && (
                <div className="grid grid-cols-2 gap-2 py-3 @md:grid-cols-3">
                  {pictures(draft).map(({ path, label }, index) => (
                    <figure key={path}>
                      <div className="h-24 bg-muted">
                        <Preview project={s.project} path={path} label={label} />
                      </div>
                      <figcaption className="break-words text-xs">
                        {tr("图")} {index + 1} · {label}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
              <p className="my-3 text-sm">
                {tr("声音 ·")}{" "}
                {{ forced: tr("锁定原声"), generate: tr("生成声音"), none: tr("静音") }[draft.audio]}
                {draft.voice && (
                  <span className="block break-all">
                    {tr("独立声线")} · {mediaName(s.desk, draft.voice)}
                  </span>
                )}
                {draft.motion && (
                  <span className="block break-all">
                    {tr("动作片")} · {mediaName(s.desk, draft.motion)}
                  </span>
                )}
              </p>
              <p className="mb-3 text-xs text-muted-foreground">
                {quote?.billing_mode === "subscription" ? "订阅包含" : quote?.amount != null
                  ? `预计 ${quote.amount} ${quote.currency ?? ""} · 按实际输出结算`
                  : "暂无报价，请核对供应商费用"}
              </p>
              <p className="mb-3 text-xs text-muted-foreground">
                {draft.frames} {tr("帧")} · {tr("实际帧数可能不同，审片时可裁去多余片尾。")}
              </p>
              <details>
                <summary className="cursor-pointer text-xs text-muted-foreground">
                  {tr("查看完整请求参数")}
                </summary>
                <pre className="whitespace-pre-wrap break-all rounded-lg bg-muted p-3 text-xs">
                  {JSON.stringify({ ...draft, include_markers: include }, null, 2)}
                </pre>
              </details>
            </div>
            <div className="flex justify-end gap-3 border-t p-4">
              <Button variant="outline" onClick={() => s.setReview(undefined)}>
                {tr("返回修改")}
              </Button>
              <Button
                disabled={prompt.length > 8000 || needsAudio || !!error}
                onClick={() => void s.save(draft, include)}
              >
                {tr("保存并提交生成")}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
