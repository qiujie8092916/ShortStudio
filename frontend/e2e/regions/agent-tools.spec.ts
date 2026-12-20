import type { Page } from "@playwright/test";
import { waitForEntrance } from "../support/region-helpers.ts";
import { defineRegionScenarios, defineViewportContracts } from "../support/scenarios.ts";
import { expect, type ApiOverrides } from "../support/test.ts";
import { idleSessionApi } from "../support/assistant-session.ts";

import { recordedDemoScript, workspaceOverride } from "../support/workspace-override.ts";

const spec = "agent-tools.spec.ts";
const path = "/app/shorts/demo/assistant";
const narrow = { width: 390, height: 844 };
const assistant = (page: Page) => page.getByRole("main");
const SESSIONS_PATH = "/api/v1/projects/demo/assistant/sessions";
const ASK_SESSION_ID = "session-ask";
const IDLE_SESSION_ID = "session-0";
const QUEUE_SESSION_ID = "session-queue";
const BLOCKED_PATH = `/projects/demo/${"x".repeat(180)}.json`;

const IMAGE_DATA =
  "iVBORw0KGgoAAAANSUhEUgAAAKAAAABgCAIAAAAVRe7OAAAA+UlEQVR42u3bQQ0AIAwDwKnihQI08EAVeidjYVxSA+29G3vdkox5SvJb3wAMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAwbcCtjQvfsCBgwYMGDAgAEDBgwYMGDAgAEDBgwYMGDAgAEDBgwYMGDAgAEDBgwYMGDAgAEDBgwYMGDAgAEDBgwYMGDAgAED7gVsaA9/wIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwIABAwYMGDBgwM/0TQmWp5SVOq3vAAAAAElFTkSuQmCC";

const LONG_PARAGRAPH =
  "第二段从城门打开开始，节奏已经比较紧凑：守门人和巡夜人的对话控制在两个镜头以内，旁白只补充时间与地点。需要注意的是第 9 个镜头的提示词里同时写了「清晨」和「夜色」，生成时容易出现光线不一致，建议统一成「破晓前」。";

interface Entry {
  seq: number;
  type: "user" | "assistant" | "tool_result" | "system";
  uuid: string;
  timestamp: string;
  [key: string]: unknown;
}

const COMPOSER_ENTRIES = entryLog((push) => {
  push({ type: "user", content: [{ type: "text", text: "把第 1 集重新拆成分镜，开场节奏收紧一些。" }] });
  push({
    type: "assistant",
    message_id: "m-1",
    content: [
      {
        type: "tool_use",
        id: "todo-1",
        name: "TodoWrite",
        input: {
          todos: [
            { content: "读取第 1 集剧本", activeForm: "正在读取第 1 集剧本", status: "completed" },
            { content: "拆分开场段落的镜头", activeForm: "正在拆分开场段落的镜头", status: "in_progress" },
            { content: "重写开场三个镜头的提示词", activeForm: "正在重写开场三个镜头的提示词", status: "pending" },
            { content: "核对镜头时长与旁白", activeForm: "正在核对镜头时长与旁白", status: "pending" },
            { content: "生成新的分镜图", activeForm: "正在生成新的分镜图", status: "pending" },
            { content: "整理改动清单交给你确认", activeForm: "正在整理改动清单", status: "pending" },
          ],
        },
      },
    ],
  });
  push({ type: "tool_result", tool_use_id: "todo-1", content: "Todos have been modified successfully." });
  push({ type: "assistant", message_id: "m-2", content: [{ type: "text", text: LONG_PARAGRAPH }] });
});

const QUESTION = {
  question_id: "q-opening",
  questions: [
    {
      header: "首帧",
      question: "开场第一个镜头用哪张图作首帧？两张图的光线差别比较大，选定后后面三个镜头会跟着统一色调。",
      multiSelect: false,
      options: [
        { label: "雨夜城墙远景", description: "整体压暗，箭楼只露轮廓，适合慢慢推近的开场。" },
        { label: "巡夜人提灯特写", description: "人物先出场，灯光是画面里唯一的暖色。" },
        { label: "其他", description: "" },
      ],
    },
    {
      header: "审片",
      question: "审片时重点看哪些方面？",
      multiSelect: true,
      options: [
        { label: "光线是否连贯", description: "" },
        { label: "镜头节奏", description: "" },
        { label: "旁白与画面是否对得上", description: "" },
      ],
    },
  ],
};

/** running 会话的时间线与提问都从 entry 流回放；retry 拉长重连间隔，避免测试期间反复重放。 */
function buildStream(): string {
  const lines = ["retry: 30000", ""];
  for (const entry of COMPOSER_ENTRIES) {
    lines.push(`id: ${entry.seq}`, "event: entry", `data: ${JSON.stringify(entry)}`, "");
  }
  lines.push("event: question", `data: ${JSON.stringify(QUESTION)}`, "", "");
  return lines.join("\n");
}

const QUEUED_MESSAGES = Array.from({ length: 20 }, (_, index) => ({
  id: `queued-${index + 1}`,
  content: [
    {
      type: "text",
      text:
        index % 2 === 0
          ? `第 ${index + 1} 条：第 ${index + 3} 个镜头改成黄昏，巡夜人的提灯要成为画面里唯一的暖色，旁白放慢半拍，和城门打开的声音对齐。`
          : `第 ${index + 1} 条：结尾再加一个空镜`,
    },
  ],
  timestamp: "2026-01-01T07:59:00.000Z",
  state: "queued",
}));

