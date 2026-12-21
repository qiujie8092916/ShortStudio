import { tr } from "@/i18n/studioText";
import { useTranslation } from "react-i18next";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { replaceParams } from "./location";
import {
  ChartNoAxesColumn,
  Maximize2,
  Minimize2,
  Pin,
  PinOff,
  FolderOpen,
  MessageCircle,
  PanelLeftClose,
  PanelRightClose,
  PanelRightOpen,
  PencilLine,
  Scissors,
  Video,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useProjectsStore } from "@/stores/projects-store";
import { useLeaveGuard } from "@/components/shared/edit-unit/LeaveGuard";
import { errMsg } from "@/utils/async";
import { api, type Desk, pictures, type Plan, type Overview, type Version } from "./model";
import { useLoad, useStudio } from "./studio";
import { Projects } from "./Projects";
import { assetTypes } from "./Assets";
import { Activity } from "./Activity";
import { Chat, useConversation } from "./Chat";
import { Inspector, ConfirmRender } from "./Inspector";
import { DeliveryHistory } from "./Deliveries";
import { useCutEntry } from "./CutEntry";
import { Review } from "./Review";
import { BRAND, brandDocumentTitle } from "@/branding";
import { StudioRail } from "./Navigation";
import { Shots } from "./Shots";
import { layoutKey, arrange, defaults, readPreferences, type Preferences, type Dimension } from "./layout";
import { useRail } from "./rail";
import { Resize, useViewport } from "./Resize";
import { StudioContext } from "./StudioContext";

