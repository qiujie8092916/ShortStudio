import { NativeSelect } from "@/components/ui/native-select";
import { MediaBin } from "./MediaBin";
import { CutContext, useCutTools } from "./CutTools";
import { NewStudioTimeline } from "./NewStudioTimeline";
import { useConfirmLeave } from "@/components/shared/edit-unit/LeaveGuard";
import { useTakeUrls } from "./useTakeUrls";
import { SourceNotes, TimelineSources } from "./SourceInfo";
import { inStudio, tr } from "@/i18n/studioText";
import { replaceParams } from "@/components/shorts/location";
import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "wouter";

import { API } from "@/api";
import { downloadSubtitles } from "./subrip";
import { TimelineMembership, ClipControls, BgmControls } from "./ClipControls";
import { TruncatedText } from "@/components/shared/TruncatedText";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAppStore } from "@/stores/app-store";
import { useProjectsStore } from "@/stores/projects-store";
import type {
  EditPreviewNarrationAudio,
  EditTimelineIssue,
  EditTimelinePreviewMedia,
  EditTimelineReadout,
  EditTimelineSummary,
} from "@/types/edit-timeline";
import { LINK_TIME_PARAM, LINK_TIMELINE_PARAM, parseSeconds } from "@/utils/app-link";
import { errMsg } from "@/utils/async";
import { formatRelativeTime, isJustNow } from "@/utils/date-format";
import type { PreviewAspect } from "@/utils/preview-aspect";

import { ClipInspector, ISSUE_LIST_HEADING_ID, IssueList } from "./EditTimelineDetails";
import { EditTimelineMenu } from "./EditTimelineMenu";
import { EditTimelinePlayer } from "./EditTimelinePlayer";
import { EditTimelineTracks } from "./EditTimelineTracks";
import { buildPlaybackPlan, locate, type PlaybackPlan, type PlaybackSegment } from "./playback-schedule";
import {
  bgmPlacements,
  narrationPlacements,
  narrationSpans,
  placeSubtitles,
  type AudioPlacement,
} from "./preview-tracks";
import {
  isReferenceVideoScript,
  issueClipIds,
  pickDefaultTimeline,
  unitPositions,
  unitThumbnails,
  unitVideoPath,
  unusedUnitIds,
} from "./timeline-view";
import { useTimelinePlayback } from "./useTimelinePlayback";

export interface EditTimelineActionsContext {
  timelineId: string;
  timelineName: string;
  issues: readonly EditTimelineIssue[] | null;
  showIssues: () => void;
}

export interface EditTimelineEmptyStateContext {
  reload: () => void;
}

interface EditTimelineViewProps {
  projectName: string;
  episode: number;
  script: unknown;
  aspect: PreviewAspect;
  ttsNarration: boolean;
  renderActions?: (context: EditTimelineActionsContext) => ReactNode;
  renderEmptyState: (context: EditTimelineEmptyStateContext) => ReactNode;
}

interface LinkJump {
  timelineId: string | null;
  seconds: number | null;
}

type Loaded<T> = { key: string; value: T } | { key: string; error: string };