function buildQueueStream(withQuestion = false): string {
  const lines = ["retry: 30000", ""];
  for (const entry of COMPOSER_ENTRIES) {
    lines.push(`id: ${entry.seq}`, "event: entry", `data: ${JSON.stringify(entry)}`, "");
  }
  lines.push(
    "event: queue",
    `data: ${JSON.stringify({ session_id: QUEUE_SESSION_ID, messages: QUEUED_MESSAGES })}`,
    "",
    "event: status",
    `data: ${JSON.stringify({ session_id: QUEUE_SESSION_ID, status: "running" })}`,
    "",
    "",
  );
  if (withQuestion) lines.push("event: question", `data: ${JSON.stringify(QUESTION)}`, "", "");
  return lines.join("\n");
}

function session(id: string, title: string, status: string, updatedAt: string) {
  return { id, project_name: "demo", title, status, created_at: "2026-01-01T05:00:00.000Z", updated_at: updatedAt };
}

const EVENTS_STREAM: ApiOverrides = {
  "GET /api/v1/projects/demo/events/stream": { status: 404, body: { detail: "页面级套件不回放事件流" } },
};

const ASK_SESSION = session(ASK_SESSION_ID, "重新拆分第 1 集分镜", "running", "2026-01-01T07:58:00.000Z");

const ASK_API: ApiOverrides = {
  ...EVENTS_STREAM,
  [`GET ${SESSIONS_PATH}`]: { status: 200, body: { sessions: [ASK_SESSION] } },
  [`GET ${SESSIONS_PATH}/${ASK_SESSION_ID}`]: { status: 200, body: { session: ASK_SESSION } },
  [`GET ${SESSIONS_PATH}/${ASK_SESSION_ID}/entries/stream`]: { status: 200, body: buildStream() },
};

const QUEUE_SESSION = session(QUEUE_SESSION_ID, "重新拆分第 1 集分镜", "running", "2026-01-01T07:59:00.000Z");

const QUEUE_API: ApiOverrides = {
  ...EVENTS_STREAM,
  [`GET ${SESSIONS_PATH}`]: { status: 200, body: { sessions: [QUEUE_SESSION] } },
  [`GET ${SESSIONS_PATH}/${QUEUE_SESSION_ID}`]: { status: 200, body: { session: QUEUE_SESSION } },
  [`GET ${SESSIONS_PATH}/${QUEUE_SESSION_ID}/entries/stream`]: { status: 200, body: buildQueueStream() },
};

const QUEUE_ASK_API: ApiOverrides = {
  ...QUEUE_API,
  [`GET ${SESSIONS_PATH}/${QUEUE_SESSION_ID}/entries/stream`]: { status: 200, body: buildQueueStream(true) },
};

const HISTORY_TITLES = [
  "第 1 集开场节奏",
  "把第 3 集的旁白全部改成第一人称，语气更克制一些，同时检查每个镜头的时长是否还和旁白长度对得上",
  "导入原著第 6–9 章",
  "角色设定：巡夜人",
  "",
  "生成第 2 集分镜图",
  "统一全片色调",
];
const HISTORY_STATUSES = ["idle", "running", "error", "interrupted", "completed"];
const HISTORY_SESSIONS = Array.from({ length: 28 }, (_, index) =>
  session(
    `session-${index}`,
    HISTORY_TITLES[index % HISTORY_TITLES.length],
    index === 0 ? "idle" : HISTORY_STATUSES[index % HISTORY_STATUSES.length],
    new Date(Date.parse("2026-01-01T07:59:30.000Z") - index * 7 * 3_600_000).toISOString(),
  ),
);

const HISTORY_API: ApiOverrides = {
  ...EVENTS_STREAM,
  [`GET ${SESSIONS_PATH}`]: { status: 200, body: { sessions: HISTORY_SESSIONS } },
  [`GET ${SESSIONS_PATH}/${IDLE_SESSION_ID}`]: { status: 200, body: { session: HISTORY_SESSIONS[0] } },
  ...idleSessionApi(SESSIONS_PATH, IDLE_SESSION_ID, COMPOSER_ENTRIES),
};

const transcript = (page: Page) => page.getByRole("region", { name: "对话记录" });
const questionnaire = (page: Page) => page.getByRole("form", { name: "Agent 的提问" });
const todoRow = (page: Page) => page.getByRole("button", { name: /正在拆分开场段落的镜头.*1\/6/ });
const agentInput = (page: Page) => page.getByRole("combobox", { name: "Agent 输入" });
const queueTray = (page: Page) => page.getByRole("list", { name: "排队消息" });

async function questionReady(page: Page) {
  await questionnaire(page).waitFor();
  await todoRow(page).waitFor();
  await page.getByText("生成时容易出现光线不一致").waitFor();
}

async function queueReady(page: Page) {
  await expect(queueTray(page).getByRole("listitem")).toHaveCount(QUEUED_MESSAGES.length);
  await page.getByText("生成时容易出现光线不一致").waitFor();
}

async function historyReady(page: Page) {
  await transcript(page).waitFor();
  await page.getByText("生成时容易出现光线不一致").waitFor();
}

async function openHistory(page: Page) {
  await assistant(page).getByRole("button", { name: "会话历史" }).click();
  await page.getByRole("searchbox", { name: "搜索会话" }).waitFor();
}

const SUMMARY_SECTION =
  "用户在审第 8 集的视频，要求逐个镜头核对时长与提示词，发现问题就直接改提示词并重新生成，生成前先说明改动。已经确认 shot_01 到 shot_06 的时长与剧本一致，shot_04 的光线描述从「黄昏」改成了「破晓前」，与前后镜头保持一致。";
const COMPACT_SUMMARY = [
  "This session is being continued from a previous conversation that ran out of context. The conversation is summarized below:",
  "",
  "## 主要请求",
  "",
  SUMMARY_SECTION,
  "",
  "## 已完成的工作",
  "",
  ...Array.from({ length: 6 }, (_, i) => `${i + 1}. ${SUMMARY_SECTION}`),
  "",
  "## 待办",
  "",
  "- 检查 shot_07 到 shot_12，并汇总需要重新生成的镜头。",
].join("\n");

