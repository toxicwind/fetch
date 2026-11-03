/**
 * fetch — the dog fetches the data and brings it pretty.
 *
 * When text (terminal output, JSON dumps, audit tables) doesn't fit the
 * moment, fetch serves a beautiful dark HTML page instead. The omp-wtf
 * pattern, generalized: cached renders, phone-viewable, one daemon.
 *
 * Endpoints (:PORT, default 25242):
 *   GET  /page/:name        — the aesthetic page (cached render)
 *   PUT  /page/:name        — save data (JSON body) → renders
 *   GET  /page/:name?refresh=1
 *   GET  /json              — all page data as JSON
 *   GET  /pages             — page index
 *   GET  /status            — daemon state
 */
import { mkdirSync, existsSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const PORT = Number(process.env.FETCH_PORT ?? 25242);
const HOME = process.env.HOME ?? "";
const STATE = join(HOME, ".local/state/fetch");
const PAGES_DIR = join(STATE, "pages");
const RENDER_DIR = join(STATE, "renders");
mkdirSync(PAGES_DIR, { recursive: true });
mkdirSync(RENDER_DIR, { recursive: true });

const log = (...a: unknown[]) => console.log(new Date().toISOString(), "[fetch]", ...a);

// ── the renderer: data → beautiful dark HTML ──
function renderPage(name: string, data: unknown): string {
  const d = data as Record<string, unknown>;
  const title = String(d?.title ?? name);
  const accent = String(d?.accent ?? "#8ad7eb");
  const rows = Array.isArray(d?.rows) ? (d.rows as Array<Record<string, unknown>>) : null;
  const body = rows
    ? rows
        .map((r) => {
          const label = String(r.label ?? "");
          const value = String(r.value ?? "");
          const color = String(r.color ?? accent);
          return `<div class="row"><span class="label">${label}</span><span class="value" style="color:${color}">${value}</span></div>`;
        })
        .join("\n")
    : `<pre class="raw">${JSON.stringify(data, null, 2)}</pre>`;
  const foot = String(d?.foot ?? "fetch · the kelpie brings it pretty");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>fetch — ${title}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root { color-scheme: dark; }
  body { background:#1E202B; color:#D9E0EE; font-family:ui-monospace,monospace; margin:0; padding:2rem; max-width:52rem; margin-inline:auto; }
  h1 { color:${accent}; font-weight:600; letter-spacing:.03em; border-bottom:1px solid #333a4d; padding-bottom:.5rem; }
  .row { display:flex; justify-content:space-between; padding:.65rem .8rem; border-bottom:1px solid #2a3040; }
  .label { color:#9aa3b5; }
  .value { font-weight:700; text-align:right; }
  .raw { background:#181a23; padding:1rem; border-radius:8px; overflow-x:auto; }
  .meta { color:#666f80; font-size:.8rem; margin-top:1.5rem; }
</style></head><body>
<h1>🐕 fetch — ${title}</h1>
${body}
<div class="meta">${foot} · rendered ${new Date().toISOString()}</div>
</body></html>`;
}

function pagePaths(name: string) {
  const safe = name.replace(/[^a-z0-9-]/gi, "");
  return {
    data: join(PAGES_DIR, `${safe}.json`),
    html: join(RENDER_DIR, `${safe}.html`),
    safe,
  };
}

const server = Bun.serve({
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    const p = url.pathname;

    if (p === "/status") {
      const pages = readdirSync(PAGES_DIR).filter((f) => f.endsWith(".json")).map((f) => f.replace(".json", ""));
      return Response.json({ up: true, port: PORT, pages });
    }
    if (p === "/pages") {
      const pages = readdirSync(PAGES_DIR).filter((f) => f.endsWith(".json")).map((f) => f.replace(".json", ""));
      return new Response(pages.map((n) => `<a href="/page/${n}">/page/${n}</a>`).join("<br>"), { headers: { "content-type": "text/html" } });
    }
    if (p === "/json") {
      const pages = readdirSync(PAGES_DIR).filter((f) => f.endsWith(".json"));
      return Response.json(Object.fromEntries(pages.map((f) => [f.replace(".json", ""), JSON.parse(readFileSync(join(PAGES_DIR, f), "utf8"))])));
    }
    if (p.startsWith("/page/")) {
      const { data, html, safe } = pagePaths(p.replace("/page/", ""));
      const wantsRefresh = url.searchParams.has("refresh");

      if (req.method === "PUT") {
        const body = await req.json().catch(() => null);
        if (!body) return new Response("invalid JSON", { status: 400 });
        writeFileSync(data, JSON.stringify(body, null, 2));
        writeFileSync(html, renderPage(safe, body));
        log("saved", safe);
        return Response.json({ ok: true, page: safe });
      }
      if (!existsSync(data)) return new Response(`no such page — PUT /page/${safe} with JSON body first`, { status: 404 });
      if (wantsRefresh || !existsSync(html)) {
        writeFileSync(html, renderPage(safe, JSON.parse(readFileSync(data, "utf8"))));
      }
      return new Response(readFileSync(html, "utf8"), { headers: { "content-type": "text/html; charset=utf-8" } });
    }
    return new Response("fetch — the kelpie brings it pretty. try /pages, /page/:name, /json", { status: 404 });
  },
});

log(`fetch up: http://127.0.0.1:${PORT}/pages (text-doesn't-fit → pretty)`);
