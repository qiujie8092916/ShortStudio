import { tr } from "@/i18n/studioText";

export function framesFor(seconds: number, spec: Pick<Grid, "minimum" | "maximum" | "step" | "fps">) {
  const n = Math.ceil((seconds * spec.fps - spec.minimum - 1e-6) / spec.step);
  const limit = Math.floor((spec.maximum - spec.minimum) / spec.step);
  return spec.minimum + Math.max(0, Math.min(n, limit)) * spec.step;
}

export type Grid = {
  default_sizes?: Record<string, string>;
  fps: number;
  minimum: number;
  maximum: number;
  step: number;
  references: boolean;
  audio: boolean;
};
export type Overview = {
  preferred_engine?: string;
  images_enabled?: boolean;
  image_configured?: boolean;
  unavailable?: string[];
  unsupported?: number;
  projects: {
    name: string;
    title: string;
    modified?: number;
    seconds?: number;
    aspect?: string;
    cover?: string;
  }[];
  draft_scope: string;
  engines: Record<string, string>;
  capabilities: Record<string, Grid>;
};
export const slots = { body: "形象", face: "面部", outfit: "商品或穿搭", setting: "场景或道具" };
export type Slot = keyof typeof slots;
export const order = Object.keys(slots) as Slot[];
export type View = { path: string; kind: "face" | "body" | "other"; angle: string };
export type Plan = {
  extra_views?: View[];
  unit?: string;
  episode: number;
  actor: string;
  prompt: string;
  scene: string;
  slots: Partial<Record<Slot, string>>;
  images: string[];
  voice: string;
  motion: string;
  audio: string;
  markers: string;
  source: string;
  engine: string;
  size: string;
  frames: number;
  fps: number;
  seed: number;
  steps: number;
  cfg: number;
};
export type Profile = Record<"face" | "body" | "identity" | "personality" | "style" | "changes", string> & {
  voice?: string;
};
export type Actor = {
  studio_group?: string | null;
  studio_profile?: Profile;
  studio_revision?: number;
  studio_views?: View[];
  reference_image?: string;
  character_sheet?: string;
  reference_audio?: string;
  voice_style?: string;
  description?: string;
  derivatives?: Record<string, { character_sheet?: string }>;
};
export type Shot = {
  edit_revision?: string;
  episode: number;
  unit_id: string;
  text: string;
  note?: string;
  current_version?: number;
  duration_seconds: number;
  generated_assets?: { thumbnail?: string; video_thumbnail?: string; video_clip?: string };
};
export type Desk = {
  project_image_model?: boolean;
  shots: Shot[];
  drafts: Record<string, { text: string; plan: Plan }>;
  actors: Record<string, Actor>;
  episodes: number[];
  media: string[];
  media_names?: Record<string, string>;
  single: boolean;
  aspect: string;
  cut_fps?: number;
};
export type Version = {
  task?: string;
  include_markers?: boolean;
  id: string;
  plan: Plan;
  text: string;
  created: number;
  started?: number;
  finished?: number;
  phase: string;
  status: string;
  progress: number;
  error?: string;
  file?: string;
  duration: number;
  frames: number;
  measured_size?: string;
  measured_fps?: number;
  selections?: number[];
  exports?: {
    at: number;
    intent?: "both" | "export";
    version: number;
    file: string;
    crop?: boolean;
    trim?: boolean;
    original?: boolean;
    size?: string;
    seconds?: number;
    fps?: number;
  }[];
};
export const running = (v: Version) =>
  !v.finished && !["failed", "cancelled", "succeeded"].includes(v.status);
export const api = (id: string) => "/shorts/" + encodeURIComponent(id);
export const home = (id: string) => "/app" + api(id);
export const viewKinds = { body: "身形", face: "面部", other: "参考图" };
export const viewLabel = (view: View) =>
  view.kind === "other" && view.angle === "通用参考"
    ? tr(view.angle)
    : tr(viewKinds[view.kind]) + " · " + tr(view.angle);