const LONG_TRACEBACK = Array.from(
  { length: 40 },
  (_, i) =>
    `  File "/app/.venv/lib/python3.12/site-packages/claude_agent_sdk/_internal/transport/subprocess_cli.py", line ${200 + i}, in _read_messages_impl_with_a_rather_long_function_name`,
).join("\n");

const FAILURE = {
  version: 1,
  phase: "turn",
  timestamp: "2026-01-01T07:10:00.000Z",
  project_name: "demo",
  session_id: "session-failure",
  summary: {
    key: "rate_limit",
    source: "sdk_assistant",
    type: "rate_limit",
    status: 429,
    message: "API Error: 429 {\"type\":\"error\",\"error\":{\"type\":\"rate_limit_error\",\"message\":\"Number of request tokens has exceeded your per-minute rate limit\"}}",
  },
  raw: {
    assistant_message: {
      error: "rate_limit",
      content: [{ type: "text", text: "API Error: 429 rate_limit_error" }],
      traceback: LONG_TRACEBACK,
    },
  },
};

function entryLog(build: (push: (entry: Omit<Entry, "seq" | "uuid" | "timestamp">) => void) => void): Entry[] {
  const entries: Entry[] = [];
  build((entry) => {
    const seq = entries.length;
    entries.push({
      seq,
      uuid: `entry-${seq}`,
      timestamp: new Date(Date.parse("2026-01-01T06:00:00.000Z") + seq * 60_000).toISOString(),
      ...entry,
    } as Entry);
  });
  return entries;
}

const CONTINUED_ENTRIES = entryLog((push) => {
  push({ type: "user", subtype: "compact_summary", content: [{ type: "text", text: COMPACT_SUMMARY }] });
  push({ type: "user", content: [{ type: "text", text: "继续检查 shot_07 到 shot_12。" }] });
  push({
    type: "assistant",
    message_id: "m-1",
    content: [{ type: "text", text: "shot_07 到 shot_12 的时长都与剧本一致，shot_10 的提示词缺少人物站位，已经补上。" }],
  });
  const parent = { parent_tool_use_id: "tool-review-before-compact" };
  push({ type: "user", content: [{ type: "text", text: "审片：核对第 8 集 shot_01 到 shot_06\n逐个镜头比对时长与提示词。" }], ...parent });
  push({
    type: "assistant",
    message_id: "m-sub-1",
    content: [{ type: "text", text: "六个镜头的时长都与剧本一致，shot_04 的光线描述需要改成「破晓前」。" }],
    ...parent,
  });
  push({
    type: "system",
    subtype: "subagent_outcome",
    tool_use_id: "tool-review-before-compact",
    description: "审片：核对第 8 集 shot_01 到 shot_06",
    task_status: "completed",
    summary: "六个镜头的时长都与剧本一致，shot_04 的光线描述需要改成「破晓前」。",
  });
});

const FAILURE_ENTRIES = entryLog((push) => {
  push({ type: "user", content: [{ type: "text", text: "把 shot_04 重新生成一遍。" }] });
  push({ type: "assistant", message_id: "m-1", content: [{ type: "text", text: "好的，先提交 shot_04 的生成任务。" }] });
  push({ type: "system", subtype: "agent_turn_failure", failure: FAILURE });
});

function sessionApi(sessionId: string, title: string, entries: Entry[]): ApiOverrides {
  const session = {
    id: sessionId,
    project_name: "demo",
    title,
    status: "idle",
    created_at: "2026-01-01T06:00:00.000Z",
    updated_at: "2026-01-01T07:00:00.000Z",
  };
  return {
    ...EVENTS_STREAM,
    [`GET ${SESSIONS_PATH}`]: { status: 200, body: { sessions: [session] } },
    [`GET ${SESSIONS_PATH}/${sessionId}`]: { status: 200, body: { session } },
    ...idleSessionApi(SESSIONS_PATH, sessionId, entries),
  };
}

const CONTINUED_API = sessionApi("session-continued", "第 8 集审片", CONTINUED_ENTRIES);
const FAILURE_API = sessionApi("session-failure", "重新生成 shot_04", FAILURE_ENTRIES);

const failureCard = (page: Page) => page.getByRole("region", { name: "这一轮没有完成" });

async function settleTranscript(page: Page, lastText: string) {
  await transcript(page).waitFor();
  await page.getByText(lastText).first().waitFor();

}

const continuedReady = (page: Page) => settleTranscript(page, "审片：核对第 8 集 shot_01 到 shot_06");
const failureReady = (page: Page) => settleTranscript(page, "这一轮没有完成");

const REVIEW_REPLY = `## 开场节奏

开场的雨夜一共 6 个镜头，平均时长 4.2 秒，比后面段落长了将近一倍。问题主要在三处：

1. 巡夜人提灯走过箭楼的长镜头占了 9 秒，画面信息只有一个动作。
2. 城墙空镜和旗子特写都在交代同一件事。
3. 旁白在第 4 个镜头才出现，前 15 秒没有任何人物信息。

建议把 \`shot_03\` 和 \`shot_04\` 合并，改动如下：

\`\`\`json
{ "shots": [{ "id": "shot_03", "duration_seconds": 4, "prompt": "巡夜人提灯走过箭楼，镜头从城墙顶端缓慢下摇，雨线在灯光里清晰可见，远处城门半掩" }] }
\`\`\`

| 镜头 | 现时长 | 建议时长 | 处理方式 | 备注说明 | 片段 | 景别 | 机位 | 光线 | 转场 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| shot_01 | 4 秒 | 3 秒 | 保留 | 雨夜空镜，整体压暗 | E1S01 | 远景 | 固定 | 夜 | 淡入 |
| shot_02 | 5 秒 | 3 秒 | 保留 | 箭楼远景，去掉推镜 | E1S02 | 远景 | 固定 | 夜 | 直切 |
| shot_03 | 9 秒 | 4 秒 | 合并 | 与 shot_04 合成一个下摇镜头 | E1S03 | 近景 | 下摇 | 夜 | 直切 |`;

