import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { tr } from "@/i18n/studioText";

import { useState } from "react";
import { useLocation } from "wouter";
import { Plus, Check, ChevronsUpDown, Clapperboard, Search } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { errMsg } from "@/utils/async";
import { home, type Overview } from "./model";
import { post } from "./studio";

export function Projects({
  info,
  project,
  blocked,
}: {
  info: Overview;
  project?: string;
  blocked?: boolean;
}) {
  const [, navigate] = useLocation();
  const [panel, setPanel] = useState<"choose" | "create">();
  const [term, search] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const current = info.projects.find((p) => p.name === project);
  const results = info.projects.filter((p) =>
    p.title.toLocaleLowerCase().includes(term.trim().toLocaleLowerCase()),
  );
  function open(id: string) {
    setPanel(undefined);
    search("");
    if (id !== project) navigate("~" + home(id));
  }
  async function create(form: FormData) {
    const rawTitle = form.get("title");
    const title = typeof rawTitle === "string" ? rawTitle.trim() : "";
    if (!title) return fail(tr("请填写作品名称"));
    setBusy(true);
    try {
      const name = await createWork(title, form.get("ratio") === "16:9" ? "16:9" : "9:16");
      open(name);
    } catch (e) {
      fail(tr(errMsg(e)));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      {project && (
        <Button
          className="min-w-0 max-w-72 shrink justify-between"
          variant="outline"
          aria-label={tr("切换作品 · ") + (current?.title || project)}
          disabled={blocked}
          onClick={() => {
            setPanel("choose");
            search("");
          }}
        >
          <span className="truncate">{current?.title || project}</span>
          <ChevronsUpDown />
        </Button>
      )}
      <Button
        size={project ? "icon" : "lg"}
        variant={project ? "ghost" : "default"}
        title={tr("新作品")}
        aria-label={tr("新作品")}
        disabled={blocked}
        onClick={() => {
          fail("");
          setPanel("create");
        }}
      >
        <Plus />
        {!project && tr("新作品")}
      </Button>
      <Dialog
        open={!!panel}
        onOpenChange={(open) => {
          if (!busy && !open) setPanel(undefined);
        }}
      >
        <DialogContent showCloseButton={!busy}>
          <DialogHeader>
            <DialogTitle>{panel === "choose" ? tr("切换作品") : tr("新作品")}</DialogTitle>
          </DialogHeader>
          {panel === "choose" ? (
            <>
              <div className="flex items-center gap-2 border-b px-5 py-3">
                <Search size={16} />
                <Input
                  className="h-8 w-full bg-transparent"
                  value={term}
                  aria-label={tr("搜索作品")}
                  placeholder={tr("搜索作品名称")}
                  onChange={(e) => search(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing && results.length === 1)
                      open(results[0].name);
                  }}
                />
              </div>
              <ul className="relative max-h-[52dvh] overflow-auto p-2">
                {results.map((p) => (
                  <li key={p.name}>
                    <button
                      className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left hover:bg-muted aria-[current=true]:text-primary"
                      aria-current={project === p.name}
                      onClick={() => open(p.name)}
                    >
                      <Clapperboard className="size-4 shrink-0" />
                      <span className="flex-1 truncate">{p.title}</span>
                      {p.name === project && <Check size={16} />}
                    </button>
                  </li>
                ))}
                {!results.length && <li className="p-4 text-muted-foreground">{tr("未找到作品")}</li>}
              </ul>
              <div className="flex flex-wrap justify-between border-t p-3">
                <Button variant="ghost" onClick={() => navigate("~/app/shorts")}>
                  {tr("最近作品")}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    fail("");
                    setPanel("create");
                  }}
                >
                  <Plus />
                  {tr("新作品")}
                </Button>
              </div>
            </>
          ) : (
            <form
              className="relative st-fields min-h-0 space-y-4 overflow-y-auto p-5"
              onSubmit={(e) => {
                e.preventDefault();
                void create(new FormData(e.currentTarget));
              }}
            >
              <label>
                {tr("作品名称")}
                <Input
                  required
                  className="st-field"
                  name="title"
                  maxLength={80}
                  placeholder={tr("例如，周末的海边")}
                />
              </label>
              <label>
                {tr("画幅")}
                <NativeSelect className="st-field" name="ratio">
                  <option>9:16</option>
                  <option>16:9</option>
                </NativeSelect>
              </label>
              {error && <p role="alert">{error}</p>}
              <Button type="submit" disabled={busy}>
                {busy ? tr("创建中…") : tr("创建作品")}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

export async function createWork(title: string, ratio: string) {
  const { name } = await post<{ name: string }>("/projects", {
    title,
    content_mode: "ad",
    generation_mode: "reference_video",
    aspect_ratio: ratio,
  });

  await post("/projects/" + encodeURIComponent(name) + "/episodes/1/blank-script");
  return name;
}
