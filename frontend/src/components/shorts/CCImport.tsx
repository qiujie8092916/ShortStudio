import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { tr } from "@/i18n/studioText";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errMsg } from "@/utils/async";
import { post } from "./studio";

type Kind = "mcp" | "prompts";
type Candidate = {
  key: string;
  name: string;
  label?: string;
  app?: string;
  content?: string;
  reason?: string;
  transport?: "stdio" | "http";
  command?: string;
  args?: string[];
  url?: string;
  missing?: string[];
};
type Props = { kind: Kind; refresh: () => void; existing?: string[] };

type Ticket = { ticket: string; body: string; port: number };
function isSite() {
  return new URL(document.URL).protocol === "https:";
}
export function approvedRows(popup: Window, { ticket, body, port }: Ticket): Promise<Candidate[]> {
  const local = "http://127.0.0.1:" + port;
  return new Promise((resolve, reject) => {
    let sent = false;
    const timer = window.setTimeout(() => finish(), 125000);
    const watch = window.setInterval(() => {
      if (popup.closed) finish();
    }, 500);
    function finish(rows?: Candidate[]) {
      window.removeEventListener("message", receive);
      window.clearTimeout(timer);
      window.clearInterval(watch);
      popup.close();
      if (Array.isArray(rows)) resolve(rows);
      else reject(Error(tr("未获得本机授权，请检查连接器和站点地址后重试。")));
    }
    function receive(e: MessageEvent<{type?: unknown; rows?: Candidate[]}>) {
      if (e.origin !== local || e.source !== popup) return;
      if (!sent && e.data?.type === "studio:ready") {
        sent = true;
        popup.postMessage({ type: "studio:request", ticket, body }, local);
      } else if (sent && e.data?.type === "studio:reply") finish(e.data.rows);
    }
    window.addEventListener("message", receive);
    popup.location.replace(local + "/authorize#" + document.documentElement.lang.split("-")[0]);
  });
}

async function readLocal(kind: Kind, selected?: string[]): Promise<Candidate[]> {
  if (!isSite() && new URL(document.URL).hostname !== "127.0.0.1")
    throw Error(tr("请用 HTTPS 域名或本机 127.0.0.1 地址登录工作台。"));
  const popup = isSite() ? window.open("about:blank", "_blank", "popup,width=620,height=720") : null;
  if (isSite() && !popup) throw Error(tr("请允许弹出本机授权窗口后重试。"));
  const { ticket, body, port } = await post<Ticket>("/shorts/personal/cc-switch", { kind, selected }).catch(
    (error) => {
      popup?.close();
      throw error;
    },
  );
  if (popup) return approvedRows(popup, { ticket, body, port });
  let response;
  try {
    response = await fetch("http://127.0.0.1:" + port + "/read", {
      method: "POST",
      redirect: "error",
      credentials: "omit",
      headers: { "Content-Type": "application/json", "X-Studio-Ticket": ticket },
      body,
      signal: AbortSignal.timeout(7000),
    });
  } catch {
    throw Error(tr("连接不到本机读取服务，请用工作台启动器检查服务后重试。"));
  }
  if (!response.ok)
    throw Error(
      response.status === 403
        ? tr("本机授权未通过，请刷新后重试。")
        : tr("无法读取 CC Switch，请检查本机配置目录和版本。"),
    );
  return (await response.json()) as Candidate[];
}