const MESSAGE_PARAGRAPH = "第二段从城门打开开始，节奏已经比较紧凑：守门人和巡夜人的对话控制在两个镜头以内，旁白只补充时间与地点。需要注意的是第 9 个镜头的提示词里同时写了「清晨」和「夜色」，生成时容易出现光线不一致，建议统一成「破晓前」。另外第 11 个镜头的人物站位与第 10 个镜头相反，剪在一起会有跳轴的感觉。";

const MESSAGE_ENTRIES = entryLog((push) => {
  const say = (text: string) => push({ type: "user", content: [{ type: "text", text }] });
  const reply = (messageId: string, content: unknown[]) => push({ type: "assistant", message_id: messageId, content });

  push({
    type: "user",
    content: [
      { type: "image", source: { type: "base64", media_type: "image/png", data: IMAGE_DATA } },
      { type: "text", text: "帮我看看第 1 集的分镜，开场节奏是不是太慢了？参考图是上一版的开场构图。" },
    ],
  });
  reply("m-1", [
    {
      type: "thinking",
      thinking: "用户关心开场节奏。先读第 1 集剧本里各镜头的时长，再和后面段落的平均值比较。",
      signature: "sig",
    },
    { type: "tool_use", id: "tool-read-1", name: "Read", input: { file_path: "scripts/episode_1.json" } },
  ]);
  push({ type: "tool_result", tool_use_id: "tool-read-1", content: "{\"shots\": []}" });
  reply("m-2", [{ type: "text", text: REVIEW_REPLY }]);
  say(
    "参考这篇分析再看看第二段：https://example.com/storyboard/episode-1/opening-sequence/rhythm-analysis?version=20260101&section=night-patrol-and-city-gate 另外第二段里守门人那几句旁白是不是也可以删掉一些，我觉得信息有点重复，观众在画面里已经能看出时间和地点了。",
  );
  reply("m-3", [{ type: "text", text: MESSAGE_PARAGRAPH }]);
  say("先把开场三个镜头的提示词改掉。");
  reply("m-4", [{ type: "text", text: "好的，我先改 shot_03 的提示词，再" }]);
  push({ type: "system", subtype: "interrupt" });
  for (let round = 1; round <= 3; round += 1) {
    say(`继续第 ${round} 轮检查：只看第 ${round + 1} 段的镜头衔接。`);
    reply(`m-round-${round}`, [{ type: "text", text: `${MESSAGE_PARAGRAPH}\n\n${MESSAGE_PARAGRAPH}` }]);
  }
  say("继续，但只改开场三个镜头。");
  reply("m-last", [
    {
      type: "text",
      text: "开场三个镜头已经改好：\n\n- `shot_01` 压暗到雨夜的基调，时长改为 3 秒。\n- `shot_02` 去掉推镜，保留箭楼远景。\n- `shot_03` 与 `shot_04` 合成一个下摇镜头，时长 4 秒。",
    },
  ]);
});

const MESSAGES_API = sessionApi("session-stress", "第 1 集开场节奏", MESSAGE_ENTRIES);
const jumpToLatest = (page: Page) => page.getByRole("button", { name: "跳到最新", includeHidden: true });

async function messagesReady(page: Page) {
  await transcript(page).waitFor();
  await page.getByText("开场三个镜头已经改好").waitFor();
  await page.getByRole("region", { name: "代码块" }).waitFor();
  await page.getByRole("table", { name: "表格" }).waitFor();
}

async function expectAtEnd(page: Page) {
  await expect
    .poll(() =>
      transcript(page).evaluate((el) => Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop) <= 1),
    )
    .toBe(true);
}

const LONG_COMMAND =
  "ffprobe -v error -select_streams v:0 -show_entries stream=width,height,duration,r_frame_rate -of json videos/E1S01_v3.mp4 videos/E1S02_v2.mp4 videos/E1S03_v1.mp4";
const LONG_RESULT = Array.from(
  { length: 40 },
  (_, i) => `E1S${String(i + 1).padStart(2, "0")}  1080x1920  duration=${(4 + (i % 5) * 0.5).toFixed(1)}s  r_frame_rate=24/1  codec=h264  bitrate=8.2Mb/s`,
).join("\n");
const LONG_ERROR = `PermissionError: 文件围栏拒绝读取项目目录之外的路径 /data/projects/other-project/scripts/episode_1.json。${"只能读取当前项目 demo 下的业务文件，越界路径不会被读取。".repeat(6)}`;

