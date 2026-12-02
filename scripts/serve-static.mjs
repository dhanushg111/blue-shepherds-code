/**
 * Zero-dependency preview server for the static export (`bun run build:static`).
 *
 * Next's `output: "export"` layout is not fully served by a naive file
 * server, because it emits routes at their plain URL paths:
 *
 *   /attacks/<slug>       -> attacks/<slug>.html  (or attacks/<slug>/index.html)
 *   /api/published-attacks-> api/published-attacks        (JSON, no extension)
 *   /icon, /opengraph-image -> PNG files with no extension
 *   /index.txt, /attacks.txt -> RSC payloads for client-side navigation
 *
 * This server resolves those the way Next's own server does and sets the
 * correct Content-Type for each. It is meant for local preview only.
 *
 * Usage:  bun scripts/serve-static.mjs [dir] [--port 3000]
 *         (defaults: dir = out, port = 3000 or $PORT)
 */
import { createServer } from "node:http";
import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const portFlag = args.indexOf("--port");
const portValueIndex = portFlag !== -1 ? portFlag + 1 : -1;
const PORT =
  Number(portValueIndex !== -1 ? args[portValueIndex] : process.env.PORT) ||
  3000;
const dirArg = args.find((a, i) => !a.startsWith("--") && i !== portValueIndex);
const ROOT = path.resolve(dirArg || "out");
const HOST = process.env.HOST || "0.0.0.0";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".map": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
};

/** Guess the type of an extensionless file from its first bytes. */
function sniffType(buf) {
  const head = buf.subarray(0, 16);
  const text = head.toString("latin1").trimStart();
  if (
    head[0] === 0x89 &&
    head[1] === 0x50 &&
    head[2] === 0x4e &&
    head[3] === 0x47
  ) {
    return TYPES[".png"];
  }
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) {
    return TYPES[".jpg"];
  }
  if (text.startsWith("GIF8")) return TYPES[".gif"];
  if (text.startsWith("RIFF") && text.slice(8, 12) === "WEBP") {
    return TYPES[".webp"];
  }
  if (text.startsWith("<svg") || text.startsWith("<?xml")) return TYPES[".svg"];
  if (text.startsWith("{") || text.startsWith("[")) return TYPES[".json"];
  return null;
}

/**
 * Map a URL path onto a file, in Next's own order: exact path, then
 * `<path>.html`, then `<path>/index.html`. Returns null for anything that
 * escapes ROOT or does not exist.
 */
async function findFile(urlPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (pathname.includes("\0")) return null;

  const base = path.normalize(path.join(ROOT, pathname));
  if (base !== ROOT && !base.startsWith(ROOT + path.sep)) return null;

  const candidates = pathname.endsWith("/")
    ? [path.join(base, "index.html")]
    : [base, `${base}.html`, path.join(base, "index.html")];

  for (const candidate of candidates) {
    try {
      if ((await fs.stat(candidate)).isFile()) return candidate;
    } catch {
      // try the next candidate
    }
  }
  return null;
}

async function contentTypeOf(file, req, url) {
  const ext = path.extname(file).toLowerCase();
  let type = TYPES[ext];
  if (!type) {
    const handle = await fs.open(file, "r");
    try {
      const head = Buffer.alloc(16);
      await handle.read(head, 0, 16, 0);
      type = sniffType(head) || "application/octet-stream";
    } finally {
      await handle.close();
    }
  }
  // The client router fetches RSC payloads with an `RSC: 1` header (and an
  // `_rsc` cache-buster); those must not be served as text/plain.
  if (
    ext === ".txt" &&
    (req.headers.rsc === "1" || url.searchParams.has("_rsc"))
  ) {
    type = "text/x-component; charset=utf-8";
  }
  return type;
}

const server = createServer(async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" });
    res.end();
    return;
  }

  const url = new URL(req.url, "http://localhost");
  let status = 200;
  let file = await findFile(url.pathname);
  if (!file && url.pathname.endsWith("/") && url.pathname !== "/") {
    // Pages are exported as `<path>.html` (trailingSlash: false). Next's own
    // server answers `/path/` with a 308 to `/path` — do the same.
    const trimmed = url.pathname.slice(0, -1);
    if (await findFile(trimmed)) {
      res.writeHead(308, { Location: trimmed + url.search });
      res.end();
      return;
    }
  }
  if (!file) {
    status = 404;
    file = await findFile("/404.html");
    if (!file) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }
  }

  try {
    const type = await contentTypeOf(file, req, url);
    const cache =
      status === 404 || !url.pathname.startsWith("/_next/static/")
        ? "no-cache"
        : "public, max-age=31536000, immutable";
    res.writeHead(status, { "Content-Type": type, "Cache-Control": cache });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    createReadStream(file).on("error", () => res.destroy()).pipe(res);
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(`Internal error: ${err.message}`);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Serving ${ROOT} at http://${HOST}:${PORT}`);
});