type Props = { project: string; children: ReactNode; actions?: ReactNode };
export function Workspace(props: Props) {
  useTranslation("studio");
  const { project } = props;
  const [attempt, retry] = useState(0);
  const info = useLoad<Overview>("/shorts", attempt);
  const desk = useLoad<Desk>(api(project), attempt);
  const versions = useLoad<Version[]>(api(project) + "/versions", attempt);
  const error = info.error || desk.error || versions.error;
  if (error)
    return (
      <main className="space-y-4 p-6">
        <p role="alert">{error}</p>
        <Button onClick={() => retry(attempt + 1)}>{tr("重试")}</Button>
        <Link className="text-primary" href="~/app/shorts">
          {tr("返回工作台")}
        </Link>
        {info.data && <Projects info={info.data} project={project} />}
      </main>
    );
  if (!info.data || !desk.data || !versions.data)
    return (
      <p role="status" className="p-6">
        {tr("正在打开作品…")}
      </p>
    );
  return <Loaded {...props} info={info.data} initial={desk.data} records={versions.data} />;
}
function Dock({
  side,
  inline,
  shown,
  title,
  close,
  children,
}: {
  side: "left" | "right";
  inline: boolean;
  shown: boolean;
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  if (inline)
    return (
      <aside aria-label={title} className={"st-dock st-" + side} hidden={!shown}>
        {children}
      </aside>
    );
  return (
    <Sheet
      open={shown}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <SheetContent side={side} showCloseButton={false} className="st-drawer max-w-[94vw]">
        <SheetTitle className="sr-only">{title}</SheetTitle>
        {children}
      </SheetContent>
    </Sheet>
  );
}
function Loaded({
  project,
  children,
  actions,
  info,
  initial,
  records,
}: Props & { info: Overview; initial: Desk; records: Version[] }) {
  const { i18n } = useTranslation("studio");
  const s = useStudio(project, info, initial, records);
  const [path, navigate] = useLocation();
  const editor = ["", "/", "/episodes"].includes(path);
  const { tell, message } = s;
  useEffect(() => {
    if (!editor) tell("");
  }, [path, editor, tell]);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => tell(""), 7000);
    return () => window.clearTimeout(timer);
  }, [message, tell]);
  const asset = assetTypes.some(([key]) => path === "/" + key);
  const assetsRevision = useProjectsStore((state) =>
    asset && state.currentProjectName === project ? state.currentProjectData : null,
  );
  const reloadDesk = useEffectEvent(() => {
    void s.reload().catch((error) => s.fail(tr(errMsg(error))));
  });
  useEffect(() => {
    if (assetsRevision) reloadDesk();
  }, [assetsRevision]);
  const refreshShared = useEffectEvent(() => {
    if (Object.values(s.desk.actors).some((person) => person.studio_group)) reloadDesk();
  });
  useEffect(() => {
    window.addEventListener("focus", refreshShared);
    return () => window.removeEventListener("focus", refreshShared);
  }, []);
  const { width, height } = useViewport();
  const [focus, setFocus] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    function updateViewport() {
      if (!viewport) return;
      const typing = viewport.scale === 1 && window.innerHeight - viewport.height > 120;
      setKeyboard(typing);
      if (typing)
        document.documentElement.style.setProperty("--studio-visual-height", viewport.height + "px");
      else document.documentElement.style.removeProperty("--studio-visual-height");
    }
    updateViewport();
    viewport.addEventListener("resize", updateViewport);
    return () => {
      viewport.removeEventListener("resize", updateViewport);
      document.documentElement.style.removeProperty("--studio-visual-height");
    };
  }, []);
  const key = layoutKey(info.draft_scope);
  const rail = useRail(width);
  const [initialLayout] = useState(() => {
    const prefs = readPreferences(key);
    const inline = arrange(width, height, prefs, editor, false, rail.width).inlineInspector;
    const openChat = new URLSearchParams(location.search).has("chat") && !(prefs.pinned && inline);
    return {
      prefs: openChat && editor ? { ...prefs, right: "chat" as const } : prefs,
      drawer: openChat && editor && !inline ? ("right" as const) : null,
      toolChat: openChat && !editor,
    };
  });
  const [prefs, store] = useState<Preferences>(initialLayout.prefs);
  const { right, pinned } = prefs;
  const search = useSearch();
  useEffect(() => {
    const key = "studio.resume." + info.draft_scope + "." + project;
    const params = new URLSearchParams(search);
    if (path.startsWith("/episodes/") && params.get("view") === "edit" && params.has("tl")) {
      const timeline = params.get("tl")!;
      if (/^\/episodes\/\d+$/.test(path) && /^[a-zA-Z0-9_-]+$/.test(timeline))
        localStorage.setItem(key, path + "?view=edit&tl=" + timeline);
    } else if (editor) {
      const clip = params.get("clip");
      localStorage.setItem(key, clip ? "/?clip=" + encodeURIComponent(clip) : "");
    }
  }, [path, search, editor, project, info.draft_scope]);
  const lastTool = useRef({ url: "/", label: tr("返回创作") });
  useEffect(() => {
    if (!asset)
      lastTool.current = {
        url: path + (search ? "?" + search : ""),
        label: editor
          ? tr("返回创作")
          : path.startsWith("/episodes/")
            ? tr("返回剪辑")
            : path === "/settings"
              ? tr("返回设置")
              : path === "/tasks"
                ? tr("返回任务")
                : path === "/usage"
                  ? tr("返回用量")
                  : tr("返回会话"),
      };
  }, [asset, editor, path, search, i18n.language]);
  const layout = arrange(
    width,
    height,
    s.multipart ? prefs : { ...prefs, left: null },
    editor,
    focus && editor,
    rail.width,
  );
  const { inlineLibrary, inlineInspector, sizes } = layout;
  const [drawer, show] = useState<"left" | "right" | null>(initialLayout.drawer);
  const [toolChat, setToolChat] = useState(initialLayout.toolChat);
  function update(changes: Partial<Preferences>) {
    store((old) => ({ ...old, ...changes }));
  }
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(prefs));
    } catch {
      /* Layout remains available in memory. */
    }
  }, [key, prefs]);
  const visibleLeft =
    s.multipart && editor && !focus && (layout.left || (!inlineLibrary && drawer === "left"));
  function closeLeft() {
    show(null);
    if (inlineLibrary) update({ left: null });
  }
  function resetLayout() {
    store(defaults);
    show(null);
    setFocus(false);
    setToolChat(false);
    setExpanded(false);
  }
  const inlineRight = editor ? inlineInspector : !layout.phone;
  const visibleRight = editor
    ? !focus && (layout.inspector || (!inlineInspector && drawer === "right"))
    : !pinned && toolChat;
  const compactChat = layout.bottom && asset && !expanded;
  const chatVisible =
    (layout.chat && !compactChat) || (!pinned && visibleRight && (!editor || right === "chat"));
  function grip(name: Dimension) {
    return <Resize name={name} bounds={sizes[name]} change={(value) => update({ [name]: value })} />;
  }
  const [hasChat, initChat] = useState(chatVisible);
  if (chatVisible && !hasChat) initChat(true);
  const [previousPath, setPreviousPath] = useState(path);
  if (previousPath !== path) {
    setPreviousPath(path);
    setExpanded(false);
    if (!editor) show(null);
  }
  const refreshVersions = useEffectEvent(() => {
    void s.refresh().catch((e) => s.fail(tr(errMsg(e))));
  });
  const wasEditor = useRef(editor);
  useEffect(() => {
    if (editor && !wasEditor.current) {
      reloadDesk();
      refreshVersions();
    }
    wasEditor.current = editor;
  }, [editor]);
  const title = info.projects.find((p) => p.name === project)?.title;
  useEffect(() => {
    document.title = (title || tr("作品")) + " · " + BRAND.name;
    return () => {
      document.title = brandDocumentTitle();
    };
  }, [title, i18n.language]);
  useLeaveGuard({
    dirty: s.unsafe,
    saving: !!s.busy,
    save: async () => {
      await s.save();
      return false;
    },
    title: tr("作品草稿"),
  });
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !editor ||
        e.isComposing ||
        e.defaultPrevented ||
        document.querySelector('[role="dialog"]:not([data-slot="sheet-content"]),dialog[open]')
      )
        return;
      if (e.key === "Escape" && focus) setFocus(false);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!s.busy && s.plan.episode) void s.save();
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [s, editor, focus]);
  function openShots() {
    setFocus(false);
    update({ left: "shots" });
    if (!editor) {
      show(null);
      navigate("/");
      return;
    }
    show(inlineLibrary ? null : "left");
  }
  function openAssets() {
    if (asset) return;
    setFocus(false);
    setExpanded(false);
    setToolChat(false);
    show(null);
    navigate("/characters");
  }
  function useAsset(change: Partial<Plan>) {
    const next = { ...s.plan, ...change };
    const paths = pictures(next).map((p) => p.path);
    if (!s.grid?.references) {
      s.fail(tr("请在创作页选择支持参考图的引擎"));
      return false;
    }
    if (paths.length > 6 || new Set(paths).size !== paths.length) {
      s.fail(
        paths.length > 6
          ? tr("当前内容最多 6 张图，请先移除部分已选图片")
          : tr("该图片已用于当前内容，请先移除重复项"),
      );
      return false;
    }
    s.patch(change);
    s.tell(tr("已应用，请核对后保存草稿"));
    openRight("prompt");
    return true;
  }
  function openRight(tab: "chat" | "prompt") {
    if (!editor && tab === "chat") {
      setToolChat(!toolChat);
      return;
    }
    setExpanded(false);
    if (!editor) navigate("/");
    setFocus(false);
    update({ right: tab });
    show(inlineInspector ? null : "right");
    setToolChat(false);
  }
  function closeRight() {
    if (!pinned) replaceParams({ chat: undefined });
    show(null);
    setToolChat(false);
    if (inlineInspector && editor) update({ right: null });
  }
  function pin() {
    setExpanded(false);
    show(null);
    setToolChat(false);
    setFocus(false);
    update({ pinned: !pinned, right: "prompt" });
  }
  function apply(text: string) {
    if (s.plan.prompt.trim() && !confirm(tr("替换当前创作描述？保存前不会修改已存内容。"))) return;
    s.patch({ prompt: text });
    openRight("prompt");
    requestAnimationFrame(() => document.getElementById("studio-prompt")?.focus());
  }
  const pinControl = (
    <Button
      size="icon"
      variant={pinned ? "secondary" : "ghost"}
      aria-label={tr("固定 AI 会话")}
      aria-pressed={pinned}
      title={pinned ? tr("取消固定 AI 会话") : tr("固定 AI 会话，与指令并排")}
      onClick={pin}
    >
      {pinned ? <PinOff /> : <Pin />}
    </Button>
  );
  const close = (
    <Button size="icon" variant="ghost" aria-label={tr("收起右侧面板")} onClick={closeRight}>
      {inlineRight ? <PanelRightClose /> : <X />}
    </Button>
  );
  const session = useConversation(s, hasChat || chatVisible);
  const chat =
    hasChat || chatVisible ? <Chat session={session} s={s} apply={apply} visible={chatVisible} /> : null;
  const inspector = <Inspector s={s} openAssets={openAssets} />;
  const warning = s.busy || s.error || (s.unsafe ? tr("暂存失败，请立即保存草稿") : "");
  const mobileNotice = drawer && warning && (
    <div role="alert" className="border-b bg-muted p-3">
      {warning}
    </div>
  );
  const cut = useCutEntry(s, navigate);
  return (
    <StudioContext.Provider
      value={{
        studio: s,
        resetLayout,
        useAsset,
        back: () => navigate(lastTool.current.url || "/"),
        backLabel: lastTool.current.label,
      }}
    >
      {cut.dialog}
      <div
        className="@container/studio st-workspace flex h-dvh flex-col overflow-hidden bg-background text-sm text-foreground"
        style={
          {
            "--library": sizes.library.value + "px",
            "--inspector": (editor ? sizes.inspector.value : sizes.conversation.value) + "px",
            "--conversation": sizes.conversation.value + "px",
            "--chat-height": compactChat ? "38px" : sizes.height.value + "px",
          } as React.CSSProperties
        }
        data-chat-large={layout.bottom && expanded}
        data-keyboard={layout.bottom && keyboard}
        inert={!!s.busy}
      >
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b bg-card px-3">
          <Link
            href="~/app/shorts"
            className="mr-1 flex shrink-0 items-center gap-2 font-semibold"
            aria-label={BRAND.name}
          >
            <img src="/favicon.svg" className="size-8" alt="" />
            <span className="hidden @5xl/studio:inline">{BRAND.name}</span>
          </Link>
          <Projects info={info} project={project} blocked={s.unsafe} />
          <span className="hidden items-center gap-3 truncate text-sm text-muted-foreground @5xl/studio:flex">
            <span aria-hidden>/</span>
            {editor
              ? tr("创作")
              : asset
                ? tr("资产库")
                : path === "/settings"
                  ? tr("工作台设置")
                  : path === "/tasks"
                    ? tr("任务中心")
                    : path === "/usage"
                      ? tr("使用记录")
                      : path === "/assistant"
                        ? tr("原工程 Agent")
                        : tr("剪辑")}
          </span>
          <div className="ml-auto hidden min-w-0 items-center gap-3 @3xl/studio:flex">
            <span className="truncate text-xs text-muted-foreground">
              {session.busy ? tr("AI 正在回复…") : s.dirty ? tr("仅本标签页暂存，关闭前请保存") : null}
            </span>
            {actions}
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1 @3xl/studio:ml-0">
            <DeliveryHistory s={s} small={width < 1180} />
            <Activity project={project} />
            {editor && !visibleRight && (
              <Button variant="ghost" size="sm" onClick={() => openRight("prompt")}>
                <PanelRightOpen />
                {tr("指令")}
              </Button>
            )}
            {!pinned && (!editor || !visibleRight) && (
              <Button
                variant={chatVisible ? "secondary" : "outline"}
                size="sm"
                aria-expanded={chatVisible}
                onClick={() => openRight("chat")}
              >
                <MessageCircle />
                {tr("AI 会话")}
              </Button>
            )}
            {pinned && !layout.chat && (
              <Button variant="outline" size="sm" onClick={() => setFocus(false)}>
                {tr("恢复会话")}
              </Button>
            )}
          </div>
        </header>
        {actions && <div className="border-b px-3 py-1 @3xl/studio:hidden">{actions}</div>}
        {(s.error || s.unsafe || s.busy) && (
          <div
            className="flex shrink-0 items-center justify-between border-b bg-muted px-4 py-1.5"
            role="alert"
          >
            {warning}
            {s.error && (
              <Button size="icon-sm" variant="ghost" aria-label={tr("关闭提示")} onClick={() => s.fail("")}>
                <X />
              </Button>
            )}
          </div>
        )}
        {!warning && s.message && (
          <div
            role="status"
            className="flex shrink-0 items-center justify-between gap-2 border-b bg-muted px-4 py-1 text-sm"
          >
            <span className="min-w-0 truncate" title={s.message}>
              {s.message}
            </span>
            <Button size="icon-sm" variant="ghost" aria-label={tr("关闭提示")} onClick={() => s.tell("")}>
              <X />
            </Button>
          </div>
        )}
        {!warning && s.dirty && (
          <div role="status" className="border-b px-3 py-1 text-xs text-muted-foreground @3xl/studio:hidden">
            {tr("仅本标签页暂存，关闭前请保存")}
          </div>
        )}
        <div className="st-body flex min-h-0 flex-1">
          <StudioRail
            settings="/settings?section=general"
            active={path === "/settings"}
            rail={rail}
            items={[
              { icon: Video, label: tr("创作"), action: openShots, active: editor },
              { icon: FolderOpen, label: tr("资产库"), action: openAssets, active: asset },
              ...(s.plan.episode > 0
                ? [
                    {
                      icon: Scissors,
                      label: tr("剪辑"),
                      action: () => cut.edit(s.plan.unit, s.selected?.id ?? null, true),
                      active: path.startsWith("/episodes/"),
                    },
                  ]
                : []),
              {
                icon: ChartNoAxesColumn,
                label: tr("使用记录"),
                href: "/usage?u_project=" + encodeURIComponent(project),
                active: path === "/usage",
              },
            ]}
          />
          <Dock inline={inlineLibrary} side="left" shown={visibleLeft} title={tr("片段")} close={closeLeft}>
            <div className="flex h-12 shrink-0 items-center justify-between border-b px-3">
              <h2 className="font-semibold">{tr("片段")}</h2>
              <Button size="icon" variant="ghost" aria-label={tr("收起左侧面板")} onClick={closeLeft}>
                {inlineLibrary ? <PanelLeftClose /> : <X />}
              </Button>
            </div>
            {visibleLeft && inlineLibrary && grip("library")}
            {mobileNotice}
            {visibleLeft && <Shots s={s} after={() => show(null)} />}
          </Dock>
          {editor ? (
            <Review
              s={s}
              writePrompt={() => {
                openRight("prompt");
                requestAnimationFrame(() => document.getElementById("studio-prompt")?.focus());
              }}
              docked={visibleLeft && inlineLibrary}
              openList={openShots}
              edit={(...args) => void cut.edit(...args)}
              focus={focus}
              toggle={() => {
                show(null);
                setFocus(!focus);
              }}
            />
          ) : (
            <div className="st-tool flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">{children}</div>
          )}
          <Dock
            inline={inlineRight}
            side="right"
            shown={visibleRight}
            title={tr("创作面板")}
            close={closeRight}
          >
            {visibleRight && inlineRight && grip(editor ? "inspector" : "conversation")}
            {mobileNotice}
            {pinned ? (
              <>
                <div className="st-head">
                  <h2 className="mr-auto">{tr("创作描述")}</h2>
                  {close}
                </div>
                {editor && inspector}
              </>
            ) : (
              <Tabs
                className="min-h-0 flex-1"
                value={editor ? right || "prompt" : "chat"}
                onValueChange={(v) => openRight(v === "chat" ? "chat" : "prompt")}
              >
                <div className="st-head">
                  <TabsList aria-label={tr("创作面板")} className="mr-auto min-w-0 flex-1">
                    <TabsTrigger value="prompt">
                      <PencilLine />
                      {tr("指令")}
                    </TabsTrigger>
                    <TabsTrigger value="chat">
                      <MessageCircle />
                      {tr("AI 会话")}
                    </TabsTrigger>
                  </TabsList>
                  {pinControl}
                  {close}
                </div>
                <TabsContent value="prompt" keepMounted className="min-h-0">
                  {editor && <div className="flex h-full flex-col">{inspector}</div>}
                </TabsContent>
                <TabsContent value="chat" keepMounted className="min-h-0">
                  {chat}
                </TabsContent>
              </Tabs>
            )}
          </Dock>
          {layout.chat && (
            <aside
              className={"st-dock st-chat" + (layout.bottom ? " st-bottom" : "")}
              aria-label={tr("固定的 AI 会话")}
            >
              {!compactChat &&
                (!layout.bottom || !expanded) &&
                grip(layout.bottom ? "height" : "conversation")}
              <div className="st-head">
                <h2 className="mr-auto flex items-center gap-2">
                  <MessageCircle size={16} />
                  {tr("AI 会话")}
                </h2>
                {layout.bottom && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={expanded ? (asset ? tr("返回资产库") : tr("恢复分屏")) : tr("展开会话")}
                    onClick={() => setExpanded(!expanded)}
                  >
                    {expanded ? <Minimize2 /> : <Maximize2 />}
                  </Button>
                )}
                {pinControl}
              </div>
              <div hidden={compactChat} className="min-h-0 flex-1">
                {chat}
              </div>
            </aside>
          )}
        </div>
        <ConfirmRender s={s} />
      </div>
    </StudioContext.Provider>
  );
}