const TOOL_ENTRIES = entryLog((push) => {
  const toolUse = (id: string, name: string, input: Record<string, unknown>, parent?: string) =>
    push({
      type: "assistant",
      message_id: `m-${id}`,
      content: [{ type: "tool_use", id, name, input }],
      ...(parent ? { parent_tool_use_id: parent } : {}),
    });
  const toolResult = (id: string, content: string, isError = false, parent?: string) =>
    push({
      type: "tool_result",
      tool_use_id: id,
      content,
      is_error: isError,
      ...(parent ? { parent_tool_use_id: parent } : {}),
    });

  push({ type: "user", content: [{ type: "text", text: "生成第 1 集缺的分镜图，再检查一下已有视频的规格。" }] });
  push({
    type: "assistant",
    message_id: "m-think",
    content: [{ type: "thinking", thinking: "先看制作计划，确认缺哪些分镜图。", signature: "sig" }],
  });
  toolUse("plan", "mcp__arcreel__get_workflow_plan", { episode_id: 1 });
  toolResult("plan", "{\"next_action\": \"generate_storyboards\"}");
  toolUse("boards", "mcp__arcreel__generate_storyboards", {
    script: "episode_1.json",
    segment_ids: ["E1S01", "E1S02", "E1S03", "E1S04", "E1S05", "E1S06"],
  });
  toolResult("boards", "{\"generation_batch\": {\"batch_id\": \"batch-7c1e\", \"queued\": 6}}");
  toolUse("probe", "Bash", { command: LONG_COMMAND });
  toolResult("probe", LONG_RESULT);
  toolUse("read-other", "Read", { file_path: "/data/projects/other-project/scripts/episode_1.json" });
  toolResult("read-other", LONG_ERROR, true);
  toolUse("skill", "Skill", { skill: "review-footage", args: "第 1 集全部视频单元" });
  toolResult("skill", "Launching skill: review-footage");

  toolUse("agent", "Agent", { subagent_type: "review-footage", description: "审阅第 1 集的视频单元", prompt: "逐个看联系表" });
  push({
    type: "user",
    parent_tool_use_id: "agent",
    content: [{ type: "text", text: "逐个看第 1 集视频单元的联系表，指出画面问题。" }],
  });
  toolUse("sub-inspect", "mcp__arcreel__inspect_video_units", { unit_ids: ["E1S01", "E1S02", "E1S03", "E1S04"] }, "agent");
  toolResult("sub-inspect", "{\"frames\": 32}", false, "agent");
  toolUse("sub-read", "mcp__arcreel__read_project_file", { path: "scripts/episode_1.json" }, "agent");
  toolResult("sub-read", "{\"segments\": []}", false, "agent");
  push({
    type: "assistant",
    message_id: "m-sub-text",
    parent_tool_use_id: "agent",
    content: [{ type: "text", text: "E1S03 的人物站位与 E1S02 相反，剪在一起会跳轴。" }],
  });
  toolResult(
    "agent",
    "审阅结论：\n\n- E1S03 与 E1S02 人物站位相反，建议重新生成 E1S03。\n- E1S05 的光线偏暖，与雨夜基调不一致。",
  );

  push({ type: "system", subtype: "task_started", task_id: "task-1", description: "批量生成分镜图" });
  push({
    type: "system",
    subtype: "task_notification",
    task_id: "task-1",
    task_status: "failed",
    description: "批量生成分镜图",
    summary: "图片供应商拒绝了 2 个请求，其余 4 张已生成",
  });

  toolUse("timeline", "mcp__arcreel__edit_timeline", {
    timeline: "tl-3f9a0c21",
    base_revision: 3,
    summary: "把 E1S03 换成重新生成的版本，压低开场原声",
    operations: [{ op: "set_volume", clip: "c1", volume: 0.4 }],
  });
  toolResult("timeline", "{\"revision\": 4}");
  push({
    type: "assistant",
    message_id: "m-reply",
    content: [{ type: "text", text: "分镜图已入队，审片发现 E1S03 需要重新生成，剪辑时间线也已经换上新版本。" }],
  });
  toolUse("pending", "mcp__arcreel__generate_videos", {
    script: "episode_1.json",
    target: { scope: "selected", ids: ["E1S03"] },
  });
});

const recordedScript = recordedDemoScript().script;

const segments = Array.from({ length: 6 }, (_, i) => ({
  segment_id: `E1S0${i + 1}`,
  episode: 1,
  duration_seconds: 6,
  segment_break: false,
  novel_text: `第 ${i + 1} 段原文。`,
  characters_in_segment: [],
  image_prompt: null,
  video_prompt: null,
}));

const TOOLS_API: ApiOverrides = {
  ...workspaceOverride({}, { scripts: { "episode_1.json": { ...recordedScript, segments } } }),
  ...sessionApi("session-work-rows", "第 1 集分镜与审片", TOOL_ENTRIES),
};
const row = (page: Page, name: RegExp) => transcript(page).getByRole("button", { name });

async function rowsReady(page: Page) {
  await transcript(page).waitFor();
  await row(page, /生成视频/).waitFor();
}

