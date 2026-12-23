import { useMemo } from "react";
import { create } from "zustand";
import { API } from "@/api";
import type { SettingsSection } from "@/app-routes";
import { fallbackOnNonAbort, reportNonAbortError } from "@/utils/async";

export interface ConfigIssue {
  key: string;
  section: SettingsSection;
  label: string;
  description?: string;
}

async function getConfigStatus(): Promise<{
  issues: ConfigIssue[];
  availableMediaTypes: string[];
  isEmbeddedAgentConfigured: boolean;
}> {
  const issues: ConfigIssue[] = [];

  // Use the same enabled, account-scoped candidates as the default model picker.
  // A connected account alone does not establish a generation capability.
  const [{ settings, options }, autoBackends] = await Promise.all([
    API.getSystemConfig({ studio: true }),
    API.getAutoBackends().catch(fallbackOnNonAbort("config-status:auto-backends", null)),
  ]);
  const models = {
    video: options.video_backends,
    image: options.image_backends,
    text: options.text_backends,
    audio: options.audio_backends ?? [],
  };
  const availableMediaTypes = (["image", "video", "text", "audio"] as const)
    .filter(type => models[type].length > 0);

  const defaultModels = [
    {
      type: "video",
      layers: [settings.default_video_backend, settings.default_video_backend_i2v, settings.default_video_backend_r2v],
      auto: [autoBackends?.i2v, autoBackends?.r2v],
    },
    {
      type: "image",
      layers: [settings.default_image_backend, settings.default_image_backend_t2i, settings.default_image_backend_i2i],
      auto: [autoBackends?.t2i, autoBackends?.i2i],
    },
    {
      type: "text",
      layers: [settings.default_text_backend, settings.text_backend_simple, settings.text_backend_complex],
      auto: [autoBackends?.text, autoBackends?.text],
    },
  ] as const;
  for (const { type, layers, auto } of defaultModels) {
    if (!models[type].length) {
      issues.push({
        key: `no-${type}-provider`,
        section: "providers",
        label: `${type}_provider_not_configured`,
      });
      continue;
    }
    const [base, ...subs] = layers;
    const covered = subs.every((sub, index) => {
      const selected = sub || base;
      // A disabled selection cannot silently fall back to another connection.
      return selected ? models[type].includes(selected) : !autoBackends || !!auto[index];
    });
    if (!covered) {
      issues.push({
        key: `no-default-${type}-model`,
        section: "default-models",
        label: `${type}_default_model_not_set`,
        description: "default_model_not_set_desc",
      });
    }
  }

  return {
    issues,
    availableMediaTypes,
    isEmbeddedAgentConfigured: settings.agent_configured ?? false,
  };
}


interface ConfigStatusState {
  issues: ConfigIssue[];
  isEmbeddedAgentConfigured: boolean;
  availableMediaTypes: string[];
  isComplete: boolean;
  loading: boolean;
  initialized: boolean;
  pendingRefresh: boolean;
  hasMediaType: (type: string) => boolean;
  fetch: () => Promise<void>;
  refresh: () => Promise<void>;
}

export const useConfigStatusStore = create<ConfigStatusState>((set, get) => {
  let inflight: Promise<void> | null = null;

  const run = async (): Promise<void> => {
    for (;;) {
      set({ loading: true, pendingRefresh: false });
      try {
        // react-doctor-disable-next-line react-doctor/async-await-in-loop -- 补跑必须等上一轮落地后再读 pendingRefresh，并发会让旧响应覆盖新数据
        const { issues, availableMediaTypes, isEmbeddedAgentConfigured } = await getConfigStatus();
        set({
          issues,
          availableMediaTypes,
          isEmbeddedAgentConfigured,
          isComplete: issues.length === 0,
          initialized: true,
        });
      } catch (err) {
        reportNonAbortError("config-status:refresh", err);
        set({ initialized: false, availableMediaTypes: [], isEmbeddedAgentConfigured: false });
      }
      if (!get().pendingRefresh) {
        set({ loading: false });
        break;
      }
    }
  };

  return {
    issues: [],
    isEmbeddedAgentConfigured: false,
    availableMediaTypes: [],
    isComplete: true,
    loading: false,
    initialized: false,
    pendingRefresh: false,

    hasMediaType: (type: string) => get().availableMediaTypes.includes(type),

    fetch: async () => {
      if (get().initialized) return;
      await (inflight ?? get().refresh());
    },

    refresh: () => {
      if (inflight) {
        set({ pendingRefresh: true });
        return inflight;
      }
      inflight = run().finally(() => {
        inflight = null;
      });
      return inflight;
    },
  };
});

const EMBEDDED_AGENT_ISSUE: ConfigIssue = {
  key: "no-embedded-agent",
  section: "arcreel-agent",
  label: "embedded_agent_not_configured",
  description: "embedded_agent_not_configured_desc",
};

export function useSectionConfigIssues(section?: SettingsSection): ConfigIssue[] {
  const issues = useConfigStatusStore((s) => s.issues);
  const agentMissing = useConfigStatusStore((s) => s.initialized && !s.isEmbeddedAgentConfigured);
  return useMemo(() => {
    const all = agentMissing ? [...issues, EMBEDDED_AGENT_ISSUE] : issues;
    return section ? all.filter((issue) => issue.section === section) : all;
  }, [issues, agentMissing, section]);
}
