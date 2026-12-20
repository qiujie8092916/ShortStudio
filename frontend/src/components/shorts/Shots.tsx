import { NativeSelect } from "@/components/ui/native-select";
import { tr } from "@/i18n/studioText";
import { Plus, Film } from "lucide-react";
import { Button } from "@/components/ui/button";
import { running, type Shot } from "./model";
import { post, type Studio } from "./studio";
import { Preview } from "./Preview";

function summary(s: Studio, shot: Shot) {
  const list = s.versions.filter((v) => v.plan.unit === shot.unit_id);
  const current = list.find(running);
  if (current) return tr(current.phase) + " · " + (current.progress || 0) + "%";
  const cut = list.flatMap((v) => v.exports || []).sort((a, b) => b.at - a.at)[0];
  if (cut) return cut.seconds ? cut.seconds.toFixed(3) + tr(" s · 成片") : tr("已导出");
  const p = s.desk.drafts[shot.unit_id]?.plan;
  return (
    (p ? (p.frames / p.fps).toFixed(3) : shot.duration_seconds) +
    " s · " +
    (shot.generated_assets?.video_clip ? tr("已生成") : tr("计划"))
  );
}
export function Shots({ s, after }: { s: Studio; after: () => void }) {
  const { plan, desk, group } = s;
  function pick(group: number, id?: string) {
    s.choose(group, id);
    after();
  }
  function start() {
    void s.run(tr("正在初始化…"), async () => {
      await post("/projects/" + encodeURIComponent(s.project) + "/episodes/1/blank-script");
      const work = await s.reload();
      s.choose(1, undefined, work);
      after();
    });
  }
  return (
    <div className="relative space-y-3 overflow-auto p-3">
      {desk.episodes.length > 1 && (
        <NativeSelect
          aria-label={tr("片段组")}
          className="st-field"
          value={plan.episode}
          onChange={(e) => {
            const ep = Number(e.target.value);
            s.choose(ep, desk.shots.find((x) => x.episode === ep)?.unit_id);
          }}
        >
          {desk.episodes.map((n) => (
            <option key={n} value={n}>
              {tr("片段组")} {n}
            </option>
          ))}
        </NativeSelect>
      )}
      {!plan.episode ? (
        desk.single ? (
          <Button onClick={start}>{tr("开始创作")}</Button>
        ) : (
          <p>{tr("当前作品暂无可用片段")}</p>
        )
      ) : (
        <>
          <Button
            className="w-full"
            variant="outline"
            disabled={!plan.unit}
            onClick={() => pick(plan.episode)}
          >
            <Plus />
            {tr("添加片段")}
          </Button>
          <ol className="space-y-1.5">
            {group.map((shot, i) => {
              const thumb = shot.generated_assets?.thumbnail || shot.generated_assets?.video_thumbnail;
              return (
                <li key={shot.unit_id}>
                  <button
                    className="st-shot"
                    aria-current={plan.unit === shot.unit_id}
                    onClick={() => pick(plan.episode, shot.unit_id)}
                  >
                    <span className="flex h-16 w-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-xs">
                      {thumb ? <Preview project={s.project} path={thumb} /> : String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="min-w-0 space-y-1">
                      <strong className="block truncate">
                        {String(i + 1).padStart(2, "0")} · {tr(shot.note || "") || tr("片段")}
                      </strong>
                      <span className="block truncate text-xs">{shot.text}</span>
                      <span className="block text-xs text-muted-foreground">{summary(s, shot)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
            {!plan.unit && (
              <li className="st-shot" aria-current="true">
                <Film size={18} />
                {tr("新片段 · 待保存")}
              </li>
            )}
          </ol>
        </>
      )}
    </div>
  );
}
