import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { tr } from "@/i18n/studioText";
import { useState } from "react";
import { BookOpen, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errMsg } from "@/utils/async";
import { post, useLoad } from "./studio";
import { CCImport } from "./CCImport";

export const promptApi = "/shorts/personal/prompts";
export type Snippet = { id: string; name: string; app: string; content: string };

function PromptList({ items, onSelect }: { items: Snippet[]; onSelect?: (text: string) => void }) {
  const [query, search] = useState("");
  const [error, fail] = useState("");
  const [removed, hide] = useState<string[]>([]);
  const [removing, setRemoving] = useState(false);
  const shown = items.filter(
    (p) => !removed.includes(p.id) && [p.name, p.app].join(" ").toLowerCase().includes(query.toLowerCase()),
  );
  async function remove(item: Snippet) {
    if (!confirm(tr("从工作台移除「") + item.name + tr("」？CC Switch 中的原文不变。"))) return;
    fail("");
    setRemoving(true);
    try {
      await post(promptApi + "/" + item.id, undefined, "DELETE");
      hide((ids) => [...ids, item.id]);
    } catch (e) {
      fail(tr(errMsg(e)));
    } finally {
      setRemoving(false);
    }
  }
  return (
    <div className="space-y-2">
      {items.length > 4 && (
        <Input
          className="st-field"
          type="search"
          placeholder={tr("按名称或应用搜索")}
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      )}
      {!shown.length && (
        <p className="py-2 text-sm text-muted-foreground">
          {query ? tr("未找到匹配项") : tr("暂无个人提示词。在「设置 → 提示词模板」从 CC Switch 导入。")}
        </p>
      )}
      {shown.map((item) => (
        <details className="rounded-lg border p-3" key={item.id}>
          <summary className="cursor-pointer break-words text-sm font-medium">
            {item.name}{" "}
            <span className="font-normal text-muted-foreground">
              {" "}
              · {item.app} · {item.content.length} {tr("字")}
            </span>
          </summary>
          {onSelect ? (
            <InsertText text={item.content} apply={onSelect} />
          ) : (
            <>
              <p className="relative my-3 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-3 text-sm">
                {item.content}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={removing}
                onClick={() => void remove(item)}
              >
                <Trash2 />
                {tr("移除副本")}
              </Button>
            </>
          )}
        </details>
      ))}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
function InsertText({ text, apply }: { text: string; apply: (t: string) => void }) {
  const [value, edit] = useState(text);
  return (
    <>
      <Textarea
        className="st-field my-2 min-h-44"
        aria-label={tr("编辑本次插入内容")}
        value={value}
        onChange={(e) => edit(e.target.value)}
      />
      <Button type="button" size="sm" disabled={!value.trim()} onClick={() => apply(value)}>
        {tr("插入草稿")}
      </Button>
    </>
  );
}
export function PersonalPrompts() {
  const [revision, reload] = useState(0);
  const result = useLoad<Snippet[]>(promptApi, revision);
  const [error, fail] = useState("");
  const [saving, lock] = useState(false);
  async function save(form: HTMLFormElement) {
    if (saving) return;
    const fields = new FormData(form);
    lock(true);
    fail("");
    try {
      await post(promptApi, { name: fields.get("name"), content: fields.get("content"), app: "ShortStudio" });
      form.reset();
      reload((n) => n + 1);
    } catch (e) {
      fail(errMsg(e));
    } finally {
      lock(false);
    }
  }
  return (
    <section className="mb-6 space-y-3 rounded-xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">{tr("个人提示词")}</h2>
        <CCImport kind="prompts" refresh={() => reload((n) => n + 1)} />
      </div>
      <p className="text-sm text-muted-foreground">
        {tr("在 AI 会话或创作描述中点击「提示词」手动插入。导入不会改变系统模板或长期记忆。")}
      </p>
      <details>
        <summary className="cursor-pointer">{tr("新建提示词")}</summary>
        <form
          className="grid gap-2 py-2"
          onSubmit={(event) => {
            event.preventDefault();
            void save(event.currentTarget);
          }}
        >
          <label>
            {tr("名称")}
            <Input required name="name" maxLength={160} />
          </label>
          <label>
            {tr("提示词")}
            <Textarea required name="content" maxLength={128000} />
          </label>
          {error && <p role="alert">{error}</p>}
          <Button className="justify-self-start" type="submit" disabled={saving}>
            {tr("保存")}
          </Button>
        </form>
      </details>
      {result.error ? (
        <p role="alert">{result.error}</p>
      ) : result.data ? (
        <PromptList key={revision} items={result.data} />
      ) : (
        <p>{tr("正在读取…")}</p>
      )}
    </section>
  );
}
export function SnippetPicker({
  value,
  change,
  disabled,
}: {
  value: string;
  change: (text: string) => void;
  disabled?: boolean;
}) {
  const [open, show] = useState(false);
  const [error, fail] = useState("");
  const list = useLoad<Snippet[]>(open ? promptApi : "");
  function append(t: string) {
    const next = [value, t].filter(Boolean).join("\n");
    if (next.length > 8000) {
      fail(tr("超出输入框上限 ") + (next.length - 8000) + tr(" 字，请先精简本次插入内容。"));
      return;
    }
    change(next);
    show(false);
  }
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={tr("插入个人提示词")}
        disabled={disabled}
        onClick={() => {
          show(true);
          fail("");
        }}
      >
        <BookOpen />
        {tr("提示词")}
      </Button>
      {open && (
        <Dialog open onOpenChange={show}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{tr("插入个人提示词")}</DialogTitle>
            </DialogHeader>
            <div className="relative min-w-0 space-y-2 overflow-auto p-4">
              <p className="text-sm text-muted-foreground">
                {tr("展开可预览和修改这一次的内容。插入后保留原草稿，不会自动发送。")}
              </p>
              {list.error ? (
                <p role="alert">{list.error}</p>
              ) : list.data ? (
                <PromptList items={list.data} onSelect={append} />
              ) : (
                <p>{tr("正在读取…")}</p>
              )}
              {error && <p role="alert">{error}</p>}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
