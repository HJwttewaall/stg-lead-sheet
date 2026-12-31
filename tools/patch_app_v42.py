"""4.2 (reliability review, Dec 30, 2026). Run inside a copy of the app folder."""
s = open("app.js").read()
def rep(a, b, n=1):
    global s
    c = s.count(a); assert c == n, (a[:80], c); s = s.replace(a, b)

rep('const APP_VERSION = "4.1 · Dec 30, 2026";', 'const APP_VERSION = "4.2 · Dec 30, 2026";\n  const BUILD = "stg-forms-4.2-2026-12-30";          // same as VERSION in sw.js')

# ---- storage: reconnect when iPadOS drops the database, retry, and never hang on a full disk ----
a = s.index("    async open() {"); b = s.index("    get(k) { return this.tx(")
s = s[:a] + '''    async open() {
      if (this.db) return this.db;
      this.db = await new Promise((res, rej) => {
        const r = indexedDB.open("stg-lead-sheet", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("kv");
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
      const mine = this.db, drop = () => { if (this.db === mine) this.db = null; };
      mine.onclose = drop; mine.onversionchange = () => { mine.close(); drop(); };
      return mine;
    },
    async once(mode, fn) {
      const db = await this.open();
      return new Promise((res, rej) => {
        const t = db.transaction("kv", mode); const out = fn(t.objectStore("kv"));
        t.oncomplete = () => res(out instanceof IDBRequest ? out.result : undefined);
        t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error("storage aborted"));
      });
    },
    // iPadOS can drop the connection while the app sits in the background: reconnect and try again before giving up
    async tx(mode, fn) {
      for (let i = 0; ; i++) {
        try { return await this.once(mode, fn); }
        catch (e) {
          if (i >= 2 || (e && e.name === "QuotaExceededError")) throw e;
          try { this.db && this.db.close(); } catch (_) {} this.db = null;
          await new Promise(r => setTimeout(r, 120 * (i + 1)));
        }
      }
    },
''' + s[b:]
rep('''  let docs = [];
  const saveDocs = () => DB.set("docs", docs).catch(e => console.warn(e));''',
'''  let docs = [], docsLoaded = false;
  // never write the list unless it was read first: an empty list must not replace a real one
  const saveDocs = () => docsLoaded ? DB.set("docs", docs).catch(e => { console.warn(e); saveFailed(e); }) : Promise.resolve();
  // A save that didn't work is said out loud and tried again; it is never silent.
  let unsaved = false, retryTimer = null;
  function saveFailed(e) {
    unsaved = true; const b = $("#saved"); if (b) { b.textContent = "⚠ NOT SAVED"; b.classList.add("bad"); }
    toast(e && e.name === "QuotaExceededError" ? "This iPad is out of storage, so your last change isn't saved. Free up some space; keep this page open."
                                               : "Your last change isn't saved yet. Trying again. Keep this page open.");
    clearTimeout(retryTimer); retryTimer = setTimeout(saveAll, 4000);
  }
  async function saveAll() {                     // everything in the open form, again
    if (!cur) return true; const c = cur, id = c.meta.id;
    try {
      await DB.set(`d:${id}:text`, c.text); await DB.set(`d:${id}:ink`, c.strokes); if (c.layout.rooms) await DB.set(`d:${id}:rooms`, c.rooms);
      for (const [slot, list] of Object.entries(c.photos)) { await DB.set(`d:${id}:p:${slot}`, list); await DB.set(`d:${id}:pt:${slot}`, list.map(stampOf)); }
      await DB.set("docs", docs); unsaved = false; if (cur === c) setSaved("Saved"); return true;
    } catch (e) { saveFailed(e); return false; }
  }''')

# ---- opening: if a form can't be read, don't show it blank (typing would then replace the real one) ----
rep('''    const layout = await getLayout(meta.type);
    cur = { meta, layout,''', '''    let layout;
    try { layout = await getLayout(meta.type); } catch (e) { cantOpen(meta, e); return; }
    cur = { meta, layout,''')
rep('''    } catch (e) { console.warn("load failed", e); }
    if (layout.rooms) await migrateOldLeadPhotos();''', '''    } catch (e) { cur = null; cantOpen(meta, e); return; }
    if (layout.rooms) await migrateOldLeadPhotos();''')
