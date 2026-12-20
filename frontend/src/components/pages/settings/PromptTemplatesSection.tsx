import { tr } from "@/i18n/studioText";
import { PersonalPrompts } from "@/components/shorts/PersonalPrompts";
import { useLocation, useSearch } from "wouter";
import { PromptPartialDetailView } from "./PromptPartialDetailView";
import { PromptTemplateDetailView } from "./PromptTemplateDetailView";
import { PromptTemplateList } from "./PromptTemplateList";

export function PromptTemplatesSection() {
  const [location, navigate] = useLocation();
  const search = useSearch();
  const params = new URLSearchParams(search);
  const templateId = params.get("template");
  const partialName = params.get("partial");

  const open = (changes: { template?: string | null; partial?: string | null }) => {
    const next = new URLSearchParams(search);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    navigate(`${location}?${next.toString()}`);
  };

  if (partialName) {
    return (
      <PromptPartialDetailView
        key={partialName}
        name={partialName}
        backTo={templateId ? "template" : "list"}
        onBack={() => open({ partial: null })}
        onOpenTemplate={(id) => open({ template: id, partial: null })}
      />
    );
  }
  if (templateId) {
    return (
      <PromptTemplateDetailView
        key={templateId}
        templateId={templateId}
        onBack={() => open({ template: null })}
        onOpenPartial={(name) => open({ partial: name })}
      />
    );
  }
  return (
    <>
      <PersonalPrompts />
      <details className="st-panel st-template-group">
        <summary className="cursor-pointer text-sm font-medium">{tr("高级 · Agent 系统模板")}</summary>
        <p className="my-3 text-xs text-muted-foreground">{tr("模板原文保留来源语言，仅用于高级 Agent。")}</p>
        <PromptTemplateList onSelect={(id) => open({ template: id })} />
      </details>
    </>
  );
}
