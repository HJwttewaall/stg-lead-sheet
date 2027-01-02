/* STG Forms relay (Cloudflare Worker).
   The forms app sends a saved form here; this files it in SharePoint. Nothing is stored here.
   Settings (Cloudflare > Worker > Settings > Variables and Secrets):
     TENANT_ID, CLIENT_ID, DRIVE_ID, ROOT_ID (the "STG Real estate" folder), APP_ORIGIN   text
     CLIENT_SECRET                                                                        secret
     DEVICES   secret, JSON: {"Sue iPad":"<sha-256 of that device's key>", ...}  remove a line = switch that device off

   What a device can ask for (it never names a SharePoint item, only a form):
     GET  /v1/ping                       who am I, and can SharePoint be reached
     GET  /v1/forms                      the list of saved forms
     GET  /v1/forms/:id                  one form's live copy
     PUT  /v1/forms/:id                  save it    (X-Meta: {type,address,by,base,save,appt,lead})
     PUT  /v1/forms/:id/pdf              save its PDF
     GET|PUT /v1/forms/:id/photos/:pid   one photo                                                          */

const GRAPH = "https://graph.microsoft.com/v1.0";
const LEADS = "01 LEADS & CMAs", LISTED = "02 ACTIVE LISTINGS";
const SUBS = ["1 Consultation & CMA", "2 Listing", "3 Photos & Marketing", "4 Offers & Closing"];
const TYPES = { sheet: { title: "Marketing Consultation", sub: SUBS[0] }, details: { title: "Listing Details", sub: SUBS[1] } };
const APP_DIR = "App files (do not edit)";
const INDEX = "STG Forms list (app file, do not delete).json";
const ID = /^[a-z0-9]{6,40}$/i;

class Problem extends Error { constructor(status, code, message, extra) { super(message); this.status = status; this.code = code; this.extra = extra; } }

export default {
  async fetch(req, env) {
    const cors = { "Access-Control-Allow-Origin": env.APP_ORIGIN, "Vary": "Origin" };
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...cors,
      "Access-Control-Allow-Methods": "GET, PUT, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Meta", "Access-Control-Max-Age": "86400" } });
    let res;
    try { res = await route(req, env); }
    catch (e) {
      const known = e instanceof Problem;
      if (!known) console.error(e && e.stack || e);
      res = json({ error: known ? e.code : "relay", message: known ? e.message : "The relay had a problem.", ...(known && e.extra) }, known ? e.status : 500);
    }
    res = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    res.headers.set("Cache-Control", "no-store");
    return res;
  },
};

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

async function route(req, env) {
  const device = await whichDevice(req, env);
  const parts = new URL(req.url).pathname.split("/").filter(Boolean), m = req.method;
  if (parts[0] !== "v1") throw new Problem(404, "not-found", "Unknown address.");
  const g = new Graph(env);
  if (parts[1] === "ping" && m === "GET") { await g.item(env.ROOT_ID); return json({ ok: true, device }); }
  if (parts[1] !== "forms") throw new Problem(404, "not-found", "Unknown address.");
  if (parts.length === 2 && m === "GET") return json({ forms: Object.entries((await readIndex(g)).data.forms).filter(([, f]) => !f.gone).map(([id, f]) => publicEntry(id, f)) });
  const id = parts[2]; if (!ID.test(id || "")) throw new Problem(400, "bad-id", "Bad form id.");
  if (parts.length === 3 && m === "GET") {
    const f = must(await readIndex(g), id), r = f.file && await g.content(f.file, true); if (r) return stream(r);
    if (f.file) await changeIndex(g, d => { if (d.forms[id] && d.forms[id].file === f.file) d.forms[id].gone = 1; });      // its folder was deleted: leave it off the list
    throw new Problem(404, f.file ? "deleted" : "not-yet", f.file ? "This form was deleted from STG Team Files." : "This form is still being saved. Try again in a moment.");
  }
  if (parts.length === 3 && m === "PUT") return saveForm(g, id, req, device);
  if (parts[3] === "pdf" && parts.length === 4 && m === "PUT") return savePdf(g, id, req);
  if (parts[3] === "photos" && parts.length === 5 && ID.test(parts[4])) {
    const f = must(await readIndex(g), id), name = `photo-${parts[4]}.jpg`;
    if (m === "GET") { const it = await g.child(f.dir, name); if (!it) throw new Problem(404, "no-photo", "That photo isn't in STG Team Files."); return stream(await g.content(it.id)); }
    if (m === "PUT") { const it = await g.put(f.dir, name, req, "image/jpeg"); return json({ ok: true, size: it.size }); }
  }
  throw new Problem(405, "not-allowed", "Not allowed.");
}