export function CCImport(props: Props) {
  const [open, show] = useState(false);
  return (
    <>
      <Button size="sm" variant="outline" onClick={() => show(true)}>
        <Download />
        {tr("从 CC Switch 导入")}
      </Button>
      {open && <ImportDialog {...props} close={() => show(false)} />}
    </>
  );
}
function ImportDialog({ kind, existing = [], refresh, close }: Props & { close: () => void }) {
  const [items, set] = useState<Candidate[]>([]);
  const [chosen, select] = useState<string[]>([]);
  const [stage, step] = useState<"list" | "preview" | "result">("list");
  const [loading, busy] = useState(!isSite());
  const [started, start] = useState(!isSite());
  const [error, fail] = useState("");
  const [query, search] = useState("");
  const [results, report] = useState<string[]>([]);
  const mcp = kind === "mcp";
  async function load(keys?: string[]) {
    busy(true);
    fail("");
    try {
      const rows = await readLocal(kind, keys);
      if (keys && rows.length !== keys.length) throw Error(tr("来源已变化，请重新打开导入列表。"));
      set(rows);
      if (!keys) select((prev) => prev.filter((key) => rows.some((row) => row.key === key && !row.reason)));
      step(keys ? "preview" : "list");
      search("");
    } catch (e) {
      fail(tr(errMsg(e)));
    } finally {
      busy(false);
    }
  }
  useEffect(() => {
    if (isSite()) return;
    let active = true;
    void readLocal(kind)
      .then((rows) => {
        if (active) set(rows);
      })
      .catch((e) => {
        if (active) fail(tr(errMsg(e)));
      })
      .finally(() => {
        if (active) busy(false);
      });
    return () => {
      active = false;
    };
  }, [kind]);
  const filtered = items.filter((row) =>
    [row.label, row.name, row.app, row.transport].join(" ").toLowerCase().includes(query.toLowerCase()),
  );
  function blocked(item: Candidate) {
    if (item.reason) return tr(item.reason);
    if (stage !== "preview") return "";
    const name = item.name.trim();
    if (mcp && (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(name) || name.toLowerCase() === "arcreel"))
      return tr("服务标识需以字母或数字开头，限 64 个字母、数字、点、下划线或短横线，不能使用保留名 arcreel");
    if (mcp && existing.includes(name)) return tr("已有同名服务，请修改标识");
    if (!mcp && (!name || name.length > 160)) return tr("请输入 1 至 160 字的名称");
    if (
      items.some(
        (other) =>
          other !== item &&
          other.app === item.app &&
          (mcp
            ? other.name.trim() === name
            : other.name.trim().normalize("NFKC").toLowerCase() === name.normalize("NFKC").toLowerCase()),
      )
    )
      return tr("所选条目重名，请修改后再导入");
    return "";
  }
  async function commit() {
    busy(true);
    const log: string[] = [];
    for (const row of items) {
      if (blocked(row)) {
        log.push(tr("跳过 · ") + row.name);
        continue;
      }
      try {
        if (mcp) {
          const { name, transport, command, url, args, missing } = row;
          await post("/mcp-servers/cc-switch", {
            name: name.trim(),
            transport,
            command,
            url,
            args,
            missing,
            display_name: row.label,
          });
        } else {
          const { name, app, content } = row;
          await post("/shorts/personal/prompts", { name: name.trim(), app, content });
        }
        log.push((mcp ? tr("已导入，暂未启用") : tr("已加入个人提示词")) + " · " + row.name);
      } catch (e) {
        log.push(row.name + tr(" · 未导入，") + tr(errMsg(e)));
      }
    }
    report(log);
    step("result");
    busy(false);
    refresh();
  }
  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && !loading) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] max-w-2xl" showCloseButton={!loading}>
        <DialogHeader>
          <DialogTitle>
            {tr("从 CC Switch 导入")}
            {mcp ? tr(" MCP 服务") : tr("提示词")}
          </DialogTitle>
        </DialogHeader>
        <div className="relative min-w-0 space-y-3 overflow-auto px-5 py-4">
          <p className="text-sm leading-6 text-muted-foreground">
            {mcp
              ? tr(
                  "导入到工作台的 MCP 服务，默认停用。请检查本机路径、容器依赖并补填凭据后启用。不会自动执行命令。请检查启动参数和地址中是否有敏感信息。",
                )
              : tr("按应用保存独立副本。请先检查内容和敏感信息，只会导入你确认的文本。")}
          </p>
          {isSite() && !loading && (!started || error) && (
            <div className="space-y-3">
              <p>{tr("请在安装 CC Switch 的电脑上启动已绑定此站点的连接器。列表和所选详情需分别授权。")}</p>
              <Button
                onClick={() => {
                  start(true);
                  void load();
                }}
              >
                {tr("连接本机")}
              </Button>
            </div>
          )}
          {loading ? (
            <p role="status">{tr("正在处理…")}</p>
          ) : stage === "result" ? (
            <div className="space-y-2 text-sm" role="status">
              {results.map((msg, i) => (
                <p key={i}>{msg}</p>
              ))}
            </div>
          ) : (
            <>
              {stage === "list" && !!items.length && (
                <>
                  <Input
                    type="search"
                    className="st-field"
                    placeholder={tr("搜索名称或应用")}
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                  <p className="text-xs text-muted-foreground">
                    {tr("共")} {items.length} {tr("项 · 已选")} {chosen.length} {tr("项")}
                    {chosen.length >= 100 && tr("（单次最多 100 项）")}
                  </p>
                </>
              )}
              {started && !filtered.length && !error && <p>{tr("没有可显示的条目。")}</p>}
              {filtered.map((row) => {
                const reason = blocked(row);
                return (
                  <div key={row.key} className="space-y-2 rounded-lg border p-3">
                    <label className="flex items-start gap-3 text-sm">
                      {stage === "list" && (
                        <input
                          className="mt-1 size-4 shrink-0 accent-primary"
                          type="checkbox"
                          disabled={!!reason || (chosen.length >= 100 && !chosen.includes(row.key))}
                          checked={chosen.includes(row.key)}
                          onChange={(e) =>
                            select(
                              e.target.checked ? [...chosen, row.key] : chosen.filter((k) => k !== row.key),
                            )
                          }
                        />
                      )}
                      <span className="min-w-0 break-words font-medium">
                        {row.label || row.name}{" "}
                        <span className="text-xs text-muted-foreground">{row.transport || row.app}</span>
                      </span>
                    </label>
                    {reason && <p className="text-xs text-destructive">{reason}</p>}
                    {stage === "list" && mcp && existing.includes(row.name) && (
                      <p className="text-xs text-muted-foreground">
                        {tr("已有同名服务，可在预览时修改标识")}
                      </p>
                    )}
                    {!row.reason && stage === "preview" && (
                      <>
                        <label className="block text-xs">
                          {mcp ? tr("服务标识") : tr("提示词名称")}
                          <Input
                            className="st-field"
                            value={row.name}
                            onChange={(e) =>
                              set(
                                items.map((item) => (item === row ? { ...row, name: e.target.value } : item)),
                              )
                            }
                          />
                        </label>
                        {mcp ? (
                          <>
                            <pre className="whitespace-pre-wrap break-all rounded bg-muted p-2 text-xs">
                              {row.url || [row.command, ...(row.args ?? [])].join(" ")}
                            </pre>
                            {!!row.missing?.length && (
                              <p className="break-words text-xs text-muted-foreground">
                                {tr("需手动配置 ·")} {row.missing.join("、")}
                              </p>
                            )}
                          </>
                        ) : (
                          <Textarea
                            aria-label={tr("待导入的提示词")}
                            className="st-field min-h-44"
                            value={row.content}
                            onChange={(e) =>
                              set(
                                items.map((item) =>
                                  item === row ? { ...row, content: e.target.value } : item,
                                ),
                              )
                            }
                          />
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t p-3">
          <Button variant="ghost" onClick={close} disabled={loading}>
            {stage === "result" ? tr("完成") : tr("取消")}
          </Button>
          {started && stage === "list" && (
            <Button disabled={loading || !chosen.length} onClick={() => void load(chosen)}>
              {tr("预览所选")}
            </Button>
          )}
          {stage === "preview" && (
            <>
              <Button variant="outline" disabled={loading} onClick={() => void load()}>
                {tr("返回选择")}
              </Button>
              <Button
                disabled={
                  loading ||
                  !items.length ||
                  items.some((item) => blocked(item) || !item.name.trim() || (!mcp && !item.content?.trim()))
                }
                onClick={() => void commit()}
              >
                {tr("确认导入")}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