async function expectNoInnerScroll(page: Page, rowName: RegExp) {
  const trigger = row(page, rowName);
  const panelId = await trigger.getAttribute("aria-controls");
  expect(panelId).toBeTruthy();
  const scrollers = await page.locator(`[id="${panelId}"]`).evaluate((panel) =>
    [panel, ...panel.querySelectorAll<HTMLElement>("*")].filter((el) => {
      const { overflowY } = getComputedStyle(el);
      return (overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight;
    }).length,
  );
  expect(scrollers).toBe(0);
}

defineRegionScenarios("独立工程助手", [
  {
    name: "Agent 提问时问卷占用输入框的位置，待办进度显示在它上方",
    a11y: true,
    path,
    api: ASK_API,
    ready: questionReady,
    act: async (page) => {
      await expect(agentInput(page)).toBeHidden();
      await expect(questionnaire(page).getByRole("radio", { name: /雨夜城墙远景/ })).toBeVisible();
      await expect(questionnaire(page).getByRole("radio", { name: "其他" })).toHaveCount(0);
    },
  },
  {
    name: "展开待办清单后问卷压缩题目区，按钮仍可用",
    path,
    api: ASK_API,
    ready: questionReady,
    act: async (page) => {
      await todoRow(page).click();
      const list = page.getByRole("region", { name: "待办清单" });
      await expect(list).toContainText("整理改动清单交给你确认");
      await waitForEntrance(list);
      await expect(questionnaire(page).getByRole("button", { name: "下一题" })).toBeInViewport();
    },
  },
  {
    name: "回复进行中排队 20 条消息：托盘在自己的区域里滚动，停在最新一条，输入框与停止按钮仍在视口内",
    path,
    api: QUEUE_API,
    ready: queueReady,
    act: async (page) => {
      await expect(queueTray(page).getByText("第 20 条：结尾再加一个空镜")).toBeInViewport();
      await expect(queueTray(page).getByText(/^第 1 条：/)).not.toBeInViewport();
      await expect(agentInput(page)).toBeInViewport();
      await expect(assistant(page).getByRole("button", { name: "停止回复", exact: true })).toBeInViewport();
      const flowHeight = (await transcript(page).boundingBox())?.height ?? 0;
      expect(flowHeight, "托盘之上仍要留出消息区").toBeGreaterThan(48);
    },
  },
  {
    name: "Agent 提问期间排队 20 条消息：托盘与问卷都在视口内，托盘里没有立即发送",
    viewports: "both",
    path,
    api: QUEUE_ASK_API,
    ready: async (page) => {
      await queueReady(page);
      await questionnaire(page).waitFor();
    },
    act: async (page) => {
      await expect(queueTray(page).getByText("第 20 条：结尾再加一个空镜")).toBeInViewport();
      await expect(queueTray(page).getByRole("button", { name: "立即发送" })).toHaveCount(0);
      await expect(queueTray(page).getByRole("button", { name: "编辑" }).last()).toBeInViewport();
      await expect(questionnaire(page).getByRole("button", { name: "下一题" })).toBeInViewport();
      const flowHeight = (await transcript(page).boundingBox())?.height ?? 0;
      expect(flowHeight, "问卷与托盘之上仍要留出消息区").toBeGreaterThan(48);
    },
  },
  {
    name: "打开会话历史：长列表在自己的区域里滚动",
    path,
    api: HISTORY_API,
    ready: historyReady,
    act: async (page) => {
      await openHistory(page);
      await expect(page.getByRole("button", { name: /第 1 集开场节奏/ }).first()).toHaveAttribute(
        "aria-current",
        "true",
      );
    },
  },
  {
    name: "搜索会话没有匹配时说明原因",
    path,
    api: HISTORY_API,
    ready: historyReady,
    act: async (page) => {
      await openHistory(page);
      await page.getByRole("searchbox", { name: "搜索会话" }).fill("不存在的会话标题");
      await expect(assistant(page).getByRole("status")).toBeVisible();
    },
  },
  {
    name: "删除会话前确认",
    a11y: true,
    path,
    api: HISTORY_API,
    ready: historyReady,
    act: async (page) => {
      await openHistory(page);
      await page.getByRole("button", { name: /^删除会话「把第 3 集的旁白/ }).first().click();
      const dialog = page.getByRole("alertdialog");
      await dialog.waitFor();
      await waitForEntrance(dialog);
      await expect(dialog.getByRole("button", { name: "取消" })).toBeFocused();
    },
  },
  {
    name: "输入 / 打开斜杠命令菜单",
    path,
    api: HISTORY_API,
    ready: historyReady,
    act: async (page) => {
      await agentInput(page).click();
      await page.keyboard.type("/");
      const menu = page.getByRole("listbox", { name: "技能命令" });
      await menu.waitFor();
      await waitForEntrance(menu);
      await expect(agentInput(page)).toHaveAttribute("aria-expanded", "true");
    },
  },
  {
    name: "附加 5 张图片并写入长文本",
    path,
    api: HISTORY_API,
    ready: historyReady,
    act: async (page) => {
      const buffer = Buffer.from(IMAGE_DATA, "base64");
      await page.getByLabel("上传附件图片").setInputFiles(
        Array.from({ length: 5 }, (_, index) => ({ name: `ref-${index + 1}.png`, mimeType: "image/png", buffer })),
      );
      await expect(assistant(page).getByRole("button", { name: /^放大图片附件/ })).toHaveCount(5);
      await agentInput(page).fill(`${LONG_PARAGRAPH}\n${LONG_PARAGRAPH}`);
      await expect(page.getByRole("button", { name: "附加图片" })).toHaveCount(0);
    },
  },
  {
    name: "打开长会话时停在最新一条，不显示「跳到最新」",
    path,
    api: MESSAGES_API,
    viewports: "both",
    a11y: true,
    ready: messagesReady,
    act: async (page) => {
      await expectAtEnd(page);
      await expect(jumpToLatest(page)).toHaveAttribute("data-active", "false");
    },
  },
  {
    name: "上翻后出现「跳到最新」，点击回到底部",
    path,
    api: MESSAGES_API,
    ready: messagesReady,
    act: async (page) => {
      await transcript(page).hover();
      await page.mouse.wheel(0, -1600);
      await expect(jumpToLatest(page)).toHaveAttribute("data-active", "true");
      await jumpToLatest(page).click();
      await expectAtEnd(page);
      await expect(jumpToLatest(page)).toHaveAttribute("data-active", "false");
      await transcript(page).hover();
      await page.mouse.wheel(0, -1600);
      await expect(jumpToLatest(page)).toHaveAttribute("data-active", "true");
    },
  },
  {
    name: "原地编辑已发送的消息",
    path,
    api: MESSAGES_API,
    ready: messagesReady,
    act: async (page) => {
      await page.getByRole("button", { name: "编辑此消息并从这里重新发送" }).last().click();
      const editor = page.getByRole("textbox", { name: "改写消息内容" });
      await expect(editor).toBeFocused();
      await expect(editor).toHaveValue("继续，但只改开场三个镜头。");
      await expect(page.getByText("此消息之后的对话将被丢弃")).toBeVisible();
    },
  },
  {
    name: "放大用户消息里的图片附件",
    path,
    api: MESSAGES_API,
    a11y: true,
    ready: messagesReady,
    act: async (page) => {
      const thumbnail = page.getByRole("button", { name: "放大图片附件 1" });
      await thumbnail.scrollIntoViewIfNeeded();
      await thumbnail.click();
      const dialog = page.getByRole("dialog", { name: "图片附件 1" });
      await dialog.waitFor();
    },
  },
  {
    name: "压缩续接的会话：缺锚点的审片子代理显示推断出的描述与完成状态",
    a11y: true,
    path,
    api: CONTINUED_API,
    ready: continuedReady,
    act: async (page) => {
      const card = page.getByRole("button", { name: /审片：核对第 8 集 shot_01 到 shot_06/ });
      await expect(card).not.toContainText("已停止");
      await expect(card).not.toContainText("运行中");
    },
  },
  {
    name: "续接摘要是「上下文已压缩」分隔线，展开后看到很长的摘要",
    path,
    api: CONTINUED_API,
    ready: continuedReady,
    act: async (page) => {
      const marker = page.getByRole("button", { name: "上下文已压缩" });
      await marker.scrollIntoViewIfNeeded();
      await expect(page.getByText("主要请求")).toHaveCount(0);
      await marker.click();
      await expect(marker).toHaveAttribute("aria-expanded", "true");
      await expect(page.getByRole("heading", { name: "主要请求" })).toBeVisible();
      await marker.scrollIntoViewIfNeeded();
      // scrollIntoView 是程序滚动，会与原语的初始贴底状态交错；用真实上翻退出跟随，再核对按钮。
      await transcript(page).hover();
      const overflow = await transcript(page).evaluate((el) => el.scrollHeight - el.clientHeight > 8);
      if (overflow) {
        await page.mouse.wheel(0, 200);
        await expect.poll(() => transcript(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
        await page.mouse.wheel(0, -2000);
        await expect.poll(() => transcript(page).evaluate((el) => el.scrollTop)).toBe(0);
      }
      await expect(assistant(page).locator('[data-slot="message-scroller-button"]')).toHaveAttribute("data-active", String(overflow));
      await expect(page.getByRole("heading", { name: "主要请求" })).toBeVisible();
    },
  },
  {
    name: "失败卡片只给一句话结论与操作，不露出原始错误码",
    path,
    api: FAILURE_API,
    ready: failureReady,
    act: async (page) => {
      await expect(failureCard(page)).toContainText("模型服务限制了请求频率。");
      await expect(failureCard(page)).not.toContainText("rate_limit");
      await expect(failureCard(page)).not.toContainText("429");
      await expect(failureCard(page).getByRole("link", { name: "Agent 设置" })).toBeVisible();
      await expect(page.getByRole("alert")).toHaveCount(0);
    },
  },
  {
    name: "工序行默认收起：工具显示本地化名称与摘要，失败与运行中在收起状态即可辨认",
    a11y: true,
    path,
    api: TOOLS_API,
    ready: rowsReady,
    act: async (page) => {
      await expect(row(page, /读取文件.*失败/)).toHaveAttribute("aria-expanded", "false");
      await expect(row(page, /生成视频.*第 1 集 · S03.*运行中/)).toBeVisible();
      await expect(row(page, /修改剪辑时间线.*压低开场原声/)).toBeVisible();
      await expect(transcript(page).getByText(/mcp__arcreel__/)).toHaveCount(0);
    },
  },
  {
    name: "展开长结果：只显示前 10 行，「显示全部」后整段展开，不产生内层滚动",
    path,
    api: TOOLS_API,
    ready: rowsReady,
    act: async (page) => {
      const bash = row(page, /运行命令/);
      await bash.scrollIntoViewIfNeeded();
      await bash.click();
      await expect(transcript(page).getByText(/E1S10 {2}1080x1920/)).toBeVisible();
      await expect(transcript(page).getByText(/E1S40 {2}1080x1920/)).toHaveCount(0);
      await transcript(page).getByRole("button", { name: "显示全部" }).click();
      await expect(transcript(page).getByText(/E1S40 {2}1080x1920/)).toBeVisible();
      await expectNoInnerScroll(page, /运行命令/);

      const failed = row(page, /读取文件.*失败/);
      await failed.click();
      await expect(transcript(page).getByText(/PermissionError/)).toBeVisible();
      await expectNoInnerScroll(page, /读取文件/);
    },
  },
], { spec });

defineViewportContracts("工程助手紧凑视口", [
  {
    name: "手机竖屏时，问卷与待办进度同时出现，上方仍能看到消息",
    viewport: narrow,
    path,
    api: ASK_API,
    ready: questionReady,
    act: async (page) => {
      await expect(todoRow(page)).toBeInViewport();
      await expect(questionnaire(page).getByRole("button", { name: "下一题" })).toBeInViewport();
      const flowHeight = (await transcript(page).boundingBox())?.height ?? 0;
      expect(flowHeight, "问卷与待办之上仍要留出消息区").toBeGreaterThan(48);
    },
  },
  {
    name: "手机竖屏下的审批卡片完整显示长路径",
    viewport: narrow,
    path,
    api: {
      ...ASK_API,
      [`GET ${SESSIONS_PATH}/${ASK_SESSION_ID}/entries/stream`]: {
        status: 200,
        body: [
          "retry: 30000", "",
          "event: approval",
          `data: ${JSON.stringify({ approval_id: "read", tool_name: "Read", category: "file_read", blocked_path: BLOCKED_PATH })}`, "",
          "event: status", 'data: {"status":"running"}', "", "",
        ].join("\n"),
      },
    },
    ready: async (page) => { await page.getByText(BLOCKED_PATH, { exact: true }).waitFor(); },
    act: async (page) => {
      const card = assistant(page).getByRole("region", { name: "待审批操作" });
      const blockedPath = card.getByText(BLOCKED_PATH, { exact: true });
      await expect(blockedPath).toBeInViewport({ ratio: 1 });
      expect(await card.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(narrow.width);
      expect(await blockedPath.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    },
  },
  {
    name: "手机竖屏下禁用的权限选择器仍显示当前模式提示",
    viewport: narrow,
    path,
    api: {
      ...QUEUE_API,
      [`GET ${SESSIONS_PATH}/${QUEUE_SESSION_ID}`]: {
        status: 200, body: { session: { ...QUEUE_SESSION, permission_mode: "approval-required" } },
      },
    },
    ready: queueReady,
    act: async (page) => {
      const panel = assistant(page);
      const label = "权限模式：每次审批";
      const mode = panel.getByRole("combobox", { name: label });
      await expect(mode).toBeDisabled();
      await expect(mode).toHaveAttribute("title", label);
      await expect(mode).toBeInViewport({ ratio: 1 });
      const stop = panel.getByRole("button", { name: "停止回复", exact: true });
      await expect(stop).toBeInViewport({ ratio: 1 });
      const panelBounds = (await panel.boundingBox())!;
      const stopBounds = (await stop.boundingBox())!;
      expect(stopBounds.x + stopBounds.width).toBeLessThanOrEqual(panelBounds.x + panelBounds.width);
    },
  },
  {
    name: "上下文窗口进度圆环在对话栏展示，悬浮显示已用与剩余比例及 token 数（手机竖屏）",
    a11y: true,
    viewport: narrow,
    path,
    api: {
      ...HISTORY_API,
      [`GET ${SESSIONS_PATH}/${IDLE_SESSION_ID}`]: {
        status: 200,
        body: {
          session: {
            ...HISTORY_SESSIONS[0],
            model: "claude-sonnet-4-6",
            context_usage: {
              source: "sdk_context_usage",
              model: "claude-sonnet-4-6",
              used_tokens: 180_000,
              max_tokens: 475_000,
              percentage: 37.89,
            },
          },
        },
      },
    },
    ready: historyReady,
    act: async (page) => {
      const trigger = page.getByTestId("agent-context-usage-trigger");
      await expect(trigger).toBeInViewport();
      await trigger.hover();
      const tooltip = page.getByTestId("agent-context-usage-tooltip");
      await expect(tooltip).toBeVisible();
      await expect(tooltip).toContainText("38% 已用（剩余 62%）");
      await expect(tooltip).toContainText("已用 180k / 共 475k");
    },
  },
  {
    name: "手机竖屏时，代码块与宽表格在自己的区域里横向滚动",
    viewport: narrow,
    path,
    api: MESSAGES_API,
    ready: messagesReady,
    act: async (page) => {
      const code = page.getByRole("region", { name: "代码块" });
      await code.focus();
      await expect.poll(() => code.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
      await expect(code).toBeFocused();
      // 高亮分块异步替换首屏节点，替换后仍应保留键盘焦点。
      await expect.poll(async () => {
        await page.keyboard.press("ArrowRight");
        return code.evaluate((el) => document.activeElement === el ? el.scrollLeft : 0);
      }).toBeGreaterThan(0);
      const table = page.getByRole("table", { name: "表格" });
      await table.focus();
      await expect.poll(async () => {
        await page.keyboard.press("ArrowRight");
        return table.evaluate((el) => {
          for (let parent = el.parentElement; parent; parent = parent.parentElement) {
            if (parent.scrollWidth > parent.clientWidth && getComputedStyle(parent).overflowX === "auto") {
              return parent.scrollLeft;
            }
          }
          return 0;
        });
      }).toBeGreaterThan(0);
      await expect.poll(() => transcript(page).evaluate((el) => el.scrollLeft)).toBe(0);
    },
  },
  {
    name: "横向紧凑视口，展开思考过程",
    viewport: { width: 640, height: 720 },
    path,
    api: MESSAGES_API,
    ready: messagesReady,
    act: async (page) => {
      const thinking = page.getByRole("button", { name: "思考过程" });
      await thinking.scrollIntoViewIfNeeded();
      await thinking.click();
      await expect(thinking).toHaveAttribute("aria-expanded", "true");
      await expect(page.getByText("先读第 1 集剧本里各镜头的时长")).toBeVisible();
    },
  },
  {
    name: "手机竖屏时展开失败详情，长堆栈折行不撑出视口",
    viewport: narrow,
    path,
    api: FAILURE_API,
    ready: failureReady,
    act: async (page) => {
      const details = failureCard(page).getByRole("button", { name: "详情" });
      await details.click();
      await expect(details).toHaveAttribute("aria-expanded", "true");
      await expect(failureCard(page)).toContainText("rate_limit_error");
      await expect(page.getByTestId("failure-observation-json")).toContainText("subprocess_cli.py");
    },
  },
  {
    name: "手机竖屏，展开子智能体：子时间线的工序行与子智能体结论",
    viewport: narrow,
    path,
    api: TOOLS_API,
    ready: rowsReady,
    act: async (page) => {
      const subagent = row(page, /子智能体.*审阅第 1 集的视频单元/);
      await subagent.scrollIntoViewIfNeeded();
      await subagent.click();
      await expect(row(page, /查看视频单元画面.*第 1 集 · S01、S02、S03 等 4 个/)).toBeVisible();
      await expect(transcript(page).getByText("子智能体结论")).toBeVisible();
      await expect(transcript(page).getByText(/建议重新生成 E1S03/)).toBeVisible();
    },
  },
], { spec });
