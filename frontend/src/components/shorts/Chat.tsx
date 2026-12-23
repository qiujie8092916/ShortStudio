import { Link as StudioLink } from "wouter";
import { NativeSelect } from "@/components/ui/native-select";

import { Textarea } from "@/components/ui/textarea";
import { editInstruction, proposedEdit } from "./assistantEdit";
import { tr } from "@/i18n/studioText";
import { SnippetPicker } from "./PersonalPrompts";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearch } from "wouter";
import { replaceParams } from "./location";
import { MessageSquarePlus, Send, TextQuote, ArrowDownToLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { errMsg } from "@/utils/async";
import { api, duration, pictureMap, pictures } from "./model";
import { API } from "@/api";
import { versionsFor } from "./model";
import { takeLabel } from "./cutModel";
import type { EditTimelineReadout } from "@/types/edit-timeline";
import { contextText } from "./editor";
import { post, useLoad, type Studio } from "./studio";

type Thread = { id: string; messages: { role: string; text: string }[] };
function displayMessage(m: Thread["messages"][number]) {
  if (m.role === "user") {
    const instruction = editInstruction("");
    return m.text.endsWith(instruction) ? m.text.slice(0, -instruction.length) : m.text;
  }
  const patch = proposedEdit(m.text);
  return patch ? [patch.prompt, patch.markers].filter(Boolean).join("\n\n") : m.text;
}
type History = { provider: string; threads: Thread[]; new_id: string };
const fields = {
  shot: "指令和类型",
  specs: "规格和参考用途",
  beats: "拍点和动作",
  neighbors: "相邻片段",
  actor: "人物设定",
  memory: "作品备忘",
};
const intents = [
  "润色当前内容，直接返回可用的创作描述。",
  "检查相邻片段的动作、光线和叙事衔接，提出修改建议。",
  "根据节奏设计分段动作，标注对应时间。",
];

// Keep the request and the draft alive when a dock becomes a sheet or changes layout.
export function useConversation(s: Studio, enabled: boolean) {
  const [editing, mode] = useState(false);
  const live = useRef(s);
  useEffect(() => {
    live.current = s;
  }, [s]);
  const [undo, record] = useState<{ before: Studio["plan"]; after: Studio["plan"] }>();
  function revert() {
    if (
      undo &&
      s.plan.unit === undo.before.unit &&
      s.plan.episode === undo.before.episode &&
      s.plan.prompt === undo.after.prompt &&
      s.plan.markers === undo.after.markers
    ) {
      s.patch({ prompt: undo.before.prompt, markers: undo.before.markers });
      record(undefined);
      setStatus(tr("已撤销"));
    } else setStatus(tr("草稿已更改，未自动覆盖"));
  }
  const [retry, setRetry] = useState(0);
  const { data: initial, error } = useLoad<History>(enabled ? api(s.project) + "/text-chat" : "", retry);
  const key = JSON.stringify(["studio.chat", s.info.draft_scope, s.project]);
  const [updates, setThreads] = useState<Thread[]>();
  const threads = updates ?? initial?.threads ?? [];
  const chatLink = new URLSearchParams(useSearch()).get("chat");
  const [localId, setId] = useState(() => sessionStorage.getItem(key));
  const linked = chatLink && chatLink !== "1" ? chatLink : null;
  const id = linked ?? localId;
  const current = threads.find((t) => t.id === (id ?? threads[0]?.id));
  const [blank, setBlank] = useState<string>();
  const stored = (next: string) => sessionStorage.getItem(key + next) || "";
  const [draft, setQuestion] = useState<string>();
  const question = draft ?? stored(current?.id || "");
  const [previous, setPrevious] = useState(id);
  if (id !== previous) {
    setPrevious(id);
    setQuestion(undefined);
  }
  const invalidLink = !!initial && !!linked && !current;
  if (invalidLink && localId !== "") setId("");
  useEffect(() => {
    if (invalidLink) replaceParams({ chat: undefined });
  }, [invalidLink]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  function change(text: string) {
    setQuestion(text);
    const slot = key + (current?.id || "");
    try {
      if (text) sessionStorage.setItem(slot, text);
      else sessionStorage.removeItem(slot);
    } catch {
      setStatus(tr("会话草稿暂存失败，切换作品前请复制文字"));
    }
  }
  function switchTo(next: string) {
    sessionStorage.setItem(key, next);
    setId(next);
    replaceParams({ chat: next || undefined });
    setQuestion(stored(next));
    setStatus("");
  }
  async function send() {
    if (!question.trim() || busy || !initial?.provider) return;
    const text = editing ? editInstruction(question.trim()) : question.trim();
    if (text.length > 8000) return setStatus(tr("超过 8000 字，请减少上下文"));
    if (editing && !confirm(tr("将输入框文字及最近五轮对话交给文字服务。回复仅可更新草稿描述和拍点，继续？")))
      return;
    const before = s.plan;
    const origin = location.pathname;
    setBusy(true);
    setStatus(tr("正在生成文字…"));
    const start = Date.now();
    try {
      const result = await post<Thread>(api(s.project) + "/text-chat", {
        text,
        thread: current?.id || blank || initial.new_id,
        revision: current?.messages.length || 0,
      });
      setThreads([result, ...threads.filter((t) => t.id !== result.id)]);
      if (!current)
        setBlank(
          Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, "0")).join(
            "",
          ),
        );
      change("");
      setId(result.id);
      if (origin === location.pathname) replaceParams({ chat: result.id });
      sessionStorage.setItem(key, result.id);
      setStatus(tr("已保存 · ") + ((Date.now() - start) / 1000).toFixed(1) + tr(" 秒"));
      if (editing) {
        const last = result.messages.at(-1);
        const patch = last?.role === "assistant" ? proposedEdit(last.text) : null;
        if (!patch) setStatus(tr("回复不符合草稿格式，未执行"));
        else if (
          live.current.plan !== before ||
          live.current.busy ||
          live.current.review ||
          live.current.selected
        )
          setStatus(tr("草稿已更改，未自动覆盖"));
        else {
          live.current.patch(patch);
          record({ before, after: { ...before, ...patch } });
          setStatus(tr("已更新草稿，尚未保存"));
        }
      }
    } catch (e) {
      setStatus(tr(errMsg(e)));
    } finally {
      setBusy(false);
    }
  }

  return {
    editing,
    mode,
    revert,
    undo,
    initial,
    error,
    refresh: () => setRetry(retry + 1),
    send,
    change,
    switchTo,
    threads,
    current,
    question,
    busy,
    status,
    setStatus,
  };
}
export function Chat({
  s,
  apply,
  visible,
  session,
}: {
  s: Studio;
  apply: (text: string) => void;
  visible: boolean;
  session: ReturnType<typeof useConversation>;
}) {
  const { plan, group, shot } = s;
  const {
    initial,
    error,
    refresh,
    send,
    change,
    switchTo,
    threads,
    current,
    question,
    busy,
    status,
    setStatus,
  } = session;
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const memoryKey = "studio.memory." + s.info.draft_scope + "." + s.project;
  const [memory, remember] = useState(() => localStorage.getItem(memoryKey) || "");
  const [options, setOptions] = useState<string[]>(["shot"]);
  const [intent, setIntent] = useState("");
  const [expanded, expand] = useState(false);
  const actor = s.desk.actors[plan.actor];
  const timelineId = new URLSearchParams(location.search).get("tl");
  const request = useMemo(
    () => (expanded && timelineId ? { project: s.project, timelineId } : null),
    [expanded, s.project, timelineId],
  );
  const [result, settle] = useState<{
    request: typeof request;
    cut?: EditTimelineReadout;
    failure?: string;
  }>();
  const { cut, failure } = result?.request === request ? result : {};
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    void API.getEditTimeline(request.project, request.timelineId, { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) settle({ request, cut: result });
      })
      .catch((e) => {
        if (!controller.signal.aborted) settle({ request, failure: tr(errMsg(e)) });
      });
    return () => controller.abort();
  }, [request]);
  const selected = timelineId ? undefined : s.selected;
  const versions = versionsFor(s.versions, s.plan);
  const context =
    timelineId && cut?.timeline.id === timelineId
      ? [
          tr("剪辑方案") + " · " + cut.timeline.name + " #" + cut.revision,
          ...cut.clips.map(
            (clip, i) =>
              i +
              1 +
              ". " +
              clip.unit_id +
              " · " +
              (takeLabel(s.versions, cut.timeline.episode, clip) || tr("当前剪辑素材")) +
              " · " +
              clip.start.toFixed(2) +
              " s + " +
              clip.duration.toFixed(2) +
              " s",
          ),
        ].join("\n")
      : selected
        ? tr("正在预览") +
          " V" +
          (versions.length - versions.findIndex((v) => v.id === selected.id)) +
          " · " +
          selected.plan.prompt
        : "";
  const pos = shot ? group.indexOf(shot) : group.length;
  useEffect(() => {
    if (visible && log.current) log.current.scrollTop = Number.MAX_SAFE_INTEGER;
  }, [visible, current]);
  function include() {
    const text = contextText({
      intent,
      shot: options.includes("shot") && [tr(plan.scene), plan.prompt].join(" · "),
      specs: options.includes("specs") && [duration(plan), pictureMap(plan)].join(" "),
      beats: options.includes("beats") && plan.markers,
      neighbors:
        options.includes("neighbors") &&
        [group[pos - 1], group[pos + 1]]
          .filter(Boolean)
          .map((x) => String(group.indexOf(x) + 1) + " " + x.text)
          .join("\n"),
      actor:
        options.includes("actor") &&
        [
          actor?.description,
          actor?.voice_style,
          actor?.studio_profile?.identity,
          actor?.studio_profile?.personality,
          actor?.studio_profile?.style,
          actor?.studio_profile?.changes,
        ]
          .filter(Boolean)
          .join("\n"),
    });
    const combined = [
      question,
      options.includes("source") ? context : "",
      options.includes("memory") ? memory : "",
      text,
    ]
      .filter(Boolean)
      .join("\n");
    if (combined.length > 8000) return setStatus(tr("超过 8000 字，请减少上下文"));
    change(combined);
    expand(false);
    input.current?.focus();
  }
  if (error)
    return (
      <div className="p-4">
        {error}
        <Button onClick={refresh}>{tr("重试")}</Button>
      </div>
    );
  if (!initial) return <p className="p-4">{tr("正在读取会话…")}</p>;
  return (
    <div className="st-conversation flex h-full min-h-0 flex-col" aria-busy={busy}>
      <div className="flex items-center gap-2 border-b p-3">
        <NativeSelect
          className="st-field flex-1"
          aria-label={tr("当前会话")}
          disabled={busy}
          value={current?.id || ""}
          onChange={(e) => switchTo(e.target.value)}
        >
          <option value="">{tr("新会话")}</option>
          {threads.map((t) => (
            <option key={t.id} value={t.id}>
              {t.messages[0]?.text.slice(0, 26)}
            </option>
          ))}
        </NativeSelect>
        <Button
          variant="outline"
          size="icon"
          disabled={busy}
          aria-label={tr("新会话")}
          title={tr("新会话")}
          onClick={() => switchTo("")}
        >
          <MessageSquarePlus />
        </Button>
      </div>
      <div className="flex items-center justify-between gap-2 border-b px-3 py-2 text-xs">
        <NativeSelect
          className="min-w-0 bg-background"
          aria-label={tr("工作模式")}
          disabled={busy}
          value={session.editing ? "edit" : "text"}
          onChange={(e) => session.mode(e.target.value === "edit")}
        >
          <option value="text">{tr("文字助手")}</option>
          <option value="edit">{tr("自动编辑草稿")}</option>
        </NativeSelect>
        {session.undo && (
          <Button size="xs" variant="secondary" onClick={session.revert}>
            {tr("撤销")}
          </Button>
        )}
        <Link
          className="text-primary underline"
          href="/assistant"
          onClick={(e) => {
            if (!confirm(tr("工程助手具有独立工具权限，会话不会自动转移。继续？"))) e.preventDefault();
          }}
        >
          {tr("工程助手与工具")} ↗
        </Link>
      </div>
      {session.editing && (
        <p className="px-3 pt-2 text-xs text-muted-foreground">
          {tr("仅编辑描述和拍点。请手动加入上下文，核对后发送。")}
        </p>
      )}
      <div
        ref={log}
        className="relative min-h-0 flex-1 space-y-4 overflow-auto p-4"
        role="log"
        aria-label={tr("对话记录")}
      >
        {!current && (
          <div className="mt-6 text-center text-muted-foreground">
            <TextQuote className="mx-auto mb-3 size-7 text-primary" />
            {tr("输入创作想法，或加入当前内容文字")}
          </div>
        )}
        {current?.messages.map((m, i) => (
          <article key={i} className={m.role === "user" ? "ml-6 rounded-xl bg-primary/10 p-3" : "pr-3"}>
            <strong className="text-xs text-muted-foreground">
              {m.role === "user" ? tr("你") : tr("创作助手")}
            </strong>
            <p className="my-1 whitespace-pre-wrap leading-6 [overflow-wrap:anywhere]">{displayMessage(m)}</p>
            {m.role !== "user" && !proposedEdit(m.text) && (
              <Button
                variant="outline"
                className="mt-2"
                size="sm"
                disabled={!!s.busy || !plan.episode}
                onClick={() => apply(m.text)}
              >
                <ArrowDownToLine />
                {tr("填入创作描述")}
              </Button>
            )}
          </article>
        ))}
      </div>
      <div className="relative st-compose max-h-[66%] shrink-0 space-y-2 overflow-auto border-t p-3">
        <div className="flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" aria-expanded={expanded} onClick={() => expand(!expanded)}>
            <TextQuote />
            {tr("加入上下文")}
            {s.multipart && " · " + s.target}
          </Button>
          <SnippetPicker value={question} change={change} disabled={busy} />
        </div>
        {expanded && (
          <div className="space-y-2 rounded-lg bg-muted p-3">
            <label className="text-xs">
              {tr("作品备忘")} · {tr("仅本机保存，勾选后才加入")}
              <Textarea
                className="st-field"
                maxLength={1500}
                value={memory}
                onChange={(e) => {
                  remember(e.target.value);
                  localStorage.setItem(memoryKey, e.target.value);
                }}
              />
            </label>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {failure && timelineId && <p role="alert">{failure}</p>}
              {Object.entries({
                ...fields,
                ...(context ? { source: timelineId ? "剪辑方案" : "正在预览" } : {}),
              }).map(([k, label]) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={options.includes(k)}
                    onChange={(e) =>
                      setOptions(e.target.checked ? [...options, k] : options.filter((x) => x !== k))
                    }
                  />{" "}
                  {tr(label)}
                </label>
              ))}
            </div>
            <NativeSelect
              className="st-field"
              aria-label={tr("创作任务")}
              value={intent}
              onChange={(e) => setIntent(e.target.value)}
            >
              <option value="">{tr("自定义任务")}</option>
              {intents.map((t) => (
                <option key={t} value={tr(t)}>
                  {tr(t)}
                </option>
              ))}
            </NativeSelect>
            <Button variant="outline" size="sm" disabled={busy} onClick={include}>
              {tr("加入输入框预览")}
            </Button>
          </div>
        )}
        <Textarea
          className="st-field"
          rows={4}
          ref={input}
          aria-label={tr("发送内容")}
          maxLength={8000}
          placeholder={tr("输入消息，Ctrl + Enter 发送")}
          value={question}
          disabled={busy}
          onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {initial.provider ? (
              initial.provider +
              tr(" · 仅文字及最近 5 轮") +
              (plan.motion || plan.voice || pictures(plan).length ? tr("，不发送图片、视频和音频") : "")
            ) : (
              <StudioLink className="text-primary underline" href="/settings?section=default-models">
                {tr("连接文字助手")}
              </StudioLink>
            )}
          </span>
          <Button disabled={busy || !question.trim() || !initial.provider} onClick={() => void send()}>
            <Send />
            {tr("发送")}
          </Button>
        </div>
        <p role="status" className="text-xs empty:hidden">
          {status}
        </p>
      </div>
    </div>
  );
}