rep('''  async function openDoc(meta) {''', '''  function cantOpen(meta, e) {
    console.warn("load failed", e); showHome();
    const body = openModal("Couldn't open this form just now");
    body.innerHTML = `<p><b>${esc(meta.name || "Untitled")}</b> is still saved on this device. Nothing was changed.</p>`;
    const b = el("button", "big gold", "Try again"); b.onclick = () => { closeModal(); openDoc(meta); }; body.append(b);
  }
  async function openDoc(meta) {''')
rep('''meta.lv = layout.layoutVersion; saveDocs();
    }''', '''meta.lv = layout.layoutVersion; saveDocs();
    }
    unsaved = false;''')
rep('''list.forEach((b, i) => { if (times[i]) TAKEN.set(b, times[i]); });''', '''list.forEach((b, i) => { if (times[i]) TAKEN.set(b, times[i]); });''')

# ---- saving ----
rep('''    try { await DB.set(`d:${cur.meta.id}:ink`, cur.strokes); touch(); setSaved("Saved"); }
    catch (e) { setSaved(""); console.warn("save failed", e); }''', '''    try { await DB.set(`d:${cur.meta.id}:ink`, cur.strokes); touch(); setSaved("Saved"); }
    catch (e) { console.warn("save failed", e); saveFailed(e); }''')
rep('''await DB.set(`d:${cur.meta.id}:pt:${id}`, list.map(takenOf)); }''', '''await DB.set(`d:${cur.meta.id}:pt:${id}`, list.map(stampOf)); }''')
rep('''    } catch (e) { console.warn("photo save failed", e); }''', '''    } catch (e) { console.warn("photo save failed", e); saveFailed(e); }''')
rep('''touch(); setSaved("Saved"); } catch (e) { console.warn("text save failed", e); }''', '''touch(); setSaved("Saved"); } catch (e) { console.warn("text save failed", e); saveFailed(e); }''')
rep('''  function setSaved(t) {
''', '''  function setSaved(t) {
    if (unsaved) return;                          // stays on NOT SAVED until everything is in
    $("#saved").classList.remove("bad");
''')
rep('''    rememberSpot(true); await flushInk(); await saveDocs();
    await leaveDoc();''', '''    rememberSpot(true); await flushInk();
    if (unsaved && !(await saveAll())) return;    // don't leave a form that isn't saved
    await saveDocs(); await leaveDoc();''')

# ---- photo dates: "Taken" only when the photo or the camera says so; otherwise "Added" ----
rep('''  const takenOf = b => (TAKEN.has(b) ? TAKEN.get(b) : null);''', '''  // a number = when it was taken; { added } = we only know when it was put in the form
  const stampOf = b => (TAKEN.has(b) ? TAKEN.get(b) : null);
  const stampText = b => { const t = stampOf(b); return !t ? "" : typeof t === "number" ? `Taken ${fmtTaken(t)}` : `Added ${fmtTaken(t.added)}`; };''')
rep('''v.querySelector(".vtime").textContent = takenOf(blob) ? `Taken ${fmtTaken(takenOf(blob))}` : "";''', '''v.querySelector(".vtime").textContent = stampText(blob);''')
rep('''takenOf(blob) ? `Taken ${fmtTaken(takenOf(blob))}` : "Date not recorded"''', '''stampText(blob) || "Date not recorded"''')
rep('''(takenOf(it.b) ? `   ·   Taken ${fmtTaken(takenOf(it.b))}` : "")''', '''(stampText(it.b) ? `   ·   ${stampText(it.b)}` : "")''')
rep('''TAKEN.set(b, Date.now()); addPhoto(id, b); toast("Photo added.");''', '''TAKEN.set(b, { added: Date.now() }); addPhoto(id, b); toast("Photo added.");''')
rep('''(pendingSource === "camera" ? Date.now() : (f.lastModified || Date.now()));''', '''(pendingSource === "camera" ? Date.now() : { added: Date.now() });''')
rep('''    for (const k of keys) asList(await DB.get(k)).forEach(blob => out.push({ key: k, blob }));''', '''    for (const k of keys) {
      const list = asList(await DB.get(k)), t = (await DB.get(k.replace(":p:", ":pt:"))) || [];
      list.forEach((blob, i) => { if (t[i]) TAKEN.set(blob, t[i]); out.push({ key: k, blob }); });   // keep each photo's date
    }''')

