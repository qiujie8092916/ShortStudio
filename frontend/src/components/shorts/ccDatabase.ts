import init from "sql.js";
import wasm from "sql.js/dist/sql-wasm-browser.wasm?url";

const secret = /token|passw|secret|api[_-]?key|bearer|authorization|private[_-]?key|sk-[\w-]{8}|:\/\/[^/]+@|[A-Za-z0-9_-]{42,}|[?\n\r\0]/i;
const invalid = {reason:"无法解析这条配置"};
function service(id: string, label: string, raw: string) {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return invalid;
    const cfg = parsed as Record<string, unknown>;
    const transport = cfg.type || cfg.transport || "";
    if (typeof transport !== "string") return invalid;
    const type = transport.toLowerCase();
    if (!["", "http", "stdio", "streamable-http", "streamable_http"].includes(type))
      return {reason:"不支持的传输类型"};
    const name = (/^[\w.-]{1,64}$/.test(id) ? id : label).replace(/[^\w.-]+/g, "-").replace(/^[._-]+/, "").slice(0,64);
    const keys = ["env","headers","http_headers","env_http_headers"].flatMap(k => Object.keys(cfg[k] || {}));
    if (cfg.bearer_token_env_var || cfg.oauth) keys.push("Authorization");
    const missing = [...new Set(keys.filter(k => /^[\w.-]{1,100}$/.test(k)))].sort();
    if (type === "stdio" || (!type && cfg.command)) {
      const command = cfg.command;
      const rawArgs: unknown = cfg.args ?? [];
      if (typeof command !== "string" || !command.trim() || !Array.isArray(rawArgs)) return invalid;
      const args = (rawArgs as unknown[]).filter((arg): arg is string => typeof arg === "string");
      if (args.length !== rawArgs.length) return invalid;
      if ([command,...args].some(a => secret.test(a))) return {reason:"启动参数可能包含凭据，请在工作台手动配置"};
      return {name,missing,transport:"stdio" as const,command,args};
    }
    const url = cfg.url || cfg.httpUrl || cfg.serverUrl;
    if (typeof url !== "string") return invalid;
    const target = new URL(url);
    if (!["https:","http:"].includes(target.protocol) || target.username || target.password || target.hash || secret.test(url))
      return {reason:"地址含认证信息或查询参数，请在工作台手动配置"};
    return {name,missing,transport:"http" as const,url};
  } catch { return invalid; }
}

export async function readDatabase(file: File, kind: "prompts" | "mcp", selected?: string[]) {
  if (!file.size || file.size > 128*1024*1024) throw Error("请选择不超过 128 MiB 的 CC Switch 数据库");
  const SQL = await init({locateFile: () => wasm});
  const db = new SQL.Database(new Uint8Array(await file.arrayBuffer()));
  try {
    db.run("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;");
    const prompts = kind === "prompts";
    const rows = db.exec(prompts
      ? "SELECT id, app_type, name FROM prompts ORDER BY app_type, name"
      : "SELECT id, name, server_config FROM mcp_servers ORDER BY name")[0]?.values ?? [];
    const wanted = selected && new Set(selected);
    return rows.map(([id,a,b]) => {
      const key = JSON.stringify([id, prompts ? a : null]);
      if (wanted && !wanted.has(key)) return null;
      if (prompts) {
        const entry = {key,app:String(a),name:String(b)};
        if (!wanted) return entry;
        const text = db.exec("SELECT content FROM prompts WHERE app_type=? AND id=?", [a,id])[0]?.values[0][0];
        return typeof text === "string" && text.trim() && text.length <= 128000
          ? {...entry,content:text} : {...entry,reason:"提示词为空或长度超过 128000 字符"};
      }
      const value = service(String(id), String(a), String(b));
      return {key,label:String(a),name:String(a), ...value};
    }).filter(row => row !== null);
  } catch { throw Error("无法读取 CC Switch 数据库，请退出 CC Switch 后重新选择 cc-switch.db"); }
  finally { db.close(); }
}