export function generalViews(plan: Plan) {
  return (plan.extra_views ?? []).filter((view) => view.kind === "other");
}
export function addReference(plan: Plan, path: string): Partial<Plan> {
  return { extra_views: [...(plan.extra_views ?? []), { kind: "other", angle: "通用参考", path }] };
}
export function isAdopted(v: Version, version?: number | null) {
  return (
    version != null &&
    (v.selections?.includes(version) ||
      v.exports?.some((x) => x.intent === "both" && x.version === version)) === true
  );
}
export function versionsFor(versions: Version[], plan: Plan) {
  return versions.filter((v) => v.plan.episode === plan.episode && v.plan.unit === plan.unit);
}
export function pictures(plan: Plan) {
  const main = order
    .filter((k) => plan.slots[k])
    .map((k) => ({
      path: plan.slots[k]!,
      label: tr(slots[k]),
      purpose: {
        body: tr("身形比例"),
        face: tr("面部身份"),
        outfit: tr("服装或商品"),
        setting: tr("场景或道具"),
      }[k],
    }));
  return [
    ...main,
    ...(plan.extra_views ?? []).map((v) => ({ path: v.path, label: viewLabel(v), purpose: viewLabel(v) })),
  ];
}
export const pictureMap = (plan: Plan) =>
  pictures(plan)
    .map(({ label }, i) => tr("图 ") + (i + 1) + " · " + label)
    .join("　");

// The first short-video renderer persisted only an ordered images array.
// Infer primary roles only when their paths match the project's actual records.
export function restorePlan(raw: Plan, desk: Desk): Plan {
  const p = {
    actor: "",
    fps: 24,
    slots: {},
    images: [],
    markers: "",
    source: "",
    scene: "自由创作",
    ...(raw as Partial<Plan>),
  } as Plan;
  if (raw.slots || p.extra_views?.length) return p;
  const paths = [...p.images];
  const match = Object.entries(desk.actors).find(
    ([, a]) =>
      paths[0] &&
      (a.character_sheet === paths[0] ||
        Object.values(a.derivatives ?? {}).some((v) => v.character_sheet === paths[0])),
  );
  const mapped: Plan["slots"] = {};
  if (match) {
    const [name, actor] = match;
    p.actor = name;
    if (actor.character_sheet !== paths[0]) mapped.body = paths.shift();
    if (paths.length && actor.character_sheet === paths[0]) mapped.face = paths.shift();
  }
  p.slots = mapped;
  if (paths.length)
    p.extra_views = paths.map((path, i) => ({
      path,
      kind: "other",
      angle: "历史图 " + (p.images.length - paths.length + i + 1),
    }));
  return p;
}
export const duration = (p: Plan) =>
  p.size + " · " + (p.frames / p.fps).toFixed(3) + tr(" 秒 · ") + p.fps + " fps";

export function withActor(p: Plan, name: string, actor?: Actor): Plan {
  return {
    ...p,
    actor: name,
    extra_views: generalViews(p),
    slots: {
      ...p.slots,
      body: actor?.studio_profile?.body || "",
      face: actor?.studio_profile?.face || actor?.character_sheet || actor?.reference_image || "",
    },
    voice: p.scene === "口播" ? (actor?.studio_profile?.voice ?? actor?.reference_audio) || "" : "",
  };
}

export function changeEngine(p: Plan, engine: string, grid: Grid): Plan {
  const next = { ...p, engine, frames: framesFor(p.frames / p.fps, grid), fps: grid.fps };
  return grid.references
    ? next
    : {
        ...next,
        actor: "",
        slots: {},
        images: [],
        extra_views: [],
        voice: "",
        motion: "",
        audio: "none",
        scene: p.scene === "参考跟拍" ? "自由创作" : p.scene,
      };
}

export function initialPlan(
  desk: Desk,
  info: Overview,
  episode: number,
  shot?: Shot,
  versions: Version[] = [],
): Plan {
  const saved = shot && (desk.drafts[shot.unit_id] || versions.find((v) => v.plan.unit === shot.unit_id));
  if (saved && saved.text === shot?.text) return restorePlan(saved.plan, desk);
  const preferred = info.preferred_engine;
  // Keep an unavailable preference visible until the user selects a replacement.
  const engine = preferred || (Object.keys(info.engines).length === 1 ? Object.keys(info.engines)[0] : "");
  const grid = info.capabilities[engine];
  // Only consume a legacy prefix if its original bindings can be reconstructed.
  const text = shot?.text || "";
  const ref = /^(?:@\[([^/\]]+)\/([^\]]+)\] 的身形，面部参照 )?@\[([^\]]+)\]。/.exec(text);
  const actor = !grid?.references
    ? ""
    : ref
      ? ref[3]
      : text.startsWith("@[")
        ? ""
        : Object.keys(desk.actors)[0] || "";
  const person = Object.hasOwn(desk.actors, actor) ? desk.actors[actor] : undefined;
  const body = ref?.[2] && person?.derivatives?.[ref[2]]?.character_sheet;
  const resolved = ref && person?.character_sheet && (!ref[1] || (ref[1] === actor && body));
  const bound = ref && !resolved ? "" : actor;
  const result = withActor(
    {
      episode,
      unit: shot?.unit_id,
      engine,
      actor,
      scene: "自由创作",
      prompt: resolved ? text.slice(ref[0].length) : text,
      slots: {},
      images: [],
      voice: "",
      motion: "",
      markers: "",
      source: "",
      audio: grid?.audio ? "generate" : "none",
      size: grid?.default_sizes?.[desk.aspect] ?? (desk.aspect === "16:9" ? "1280x736" : "736x1280"),
      frames: grid ? framesFor(shot?.duration_seconds || 5, grid) : 121,
      fps: grid?.fps || 24,
      seed: 42,
      steps: 0,
      cfg: 1,
    },
    bound,
    bound ? person : undefined,
  );
  if (resolved) result.slots = { face: person.character_sheet, body: body || "" };
  return result;
}

