import { useLocation, useSearch } from "wouter";
import { editScope } from "./cutModel";
import { creationLocation, replaceParams } from "./location";
import { useTasksStore } from "@/stores/tasks-store";
import { tr } from "@/i18n/studioText";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { API_BASE, requestJson, withAuth, throwIfNotOk, postFileUpload } from "@/api/transport";
import { errMsg } from "@/utils/async";
import {
  framesFor,
  api,
  initialPlan,
  payload,
  running,
  restorePlan,
  unitText,
  type Desk,
  type Overview,
  type Plan,
  type Version,
} from "./model";
import { scratchpad, validateRequest } from "./editor";

export const post = <T = unknown>(path: string, data?: unknown, method = "POST") =>
  requestJson<T>(path, { method, body: JSON.stringify(data) });

export async function media(project: string, path: string, signal?: AbortSignal) {
  const url = api(project) + "/media?path=" + encodeURIComponent(path);
  const res = await fetch(API_BASE + url, withAuth(url, { signal }));
  await throwIfNotOk(res, tr("无法读取素材"));
  return res.blob();
}
// Only reuse a blob after the server has renewed the user's version-specific grant.
const buffered = new Map<string, Blob>();
const budget = 96 * 1024 * 1024;
async function fullPreview(source: string, signal: AbortSignal, retry: boolean) {
  const cached = buffered.get(source);
  if (cached && !retry) return cached;
  const response = await fetch(source, { signal, cache: retry ? "reload" : "default" });
  await throwIfNotOk(response, tr("无法读取素材"));
  const blob = await response.blob();
  if (!signal.aborted && blob.size <= budget) {
    buffered.set(source, blob);
    let bytes = Array.from(buffered.values()).reduce((sum, item) => sum + item.size, 0);
    for (const [key, item] of buffered) {
      if (bytes <= budget) break;
      bytes -= item.size;
      buffered.delete(key);
    }
  }
  return blob;
}

