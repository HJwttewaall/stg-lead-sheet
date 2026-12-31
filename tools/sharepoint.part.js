  /* ---------------- SharePoint: each form is filed by the relay; no Microsoft sign-in on the device ---------------- */
  // The device makes its own key the first time and only ever shows the key's fingerprint (the "setup code").
  // Until a device is connected nothing here runs, and the app works exactly as before.
  const RELAY = (location.hostname === "localhost" && localStorage.getItem("test-relay")) || "https://stg-forms-relay.dawn-bread-2685.workers.dev/v1";
  const PEOPLE = ["Sue", "Kinnaly", "Neemie", "Meliza", "Harry"];
  const HERE = /iPhone/.test(navigator.userAgent) ? "this iPhone" : /iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? "this iPad" : "this computer";
  let link = null;                                 // { key, me, device, on }
  const linkOn = () => !!(link && link.on);
  const me = () => (link && link.me) || "";
  const byMe = () => (me() ? { by: me() } : {});
  let remote = null, remoteAt = 0;                 // what is in SharePoint, as last seen
  let syncing = false, sendingId = null, trouble = null, retrySync = null;

  class RelayError extends Error { constructor(code, message, info) { super(message); this.code = code; this.info = info || {}; } }
  async function relay(method, path, { body, meta, ms = 30000, as = "json" } = {}) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms), offline = () => new RelayError("offline", "No connection right now.");
    try {
      let r;
      try { r = await fetch(RELAY + path, { method, body, signal: ac.signal, cache: "no-store", headers: { Authorization: "Bearer " + link.key, ...(meta && { "X-Meta": encodeURIComponent(JSON.stringify(meta)) }) } }); }
      catch (e) { throw offline(); }
      if (!r.ok) { let j = {}; try { j = await r.json(); } catch (e) {} throw new RelayError(j.error || "relay", j.message || "SharePoint didn't answer.", j); }
      try { return as === "blob" ? await r.blob() : await r.json(); } catch (e) { throw offline(); }
    } finally { clearTimeout(t); }
  }

  /* ----- what is sent: answers, writing and photos, each with who and when ----- */
  const PID = new WeakMap();                       // photo -> { id, by }
  const pidOf = b => { if (!PID.has(b)) PID.set(b, { id: newId(), ...byMe() }); return PID.get(b); };
  // sections that move when rooms are added: writing is stored relative to its section, so it lands right on any device
  function movable(L, rooms) {
    if (!L.rooms) return [];
    const R = L.rooms, at = flow(L, rooms);
    return [...range(rooms).map(n => ({ sec: `room-${n}`, pageKey: at.pos[n].pageKey, r: { x: R.x, y: at.pos[n].y, w: R.w, h: R.h } })),
            ...blocksGeom(L, rooms).map(b => ({ sec: `block-${b.id}`, pageKey: b.pageKey, r: b.card }))];
  }
  const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
  function inkOut(L, rooms, ink) {
    const secs = movable(L, rooms), out = [];
    for (const [key, list] of Object.entries(ink)) for (const st of list) {
      if (!st.pts || !st.pts.length) continue;
      const c = strokeCentre(st), s = secs.find(q => q.pageKey === key && inRect(c, q.r, 2)), dy = s ? s.r.y : 0;
      out.push({ id: st.id, by: st.by, t: st.t, at: s ? s.sec : key, p: st.pts.map(([x, y, p]) => [r1(x), r1(y - dy), r2(p == null ? 0.5 : p)]) });
    }
    return out;
  }
  function inkIn(L, rooms, list) {
    const secs = movable(L, rooms), out = {};
    for (const s of list || []) {
      const q = secs.find(x => x.sec === s.at), dy = q ? q.r.y : 0, key = q ? q.pageKey : s.at;
      const st = { pts: s.p.map(([x, y, p]) => [x, y + dy, p]) }; for (const k of ["id", "by", "t"]) if (s[k]) st[k] = s[k];
      (out[key] = out[key] || []).push(st);
    }
    return out;
  }
  function stampInk(ink) { let n = 0; for (const l of Object.values(ink)) for (const st of l) if (!st.id) { st.id = newId(); n++; } return n; }
  const spId = d => (d.sp && d.sp.id) || d.id;
  const hasAddress = d => !!d.name && d.name !== "Untitled" && !/^Consultation \(started/.test(d.name);
  const dirty = d => !!d.sp && (d.updated > (d.sp.sent || 0) || !!d.sp.more);
  const wants = d => linkOn() && !!d.sp && !d.sp.off && !d.sp.copy;

  async function pack(d) {
    const id = d.id, L = await getLayout(d.type), get = k => DB.get(`d:${id}:${k}`);
    const text = (await get("text")) || {}, who = (await get("who")) || {}, ink = inkToMap(await get("ink")), rooms = L.rooms ? Math.max(0, +(await get("rooms")) || 0) : 0;
    if (stampInk(ink) && !(cur && cur.meta === d)) await DB.set(`d:${id}:ink`, ink);
    const photos = {}, files = [], pre = `d:${id}:p:`;
    for (const k of (await DB.keys()).filter(k => String(k).startsWith(pre))) {
      const slot = String(k).slice(pre.length), list = asList(await DB.get(k)), t = (await get(`pt:${slot}`)) || []; let pi = (await get(`pi:${slot}`)) || [];
      if (pi.length !== list.length) { pi = list.map((_, i) => pi[i] || { id: newId() }); await DB.set(`d:${id}:pi:${slot}`, pi); }
      photos[slot] = list.map((b, i) => ({ ...pi[i], t: t[i] || null })); list.forEach((b, i) => files.push({ id: pi[i].id, blob: b }));
    }
    for (const [slot, list] of Object.entries((await get("pm")) || {})) photos[slot] = [...(photos[slot] || []), ...list];   // photos that never arrived here: keep them listed
    const lead = d.leadId && docs.find(x => x.id === d.leadId);
    return { files, form: { v: 1, id: spId(d), type: d.type, lv: d.lv || 0, name: d.name, lead: lead ? spId(lead) : d.leadId || null, created: d.created, updated: d.updated, appt: d.appt || null,
      app: APP_VERSION, by: me(), rooms, text, who, ink: inkOut(L, rooms, ink), photos } };
  }

  // One form up to SharePoint. Everything it does is remembered as it goes, so a dropped connection carries on where it stopped.
  async function push(d, again) {
    const sp = d.sp, L = await getLayout(d.type);
    if ((d.lv || 0) < (L.layoutVersion || 0)) { sp.why = "open"; return; }
    if (!hasAddress(d)) { sp.why = "address"; return; }
    if (d.id === "earlier" && !sp.id) sp.id = "earlier" + newId();         // the same id exists on every early device
    delete sp.why; sp.photos = sp.photos || [];
    const sent = d.updated, { form, files } = await pack(d), at = `/forms/${spId(d)}`;
    const sendPhotos = async () => {
      for (const f of files) {
        if (sp.photos.includes(f.id)) continue;
        await relay("PUT", `${at}/photos/${f.id}`, { body: await f.blob.arrayBuffer(), ms: 90000 }); sp.photos.push(f.id); await saveDocs();
      }
    };
    try {
      if (sent > (sp.sent || 0)) {
        sp.save = sp.save || newId(); await saveDocs();
        if (sp.rev) await sendPhotos();                                     // photos first, so the new copy never points at a missing one
        form.rev = (sp.rev || 0) + 1; form.save = sp.save;
        const r = await relay("PUT", at, { body: JSON.stringify(form), ms: 60000, meta: { type: d.type, address: d.name, by: me(), base: sp.rev || 0, save: sp.save, appt: d.appt, lead: form.lead } });
        if (r.fresh) sp.photos = [];
        Object.assign(sp, { rev: r.rev, sent, at: Date.now(), by: me(), url: r.folder, save: null, more: true }); await saveDocs();
      }
      await sendPhotos();
      const pdf = await DB.get(`d:${d.id}:pdf`);
      if (pdf) { await relay("PUT", `${at}/pdf`, { body: await pdf.arrayBuffer(), ms: 120000 }); await DB.del(`d:${d.id}:pdf`); }
      sp.more = false; await saveDocs();
    } catch (e) {
      // not in the list any more (someone cleared it): nothing newer exists there, so file it again
      if (!again && (e.code === "no-form" || (e.code === "newer" && !e.info.rev && sp.rev))) { Object.assign(sp, { rev: 0, sent: 0, photos: [] }); return push(d, true); }
      throw e;
    }
  }
  const idleFor = d => (d.sp && d.sp.rev ? 30000 : 180000);                 // the open form is sent once she pauses
  const ready = d => wants(d) && dirty(d) && !d.sp.clash && !(cur && cur.meta === d && (cur.drawing || Date.now() - d.updated < idleFor(d)));
  async function sync() {
    if (!linkOn() || syncing || !docsLoaded) return;
    syncing = true; clearTimeout(retrySync); let bad = null;
    try {
      for (const d of docs.slice()) {
        if (!docs.includes(d) || !ready(d)) continue;
        sendingId = d.id; paintSp();
        try { await push(d); }
        catch (e) {
          if (e.code === "newer") { d.sp.clash = { by: e.info.by, rev: e.info.rev }; if (cur && cur.meta === d) toast(`${e.info.by || "Someone"} also saved this form. Keep going; you'll be asked about it after Save & exit.`); }
          else if (e.code === "no-address") d.sp.why = "address";
          else { console.warn("SharePoint", e.code || e, e.message); bad = e; if (["offline", "device-off", "microsoft-login", "no-access"].includes(e.code)) break; }
        }
        await saveDocs();
      }
    } finally { syncing = false; sendingId = null; }
    trouble = bad ? { code: bad.code || "error", message: bad.message } : null;
    if (bad) retrySync = setTimeout(sync, 45000);
    paintSp();
    if (!bad && docs.some(ready)) return sync();
  }
  async function refreshRemote(ms) {
    if (!linkOn()) return false;
    try { remote = (await relay("GET", "/forms", { ms })).forms; remoteAt = Date.now(); if (trouble && trouble.code === "offline") trouble = null; renderRemote(); paintSp(); return true; }
    catch (e) { if (e.code !== "offline" || !trouble) trouble = { code: e.code, message: e.message }; paintSp(); return false; }
  }
  const remoteOf = d => (remote || []).find(r => r.id === spId(d));
  const newerThere = d => { const r = d.sp && d.sp.rev && remoteOf(d); return r && r.rev > d.sp.rev ? r : null; };

  /* ----- what comes back ----- */
  async function pull(r, d) {                       // d = the copy on this device, if there is one
    let form;
    for (let i = 0; ; i++) {                        // the list can be a moment ahead of the file: wait for the version it names
      try { form = await relay("GET", `/forms/${r.id}`, { ms: 60000 }); if ((form.rev || 0) >= r.rev || i >= 2) break; } catch (e) { if (e.code !== "not-yet" || i >= 2) throw e; }
      await new Promise(z => setTimeout(z, 1200));
    }
    const L = await getLayout(form.type);
    if ((form.lv || 0) > Math.max(6, L.layoutVersion || 0) || form.v > 1) throw new RelayError("old-app", "This form was saved with a newer version of the app. Update the app here first.");
    const here = {}, m = d || { id: r.id, type: form.type, created: form.created, spot: null };
    if (d) for (const k of (await DB.keys()).filter(k => String(k).startsWith(`d:${d.id}:p:`))) {
      const slot = String(k).slice(`d:${d.id}:p:`.length), list = asList(await DB.get(k)), pi = (await DB.get(`d:${d.id}:pi:${slot}`)) || []; list.forEach((b, i) => { if (pi[i]) here[pi[i].id] = b; });
    }
    const put = {}, miss = {}, got = [];
    for (const [slot, list] of Object.entries(form.photos || {})) {
      const ok = [];
      for (const p of list) {
        let b = here[p.id];
        if (!b) try { b = new Blob([await relay("GET", `/forms/${r.id}/photos/${p.id}`, { as: "blob", ms: 90000 })], { type: "image/jpeg" }); } catch (e) { if (e.code !== "no-photo") throw e; (miss[slot] = miss[slot] || []).push(p); continue; }
        ok.push([b, p]); got.push(p.id);
      }
      if (ok.length) { put[`p:${slot}`] = ok.map(x => x[0]); put[`pt:${slot}`] = ok.map(x => x[1].t || null); put[`pi:${slot}`] = ok.map(([, p]) => ({ id: p.id, ...(p.by && { by: p.by }) })); }
    }
    Object.assign(put, { text: form.text || {}, who: form.who || {}, ink: inkIn(L, form.rooms || 0, form.ink), rooms: form.rooms || 0 }); if (Object.keys(miss).length) put.pm = miss;
    const old = (await DB.keys()).filter(k => String(k).startsWith(`d:${m.id}:`));
    await DB.tx("readwrite", s => { old.forEach(k => s.delete(k)); for (const [k, v] of Object.entries(put)) s.put(v, `d:${m.id}:${k}`); });
    const lead = form.lead && docs.find(x => spId(x) === form.lead);
    Object.assign(m, { name: form.name, updated: form.updated, appt: form.appt || undefined, lv: form.lv, leadId: lead ? lead.id : form.lead || null });
    m.sp = { id: r.id, rev: form.rev, sent: form.updated, pdfOf: form.updated, at: Date.parse(r.updated) || Date.now(), by: form.by || r.by, url: r.webUrl, photos: got };
    if (!docs.includes(m)) docs.push(m);
    await saveDocs(); return { d: m, waiting: Object.values(miss).flat().length };
  }
  async function openRemote(r) {
    busy("Getting it from SharePoint…");
    try { const { d, waiting } = await pull(r); busy(false); await openDoc(d); if (waiting) toast(`${waiting} photo${waiting > 1 ? "s are" : " is"} still on the way from the other device.`); }
    catch (e) { busy(false); toast(e.code === "offline" ? "No connection right now. Try again in a moment." : e.message); if (e.code === "deleted") refreshRemote(8000); }
  }
  // Opening a form: if someone else saved it since, bring that in first. Never holds her up when the signal is weak.
  async function openForm(d) {
    if (wants(d) && d.sp.rev && navigator.onLine !== false) {
      if (Date.now() - remoteAt > 20000) await refreshRemote(2500);
      const r = newerThere(d);
      if (d.sp.clash || (r && dirty(d))) return askClash(d, r);
      if (r) {
        busy(`Getting ${r.by || "the latest"}${r.by ? "'s" : ""} changes…`);
        try { await pull(r, d); } catch (e) { toast(e.code === "offline" ? `No connection. This is the copy on ${HERE}.` : e.message); }
        busy(false);
      }
    }
    return openDoc(d);
  }
  // the app comes back to the front with a form open: if nothing was changed here, show the newer copy
  async function freshenOpen() {
    const c = cur; if (!c || !wants(c.meta) || dirty(c.meta) || !$("#sheet").hidden) return;
    const r = newerThere(c.meta); if (!r) return;
    try { const u = c.meta.updated; if (saveTimer || c.drawing) return; busy(`Getting ${r.by || "the latest"}'s changes…`); await pull(r, c.meta); if (cur === c && u <= c.meta.updated) { const m = c.meta; await leaveDoc(); await openDoc(m); toast(`Updated with ${r.by || "the latest"}'s changes.`); } }
    catch (e) {} finally { busy(false); }
  }
  function askClash(d, r) {
    const who = (r && r.by) || (d.sp.clash && d.sp.clash.by) || "Someone";
    const body = openModal(`${who} also changed this form`);
    body.innerHTML = `<p><b>${esc(d.name)}</b><br>${esc(who)} saved it to SharePoint while you had changes of your own. Nothing is lost. Which one should the team see?</p>`;
    const go = async fn => { closeModal(); busy("One moment…"); try { if (!(await refreshRemote(15000))) throw new RelayError("offline", ""); const now = remoteOf(d); if (!now) throw new RelayError("gone", "That form is no longer in SharePoint."); await fn(now); } catch (e) { busy(false); toast(e.code === "offline" ? "This needs a connection. Try again in a moment." : e.message); } };
    const a = el("button", "big gold", `Open ${esc(who)}'s version`); body.append(a);
    body.append(el("p", "tip", `Yours stays on ${HERE} as a separate copy, so you can check it against theirs.`));
    a.onclick = () => go(async now => { const c = await copyDoc(d); delete d.sp.clash; await pull(now, d); busy(false); await openDoc(d); toast(`This is ${who}'s version. Yours is in the list as "${c.name}".`); });
    const b = el("button", "big light", "Use mine instead"); body.append(b);
    body.append(el("p", "tip", "Yours replaces theirs. SharePoint keeps the earlier version in its history."));
    b.onclick = () => go(async now => { delete d.sp.clash; d.sp.rev = now.rev; d.sp.save = null; d.sp.sent = 0; await saveDocs(); busy(false); renderHome(); sync(); });
    const c = el("button", "big light", "Decide later"); c.onclick = closeModal; body.append(c); ownExit();
  }
  async function copyDoc(d) {
    const id = newId(), pre = `d:${d.id}:`, c = { ...d, id, name: `${d.name} (my copy)`, sp: { copy: true } };
    for (const k of (await DB.keys()).filter(k => String(k).startsWith(pre) && !String(k).endsWith(":pdf"))) await DB.set(`d:${id}:${String(k).slice(pre.length)}`, await DB.get(k));
    docs.push(c); await saveDocs(); return c;
  }

  /* ----- leaving a form: the PDF the team reads is made here ----- */
  async function makePdfFor() {
    const d = cur && cur.meta; if (!d || !linkOn() || (d.sp && d.sp.copy)) return;
    d.sp = d.sp || { rev: 0 }; delete d.sp.off;
    if (!hasAddress(d) || (!dirty(d) && d.sp.pdfOf === d.updated)) return;
    busy("Saving…");
    try { const blob = await buildPdf(); await DB.set(`d:${d.id}:pdf`, blob); d.sp.pdfOf = d.updated; d.sp.more = true; } catch (e) { console.warn("pdf for SharePoint", e); }
    busy(false);
  }
  function askAddress(then) {
    const body = openModal("What's the address?");
    body.innerHTML = `<p>It names the property's folder in SharePoint.</p><input type="text" id="pname" placeholder="e.g. 12 Bur Oak Ave, Markham" autocomplete="off">`;
    const ok = el("button", "big gold", "Save"); body.append(ok);
    ok.onclick = async () => {
      const v = $("#pname").value.trim(); if (!v) { $("#pname").focus(); return; }
      closeModal(); if (!cur) return;
      const f = allFields().find(x => x.id === "property-address"), written = f && (cur.strokes[f.pageKey] || []).some(st => st.pts && inRect(strokeCentre(st), f, 4));
      if (f && !written) setText(f, v, false); else { cur.meta.name = v; touch(); redrawText("f0"); }      // don't type over her handwriting
      then();
    };
    const no = el("button", "big light", `Not now: keep it on ${HERE}`); no.onclick = () => { closeModal(); then(true); }; body.append(no);
    setTimeout(() => { try { $("#pname").focus(); } catch (e) {} }, 50);
  }

  /* ----- on the start screen ----- */
  const clock = t => { const d = new Date(t), same = d.toDateString() === new Date().toDateString(); return d.toLocaleString([], same ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); };
  function spState(d) {
    if (!linkOn()) return null;
    const sp = d.sp; if (sp && sp.copy) return ["idle", `Your copy. Only on ${HERE}`];
    if (!sp || sp.off) return ["idle", `Only on ${HERE}`];
    const n = newerThere(d);
    if (sp.clash || (n && dirty(d))) return ["warn", `${(sp.clash && sp.clash.by) || (n && n.by) || "Someone"} also changed this. Tap Open to choose`];
    if (sendingId === d.id) return ["busy", "Sending to SharePoint…"];
    if (sp.why === "address") return ["warn", "Needs the address to go to SharePoint"];
    if (sp.why === "open") return ["warn", "Open it once to send it to SharePoint"];
    if (dirty(d)) return ["wait", "Waiting to go to SharePoint"];
    if (n) return ["new", `Newer version from ${n.by || "the team"}`];
    return ["ok", `In SharePoint${sp.at ? ` · ${clock(sp.at)}` : ""}${sp.by ? ` · ${sp.by}` : ""}`];
  }
  const spHtml = d => `<span class="sp" data-sp="${esc(d.id)}" hidden></span>`;
  function paintSp() {
    document.querySelectorAll(".sp[data-sp]").forEach(s => { const d = docs.find(x => x.id === s.dataset.sp), st = d && spState(d); s.hidden = !st; if (st) { s.className = "sp " + st[0]; s.textContent = st[1]; } });
    const bar = $("#spbar"); if (!bar) return;
    bar.hidden = !linkOn(); const foot = $("#spfoot"); foot.hidden = linkOn(); if (!linkOn()) return;
    const wait = docs.filter(d => wants(d) && dirty(d) && !d.sp.clash && d.sp.why == null).length, off = docs.filter(d => !d.sp || d.sp.off).length;
    const T = { offline: "No connection", "device-off": `SharePoint is switched off for ${HERE}. Ask Harry`, "microsoft-login": "SharePoint's sign-in has expired. Tell Harry", "no-access": "SharePoint isn't letting the app in. Tell Harry" };
    let cls = "ok", msg = "SharePoint: up to date";
    if (syncing) { cls = "busy"; msg = `Sending to SharePoint…${wait > 1 ? ` ${wait} forms` : ""}`; }
    else if (trouble) { cls = trouble.code === "offline" ? "wait" : "warn"; msg = (T[trouble.code] || trouble.message) + (wait ? `. ${wait} form${wait > 1 ? "s" : ""} waiting, safe on ${HERE}` : ""); }
    else if (wait) { cls = "wait"; msg = `${wait} form${wait > 1 ? "s" : ""} waiting to go to SharePoint`; }
    else if (!navigator.onLine) { cls = "wait"; msg = "No connection"; }
    bar.className = "spbar " + cls; $("#spmsg").textContent = msg;
    const more = $("#spmore"); more.hidden = !(off || (wait && !syncing)); more.textContent = wait && !syncing ? "Send now" : `${off} only on ${HERE}: send`;
    more.onclick = () => (wait && !syncing ? sync() : chooseToSend());
    $("#spme").textContent = me();
  }
  let showAllRemote = false;
  function renderRemote() {
    const box = $("#remote"); if (!box) return; box.innerHTML = ""; if (!linkOn() || !remote) return;
    const mine = new Set(docs.map(spId)), list = remote.filter(r => !mine.has(r.id)).sort((a, b) => String(b.updated).localeCompare(String(a.updated))); if (!list.length) return;
    box.append(el("h3", "group", `Also in SharePoint <span>${list.length}</span>`));
    for (const r of showAllRemote ? list : list.slice(0, 8)) {
      const row = el("div", "frow"), day = r.appt && isoDay(r.appt.date) ? ` · Appointment ${esc(fmtLongDay(r.appt.date))}` : "";
      const open = el("button", "fopen", `<b>${r.type === "details" ? '<span class="tag details">LISTING DETAILS</span>' : ""}${esc(r.address)}</b><small>Saved by ${esc(r.by)} · ${clock(Date.parse(r.updated))}${day}</small>`);
      const go = el("button", "fgo", "Open"); open.onclick = go.onclick = () => openRemote(r); row.append(open, go); box.append(row);
    }
    if (!showAllRemote && list.length > 8) { const b = el("button", "big light", `Show all ${list.length}`); b.onclick = () => { showAllRemote = true; renderRemote(); }; box.append(b); }
  }

  /* ----- connecting a device ----- */
  const fingerprint = async k => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(k)))].map(b => b.toString(16).padStart(2, "0")).join("");
  function pickName(title, tip, then) {
    const body = openModal(title); if (tip) body.append(el("p", "", tip));
    const grid = el("div", "roomgrid"); body.append(grid);
    for (const p of PEOPLE) { const b = el("button", "rchoice" + (me() === p ? " sel" : ""), esc(p)); b.onclick = () => then(p); grid.append(b); }
    body.append(el("div", "lbl2", "Someone else"));
    const inp = el("input"); inp.type = "text"; inp.id = "whoelse"; inp.placeholder = "First name"; inp.autocomplete = "off"; if (me() && !PEOPLE.includes(me())) inp.value = me(); body.append(inp);
    const ok = el("button", "big gold", "Use this name"); ok.onclick = () => { const v = inp.value.replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 30); if (v) then(v); else inp.focus(); }; body.append(ok);
  }
  function setUp() {
    if (link && link.key && !link.on) return showCode();
    pickName(`Who uses ${HERE}?`, "Each change is saved with this name, so the team can see who wrote what.", async name => {
      const raw = crypto.getRandomValues(new Uint8Array(32)), key = btoa(String.fromCharCode(...raw)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      link = { key, me: name, device: `${name}'s ${HERE.replace("this ", "")}`, on: false }; await DB.set("link", link); showCode();
    });
  }
  async function showCode() {
    const code = `${link.device}: ${await fingerprint(link.key)}`, body = openModal("Setup code");
    body.innerHTML = `<p>Harry adds this code once, then this is done for good. It isn't a password, so it's safe to send.</p>`;
    const ta = el("textarea", "code"); ta.readOnly = true; ta.rows = 3; ta.value = code; body.append(ta);
    const row = el("div", "daterow"); body.append(row);
    const cp = el("button", "big light", "Copy"); cp.onclick = async () => { try { await navigator.clipboard.writeText(code); cp.textContent = "Copied ✓"; } catch (e) { ta.focus(); ta.select(); } }; row.append(cp);
    const sh = el("button", "big light", "Send"); sh.onclick = async () => { try { await navigator.share({ text: code }); } catch (e) {} }; if (navigator.share) row.append(sh);
    const out = el("p", "tip", "After Harry has added it, tap Connect."); const go = el("button", "big gold", "Connect"); body.append(go, out);
    go.onclick = async () => {
      go.disabled = true; out.textContent = "Checking…";
      try { await relay("GET", "/ping", { ms: 20000 }); }
      catch (e) { go.disabled = false; out.textContent = e.code === "device-off" ? "Not added yet. Send Harry the code, then try again." : e.code === "offline" ? "No connection. Try again in a moment." : e.message; return; }
      link.on = true; await DB.set("link", link); trouble = null;
      for (const d of docs) if (!d.sp) d.sp = { off: true };
      await saveDocs(); closeModal(); renderHome(); await refreshRemote(8000);
      if (docs.some(d => d.sp && d.sp.off)) chooseToSend(true); else toast("Connected. Save & exit now files each form in SharePoint.");
    };
  }
  const ownExit = () => { $("#sheet .card > [data-close]").hidden = true; };      // the box has its own way out
  function chooseToSend(first) {
    const list = docs.filter(d => !d.sp || d.sp.off).sort((a, b) => b.updated - a.updated); if (!list.length) return;
    const body = openModal(first ? "Connected ✓" : "Send to SharePoint");
    body.append(el("p", "", `${first ? "From now on, Save & exit files each form in SharePoint. " : ""}Which of the forms already on ${HERE} should go too? Leave out any tests.`));
    const box = el("div", "stack sendlist"), pick = new Set(list.filter(hasAddress)); body.append(box);
    const go = el("button", "big gold"), label = () => { go.textContent = pick.size ? `Send ${pick.size} form${pick.size > 1 ? "s" : ""}` : "Send"; go.disabled = !pick.size; };
    for (const d of list) {
      const can = hasAddress(d), b = el("button", "choice" + (can ? " sel" : ""), `${esc(d.name || "Untitled")}<small>${esc(FORMS[d.type].title)} · ${fmtDate(d.updated)}${can ? "" : " · open it and add the address first"}</small>`);
      b.disabled = !can; b.onclick = () => { if (pick.has(d)) pick.delete(d); else pick.add(d); b.classList.toggle("sel", pick.has(d)); label(); }; box.append(b);
    }
    label(); body.append(go);
    go.onclick = async () => { closeModal(); await sendExisting([...pick]); };
    const no = el("button", "big light", "Not now"); no.onclick = closeModal; body.append(no); ownExit();
  }
  async function sendExisting(list) {                // each one needs its PDF, so it is opened and closed behind the notice
    let n = 0;
    for (const d of list) {
      n++; busy(`Getting form ${n} of ${list.length} ready…`);
      try { await openDoc(d); if (!cur || cur.meta !== d) continue; d.sp = { rev: 0 }; await makePdfFor(); busy(`Getting form ${n} of ${list.length} ready…`); await leaveDoc(); } catch (e) { console.warn("not ready", e); }
    }
    try { localStorage.removeItem("last-doc"); } catch (e) {}
    await saveDocs(); busy(false); showHome();
  }
  function linkMenu() {
    const body = openModal(`${me()} on ${HERE}`);
    body.append(el("p", "", `Forms saved on ${HERE} go to SharePoint under this name.`));
    const a = el("button", "big light", "Change the name"); a.onclick = () => pickName(`Who's using ${HERE}?`, "", async v => { link.me = v; await DB.set("link", link); closeModal(); paintSp(); toast(`Changes are now saved as ${v}.`); }); body.append(a);
    const b = el("button", "big light", "Show the setup code"); b.onclick = showCode; body.append(b);
    const c = el("button", "big danger", `Disconnect ${HERE}`); body.append(c);
    c.onclick = async () => { if (!c.dataset.armed) { c.dataset.armed = "1"; c.textContent = `Tap again. Forms stay on ${HERE}`; return; } link = null; remote = null; await DB.del("link"); closeModal(); renderHome(); toast("Disconnected. Nothing was deleted."); };
  }
  function busy(t) { const b = $("#busy"); b.hidden = !t; b.querySelector("p").textContent = t || "Making your PDF…"; }
  async function startSharePoint() {
    try { link = (await DB.get("link")) || null; } catch (e) { link = null; }
    const wake = async () => { if (!linkOn() || document.hidden) return; if (await refreshRemote(15000)) freshenOpen(); sync(); };
    window.addEventListener("online", wake); window.addEventListener("offline", paintSp);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
    setInterval(() => { if (linkOn() && !document.hidden && docs.some(ready)) sync(); }, 20000);
    return wake;
  }

