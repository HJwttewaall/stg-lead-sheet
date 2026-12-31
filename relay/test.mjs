import relay, { _test } from "./relay.js"; import { createHash, randomBytes } from "node:crypto"; import assert from "node:assert";
// a stand-in for SharePoint: folders, files, eTags, name clashes, and only what is under STG Real estate is allowed
let n = 0, calls = 0, breakPut = false; const items = new Map();
const add = (parent, name, folder, body) => { const id = "I" + (++n); items.set(id, { id, name, parent, folder, body, etag: `"${id},1"`, v: 1 }); return id; };
const TOP = add(null, "root", true), ROOT = add(TOP, "STG Real estate", true), CONF = add(TOP, "Confidential", true), SECRET = add(CONF, "payroll.xlsx", false, "x");
const L1 = add(ROOT, "01 LEADS & CMAs", true), L2 = add(ROOT, "02 ACTIVE LISTINGS", true);
const TEAM = add(L2, "43 Colchester St", true); add(TEAM, "Offer", true);
const kid = (p, nm) => [...items.values()].find(i => i.parent === p && i.name.toLowerCase() === nm.toLowerCase());
const inside = i => { for (; i; i = items.get(i.parent)) if (i.id === ROOT) return true; return false; };
const view = i => ({ id: i.id, name: i.name, eTag: i.etag, size: i.body ? i.body.length : 0, webUrl: "https://sp/" + i.id, parentReference: { id: i.parent }, ...(i.folder ? { folder: {} } : {}) });
const R = (s, o) => new Response(o === undefined ? null : typeof o === "string" ? o : JSON.stringify(o), { status: s });
globalThis.fetch = async (url, o = {}) => {
  calls++; const u = new URL(url), m = o.method || "GET";
  if (u.hostname === "login.microsoftonline.com") return R(200, { access_token: "T", expires_in: 3600 });
  assert.equal(o.headers.Authorization, "Bearer T");
  const [, id, name, tail] = /\/items\/([^/:]+)(?::\/([^:]+?)(?::)?)?(\/content|\/children|:\/content)?$/.exec(u.pathname) || []; let it = items.get(id);
  if (!it) return R(404, {}); if (!inside(it)) return R(403, {});
  if (name) { const c = kid(id, decodeURIComponent(name.replace(/:$/, "")));
    if (m === "GET") return c ? R(200, view(c)) : R(404, {});
    if (c && u.searchParams.get("@microsoft.graph.conflictBehavior") === "fail") return R(409, {});
    const body = await new Response(o.body).text(); if (breakPut) throw new Error("connection dropped");
    if (c) { c.body = body; c.etag = `"${c.id},${++c.v}"`; return R(200, view(c)); } return R(201, view(items.get(add(id, decodeURIComponent(name.replace(/:$/, "")), false, body)))); }
  if (tail === "/children") { const b = JSON.parse(o.body); if (kid(id, b.name)) return R(409, {}); return R(201, view(items.get(add(id, b.name, true)))); }
  if (tail === "/content") { if (m === "GET") return R(200, it.body); if (o.headers["If-Match"] && o.headers["If-Match"] !== it.etag) return R(412, {}); it.body = await new Response(o.body).text(); it.etag = `"${it.id},${++it.v}"`; return R(200, view(it)); }
  if (m === "PATCH") { const b = JSON.parse(o.body), p = b.parentReference ? b.parentReference.id : it.parent, nm = b.name || it.name, c = kid(p, nm); if (c && c !== it) return R(409, {}); it.name = nm; it.parent = p; return R(200, view(it)); }
  return R(200, view(it));
};
const key = () => randomBytes(32).toString("base64url"), sha = k => createHash("sha256").update(k).digest("hex"), sue = key(), kin = key();
const env = { TENANT_ID: "t", CLIENT_ID: "c", CLIENT_SECRET: "s", DRIVE_ID: "d", ROOT_ID: ROOT, APP_ORIGIN: "https://hjwttewaall.github.io", DEVICES: JSON.stringify({ "Sue iPad": sha(sue), "Kinnaly laptop": sha(kin) }) };
const q = async (m, p, k, body, meta) => { const r = await relay.fetch(new Request("https://relay/v1" + p, { method: m, headers: { ...(k && { Authorization: "Bearer " + k }), ...(meta && { "X-Meta": encodeURIComponent(JSON.stringify(meta)) }) }, body, duplex: "half" }), env); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) {} return { s: r.status, j, t, h: r.headers }; };
const path = i => { const a = []; for (; i && i.id !== ROOT; i = items.get(i.parent)) a.unshift(i.name); return a.join(" / "); };
const ls = () => [...items.values()].filter(inside).map(path).filter(Boolean).sort(); const ok = m => console.log("ok  ", m);
const F1 = "form0001", F2 = "form0002", F3 = "form0003", F4 = "form0004", F5 = "form0005", base = { type: "sheet", by: "Sue", address: "73 Cornell Park Avenue, Markham" };
const quiet = console.error; console.error = () => {};
assert.equal((await q("GET", "/ping")).s, 401); assert.equal((await q("GET", "/ping", key())).s, 401); const pg = await q("GET", "/ping", sue); assert.equal(pg.j.device, "Sue iPad"); assert.equal(pg.h.get("access-control-allow-origin"), env.APP_ORIGIN); ok("only known devices get in");
assert.equal((await q("PUT", "/forms/" + F1, sue, "{}", { ...base, address: "", base: 0 })).j.error, "no-address"); ok("no address: asks for one");
calls = 0; let r = await q("PUT", "/forms/" + F1, sue, '{"a":1}', { ...base, base: 0, save: "saveAAAA" }); assert.equal(r.s, 200, r.t); assert.equal(r.j.rev, 1); const first = calls; assert(first < 50);
const P = "01 LEADS & CMAs / 73 Cornell Park Avenue, Markham"; for (const s of ["1 Consultation & CMA", "2 Listing", "3 Photos & Marketing", "4 Offers & Closing"]) assert(ls().includes(P + " / " + s)); ok(`new property: folder + 4 subfolders made (${first} calls, limit 50)`);
r = await q("PUT", `/forms/${F1}/pdf`, sue, "%PDF"); assert.equal(r.j.name, "73 Cornell Park Avenue, Markham - Marketing Consultation.pdf"); assert(ls().includes(P + " / 1 Consultation & CMA / " + r.j.name)); ok("PDF beside it, address first, no date");
r = await q("PUT", "/forms/" + F2, sue, '{"d":1}', { ...base, type: "details", address: "73 Cornell Park Ave Markham", base: 0 }); assert.equal(r.s, 200, r.t); assert.equal(ls().filter(x => /^01[^/]*\/ 73[^/]*$/.test(x)).length, 1); assert(ls().some(x => x.startsWith(P + " / 2 Listing / App files"))); ok("Listing Details: same folder though spelled Ave, in 2 Listing");
assert.equal((await q("GET", "/forms/" + F1, kin)).t, '{"a":1}'); assert.equal((await q("GET", "/forms", kin)).j.forms.length, 2); assert(!("dir" in (await q("GET", "/forms", kin)).j.forms[0])); ok("another device can list and open it");
assert.equal((await q("PUT", "/forms/" + F1, kin, '{"a":2}', { ...base, by: "Kinnaly", base: 1 })).j.rev, 2); r = await q("PUT", "/forms/" + F1, sue, '{"a":"old"}', { ...base, base: 1 }); assert.equal(r.s, 409); assert.equal(r.j.by, "Kinnaly"); assert.equal((await q("GET", "/forms/" + F1, sue)).t, '{"a":2}'); ok("older copy can't overwrite a newer one: " + r.j.message);
const two = await Promise.all([q("PUT", "/forms/" + F1, sue, '{"s":3}', { ...base, base: 2, save: "saveSSSS" }), q("PUT", "/forms/" + F1, kin, '{"k":3}', { ...base, by: "Kinnaly", base: 2, save: "saveKKKK" })]); assert.deepEqual(two.map(x => x.s).sort(), [200, 409]); const won = two[0].s === 200 ? '{"s":3}' : '{"k":3}'; assert.equal((await q("GET", "/forms/" + F1, sue)).t, won); ok("two people saving at the same moment: one wins, the other is told");
breakPut = true; assert.equal((await q("PUT", "/forms/" + F1, sue, '{"z":4}', { ...base, base: 3, save: "saveZZZZ" })).s, 500); breakPut = false; r = await q("PUT", "/forms/" + F1, sue, '{"z":4}', { ...base, base: 3, save: "saveZZZZ" }); assert.equal(r.j.rev, 4); assert.equal((await q("GET", "/forms/" + F1, sue)).t, '{"z":4}'); ok("connection dropped half way: sending again works");
const prop = kid(L1, "73 Cornell Park Avenue, Markham"); prop.parent = L2; assert.equal((await q("PUT", "/forms/" + F1, sue, '{"m":5}', { ...base, base: 4 })).s, 200); assert(!kid(L1, prop.name)); assert(ls().includes("02 ACTIVE LISTINGS / 73 Cornell Park Avenue, Markham")); ok("folder moved to 02: keeps saving there");
await q("PUT", "/forms/" + F3, sue, "{}", { ...base, address: "43 Colchester St", base: 0 }); assert(kid(TEAM, "1 Consultation & CMA") && kid(TEAM, "Offer")); ok("folder the team already has in 02 is used, nothing in it touched");
await q("PUT", "/forms/" + F3, sue, '{"c":2}', { ...base, address: "45 Colchester St", base: 1 }); assert.equal(items.get(TEAM).name, "43 Colchester St"); assert(kid(L1, "45 Colchester St")); assert.equal((await q("GET", "/forms/" + F3, sue)).t, '{"c":2}'); ok("address corrected: the team's folder is not renamed");
await q("PUT", "/forms/" + F4, sue, "{}", { ...base, address: "12 Man St", base: 0 }); await q("PUT", `/forms/${F4}/pdf`, sue, "%PDF"); await q("PUT", "/forms/" + F4, sue, "{}", { ...base, address: "12 Main St, Markham", base: 1 }); await q("PUT", `/forms/${F4}/pdf`, sue, "%PDF2"); const T4 = ls().filter(x => x.includes("12 Ma")); assert(!T4.some(x => x.includes("12 Man"))); assert.equal(T4.filter(x => x.endsWith(".pdf")).length, 1); ok("typo fixed in an address the app filed: folder and PDF renamed, no duplicates");
r = await q("PUT", `/forms/${F4}/photos/pic00001`, sue, "JPEG"); assert.equal(r.s, 200, r.t); assert.equal((await q("GET", `/forms/${F4}/photos/pic00001`, kin)).t, "JPEG"); assert.equal((await q("GET", `/forms/${F4}/photos/nope0000`, kin)).s, 404); ok("photos in and out");
for (const p of ["/forms/../ping", `/forms/${SECRET}`, "/forms/" + encodeURIComponent("../x"), "/drives", `/forms/${F4}/photos/${encodeURIComponent("../../x")}`]) assert((await q("GET", p, sue)).s >= 200 && !/payroll|"x"/.test((await q("GET", p, sue)).t)); assert.equal((await q("DELETE", "/forms/" + F4, sue)).s, 405); ok("can't reach outside its folder; can't delete");
env.DEVICES = JSON.stringify({ "Kinnaly laptop": sha(kin) }); assert.equal((await q("GET", "/forms", sue)).s, 401); assert.equal((await q("GET", "/forms", kin)).s, 200); ok("switching off one device leaves the others working");
await q("PUT", "/forms/" + F5, kin, "{}", { ...base, address: "2285 Bur Oak Ave #66, Markham", base: 0 }); assert(kid(L1, "2285 Bur Oak Ave #66, Markham")); assert.equal(_test.same("O'Brien / 5\\6?"), "o brien 5 6"); ok("unit numbers with # work"); console.error = quiet; console.log("all passed");
