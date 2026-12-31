import assert from "node:assert";
// a stand-in for SharePoint: folders, files, eTags, name clashes, and only what is under STG Real estate is allowed
let n = 0; export const S = { calls: 0, breakPut: false }; export const items = new Map();
export const add = (parent, name, folder, body) => { const id = "I" + (++n); items.set(id, { id, name, parent, folder, body, etag: `"${id},1"`, v: 1 }); return id; };
export const TOP = add(null, "root", true), ROOT = add(TOP, "STG Real estate", true), CONF = add(TOP, "Confidential", true), SECRET = add(CONF, "payroll.xlsx", false, "x");
export const L1 = add(ROOT, "01 LEADS & CMAs", true), L2 = add(ROOT, "02 ACTIVE LISTINGS", true);
export const TEAM = add(L2, "43 Colchester St", true); add(TEAM, "Offer", true);
export const kid = (p, nm) => [...items.values()].find(i => i.parent === p && i.name.toLowerCase() === nm.toLowerCase());
export const inside = i => { for (; i; i = items.get(i.parent)) if (i.id === ROOT) return true; return false; };
const view = i => ({ id: i.id, name: i.name, eTag: i.etag, size: i.body ? i.body.length : 0, webUrl: "https://sp/" + i.id, parentReference: { id: i.parent }, ...(i.folder ? { folder: {} } : {}) });
const R = (s, o) => new Response(o === undefined ? null : typeof o === "string" || Buffer.isBuffer(o) ? o : JSON.stringify(o), { status: s });
globalThis.fetch = async (url, o = {}) => {
  S.calls++; const u = new URL(url), m = o.method || "GET";
  if (u.hostname === "login.microsoftonline.com") return R(200, { access_token: "T", expires_in: 3600 });
  assert.equal(o.headers.Authorization, "Bearer T");
  const [, id, name, tail] = /\/items\/([^/:]+)(?::\/([^:]+?)(?::)?)?(\/content|\/children|:\/content)?$/.exec(u.pathname) || []; let it = items.get(id);
  if (!it) return R(404, {}); if (!inside(it)) return R(403, {});
  if (name) { const c = kid(id, decodeURIComponent(name.replace(/:$/, "")));
    if (m === "GET") return c ? R(200, view(c)) : R(404, {});
    if (c && u.searchParams.get("@microsoft.graph.conflictBehavior") === "fail") return R(409, {});
    const body = Buffer.from(await new Response(o.body).arrayBuffer()); if (S.breakPut) throw new Error("connection dropped");
    if (c) { c.body = body; c.etag = `"${c.id},${++c.v}"`; return R(200, view(c)); } return R(201, view(items.get(add(id, decodeURIComponent(name.replace(/:$/, "")), false, body)))); }
  if (tail === "/children") { const b = JSON.parse(o.body); if (kid(id, b.name)) return R(409, {}); return R(201, view(items.get(add(id, b.name, true)))); }
  if (tail === "/content") { if (m === "GET") return R(200, it.body); if (o.headers["If-Match"] && o.headers["If-Match"] !== it.etag) return R(412, {}); it.body = Buffer.from(await new Response(o.body).arrayBuffer()); it.etag = `"${it.id},${++it.v}"`; return R(200, view(it)); }
  if (m === "PATCH") { const b = JSON.parse(o.body), p = b.parentReference ? b.parentReference.id : it.parent, nm = b.name || it.name, c = kid(p, nm); if (c && c !== it) return R(409, {}); it.name = nm; it.parent = p; return R(200, view(it)); }
  return R(200, view(it));
};
export const remove = id => { for (const i of [...items.values()]) if (i.parent === id) remove(i.id); items.delete(id); };
export const path = i => { const a = []; for (; i && i.id !== ROOT; i = items.get(i.parent)) a.unshift(i.name); return a.join(" / "); };
export const ls = () => [...items.values()].filter(inside).map(path).filter(Boolean).sort();