type MediaSource = { url?: string; captions?: string; error?: string; status?: string };
export function useMedia(project: string, path?: string, attempt = 0, quality = "original", full = false): MediaSource {
  const [item, setItem] = useState<MediaSource & { key: string }>();
  const key = JSON.stringify([project, path, attempt, quality, full]);
  useEffect(() => {
    if (!path) return;
    const abort = new AbortController();
    let url: string;
    if (/\.(mp4|mov|webm|mp3|m4a|wav)$/i.test(path)) {
      const signal = abort.signal;
      let timer: ReturnType<typeof setTimeout>;
      const load = async () => {
          const endpoint = api(project) + "/playback?path=" + encodeURIComponent(path);
          const result = await requestJson<{ url: string; state?: string; subtitles_webvtt?: string }>(
            endpoint + (quality === "original" ? "" : "&quality=" + quality), { method: "POST", signal });
          if (signal.aborted) return;
          if (result.state === "pending") {
            setItem({ key, status: tr("正在准备预览…") });
            timer = setTimeout(run, 1200);
            return;
          }
          if (!result.url) throw new Error(tr("预览生成失败，请切换原画"));
          let source = result.url;
          if (full) {
            setItem({ key, status: tr("正在完整加载…") });
            const blob = await fullPreview(source, signal, attempt > 0);
            if (signal.aborted) return;
            url = URL.createObjectURL(blob);
            source = url;
          }
          if (abort.signal.aborted) return;
          const captions = result.subtitles_webvtt
            ? "data:text/vtt;charset=utf-8," + encodeURIComponent(result.subtitles_webvtt)
            : undefined;
          setItem({ key, url: source, captions });
      };
      function run() {
        void load().catch((e) => {
          if (!signal.aborted) setItem({ key, error: tr(errMsg(e)) });
        });
      }
      run();
      return () => {
        abort.abort();
        clearTimeout(timer);
        if (url) URL.revokeObjectURL(url);
      };
    }
    void media(project, path, abort.signal)
      .then((blob) => {
        if (abort.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setItem({ key, url });
      })
      .catch((error) => {
        if (!abort.signal.aborted) setItem({ key, error: tr(errMsg(error)) });
      });
    return () => {
      abort.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [project, path, key, quality, full, attempt]);
  return item?.key === key ? item : {};
}

export function useLoad<T>(path: string, revision = 0): { data?: T; error?: string } {
  const [state, setState] = useState<{ path: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!path) return;
    const abort = new AbortController();
    requestJson<T>(path, { signal: abort.signal })
      .then((data) => {
        if (!abort.signal.aborted) setState({ path, data });
      })
      .catch((error) => {
        if (!abort.signal.aborted) setState({ path, error: tr(errMsg(error)) });
      });
    return () => abort.abort();
  }, [path, revision]);
  return state?.path === path ? state : {};
}

export const clipAccept = ".mp4,.mov,.m4v";
export function inspectVideo(file: File): Promise<{ seconds: number; width: number; height: number }> {
  if (
    !clipAccept.split(",").some((ext) => file.name.toLowerCase().endsWith(ext)) ||
    file.size > 200 * 1024 * 1024
  ) {
    return Promise.reject(Error(tr("仅支持 MP4、MOV、M4V，最大 200 MiB。")));
  }
  return new Promise((resolve, reject) => {
    const el = document.createElement("video");
    const url = URL.createObjectURL(file);
    const timer = setTimeout(done, 15000);
    function done() {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      el.onerror = el.onloadedmetadata = null;
      if (el.videoWidth && Number.isFinite(el.duration) && el.duration > 0)
        resolve({ seconds: el.duration, width: el.videoWidth, height: el.videoHeight });
      else reject(Error(tr("无法读取视频时长，请检查文件格式")));
    }
    el.onloadedmetadata = el.onerror = done;
    el.preload = "metadata";
    el.src = url;
  });
}
export type Studio = ReturnType<typeof useStudio>;

// The route owns one instance per project. Only explicit save/render commits edits.
export function useStudio(project: string, info: Overview, initial: Desk, records: Version[]) {
  const endpoint = api(project);
  const [desk, setDesk] = useState(initial);
  const [versions, setVersions] = useState(() =>
    records.map((v) => ({ ...v, plan: restorePlan(v.plan, initial) })),
  );
  const [start] = useState(() => creationLocation(project, initial, versions));
  const [selected, select] = useState<Version | undefined>(start?.take);
  const [busy, setBusy] = useState("");
  const [message, tell] = useState(() =>
    start?.missing ? tr("链接中的片段或版本已不可用，请核对当前内容。") : "",
  );
  const [error, fail] = useState("");
  const [review, setReview] = useState<Plan>();
  const [unsafe, setUnsafe] = useState(false);
  function load(work: Desk, episode: number, id?: string, list = versions) {
    const shot = work.shots.find((s) => s.episode === episode && s.unit_id === id);
    const base = initialPlan(work, info, episode, shot, list);
    const pad = scratchpad(sessionStorage, info.draft_scope);
    const cached = pad.open(project, episode, shot?.unit_id, base, shot?.edit_revision);
    return {
      pad,
      plan: cached ? restorePlan({ ...base, ...cached, episode, unit: shot?.unit_id }, work) : base,
      dirty: !!cached,
    };
  }
  const [edit, setEdit] = useState(() => {
    if (start?.shot) return load(initial, start.shot.episode, start.shot.unit_id);
    const id = sessionStorage.getItem("shorts.unit." + project);
    const previous = initial.shots.find((s) => s.unit_id === id);
    const last = Number(sessionStorage.getItem("shorts.episode." + project));
    const group = previous?.episode ?? (initial.episodes.includes(last) ? last : initial.episodes[0] || 0);
    return load(
      initial,
      group,
      id === "new"
        ? undefined
        : (previous?.unit_id ?? initial.shots.find((s) => s.episode === group)?.unit_id),
    );
  });
  const { plan, dirty, pad } = edit;
  const shot = desk.shots.find((s) => s.unit_id === plan.unit);
  const grid = info.capabilities[plan.engine];
  const group = desk.shots.filter((s) => s.episode === plan.episode);
  const multipart = editScope(desk, group.length, !!plan.unit);
  const clipNumber = (index: number) => String(index + 1).padStart(2, "0");
  const target = multipart ? tr("片段 ") + clipNumber(shot ? group.indexOf(shot) : group.length) : tr("作品");
  const applyLabel = multipart
    ? tr("用于片段 ") + clipNumber(shot ? group.indexOf(shot) : group.length)
    : tr("用于作品");
  useEffect(() => {
    localStorage.setItem("shorts.last", project);
    sessionStorage.setItem("shorts.unit." + project, plan.unit || "new");
    sessionStorage.setItem("shorts.episode." + project, String(plan.episode));
  }, [project, plan.unit, plan.episode]);
  useEffect(() => {
    if (!unsafe && !busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsafe, busy]);

  // Only apply an incoming link once. A local selection updates this history
  // entry instead of navigating or opening the draft a second time.
  const [route] = useLocation();
  const search = useSearch();
  const applied = useRef(start?.key);
  const writing = useRef(false);
  const writeSelection = useEffectEvent(() => {
    if (!creationLocation(project, desk, versions)) return;
    writing.current = true;
    try {
      replaceParams({ clip: plan.unit, review: selected?.id });
      applied.current = creationLocation(project, desk, versions)?.key;
    } finally {
      writing.current = false;
    }
  });
  const onNavigation = useEffectEvent(() => {
    if (writing.current) return;
    const link = creationLocation(project, desk, versions);
    if (!link) {
      applied.current = undefined;
      return;
    }
    if (link.key !== applied.current) {
      applied.current = link.key;
      if (link.missing) tell(tr("链接中的片段或版本已不可用，请核对当前内容。"));
      if (link.shot && (link.shot.unit_id !== plan.unit || link.take?.id !== selected?.id)) {
        if (!busy && (!unsafe || confirm(tr("暂存失败，离开将丢失修改。继续吗？")))) {
          if (link.shot.unit_id !== plan.unit) {
            setEdit(load(desk, link.shot.episode, link.shot.unit_id));
            setUnsafe(false);
          }
          select(link.take);
          fail("");
          return;
        }
      }
    }
    writeSelection();
  });
  useEffect(() => {
    const events = ["popstate", "pushState", "replaceState"];
    const navigate = () => onNavigation();
    for (const name of events) window.addEventListener(name, navigate);
    return () => {
      for (const name of events) window.removeEventListener(name, navigate);
    };
  }, []);
  useEffect(() => {
    writeSelection();
  }, [route, search, project, plan.unit, selected?.id]);

  const generation = useRef(0);
  async function refresh() {
    const turn = ++generation.current;
    const list = await requestJson<Version[]>(endpoint + "/versions");
    if (turn === generation.current)
      setVersions(list.map((v) => ({ ...v, plan: restorePlan(v.plan, desk) })));
  }
  const pollVersions = useEffectEvent(refresh);
  const polling = versions.some(running);
  const wasRunning = useRef(false);
  useEffect(() => {
    if (wasRunning.current && !polling) void useTasksStore.getState().refreshTasks();
    wasRunning.current = polling;
  }, [polling]);
  useEffect(() => {
    if (!polling) return;
    let done = false;
    let timer: number;
    const next = () => {
      timer = window.setTimeout(() => {
        void pollVersions()
          .catch((e: unknown) => {
            if (!done) fail(tr(errMsg(e)));
          })
          .finally(() => {
            if (!done) next();
          });
      }, 3000);
    };
    next();
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [polling, endpoint]);
  const deskRevision = useRef(0);
  async function reload() {
    const turn = ++deskRevision.current;
    const work = await requestJson<Desk>(endpoint);
    if (turn === deskRevision.current) setDesk(work);
    return work;
  }
  async function run(label: string, action: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    fail("");
    tell("");
    try {
      await action();
    } catch (e) {
      fail(tr(errMsg(e)));
    } finally {
      setBusy("");
    }
  }
  function choose(episode: number, id?: string, work = desk) {
    if (unsafe && !confirm(tr("暂存失败，离开将丢失修改。继续吗？"))) return;
    setEdit(load(work, episode, id));
    select(undefined);
    setUnsafe(false);
    fail("");
    tell("");
  }
  function patch(change: Partial<Plan>) {
    const updated = { ...plan, ...change, unit: plan.unit, episode: plan.episode };
    if (change.motion !== undefined && plan.motion !== change.motion) select(undefined);
    tell("");
    fail("");
    try {
      setEdit({ pad, plan: updated, dirty: pad.change(updated) });
      setUnsafe(false);
    } catch {
      setEdit({ pad, plan: updated, dirty: true });
      setUnsafe(true);
    }
  }
  function reset() {
    if (!confirm(tr("放弃当前未保存的修改？"))) return;
    pad.clear();
    setUnsafe(false);
    setEdit(load(desk, plan.episode, plan.unit));
    tell("");
    fail("");
  }
  function check() {
    try {
      const draft = payload(plan);
      validateRequest(draft, grid);
      if (draft.images.some((path) => !desk.media.includes(path)))
        throw Error(tr("参考图文件缺失，请在资产中重新选择"));
      fail("");
      setReview(draft);
    } catch (e) {
      fail(tr(errMsg(e)));
    }
  }
  function save(launch?: Plan, includeMarkers = false) {
    setReview(undefined);
    return run(launch ? tr("正在保存并提交…") : tr("正在保存…"), async () => {
      const p = launch ?? payload(plan);
      const update = {
        prompt: unitText(p, desk),
        duration_seconds: Math.round(p.frames / p.fps) || 1,
        note: shot?.note || p.scene,
      };
      const created = p.unit
        ? undefined
        : await post<{ unit_id: string; revision: string }>(
            endpoint + "/episodes/" + p.episode + "/units",
            update,
          );
      const unit = created?.unit_id ?? p.unit;
      const revision = created?.revision ?? pad.revision;
      if (!unit || !revision) throw Error(tr("已保存，请刷新作品"));
      const saved = { ...p, unit };
      // Keep the assigned unit even when the second write fails, so retry cannot duplicate it.
      if (!p.unit) {
        const next = scratchpad(sessionStorage, info.draft_scope);
        next.open(project, p.episode, unit, {}, revision);
        setEdit({ plan: saved, pad: next, dirty: true });
        try {
          next.change(saved);
          pad.clear();
        } catch {
          setUnsafe(true);
        }
      }
      await post(endpoint + "/draft", { plan: saved, revision, update }, "PUT");
      const work = await reload();
      if (!work.shots.some((s) => s.unit_id === unit)) throw Error(tr("已保存，请刷新作品"));
      const next = load(work, p.episode, unit);
      next.pad.clear();
      pad.clear();
      setEdit(load(work, p.episode, unit));
      setUnsafe(false);
      tell(tr("草稿已保存"));
      if (launch) {
        await post(endpoint + "/render" + (includeMarkers ? "?include_markers=true" : ""), saved);
        tell("");
        void useTasksStore.getState().refreshTasks();
        await refresh();
      }
    });
  }
  function upload(file: File, onImported: (path: string) => void) {
    return run(tr("正在导入…"), async () => {
      const { path } = await postFileUpload<{ path: string }>(endpoint + "/import", file);
      await reload();
      tell(tr("已导入 ") + file.name + tr("，请选择用途"));
      onImported(path);
    });
  }
  async function importClip(file: File, editTimeline: (unit: string, take: null) => void) {
    if (unsafe || dirty) {
      fail(tr("请先保存或放弃修改"));
      return;
    }
    if (!plan.episode) return;
    return run(tr("正在导入…"), async () => {
      const { seconds } = await inspectVideo(file);
      const unit = await uploadClip(project, plan.episode, file, seconds);
      const work = await reload();
      choose(plan.episode, unit.unit_id, work);
      editTimeline(unit.unit_id, null);
    });
  }
  function analyse() {
    return run(tr("正在分析音轨…"), async () => {
      const r = await post<{ motion: string; seconds: number; audio: boolean; beats: number[] }>(
        endpoint + "/motion?path=" + encodeURIComponent(plan.motion),
      );
      await reload();
      const frames = framesFor(r.seconds, grid);
      const replace =
        r.beats.length &&
        (!plan.markers.trim() || confirm(tr("用建议拍点替换现有时间点与动作？取消可保留原文。")));
      patch({
        motion: r.motion,
        frames,
        audio: r.audio ? "forced" : "none",
        ...(replace ? { markers: r.beats.join(", ") } : {}),
      });
      const result = !r.audio
        ? tr("参考视频没有音轨，已选择静音")
        : !r.beats.length
          ? tr("未检测到明显拍点，可手动标记")
          : tr("已提取 ") + r.beats.length + tr(" 个低频峰值，请试听校正");
      tell(
        result +
          " · " +
          tr("按引擎帧步长对齐") +
          " " +
          r.seconds.toFixed(3) +
          " s → " +
          (frames / grid.fps).toFixed(3) +
          " s",
      );
    });
  }
  function publish(params: URLSearchParams, version = selected) {
    if (!version || dirty) return;
    const use = params.get("intent") !== "export";
    if (params.get("intent") === "use") params.set("keep_prompt", "true");
    if (
      use &&
      shot?.generated_assets?.video_clip &&
      !confirm(tr("替换当前画面？已有剪辑可能引用此素材，历史版本会保留。"))
    )
      return;
    return run(use ? tr("正在选用…") : tr("正在导出…"), async () => {
      await post(endpoint + "/publish/" + version.id + "?" + params.toString());
      await refresh();
      if (use) {
        const work = await reload();
        choose(plan.episode, plan.unit, work);
        tell(tr("已选用，可前往剪辑"));
      } else {
        tell(tr("已导出，请在导出面板下载"));
      }
    });
  }
  return {
    project,
    info,
    desk,
    versions,
    selected,
    select,
    busy,
    message,
    tell,
    error,
    fail,
    review,
    setReview,
    unsafe,
    plan,
    dirty,
    shot,
    grid,
    group,
    multipart,
    target,
    applyLabel,
    refresh,
    reload,
    run,
    choose,
    patch,
    reset,
    check,
    save,
    upload,
    importClip,
    analyse,
    publish,
  };
}

export async function uploadClip(project: string, episode: number, file: File, seconds: number) {
  const base =
    "/projects/" + encodeURIComponent(project) + "/reference-videos/episodes/" + episode + "/units";
  const name = file.name.slice(0, 100);
  const { unit } = await post<{ unit: { unit_id: string } }>(base, {
    prompt: name,
    duration_seconds: Math.max(1, Math.round(seconds)),
    note: name,
  });
  try {
    await postFileUpload(base + "/" + unit.unit_id + "/upload-video", file);
  } catch (error) {
    // Only remove the empty unit just created for this import, never an accepted upload.
    const current = await requestJson<Desk>(api(project));
    const added = current.shots.find((x) => x.unit_id === unit.unit_id);
    if (added && !added.generated_assets?.video_clip && added.text === name) {
      await post(base + "/" + unit.unit_id, undefined, "DELETE");
    }
    throw error;
  }

  return unit;
}
