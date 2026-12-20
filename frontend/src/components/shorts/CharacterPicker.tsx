import { useCategories } from "./categories";
import { NativeSelect } from "@/components/ui/native-select";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogBody,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Check, UsersRound } from "lucide-react";
import { tr } from "@/i18n/studioText";
import { cover, searchEntries, useDirectory } from "./catalog";
import { CatalogPreview } from "./CatalogPreview";

export function CharacterButton({ stage = false }: { stage?: boolean }) {
  const [open, show] = useState(false);
  return (
    <>
      <Button
        variant={stage ? "ghost" : "outline"}
        size={stage ? "default" : "sm"}
        className={stage ? "border-stage-ink/20 text-stage-ink hover:bg-stage-ink/10 hover:text-stage-ink" : ""}
        onClick={() => show(true)}
      >
        <UsersRound />
        {tr("选择已有角色")}
      </Button>
      {open && <Picker close={() => show(false)} />}
    </>
  );
}
function Picker({ close }: { close: () => void }) {
  const dir = useDirectory();
  const [query, search] = useState(""),
    [id, pick] = useState("");
  const results = searchEntries(dir.items, "character", query, dir.project).filter((x) => !x.archived);
  const categories = useCategories(
    "character",
    results.map((a) => a.id),
  );
  const entries = results.filter((a) => categories.matches(a.id));
  const choice = entries.find((x) => x.id === id);
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !dir.busy) close();
      }}
    >
      <DialogContent showCloseButton={!dir.busy}>
        <DialogHeader>
          <DialogTitle>{tr("选择已有角色")}</DialogTitle>
          <DialogDescription>{tr("按角色名称或描述查找，无需提前收藏。")}</DialogDescription>
          {!dir.loading && categories.groups.length > 0 && (
            <NativeSelect
              aria-label={tr("分类")}
              value={categories.selected}
              onChange={(e) => {
                categories.filter(e.target.value);
                pick("");
              }}
            >
              {categories.filters.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.path} · {f.count}
                </option>
              ))}
            </NativeSelect>
          )}
          <Input
            type="search"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              pick("");
            }}
            aria-label={tr("搜索角色名称或描述")}
            placeholder={tr("搜索角色名称或描述")}
          />
        </DialogHeader>
        <DialogBody spacing={1} className="max-h-[50dvh]">
          {dir.loading
            ? tr("正在读取资产…")
            : !entries.length
              ? tr(query || categories.selected ? "没有匹配的角色" : "请先在资产库添加人物")
              : null}
          {entries.map((a) => (
            <button
              key={a.id}
              type="button"
              className="flex w-full items-center gap-3 rounded-xl border border-transparent p-2 text-left hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/5"
              aria-pressed={a === choice}
              onClick={() => pick(a.id)}
            >
              <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted">
                <CatalogPreview row={a} path={cover(a.details)} />
              </span>
              <span className="min-w-0 flex-1">
                <strong className="block truncate">{a.details.name}</strong>
                <span className="block truncate text-xs text-muted-foreground">
                  {a.members[dir.project] ? tr("当前作品") : a.works.join(" · ") || tr("资产库")}
                </span>
              </span>
              {a === choice && <Check size={16} />}
            </button>
          ))}
        </DialogBody>
        {dir.error && (
          <p role="alert" className="px-5 text-destructive">
            {dir.error}
          </p>
        )}
        <p className="px-5 pb-3 text-xs text-muted-foreground">
          {tr("关联后共用人物档案和默认参考。已有草稿和成片保持不变。")}
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            {tr("取消")}
          </Button>
          <Button
            disabled={dir.busy || !choice}
            onClick={() => choice && void dir.perform("use", choice, {}, close)}
          >
            {dir.busy
              ? tr("处理中…")
              : !dir.ctx?.studio.grid?.references
                ? tr("关联到作品")
                : choice?.members[dir.project]
                  ? tr("用于当前创作")
                  : tr("关联并使用")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
