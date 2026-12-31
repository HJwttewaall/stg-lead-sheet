// For browser tests only: the real relay code on localhost, with the stand-in SharePoint behind it.
import http from "node:http"; import relay from "./relay.js"; import { S, items, ls, kid, remove, ROOT, L1, L2, path } from "./fake-sharepoint.mjs";
const env = { TENANT_ID: "t", CLIENT_ID: "c", CLIENT_SECRET: "s", DRIVE_ID: "d", ROOT_ID: ROOT, APP_ORIGIN: "http://localhost:8791", DEVICES: "{}" };
let down = "", lose = "", log = []; const q = console.error; if (!process.env.LOUD) console.error = () => {};
http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://localhost:8792"), chunks = []; for await (const c of req) chunks.push(c); const body = Buffer.concat(chunks);
  if (u.pathname.startsWith("/ctl/")) {
    const c = u.pathname.slice(5), v = u.searchParams.get("v"); let out = "ok";
    if (c === "devices") env.DEVICES = body.toString(); else if (c === "ls") out = JSON.stringify(ls()); else if (c === "down") down = v || ""; else if (c === "lose") lose = v || ""; else if (c === "log") { out = JSON.stringify(log); log = []; }
    else if (c === "move") { const it = kid(L1, v); it.parent = L2; } else if (c === "remove") { for (const t of [L1, L2]) { const it = kid(t, v); if (it) remove(it.id); } } else if (c === "wipe-list") { const it = [...items.values()].find(i => /^STG Forms list/.test(i.name)); if (it) remove(it.id); }
    else if (c === "file") out = [...items.values()].find(i => path(i) === v)?.body || "";
    res.end(out); return;
  }
  log.push(req.method + " " + u.pathname);
  if (down && req.method !== "OPTIONS" && new RegExp(down).test(req.method + " " + u.pathname)) { req.socket.destroy(); return; }
  const r = await relay.fetch(new Request(u, { method: req.method, headers: req.headers, ...(body.length && { body }) }), env);
  if (lose && new RegExp(lose).test(req.method + " " + u.pathname)) { lose = ""; req.socket.destroy(); return; }       // it worked, but the answer never arrives
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(8792);
