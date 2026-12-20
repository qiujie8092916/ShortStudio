import { tr } from "@/i18n/studioText";
import type { Grid, Plan } from "./model";
type GridTiming = Pick<Grid, "minimum" | "maximum" | "step" | "fps">;
type Validation = Pick<Plan, "frames" | "fps" | "audio" | "images" | "size"> & Partial<Plan>;

export function validateRequest(p: Validation, spec?: GridTiming & Pick<Grid, "references">) {
  if (!spec) throw Error(tr("请选择已配置的引擎"));
  if (!spec.references && (p.images.length || p.motion || p.voice || p.audio !== "none"))
    throw Error(tr("纯文生视频需要关闭参考素材和声音"));
  if (p.audio === "forced" && (!p.motion || p.voice))
    throw Error(tr("原声锁定需要动作片，且不能启用独立声线"));
  if (p.scene === "参考跟拍" && !p.motion) throw Error(tr("请选择动作片"));
  if (p.motion && p.fps !== 24) throw Error(tr("动作参考需要 24 fps 引擎"));
  if (
    p.fps !== spec.fps ||
    p.frames < spec.minimum ||
    p.frames > spec.maximum ||
    (p.frames - spec.minimum) % spec.step !== 0
  )
    throw Error(tr("请按当前引擎范围和步长填写帧数"));
  if (
    !/^\d{3,4}x\d{3,4}$/.test(p.size) ||
    p.size
      .split("x")
      .map(Number)
      .some((n) => n < 64 || n > 4096 || n % 2)
  )
    throw Error(tr("请填写宽x高，宽高须为 64–4096 的偶数"));
}

export function contextText({
  intent,
  shot,
  specs,
  beats,
  neighbors,
  actor,
}: Partial<Record<"intent" | "shot" | "specs" | "beats" | "neighbors" | "actor", string | false>>) {
  return [intent, shot, specs, beats, neighbors, actor].filter(Boolean).join("\n");
}

export function scratchpad(storage: Pick<Storage, "getItem" | "setItem" | "removeItem">, scope: string) {
  let key: string, initial: string;
  let revision: string | undefined;
  return {
    open(project: string, episode: number, unit: string | null | undefined, snapshot: Partial<Plan>, version?: string) {
      revision = version;
      key = JSON.stringify(["studio.draft", scope, project, episode, unit || "new"]);
      initial = JSON.stringify(snapshot);
      return this.read();
    },
    get revision() {
      return revision;
    },
    read(): Partial<Plan> | null {
      const saved = key && storage.getItem(key);
      if (!saved || saved === initial) return null;
      try {
        const data = JSON.parse(saved) as Partial<Plan> & { baseRevision?: unknown; snapshot?: Partial<Plan> };
        if (!data || typeof data !== "object" || Array.isArray(data)) return null;
        if (typeof data?.baseRevision === "string") {
          revision = data.baseRevision;
          return data.snapshot ?? null;
        }
        return data;
      } catch {
        return null;
      }
    },
    change(snapshot: Partial<Plan>) {
      if (!key) return false;
      const serialized = JSON.stringify(snapshot);
      if (serialized === initial) {
        this.clear();
        return false;
      }
      storage.setItem(key, revision ? JSON.stringify({ baseRevision: revision, snapshot }) : serialized);
      return true;
    },
    clear() {
      if (key) storage.removeItem(key);
    },
  };
}
