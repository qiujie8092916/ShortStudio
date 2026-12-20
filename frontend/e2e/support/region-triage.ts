export type RegionContractTier = "protected" | "studio";

export const PROTECTED_CONTRACT_TAG = "@shared";
export const STUDIO_TAG = "@studio";

export interface RegionTriageEntry {
  readonly tier: RegionContractTier;
  readonly reason: string;
}

export const REGION_TRIAGE_MANIFEST = {
  "agent-tools.spec.ts": { tier: "studio", reason: "工程助手与工具" },
  "short-library.spec.ts": { tier: "studio", reason: "作品资产编辑与分类" },
  "first-use.spec.ts": { tier: "protected", reason: "首次使用的键盘与焦点管理" },
  "short-edit.spec.ts": { tier: "studio", reason: "剪辑、审片与导出" },
  "short-create.spec.ts": { tier: "studio", reason: "创作、片段与助手" },
  "agent-access.spec.ts": {
    tier: "protected",
    reason: "外部 Agent 接入与访问令牌管理（非工作台全局设置契约）",
  },
  "agent-memory.spec.ts": {
    tier: "protected",
    reason: "全局与项目 Agent 记忆管理（独立设置路由契约）",
  },
  "asset-library.spec.ts": {
    tier: "protected",
    reason: "全局资产库浏览与归档契约",
  },
  "create-project.spec.ts": {
    tier: "protected",
    reason: "项目大厅新建项目向导与无障碍契约",
  },
  "endpoints.spec.ts": {
    tier: "protected",
    reason: "自定义调用端点与 ComfyUI 节点绑定配置契约",
  },
  "file-view.spec.ts": {
    tier: "protected",
    reason: "项目设置独立路由下的文件视图与项目回收站契约",
  },
  "light-theme.spec.ts": {
    tier: "protected",
    reason: "浅色主题无障碍与对比度契约（含作品列表、创作与导出）",
  },
  "lobby.spec.ts": {
    tier: "protected",
    reason: "项目大厅、已删除项目、归档入口与待修复卡片契约",
  },
  "login.spec.ts": {
    tier: "protected",
    reason: "登录页表单、错误提示与无障碍契约",
  },
  "market.spec.ts": {
    tier: "protected",
    reason: "市场源管理与端点条目安装契约",
  },
  "not-found.spec.ts": {
    tier: "protected",
    reason: "未知路由 404 回退页契约",
  },
  "project-settings.spec.ts": {
    tier: "protected",
    reason: "独立全屏项目设置页（基础、风格、模型、配音、记忆）契约",
  },
  "providers.spec.ts": {
    tier: "protected",
    reason: "内置与自定义供应商、密钥、模型发现与定价配置契约",
  },
  "settings-arcreel-agent.spec.ts": {
    tier: "protected",
    reason: "全局设置 ShortStudio Agent 接入与并发配置契约",
  },
  "settings.spec.ts": {
    tier: "protected",
    reason: "全局设置（通用、默认模型、媒体存储、素材库、提示词模板、关于）契约",
  },
  "usage.spec.ts": {
    tier: "protected",
    reason: "全局使用记录、费用明细与 Agent 会话统计契约",
  },

} as const satisfies Record<string, RegionTriageEntry>;

export type RegionSpecFile = keyof typeof REGION_TRIAGE_MANIFEST;

export function regionContractTag(tier: RegionContractTier): string {
  return tier === "protected" ? PROTECTED_CONTRACT_TAG : STUDIO_TAG;
}

export function regionSpecTier(specFile: RegionSpecFile): RegionContractTier {
  return REGION_TRIAGE_MANIFEST[specFile].tier;
}