export function EditTimelineView({
  projectName,
  episode,
  script,
  aspect,
  ttsNarration,
  renderActions,
  renderEmptyState,
}: EditTimelineViewProps) {
  const { t, i18n } = useTranslation("dashboard");
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState<{ id: string; at: Date }>();
  const confirmLeave = useConfirmLeave();
  const snapshotRevision = useProjectsStore((s) => s.projectSnapshotRevisions[projectName] ?? 0);
  const [retry, setRetry] = useState(0);
  const listKey = `${projectName}::${episode}::${snapshotRevision}::${retry}`;
  const [list, setList] = useState<Loaded<EditTimelineSummary[]> | null>(null);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const reload = useCallback(() => setRetry((n) => n + 1), []);
  const afterEdit = useCallback(
    (id: string) => {
      setSaved({ id, at: new Date() });
      reload();
    },
    [reload],
  );
  const tabIdPrefix = useId();

  const [searchParams, setSearchParams] = useSearchParams();
  const routeProject = useParams<{ projectName?: string }>().projectName;
  const linkForOtherProject = routeProject !== undefined && routeProject !== projectName;
  const linkTimeline = searchParams.get(LINK_TIMELINE_PARAM);
  const linkTime = searchParams.get(LINK_TIME_PARAM);
  const persistent = inStudio() && !linkForOtherProject;
  const [jump, setJump] = useState<LinkJump | null>(null);
  useEffect(() => {
    if (linkForOtherProject || (linkTimeline === null && linkTime === null)) return;
    if (persistent && linkTime === null) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Consume the optional seek once.
    setJump({ timelineId: linkTimeline || null, seconds: parseSeconds(linkTime) });
    setSearchParams(
      (params) => {
        if (!persistent) params.delete(LINK_TIMELINE_PARAM);
        params.delete(LINK_TIME_PARAM);
        return params;
      },
      { replace: true },
    );
  }, [linkForOtherProject, linkTimeline, linkTime, setSearchParams, persistent]);
  const handleDeleted = useCallback(() => {
    if (persistent) replaceParams({ [LINK_TIMELINE_PARAM]: undefined });
    setChosenId(null);
    setRetry((n) => n + 1);
  }, [persistent]);
  const showIssues = useCallback(() => {
    const heading = document.getElementById(ISSUE_LIST_HEADING_ID);
    heading?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    heading?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    API.listEditTimelines(projectName, episode, { signal: controller.signal })
      .then(({ timelines }) => {
        if (controller.signal.aborted) return;
        setList({ key: listKey, value: timelines });
        setChosenId((previous) => previous ?? pickDefaultTimeline(timelines));
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setList({ key: listKey, error: errMsg(cause) });
      });
    return () => controller.abort();
  }, [episode, listKey, projectName]);

  const timelines = list && "value" in list ? list.value : null;

  const jumpTimelineId = jump?.timelineId ?? null;
  const jumpTarget =
    timelines !== null && jumpTimelineId !== null && timelines.some((item) => item.id === jumpTimelineId)
      ? jumpTimelineId
      : null;
  const listFresh = list?.key === listKey;
  // react-doctor-disable-next-line react-doctor/no-effect-chain -- 地址栏的定位指令与异步读到的列表齐备后才能判定目标不存在，需要提示一次，提示是副作用只能放在 effect
  useEffect(() => {
    if (!jump || !timelines) return;
    if (timelines.length === 0) {
      // react-doctor-disable-next-line react-doctor/no-adjust-state-on-prop-change -- 定位指令来自地址栏、列表异步到达，两者齐备时才能判定作废
      setJump(null); // eslint-disable-line react-hooks/set-state-in-effect -- 没有剪辑时间线可定位，作废这次定位
      return;
    }
    if (jumpTimelineId !== null && jumpTarget === null && listFresh) {
      useAppStore.getState().pushToast(t("edit_view_link_timeline_missing"), "warning");
      // react-doctor-disable-next-line react-doctor/no-adjust-state-on-prop-change -- 与上面的提示同属一次性通知：目标不存在时提示一次并作废定位
      setJump(null);
    }
  }, [jump, jumpTimelineId, jumpTarget, listFresh, timelines, t]);
  const handleJumpApplied = useCallback(() => {
    if (jumpTarget !== null) setChosenId(jumpTarget);
    setJump(null);
  }, [jumpTarget]);
  const linked = persistent && timelines?.some((item) => item.id === linkTimeline) ? linkTimeline : null;
  const selectedId =
    linked ??
    jumpTarget ??
    (timelines && chosenId && timelines.some((item) => item.id === chosenId)
      ? chosenId
      : timelines
        ? pickDefaultTimeline(timelines)
        : null);
  const selected = timelines?.find((item) => item.id === selectedId);
  useEffect(() => {
    if (!persistent || !listFresh || !timelines || linkTime !== null || jump || linked) return;
    if (linkTimeline) useAppStore.getState().pushToast(t("edit_view_link_timeline_missing"), "warning");
    replaceParams({ [LINK_TIMELINE_PARAM]: selectedId ?? undefined });
  }, [persistent, listFresh, timelines, linkTime, jump, linked, linkTimeline, selectedId, t]);
  useEffect(() => {
    if (selectedId) {
      document
        .getElementById(`${tabIdPrefix}-tab-${selectedId}`)
        ?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }, [selectedId, tabIdPrefix]);

  const readoutKey = `${listKey}::${selectedId ?? ""}`;
  const [readout, setReadout] = useState<(Loaded<EditTimelineReadout> & { timelineId: string }) | null>(null);
  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    API.getEditTimeline(projectName, selectedId, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setReadout({ key: readoutKey, timelineId: selectedId, value });
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setReadout((previous) =>
          previous?.timelineId === selectedId && "value" in previous
            ? previous
            : { key: readoutKey, timelineId: selectedId, error: errMsg(cause) },
        );
      });
    return () => controller.abort();
  }, [projectName, readoutKey, selectedId]);

  const [previewMedia, setPreviewMedia] = useState<{
    timelineId: string;
    value: EditTimelinePreviewMedia;
  } | null>(null);
  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    API.getEditTimelinePreviewMedia(projectName, selectedId, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setPreviewMedia({ timelineId: selectedId, value });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [projectName, readoutKey, selectedId]);

  if (list && "error" in list && !timelines) {
    return <LoadFailed message={list.error} onRetry={reload} />;
  }
  if (!timelines) return <Centered>{t("edit_view_loading")}</Centered>;
  if (timelines.length === 0 || !selected) {
    return renderEmptyState({ reload });
  }

  const current = readout?.timelineId === selected.id ? readout : null;
  const displayName = (name: string) => {
    const match = /^(?:Full cut|完整版|Полный монтаж|Bản đầy đủ)(?: ([1-9]\d*))?$/.exec(name);
    if (!match) return name;
    return match[1]
      ? t("workflow:edit_timeline_default_name_numbered", { number: Number(match[1]) })
      : t("workflow:edit_timeline_default_name");
  };
  const tabId = (timelineId: string) => `${tabIdPrefix}-tab-${timelineId}`;
  const panelId = `${tabIdPrefix}-panel`;
  const choose = (timelineId: string) => {
    if (persistent) replaceParams({ [LINK_TIMELINE_PARAM]: timelineId, [LINK_TIME_PARAM]: undefined });
    setChosenId(timelineId);
    setJump(null);
  };
  const authorName = t(`edit_view_author_${selected.updated_by.kind}`);
  const updatedJustNow = isJustNow(selected.updated_at);
  const updatedAt = formatRelativeTime(selected.updated_at, i18n.language) ?? selected.updated_at;

  return (
    <div className="@container-size/edit-view flex h-full min-h-0 flex-col">
      <div className="st-cut-header flex h-12 shrink-0 items-center gap-2 px-4 edit-short:h-10">
        {inStudio() ? (
          <label className="flex min-w-0 items-center gap-2 text-xs font-medium">
            <span className="shrink-0">{tr("剪辑方案")}</span>
            {timelines.length === 1 ? (
              <span id={tabId(selected.id)} className="truncate">
                {displayName(selected.name)}
              </span>
            ) : (
              <NativeSelect
                id={tabId(selected.id)}
                value={selected.id}
                className="max-w-52"
                onChange={(event) => {
                  const id = event.target.value;
                  confirmLeave(() => choose(id), { scope: "timeline" });
                }}
              >
                {timelines.map((item) => (
                  <option key={item.id} value={item.id}>
                    {displayName(item.name)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </label>
        ) : (
          <div className="relative flex min-w-0 overflow-x-auto scroll-fade-x">
            <Tabs
              value={selected.id}
              onValueChange={(value: string) => {
                if (value !== selected.id) confirmLeave(() => choose(value), { scope: "timeline" });
              }}
              className="shrink-0"
            >
              <TabsList aria-label={t("edit_view_timelines_aria")} activateOnFocus>
                {timelines.map((item) => (
                  <TabsTrigger
                    className="flex-none"
                    key={item.id}
                    value={item.id}
                    id={tabId(item.id)}
                    aria-controls={panelId}
                    title={item.name}
                  >
                    <span className="max-w-40 truncate @max-3xl/edit-view:max-w-28">{item.name}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>
        )}
        {!pending && (
          <NewStudioTimeline
            current={selected}
            projectName={projectName}
            episode={episode}
            onCreated={(result) => {
              choose(result.timeline.id);
              reload();
            }}
          />
        )}
        {!pending && saved?.id === selected.id && (
          <span role="status" className="text-xs text-muted-foreground">
            {tr("已保存 · ")}
            {saved.at.toLocaleTimeString()}
          </span>
        )}
        {!pending && (
          <EditTimelineMenu
            projectName={projectName}
            timeline={{ ...selected, name: displayName(selected.name) }}
            onRenamed={reload}
            onDeleted={handleDeleted}
          />
        )}
        <TruncatedText
          className="st-author min-w-0 text-xs text-muted-foreground"
          text={
            updatedJustNow
              ? t("edit_view_updated_just_now", { author: authorName })
              : t("edit_view_updated", { author: authorName, time: updatedAt })
          }
        />
        {pending ? (
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            onClick={() => {
              const save = document.querySelector<HTMLButtonElement>(".st-inspect form button[type=submit]");
              save?.scrollIntoView({ block: "nearest" });
              save?.focus();
            }}
          >
            {tr("先保存剪辑")}
          </Button>
        ) : (
          <TimelineSources.Provider
            value={
              current && "value" in current
                ? { episode, clips: current.value.clips, duration: current.value.duration }
                : null
            }
          >
            {renderActions?.({
              timelineId: selected.id,
              timelineName: displayName(selected.name),
              issues: current && "value" in current ? current.value.issues : null,
              showIssues,
            })}
          </TimelineSources.Provider>
        )}
      </div>

      <div
        role={inStudio() ? "region" : "tabpanel"}
        id={panelId}
        aria-labelledby={tabId(selected.id)}
        className="st-cut-wrapper flex min-h-0 flex-1 flex-col bg-background px-4 pb-4 text-foreground edit-short:pb-2"
      >
        {current && "value" in current ? (
          <TimelinePreview
            key={selected.id}
            episode={episode}
            pending={pending}
            onPending={setPending}
            projectName={projectName}
            readout={current.value}
            media={previewMedia?.timelineId === selected.id ? previewMedia.value : null}
            script={script}
            aspect={aspect}
            ttsNarration={ttsNarration}
            seekRequest={jump && (jump.timelineId === null || jump.timelineId === selected.id) ? jump : null}
            onSeekHandled={handleJumpApplied}
            onEdited={() => afterEdit(selected.id)}
          />
        ) : current && "error" in current ? (
          <LoadFailed message={current.error} onRetry={reload} />
        ) : (
          <Centered>{t("edit_view_loading")}</Centered>
        )}
      </div>
    </div>
  );
}

interface TimelinePreviewProps {
  pending: boolean;
  episode: number;
  onPending: (value: boolean) => void;
  onEdited: () => void;
  projectName: string;
  ttsNarration: boolean;
  readout: EditTimelineReadout;
  media: EditTimelinePreviewMedia | null;
  script: unknown;
  aspect: PreviewAspect;
  seekRequest: LinkJump | null;
  onSeekHandled: () => void;
}

function TimelinePreview({
  pending,
  episode,
  onPending,
  onEdited,
  projectName,
  ttsNarration,
  readout,
  media,
  script,
  aspect,
  seekRequest,
  onSeekHandled,
}: TimelinePreviewProps) {
  const { t } = useTranslation("dashboard");
  const [selectedClipId, chooseClip] = useState<string | null>(() =>
    inStudio() ? (readout.clips[0]?.id ?? null) : null,
  );
  const [musicId, setMusicId] = useState<string>();
  const selectedMusic = readout.bgm.find((track) => "bgm-" + track.id === musicId);
  const confirmLeave = useConfirmLeave();
  const [formRevision, resetForm] = useState(0);
  const onDiscard = () => resetForm((n) => n + 1);
  const setSelectedClipId = useCallback(
    (id: string | null) => {
      if (id === selectedClipId && !musicId) return;
      confirmLeave(
        () => {
          setMusicId(undefined);
          chooseClip(id);
        },
        { scope: "timeline" },
      );
    },
    [confirmLeave, musicId, selectedClipId],
  );
  const [showSubtitles, setShowSubtitles] = useState(true);

  const planJson = useMemo(() => JSON.stringify(buildPlaybackPlan(readout, media)), [readout, media]);
  const plan = useMemo(() => JSON.parse(planJson) as PlaybackPlan, [planJson]);
  const referenceVideo = isReferenceVideoScript(script);
  const studioMode = referenceVideo && window.location.pathname.startsWith("/app/shorts/");
  const { urls, failed, retry } = useTakeUrls(projectName, plan.segments);
  const sourceUrl = useCallback(
    (segment: PlaybackSegment) =>
      segment.hasVideo && segment.videoVersion !== null
        ? segment.take
          ? (urls[segment.take] ?? null)
          : API.getFileUrl(projectName, unitVideoPath(referenceVideo, segment.unitId), segment.videoVersion)
        : null,
    [projectName, referenceVideo, urls],
  );
  const audioJson = useMemo(
    () => JSON.stringify([...narrationPlacements(readout, media), ...bgmPlacements(readout, media)]),
    [readout, media],
  );
  const audio = useMemo(() => JSON.parse(audioJson) as AudioPlacement[], [audioJson]);
  const audioSourcesJson = useMemo(
    () =>
      JSON.stringify({
        narration: Object.fromEntries(
          (media?.units ?? []).flatMap((unit) =>
            unit.narration_audio ? [[unit.unit_id, unit.narration_audio]] : [],
          ),
        ),
        bgm: Object.fromEntries((media?.bgm ?? []).map((item) => [item.bgm_id, item.path])),
      }),
    [media],
  );
  const audioUrl = useMemo(() => {
    const sources = JSON.parse(audioSourcesJson) as {
      narration: Record<string, EditPreviewNarrationAudio>;
      bgm: Record<string, string>;
    };
    return (placement: AudioPlacement) => {
      if (placement.kind === "bgm") {
        const path = sources.bgm[placement.sourceId];
        return path ? API.getFileUrl(projectName, path, null) : null;
      }
      const source = sources.narration[placement.sourceId];
      return source ? API.getFileUrl(projectName, source.path, source.version) : null;
    };
  }, [audioSourcesJson, projectName]);
  const playback = useTimelinePlayback(plan, sourceUrl, audio, audioUrl);
  const narration = useMemo(() => narrationSpans(readout, ttsNarration), [readout, ttsNarration]);
  const subtitles = useMemo(() => placeSubtitles(readout, plan, media), [readout, plan, media]);
  const bgm = useMemo(() => audio.filter((placement) => placement.kind === "bgm"), [audio]);

  const { seek } = playback;
  useEffect(() => {
    if (!seekRequest) return;
    if (seekRequest.seconds !== null) {
      seek(seekRequest.seconds);
      const location = locate(plan, seekRequest.seconds);
      // 一次性的链接定位：移动播放头的同时选中对应片段
      if (location) setSelectedClipId(plan.segments[location.index].clipId);
    }
    onSeekHandled();
  }, [seekRequest, seek, plan, onSeekHandled, setSelectedClipId]);

  const trimIgnored = useMemo(() => issueClipIds(readout, "trim_ignored"), [readout]);
  const unused = useMemo(() => unusedUnitIds(readout), [readout]);
  const thumbnails = useMemo(() => unitThumbnails(script), [script]);
  const positions = useMemo(() => unitPositions(script), [script]);
  const activeClipId = plan.segments[playback.index]?.clipId ?? null;
  const currentClip = readout.clips.find((clip) => clip.id === activeClipId);
  const selectedClip = readout.clips.find((clip) => clip.id === selectedClipId);
  const captionTarget = selectedClip ?? currentClip ?? readout.clips.find((c) => c.status === "ready");
  function editCaption() {
    if (!captionTarget) return;
    const focus = () =>
      requestAnimationFrame(() => {
        const field = document.querySelector<HTMLTextAreaElement>(".st-inspect textarea:not(:disabled)");
        field?.focus({ preventScroll: true });
        field?.scrollIntoView({ block: "center" });
      });
    if (selectedClip) return focus();
    confirmLeave(
      () => {
        setMusicId(undefined);
        chooseClip(captionTarget.id);
        focus();
      },
      { scope: "timeline" },
    );
  }
  const clipIds = useMemo(() => new Set(readout.clips.map((clip) => clip.id)), [readout]);

  const tools = useCutTools(
    projectName,
    readout,
    selectedClip,
    playback.t,
    pending,
    onEdited,
    setSelectedClipId,
    audioUrl,
  );
  return (
    <CutContext.Provider value={studioMode ? tools : null}>
      <div
        data-bin={tools.bin}
        className="st-cut relative grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_280px] grid-rows-[minmax(0,1fr)_auto] gap-3 @max-3xl/edit-view:grid-cols-1 @max-3xl/edit-view:grid-rows-[minmax(260px,45dvh)_auto_auto] @max-3xl/edit-view:overflow-y-auto edit-short:gap-2 @6xl/canvas:grid-cols-[minmax(0,1fr)_340px]"
      >
        <div className="min-h-0 min-w-0">
          <EditTimelinePlayer
            plan={plan}
            playback={playback}
            aspect={aspect}
            current={currentClip}
            positions={positions}
            trimIgnored={currentClip ? trimIgnored.has(currentClip.id) : false}
            subtitles={subtitles}
            onEditCaption={studioMode && captionTarget?.status === "ready" ? editCaption : undefined}
            showSubtitles={showSubtitles}
            onToggleSubtitles={() => setShowSubtitles((shown) => !shown)}
          />
        </div>
        <div
          role="region"
          aria-label={t("edit_view_details_aria")}
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- 详情栏可能只有说明文字，须能用键盘聚焦后滚动
          tabIndex={0}
          className="st-inspect focus-ring relative flex min-h-0 @max-3xl/edit-view:min-h-96 flex-col gap-4 overflow-y-auto rounded-lg border border-border bg-card p-4"
        >
          <section className="shrink-0" aria-label={t("edit_view_inspector_aria")}>
            {failed && (
              <p role="alert" className="text-sm text-destructive">
                {tr("无法读取素材")}{" "}
                <Button onClick={retry} size="sm" variant="outline">
                  {tr("重试")}
                </Button>
              </p>
            )}
            {selectedMusic && (
              <BgmControls
                key={selectedMusic.id + ":" + readout.revision + ":" + formRevision}
                onPending={onPending}
                onDiscard={onDiscard}
                project={projectName}
                timeline={readout}
                track={selectedMusic}
                onEdited={tools.onFormSaved}
              />
            )}
            {selectedClip && (
              <SourceNotes
                episode={episode}
                clip={selectedClip}
                seek={playback.seek}
                trimIgnored={trimIgnored.has(selectedClip.id)}
              />
            )}
            {studioMode && !selectedMusic && (
              <TimelineMembership
                key={readout.timeline.id + ":" + readout.revision}
                project={projectName}
                script={script}
                clip={selectedClip}
                selectClip={(item) => {
                  setSelectedClipId(item.id);
                  seek(item.start);
                }}
                timeline={readout}
                onEdited={tools.onFormSaved}
                pending={pending}
              />
            )}
            {selectedClip && selectedClip.status === "ready" && (
              <ClipControls
                onMusic={(id) => {
                  chooseClip(null);
                  setMusicId(id);
                }}
                key={`${readout.timeline.id}:${readout.revision}:${selectedClip.id}:${formRevision}`}
                onPending={onPending}
                onDiscard={onDiscard}
                project={projectName}
                clip={selectedClip}
                timeline={readout}
                onEdited={tools.onFormSaved}
              />
            )}
            {subtitles.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="mb-3"
                onClick={() => downloadSubtitles(subtitles, readout.timeline.name)}
              >
                {tr("下载字幕 SRT")}
              </Button>
            )}
            {!selectedMusic && (
              <ClipInspector
                projectName={projectName}
                clip={selectedClip}
                trimIgnored={selectedClip ? trimIgnored.has(selectedClip.id) : false}
                thumbnail={
                  selectedClip && !selectedClip.take ? thumbnails.get(selectedClip.unit_id) : undefined
                }
                takeUrl={selectedClip?.take ? urls[selectedClip.take] : undefined}
                positions={positions}
              />
            )}
          </section>
          <div className="shrink-0 border-t border-border pt-4">
            <IssueList
              issues={studioMode ? readout.issues.filter((i) => i.code !== "unit_unused") : readout.issues}
              clipIds={clipIds}
              positions={positions}
              onSelectClip={setSelectedClipId}
            />
          </div>
        </div>
        {studioMode && (
          <MediaBin timeline={readout} commit={tools.submit} disabled={tools.disabled} at={playback.t} />
        )}
        <div className="st-timeline col-span-2 min-w-0 @max-3xl/edit-view:col-span-1 @max-3xl/edit-view:row-start-2">
          {studioMode && tools.toolbar}
          <EditTimelineTracks
            projectName={projectName}
            readout={readout}
            t={playback.t}
            selectedClipId={selectedClipId}
            activeClipId={activeClipId}
            trimIgnored={trimIgnored}
            unusedUnits={studioMode ? [] : unused}
            positions={positions}
            thumbnails={thumbnails}
            narration={narration}
            subtitles={subtitles}
            bgm={bgm}
            selectedBgmId={musicId}
            onSelectBgm={(id) => {
              if (id !== musicId)
                confirmLeave(
                  () => {
                    chooseClip(null);
                    setMusicId(id);
                  },
                  { scope: "timeline" },
                );
            }}
            onSelectClip={setSelectedClipId}
            onSeek={playback.seek}
          />
        </div>
      </div>
    </CutContext.Provider>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation("dashboard");
  return (
    <Centered>
      <p role="alert" className="text-destructive">
        {t("edit_view_load_failed", { message })}
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        {t("edit_view_retry")}
      </Button>
    </Centered>
  );
}
