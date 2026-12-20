import { useState } from "react";
import { BookOpenText } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { tr } from "@/i18n/studioText";
import type { Actor } from "./model";

type Props = {
  actor: Actor;
  name: string;
  prompt: string;
  change: (prompt: string) => void;
};

export function ActorNotes({ actor, name, prompt, change }: Props) {
  const [open, show] = useState(false);
  const [excerpt, write] = useState("");
  const profile = actor.studio_profile;
  const fields = [
    [tr("性格与生活方式"), profile?.personality],
    [tr("造型偏好"), profile?.style],
    [tr("稳定特征"), profile?.identity],
    [tr("允许变化的特征"), profile?.changes],
    [tr("角色描述"), actor.description],
  ] as const;
  const sections = fields.filter(([, text]) => text?.trim());
  if (!sections.length) return null;
  const next = [prompt, excerpt.trim()].filter(Boolean).join("\n");
  const duplicate = !!excerpt.trim() && prompt.includes(excerpt.trim());
  function toggle(value: boolean) {
    if (!value) write("");
    show(value);
  }
  return (
    <div className="mt-2 space-y-1">
      <Button size="sm" variant="outline" className="max-w-full" onClick={() => show(true)}>
        <BookOpenText />
        <span className="truncate">{tr("人物设定")} · {name}</span>
      </Button>
      <p className="text-xs text-muted-foreground">{tr("参考图不含文字设定。需要的内容请写入创作描述。")}</p>
      <Dialog open={open} onOpenChange={toggle}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{tr("人物设定")} · {name}</DialogTitle>
            <DialogDescription>
              {tr("选取或改写本次需要的内容。只有加入创作描述的文字才会随提示词提交。")}
            </DialogDescription>
          </DialogHeader>
          <DialogBody spacing={3}>
            {sections.map(([label, text]) => (
              <section key={label} className="space-y-2">
                <h4 className="text-sm font-medium">{label}</h4>
                {text?.split(/\n+/).map((line, index) => line.trim() && (
                  <div key={index} className="rounded-lg border p-2">
                    <p className="select-text whitespace-pre-wrap break-words text-sm">{line}</p>
                    <Button size="xs" variant="ghost" className="mt-1" disabled={excerpt.includes(line.trim())}
                      onClick={() => write([excerpt, line.trim()].filter(Boolean).join("\n"))}>
                      {tr("选用此段")}
                    </Button>
                  </div>
                ))}
              </section>
            ))}
            <label className="grid gap-2 text-sm">
              {tr("本次补充")}
              <Textarea value={excerpt} onChange={(e) => write(e.target.value)} rows={4} maxLength={8000}
                placeholder={tr("写下本次造型、环境细节以及随动作变化的眼神和表情…")} />
            </label>
            {duplicate && <p role="status">{tr("创作描述已包含这段文字")}</p>}
            {next.length > 8000 && <p role="alert">{tr("请缩短指令、拍点或来源链接")}</p>}
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => toggle(false)}>{tr("取消")}</Button>
            <Button disabled={duplicate || !excerpt.trim() || next.length > 8000} onClick={() => {
              change(next);
              toggle(false);
            }}>{tr("加入创作描述")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