export function payload(p: Plan): Plan {
  const result = { ...p, images: pictures(p).map((item) => item.path) };
  if (result.images.length > 6) throw Error(tr("最多使用 6 张参考图，请移除部分图片"));
  if (new Set(result.images).size !== result.images.length)
    throw Error(tr("同一张参考图被选择多次，请去掉重复图片"));
  for (const key of ["prompt", "markers", "source"] as const) result[key] = p[key].trim();
  if (!result.prompt || !p.episode) throw Error(tr("请先填写创作描述"));
  if (result.prompt.length > 8000 || p.markers.length > 3000 || p.source.length > 2000)
    throw Error(tr("请缩短指令、拍点或来源链接"));
  if (
    !Number.isInteger(p.frames) ||
    p.frames < 1 ||
    p.frames > 3600 ||
    !Number.isInteger(p.seed) ||
    p.seed < 0 ||
    p.seed > 2147483647 ||
    !Number.isInteger(p.steps) ||
    p.steps < 0 ||
    p.steps > 100 ||
    !Number.isFinite(p.cfg) ||
    p.cfg < 0 ||
    p.cfg > 30
  )
    throw Error(tr("请核对帧数、种子、步数和 CFG"));
  if (!/^\d{3,4}x\d{3,4}$/.test(p.size)) throw Error(tr("请填写生成尺寸，例如 736x1280"));
  return result;
}

export function mediaName(desk: Desk, path: string) {
  const file = path.split("/").pop() || path;
  const normalized = /^motion-[0-9a-f]{64}\.mp4$/.test(file);
  const short = file.replace(/^(?:motion-)?([a-f0-9]{6})[a-f0-9]{26,58}(?=\.)/, "$1");
  const label = desk.shots?.find((shot) => shot.generated_assets?.video_clip === path)?.note;
  const name = desk.media_names?.[path] || (label && /\.(mp4|mov|m4v)$/i.test(label) ? label : undefined);
  if (name && /^E\d+U\d+[.]/i.test(file)) return name;
  return (
    (normalized ? tr("动作片") + " 24 fps · " : "") + (name ? name + " · " + short.split(".")[0] : short)
  );
}

export function generationPrompt(plan: Plan, include = false) {
  return include && plan.markers?.trim() ? plan.prompt + "\n\n" + plan.markers.trim() : plan.prompt;
}

export function unitText(p: Plan, desk: Desk) {
  const a = desk.actors[p.actor];
  const variant = Object.entries(a?.derivatives || {}).find(
    ([, x]) => x.character_sheet && x.character_sheet === p.slots.body,
  )?.[0];
  if (!a?.character_sheet || a.character_sheet !== p.slots.face) return p.prompt;
  return (
    (variant ? "@[" + p.actor + "/" + variant + "] 的身形，面部参照 " : "") +
    "@[" +
    p.actor +
    "]。" +
    p.prompt
  );
}

export const topics: Record<string, string> = {
  参考跟拍: "与 <Video 1> 的动作、重心和节奏同步，保留表情变化和原曲。",
  生活分享: "用生活细节开场，边整理物品边看向镜头。",
  知识教程: "先展示结果，再逐步演示关键步骤，留出观察细节的时间。",
  创意动画: "从轮廓到细节逐步展开，保持主体和配色连贯。",
  口播: "直视镜头，按参考声线自然说出以下台词，保留呼吸和停顿。",
  剧情模仿: "先交代情境，短暂停顿后用表情完成反转。",
  音乐短片: "动作随音乐起伏，长镜头，保留情绪停顿。",
  商品展示: "展示外观、细节和实际使用过程，保持包装与文字一致。",
  自由创作: "",
};