# ---- undoing the address or date also puts the list back in step; removed rooms leave nothing behind ----
rep('''    if (f.id === "property-address" && value) { cur.meta.name = value; touch(); }
    if (f.id === "date" || f.id === "appointment-time-place") { cur.meta.appt = { date: cur.text.date || "", where: cur.text["appointment-time-place"] || "" }; touch(); }
''', '''    syncMeta(f.id);
''')
rep('''  function setText(f, value, undoable = true) {''', '''  function syncMeta(id) {
    if (id === "property-address" && cur.text[id]) { cur.meta.name = cur.text[id]; touch(); }
    if (id === "date" || id === "appointment-time-place") { cur.meta.appt = { date: cur.text.date || "", where: cur.text["appointment-time-place"] || "" }; touch(); }
  }
  function setText(f, value, undoable = true) {''')
rep('''      redrawText(a.pageKey); saveText(); const m =''', '''      syncMeta(a.id); redrawText(a.pageKey); saveText(); const m =''')
rep('''await DB.del(`d:${cur.meta.id}:p:room-${n}`);
    cur.strokes[g.pageKey]''', '''await DB.del(`d:${cur.meta.id}:p:room-${n}`); await DB.del(`d:${cur.meta.id}:pt:room-${n}`);
    cur.strokes[g.pageKey]''')

# ---- PDF: an answer too long for its box is printed in full on its own page ----
rep('''if (lines.length > cap) { lines = lines.slice(0, cap);''', '''if (lines.length > cap) { cut = true; lines = lines.slice(0, cap);''')
rep('''lines, lineH;
    for (;;) {''', '''lines, lineH, cut = false;
    for (;;) {''')
rep('''lines.forEach((l, i) => ctx.fillText(l, x + padX * k, (top + (i + 0.8) * lineH) * k)); }
  }''', '''lines.forEach((l, i) => ctx.fillText(l, x + padX * k, (top + (i + 0.8) * lineH) * k)); }
    return cut;
  }''')
rep('''      if (f.kind === "check") drawTick(ctx, f, k); else drawFieldText(''', '''      if (f.kind === "check") drawTick(ctx, f, k); else if (drawFieldText(''')
rep('''f.kind === "date" ? fmtDay(v) : v, k, f.kind === "room");''', '''f.kind === "date" ? fmtDay(v) : v, k, f.kind === "room") && forPdf) cutAnswers.push(f);''')
rep('''  function drawTexts(ctx, key, k, forPdf) {''', '''  let cutAnswers = [];
  function drawTexts(ctx, key, k, forPdf) {''')
rep('''    const PW = 612, PH = 792;
''', '''    const PW = 612, PH = 792; cutAnswers = [];
''')
rep('''    const items = [];
    for (const s of allSlots())''', '''    fullAnswerPages(pdf, cutAnswers, PW, PH);
    const items = [];
    for (const s of allSlots())''')
rep('''  async function buildPdf() {''', '''  function pdfHead(pdf, title, right, PW, PH) {
    pdf.addPage();
    pdf.setFillColor(27, 42, 73); pdf.rect(36, 36, PW - 72, 26, "F"); pdf.setFillColor(184, 144, 58); pdf.rect(36, 36, 6, 26, "F");
    pdf.setTextColor(255, 255, 255); pdf.setFont("helvetica", "bold"); pdf.setFontSize(10.5); pdf.text(title.toUpperCase().slice(0, 80), 50, 53);
    pdf.setDrawColor(185, 191, 201); pdf.setLineWidth(0.5); pdf.line(36, PH - 40, PW - 36, PH - 40);
    pdf.setTextColor(140, 150, 168); pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5);
    pdf.text(`Susan Taylor Real Estate Group  |  ${FORMS[cur.meta.type].title}  |  Confidential seller information`, 36, PH - 28);
    if (right) pdf.text(right, PW - 36, PH - 28, { align: "right" });
  }
  function fullAnswerPages(pdf, list, PW, PH) {
    if (!list.length) return; const title = `Full answers  |  ${cur.meta.name || ""}`;
    pdfHead(pdf, title, "", PW, PH); let y = 84;
    const room = h => { if (y + h > PH - 52) { pdfHead(pdf, title, "", PW, PH); y = 84; } };
    for (const f of list) {
      room(40); pdf.setTextColor(27, 42, 73); pdf.setFont("helvetica", "bold"); pdf.setFontSize(11); pdf.text(f.label, 36, y); y += 16;
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(10.5);
      for (const l of pdf.splitTextToSize(String(cur.text[f.id]), PW - 72)) { room(14); pdf.setTextColor(27, 42, 73); pdf.setFont("helvetica", "normal"); pdf.setFontSize(10.5); pdf.text(l, 36, y); y += 14; }
      y += 14;
    }
  }
  async function buildPdf() {''')