/* ---------------- devices ---------------- */
async function whichDevice(req, env) {
  const key = (/^Bearer ([A-Za-z0-9_-]{32,})$/.exec(req.headers.get("Authorization") || "") || [])[1];
  if (key) {
    const h = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)))].map(b => b.toString(16).padStart(2, "0")).join("");
    let found = null;
    for (const [name, want] of Object.entries(JSON.parse(env.DEVICES || "{}"))) if (String(want).toLowerCase() === h) found = name;
    if (found) return found;
  }
  throw new Problem(401, "device-off", "This device isn't set up for STG Team Files, or it has been switched off.");
}

/* ---------------- Microsoft Graph ---------------- */
let cached = { token: "", until: 0 };
class Graph {
  constructor(env) { this.env = env; this.base = `${GRAPH}/drives/${env.DRIVE_ID}`; }
  async token() {
    if (cached.until > Date.now() + 60000) return cached.token;
    const e = this.env, r = await fetch(`https://login.microsoftonline.com/${e.TENANT_ID}/oauth2/v2.0/token`, { method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: e.CLIENT_ID, client_secret: e.CLIENT_SECRET, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }) });
    if (!r.ok) { console.error("token", r.status, (await r.text()).slice(0, 300)); throw new Problem(502, "microsoft-login", "The relay couldn't sign in to Microsoft. Its secret may have expired."); }
    const t = await r.json(); cached = { token: t.access_token, until: Date.now() + t.expires_in * 1000 }; return cached.token;
  }
  async call(method, path, { body, type, headers, ok404, length } = {}) {
    const h = { Authorization: "Bearer " + await this.token(), ...headers }; if (type) h["Content-Type"] = type; if (length) h["Content-Length"] = length;
    const r = await fetch(this.base + path, { method, headers: h, body });
    if (r.ok) return r;
    if (r.status === 404 && ok404) { await r.body?.cancel(); return null; }
    const t = (await r.text()).slice(0, 300); console.error(method, path.slice(0, 160), r.status, t);
    if (r.status === 412) throw new Problem(412, "changed", "Changed in the meantime.");
    if (r.status === 409) throw new Problem(409, "exists", "Already there.");
    if (r.status === 423) throw new Problem(423, "locked", "Someone has this file open in STG Team Files. It will be tried again.");
    if (r.status === 429 || r.status === 503) throw new Problem(503, "busy", "STG Team Files is busy. It will be tried again.");
    if (r.status === 401 || r.status === 403) throw new Problem(502, "no-access", "The app isn't allowed into that STG Team Files folder.");
    throw new Problem(502, "sharepoint", `STG Team Files had a problem (${r.status}).`);
  }
  async json(...a) { const r = await this.call(...a); return r && r.json(); }
  item(id, ok404) { return this.json("GET", `/items/${id}?$select=id,name,eTag,size,webUrl,parentReference`, { ok404 }); }
  child(parent, name) { return this.json("GET", `/items/${parent}:/${enc(name)}?$select=id,name,eTag,size,webUrl,folder`, { ok404: true }); }
  content(id, ok404) { return this.call("GET", `/items/${id}/content`, { ok404 }); }
  async folder(parent, name) {                                   // find it, or make it
    const have = await this.child(parent, name); if (have) return have;
    try { return await this.json("POST", `/items/${parent}/children`, { type: "application/json", body: JSON.stringify({ name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }) }); }
    catch (e) { if (e.code === "exists") return this.child(parent, name); throw e; }      // someone made it a moment ago
  }
  put(parent, name, req, type) { return this.json("PUT", `/items/${parent}:/${enc(name)}:/content`, { body: req.body, type, length: req.headers.get("Content-Length") }); }
  replace(id, body, type, etag) { return this.json("PUT", `/items/${id}/content`, { body, type, headers: etag ? { "If-Match": etag } : {} }); }
  move(id, parent) { return this.json("PATCH", `/items/${id}`, { type: "application/json", body: JSON.stringify({ parentReference: { id: parent } }) }); }
  rename(id, name) { return this.json("PATCH", `/items/${id}`, { type: "application/json", body: JSON.stringify({ name }) }); }
}
const enc = s => encodeURIComponent(s).replace(/'/g, "%27");
const stream = r => new Response(r.body, { headers: { "Content-Type": r.headers.get("Content-Type") || "application/octet-stream" } });

/* ---------------- the list of forms: one small file in STG Real estate ---------------- */
async function readIndex(g) {
  const it = await g.child(g.env.ROOT_ID, INDEX);
  if (!it) return { data: { v: 1, forms: {}, props: {}, made: {} }, item: null };
  return { data: await (await g.content(it.id)).json(), item: it };
}
// read, change, write; if another device wrote in between, read again and redo the change
async function changeIndex(g, change) {
  for (let i = 0; ; i++) {
    const ix = await readIndex(g), out = change(ix.data), body = JSON.stringify(ix.data);
    try {
      if (ix.item) await g.replace(ix.item.id, body, "application/json", ix.item.eTag);
      else await g.json("PUT", `/items/${g.env.ROOT_ID}:/${enc(INDEX)}:/content?@microsoft.graph.conflictBehavior=fail`, { body, type: "application/json" });
      return out;
    } catch (e) { if (i >= 3 || !["changed", "exists", "locked"].includes(e.code)) throw e; await new Promise(r => setTimeout(r, 150 * (i + 1))); }
  }
}
const must = (ix, id) => { const f = ix.data.forms[id]; if (!f) throw new Problem(404, "no-form", "That form isn't in STG Team Files yet."); return f; };
const publicEntry = (id, f) => ({ id, type: f.type, address: f.address, rev: f.rev, updated: f.updated, by: f.by, webUrl: f.webUrl, appt: f.appt, lead: f.lead });

/* ---------------- property folders ---------------- */
const clean = s => String(s || "").normalize("NFC").replace(/["*:<>?/\\|\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").replace(/^[\s.~]+|[\s.]+$/g, "").slice(0, 110);
const SHORT = { street: "st", avenue: "ave", av: "ave", crescent: "cres", cr: "cres", drive: "dr", boulevard: "blvd", road: "rd", court: "crt", ct: "crt", lane: "ln", place: "pl", unit: "", suite: "", apt: "" };
// "73 Cornell Park Avenue Markham" and "73 Cornell Park Ave, Markham" are the same property
const same = s => clean(s).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(" ").map(w => w in SHORT ? SHORT[w] : w).filter(Boolean).join(" ");

// Returns { id, made }: made = this relay created it (so it may also rename it when the address is corrected).
async function propertyFolder(g, ix, address, id, had, lead) {
  const d = ix.data, key = same(address), name = clean(address), use = async pid => { const it = pid && await g.item(pid, true); return it ? { id: it.id } : null; };
  // the other forms in this property's folder; a consultation and its Listing Details are one property and stay together
  const mine = new Set([lead, had && had.lead].filter(Boolean));
  const others = had ? Object.entries(d.forms).filter(([i, f]) => i !== id && !f.gone && f.prop === had.prop) : [];
  const together = others.every(([i, f]) => f.lead === id || mine.has(i) || (f.lead && mine.has(f.lead)));
  // Only a folder this app made, and still under a name this app gave it: a name the team chose is never changed.
  const ours = it => !!it && !!d.made[had.prop] && together && [had, ...others.map(([, f]) => f)].some(f => clean(f.address) === it.name);
  if (had && same(had.address) === key) {                                          // same property; follows the folder when it moves to 02, 04 ...
    const it = await g.item(had.prop, true);
    if (it && clean(had.address) !== name && ours(it)) await g.rename(it.id, name).catch(e => { if (!["exists", "locked"].includes(e.code)) throw e; });   // capitals, Road or Rd
    if (it) return { id: it.id };
  }
  { const p = await use(d.props[key]); if (p) return p; }
  for (const top of [LISTED, LEADS]) {
    const t = await g.child(g.env.ROOT_ID, top); if (!t) continue;
    const it = await g.child(t.id, name); if (it && it.folder) return { id: it.id };
  }
  // the address was corrected
  if (had && d.made[had.prop] && together) {
    const it = await g.item(had.prop, true);
    if (it && !ours(it)) return { id: it.id };                                       // the team renamed it: keep their name
    if (it) try { await g.rename(it.id, name); return { id: it.id, made: true }; } catch (e) { if (e.code !== "exists") throw e; }
  }
  return { id: (await g.folder((await g.folder(g.env.ROOT_ID, LEADS)).id, name)).id, made: true };
}

/* ---------------- saving ---------------- */
async function saveForm(g, id, req, device) {
  let meta; try { meta = JSON.parse(decodeURIComponent(req.headers.get("X-Meta") || "")); } catch (e) { throw new Problem(400, "bad-meta", "Bad request."); }
  const T = TYPES[meta.type], address = clean(meta.address), base = meta.base | 0, by = clean(meta.by).slice(0, 40) || device;
  if (!T) throw new Problem(400, "bad-type", "Unknown form.");
  if (!address || !same(address) || same(address) === "untitled") throw new Problem(422, "no-address", "Add the property address first. It names the folder.");
  const token = ID.test(meta.save || "") ? meta.save : null;
  // The same save sent again (the reply got lost, or the connection dropped half way) is not a conflict.
  const clash = now => {
    if (now && token && now.save === token) return false;
    if (now ? now.rev === base : base === 0) return false;
    throw new Problem(409, "newer", now ? `${now.by} saved this form after you opened it.` : "This form is no longer in the list.", now && { rev: now.rev, by: now.by, updated: now.updated });
  };
  const ix = await readIndex(g), had = ix.data.forms[id]; clash(had);
  const a = meta.appt || {}, appt = { date: clean(a.date).slice(0, 40), where: clean(a.where).slice(0, 80) }, lead = ID.test(meta.lead || "") ? meta.lead : null;
  const prop = await propertyFolder(g, ix, address, id, had, lead);
  const subs = {}; for (const s of SUBS) subs[s] = await g.folder(prop.id, s);
  const app = await g.folder(subs[T.sub].id, APP_DIR);
  let dir = had && had.dir; if (dir && !(await g.item(dir, true))) dir = null;         // someone deleted it in SharePoint: file it again
  const fresh = !dir;                                                                // tells the app to send every photo
  if (!dir) dir = (await g.folder(app.id, `${T.title} ${id}`)).id;
  else if (had.prop !== prop.id) await g.move(dir, app.id);                          // different property: its files go along
  const rev = base + 1;
  // claim the new revision before sending the file, so two people saving at once can't both win
  const entry = await changeIndex(g, d => {
    clash(d.forms[id]); d.made = d.made || {};
    d.props[same(address)] = prop.id; if (prop.made) d.made[prop.id] = 1;
    // the old, wrong address must not keep pointing here: it can be a real property tomorrow
    const was = had && same(had.address); if (was && was !== same(address) && !Object.entries(d.forms).some(([i, f]) => i !== id && !f.gone && same(f.address) === was)) delete d.props[was];
    return d.forms[id] = { ...(d.forms[id] || {}), type: meta.type, address, prop: prop.id, sub: subs[T.sub].id, dir, rev, by, device, save: token, appt, lead, gone: 0, updated: new Date().toISOString(), webUrl: subs[T.sub].webUrl };
  });
  const file = await g.put(dir, "form.json", req, "application/json");
  if (entry.file !== file.id) await changeIndex(g, d => { if (d.forms[id]) d.forms[id].file = file.id; });
  return json({ ok: true, rev, fresh, folder: subs[T.sub].webUrl, updated: entry.updated });
}
async function savePdf(g, id, req) {
  const f = must(await readIndex(g), id), name = `${f.address} - ${TYPES[f.type].title}.pdf`;
  const old = f.pdf && await g.item(f.pdf, true);                                  // address corrected: bring the PDF along, don't leave two
  if (old) {
    if (old.parentReference && old.parentReference.id !== f.sub) await g.move(old.id, f.sub).catch(e => { if (e.code !== "exists") throw e; });
    if (old.name !== name) await g.rename(old.id, name).catch(e => { if (e.code !== "exists") throw e; });
  }
  const it = await g.put(f.sub, name, req, "application/pdf");
  if (it.id !== f.pdf) await changeIndex(g, d => { if (d.forms[id]) d.forms[id].pdf = it.id; });
  return json({ ok: true, name, webUrl: it.webUrl });
}

export const _test = { same, clean, reset() { cached = { token: "", until: 0 }; } };