# ---- start-up ----
rep('''    try { docs = (await DB.get("docs")) || []; } catch (e) { console.warn("storage unavailable", e); docs = docs || []; }
''', '''    try { docs = (await DB.get("docs")) || []; docsLoaded = true; }
    catch (e) {
      console.warn("storage unavailable", e); document.body.className = "at-home";
      const body = openModal("Couldn't read your saved forms just now");
      body.innerHTML = "<p>Your forms are still on this device. Nothing was changed. This can happen when the iPad has been asleep.</p>";
      const b = el("button", "big gold", "Try again"); b.onclick = () => location.reload(); body.append(b); return;
    }
''')
rep('''    if ("serviceWorker" in navigator && location.protocol === "https:") {''', '''    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {''')
a = s.index("      const hadController = !!navigator.serviceWorker.controller;"); b = s.index("    }\n  }\n\n  window.__app")
s = s[:a] + '''      // The new version downloads in full in the background, then waits. The gold bar appears; tapping it switches over.
      const offer = w => { if (!w || !navigator.serviceWorker.controller) return; const ch = new MessageChannel(); ch.port1.onmessage = e => { if (e.data !== BUILD) showUpdateBar(); }; w.postMessage("version", [ch.port2]); };
      navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
        offer(reg.waiting);
        reg.addEventListener("updatefound", () => { const w = reg.installing; if (w) w.addEventListener("statechange", () => { if (w.state === "installed") offer(w); }); });
        document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
      }).catch(() => {});
      navigator.serviceWorker.addEventListener("controllerchange", () => { if (updating) location.reload(); else offer(navigator.serviceWorker.controller); });
''' + s[b:]
rep('''    bar.onclick = async () => { bar.textContent = "Updating…"; try { await flushInk(); } catch (e) {} location.reload(); };''', '''    bar.onclick = async () => {
      if (cur) { try { await flushInk(); } catch (e) {} if (unsaved && !(await saveAll())) return; }
      bar.textContent = "Updating…"; updating = true;
      const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
      if (reg && reg.waiting) { reg.waiting.postMessage("switch"); setTimeout(() => location.reload(), 4000); } else location.reload();
    };''')
rep('''  function showUpdateBar() {''', '''  let updating = false;
  function showUpdateBar() {''')
rep('''  const WHATS_NEW = [
''', '''  const WHATS_NEW = [
    ["4.2 · Dec 30, 2026", [
      "Safer saving: if something can't be saved, the top bar says NOT SAVED and the app keeps trying.",
      "Opens right away with weak signal. It no longer waits for the internet.",
      "Photos say Taken only when the real date is known. Otherwise they say Added.",
      "Upgrades or modifications now carries over to Listing Details (page 2).",
      "An answer too long for its box is printed in full at the back of the PDF.",
    ]],
''')
open("app.js", "w").write(s)
c = open("app.css").read(); open("app.css", "w").write(c + "\n/* 4.2 */\n.saved.bad { background: #A12A2A; color: #fff; opacity: 1; font-weight: 700; padding: 5px 10px; border-radius: 8px; }\n")

import re
w = open("sw.js").read(); assets = re.search(r"const ASSETS = \[.*?\];", w, re.S).group(0)
assets = assets.replace('"page-3.png", ', '').replace('"page-5.png",\n  ', '\n  ')
open("sw.js", "w").write('''// Keeps the whole app on the device so it opens at once, with or without signal. Bump VERSION on every deploy
// (and BUILD in app.js). Each version is one complete set of files, so old and new are never mixed.
const VERSION = "stg-forms-4.2-2026-12-30";
''' + assets + '''
const HOME = new URL("./", self.location).href, MINE = new Set(ASSETS.map(a => new URL(a, HOME).href));
self.addEventListener("install", e => e.waitUntil((async () => {
  const c = await caches.open(VERSION);
  await c.addAll(ASSETS.map(a => new Request(a, { cache: "reload" })));          // always fresh copies
  if ((await caches.keys()).some(k => k.startsWith("lls-v"))) await self.skipWaiting();   // coming from 4.1 or earlier
})()));
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== VERSION && (k.startsWith("stg-forms-") || k.startsWith("lls-v"))) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("message", e => {
  if (e.data === "switch") self.skipWaiting();
  if (e.data === "version" && e.ports[0]) e.ports[0].postMessage(VERSION);
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url); u.search = ""; u.hash = "";
  if (!MINE.has(u.href)) return;                                                // anything else goes to the network as usual
  e.respondWith(caches.open(VERSION).then(c => c.match(u.href)).then(r => r || fetch(e.request)));
});
''')
print("patched")
