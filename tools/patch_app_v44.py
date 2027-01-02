"""4.4 (Harry, Jan 2, 2027): Close / Don't save, address fixes, "STG Team Files", "this year"."""
import re, json
from PIL import Image, ImageDraw, ImageFont
s = open("app.js").read()
def sub(a, b, n=1):
    global s
    assert s.count(a) == n, (s.count(a), a[:90]); s = s.replace(a, b)

# version
sub('"4.3 · Dec 31, 2026";', '"4.4 · Jan 2, 2027";'); sub('"stg-forms-4.3-2026-12-31"', '"stg-forms-4.4-2027-01-02"')
sub('  const WHATS_NEW = [\n', '''  const WHATS_NEW = [
    ["4.4 · Jan 2, 2027", [
      "Just looking? If you didn't change anything, the button says Close.",
      "Changed something by mistake? Tap Don't save. It asks first, then puts the form back the way it was when you opened it.",
      "Typed the wrong address? Tap the address box on page 1 and fix it. The folder and the PDFs follow, and so does the other form for that house. If it's very close to an address you already have, the app asks if it's the same property.",
      "SharePoint is now called STG Team Files in this app. It's the same place, and it isn't OneDrive.",
    ]],
''')

# ---- leaving a form: Close when nothing changed, Don't save when something did
sub("    const spot = meta.spot;\n    if (spot && spot.key) {", '''    cur.start = snapshot(); paintExit();
    const spot = meta.spot;
    if (spot && spot.key) {''')
sub("  function touch() { if (!cur) return; cur.meta.updated = Math.max(Date.now(), (cur.meta.updated || 0) + 1); saveDocs(); }",
    "  function touch() { if (!cur) return; cur.meta.updated = Math.max(Date.now(), (cur.meta.updated || 0) + 1); saveDocs(); paintExit(); }")
sub('  function scheduleSave() { setSaved("…");', '  function scheduleSave() { setSaved("…"); paintExit(true);')
sub("  const fmtDate = t => new Date(t)", '''  // How the form was when it was opened, so "Don't save" can put it back. Photos are kept by reference, not copied.
  function snapshot() {
    const m = cur.meta, copy = o => JSON.parse(JSON.stringify(o || {}));
    return { at: Date.now(), updated: m.updated, rev: (m.sp && m.sp.rev) || 0, name: m.name, fixFrom: m.fixFrom, appt: m.appt && { ...m.appt }, text: copy(cur.text), who: copy(cur.who), asks: asksOut(cur.asks), rooms: cur.rooms, ink: copy(cur.strokes),
      photos: Object.fromEntries(Object.entries(cur.photos).map(([k, l]) => [k, l.map(b => ({ b, t: stampOf(b), id: pidOf(b) }))])) };
  }
  const changed = () => !!(cur && cur.start && (saveTimer || cur.meta.updated !== cur.start.updated));
  function paintExit(now) {
    const c = now || changed(), b = $("#bExit"), no = $("#bDrop"); if (b) b.textContent = c ? "Save & exit" : "Close"; if (no) no.hidden = !c;
  }
  function whatChanged() {
    const a = cur.start, n = (k, one, many) => k > 0 ? `${k} ${k > 1 ? many : one}` : "", flat = o => Object.values(o).flat();
    const answers = [...new Set([...Object.keys(a.text), ...Object.keys(cur.text)])].filter(k => (a.text[k] || "") !== (cur.text[k] || "")).length;
    const was = new Set(flat(a.ink).map(s => s.id)), is = new Set(flat(cur.strokes).map(s => s.id)), pw = new Set(flat(a.photos).map(p => p.b)), pi = new Set(flat(cur.photos));
    return [n(answers, "answer", "answers"), n([...is].filter(i => !was.has(i)).length, "pen stroke", "pen strokes"), n([...was].filter(i => !is.has(i)).length, "erased pen stroke", "erased pen strokes"),
      n([...pi].filter(b => !pw.has(b)).length, "photo added", "photos added"), n([...pw].filter(b => !pi.has(b)).length, "photo removed", "photos removed"), n(cur.rooms - a.rooms, "added room", "added rooms"), n(a.rooms - cur.rooms, "removed room", "removed rooms")].filter(Boolean);
  }
  async function dontSave() {
    if (!cur) return; await flushInk(); if (!cur) return;
    const d = cur.meta, a = cur.start, list = whatChanged(), filed = !!(d.sp && d.sp.rev);
    const body = openModal(a.fresh ? "Throw away this new form?" : "Leave without saving?");
    body.append(el("p", "", a.fresh ? `<b>${esc(d.name)}</b> was started just now. It is removed from ${HERE}.${filed ? " The copy already in STG Team Files stays there." : ""}`
      : `<b>${esc(d.name)}</b> goes back to how it was at ${clock(a.at)}, when you opened it.`));
    if (list.length) body.append(el("p", "", `You lose: <b>${esc(list.join(", "))}</b>.`));
    const keep = el("button", "big gold", a.fresh ? "Keep it" : "Keep my changes"); keep.onclick = closeModal; body.append(keep);
    const go = el("button", "big danger", a.fresh ? "Throw it away" : "Leave without saving"); body.append(go); ownExit();
    go.onclick = async () => { closeModal(); if (cur && cur.meta === d) await putBack(d, a); };
  }
  let holding = null;                              // the form being put back: not to be sent half way
  async function putBack(d, a) {
    holding = d; busy("Putting it back…");
    try {
      await flushInk();
      for (let i = 0; i < 240 && sendingId === d.id; i++) await new Promise(r => setTimeout(r, 250));    // already on its way: let it finish first
      if (sendingId === d.id) throw new Error("still sending");
      const id = d.id, pre = `d:${id}:`, keys = (await DB.keys()).filter(k => String(k).startsWith(pre));
      if (a.fresh) { await DB.delMany(keys); docs = docs.filter(x => x !== d); }
      else {
        const put = { text: a.text, who: a.who, asks: asksIn(a.asks), ink: a.ink }; if (cur.layout.rooms) put.rooms = a.rooms;
        for (const [slot, l] of Object.entries(a.photos)) if (l.length) { put[`p:${slot}`] = l.map(p => p.b); put[`pt:${slot}`] = l.map(p => p.t); put[`pi:${slot}`] = l.map(p => p.id); }
        const gone = keys.filter(k => /^(p|pt|pi):/.test(k.slice(pre.length)) && !(k.slice(pre.length) in put));
        await DB.tx("readwrite", s => { for (const [k, v] of Object.entries(put)) s.put(v, pre + k); for (const k of gone) s.delete(k); });      // all of it, or none of it
        d.name = a.name; if (a.fixFrom) d.fixFrom = a.fixFrom; else delete d.fixFrom; d.appt = a.appt; d.asks = Object.keys(a.asks).length;
        // nothing of this visit was sent: as if it never happened. Otherwise the earlier version goes up as the newest one.
        if (!d.sp || (d.sp.rev || 0) === a.rev) d.updated = a.updated; else { d.updated = Math.max(Date.now(), d.updated + 1); d.sp.pdfOf = 0; d.sp.redo = true; }
      }
      unsaved = false; clearTimeout(retryTimer); await saveDocs(); await leaveDoc(); try { localStorage.removeItem("last-doc"); } catch (e) {}
      holding = null; busy(false); showHome(); toast(a.fresh ? "Gone." : "Nothing was saved. It's back to how it was.");
    } catch (e) { console.warn("put back failed", e); holding = null; busy(false); toast("Couldn't put it back just now. Your changes are still here. Try again in a moment."); }
  }
  const fmtDate = t => new Date(t)''')
sub("    const d = cur.meta, filing = linkOn(); let both = null;\n", '''    const d = cur.meta, filing = linkOn(), same0 = !changed(), from = cur.start; let both = null;
    if (same0 && !from.fresh && !(wants(d) && dirty(d) && hasAddress(d))) { await saveDocs(); await leaveDoc(); try { localStorage.removeItem("last-doc"); } catch (e) {} showHome(); return; }      // only looked
''')
sub("    await makePdfFor(); busy(false); await saveDocs(); await leaveDoc();\n    try { localStorage.removeItem", '''    const pair = await fixPair(d, d.fixFrom); delete d.fixFrom;
    await makePdfFor(); busy(false); await saveDocs(); await leaveDoc();
    try { localStorage.removeItem''')
sub('''    else toast(!filing || !hasAddress(d) ? "Saved.''', '''    else if (pair) toast(`Saved. The address is fixed on the ${pair} too.`);
    else toast(!filing || !hasAddress(d) ? "Saved.''')
sub("    docs.push(meta); await makePdfFor(); await saveDocs(); await leaveDoc(); await openDoc(meta);\n", "    docs.push(meta); await makePdfFor(); await saveDocs(); await leaveDoc(); await openDoc(meta); if (!cur) return; cur.start.fresh = true;\n")
sub("  const ready = d => wants(d) && dirty(d) &&", "  const ready = d => d !== holding && wants(d) && dirty(d) &&")
sub('    $("#bExit").onclick = () => saveAndExit();', '    $("#bExit").onclick = () => saveAndExit(); $("#bDrop").onclick = dontSave;')

# ---- addresses
sub("  /* ---------------- SharePoint: each form is filed", '''  /* ---------------- addresses: spelling slips, and the two forms of one house ---------------- */
  const SHORT = { street: "st", avenue: "ave", av: "ave", crescent: "cres", cr: "cres", drive: "dr", boulevard: "blvd", road: "rd", court: "crt", ct: "crt", lane: "ln", place: "pl", unit: "", suite: "", apt: "" };   // as in relay.js
  const KINDS = new Set([...Object.values(SHORT).filter(Boolean), "way", "gate", "trail", "terrace", "circle", "square", "hill", "path", "row", "mews", "heights"]);
  const sameKey = s => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(" ").map(w => w in SHORT ? SHORT[w] : w).filter(Boolean).join(" ");
  function addrParts(s) {                          // "34 Larkfield Rd, Markham" -> number, street name, kind of street, other numbers (units)
    const w = sameKey(String(s || "").split(",")[0]).split(" "), no = /^\\d+[a-z]?$/.test(w[0]) ? w.shift() : ""; if (!no || !w.length) return null;
    const i = w.findIndex((x, n) => n > 0 && KINDS.has(x)), name = (i > 0 ? w.slice(0, i) : w).filter(x => !/^\\d+$/.test(x)).join(" ");
    return name && { no, name, kind: i > 0 ? w[i] : "", units: (sameKey(s).split(" ").slice(1).filter(x => /^\\d+$/.test(x))).join() };
  }
  function slips(a, b) {                           // letters wrong, missing, extra or swapped
    const d = [...Array(a.length + 1)].map((_, i) => [i, ...Array(b.length).fill(0)]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
    return d[a.length][b.length];
  }
  const swapped = (a, b) => a !== b && a.length === b.length && slips(a, b) === 1 && [...a].sort().join() === [...b].sort().join();
  // Probably the same house written differently? Neighbours (34 and 36) and other units are not.
  function looksLike(a, b) {
    if (sameKey(a) === sameKey(b)) return false; const x = addrParts(a), y = addrParts(b); if (!x || !y || x.units !== y.units || (x.kind && y.kind && x.kind !== y.kind)) return false;
    if (x.name === y.name || x.name.startsWith(y.name + " ") || y.name.startsWith(x.name + " ")) return x.no === y.no || swapped(x.no, y.no);
    return x.no === y.no && slips(x.name, y.name) <= (Math.min(x.name.length, y.name.length) > 5 ? 2 : 1);
  }
  const partners = d => docs.filter(x => x !== d && (x.leadId === d.id || d.leadId === x.id || (d.leadId && x.leadId === d.leadId)));
  function checkAddress() {                        // after an address is typed: is this one we already have?
    if (!cur) return; const d = cur.meta, v = d.name, mine = new Set([d, ...partners(d)].map(spId)); if (!hasAddress(d) || (d.other || []).includes(sameKey(v))) return;
    const was = cur.start && sameKey(cur.start.name), known = [...new Set([...docs.filter(x => !mine.has(spId(x)) && hasAddress(x)).map(x => x.name), ...(remote || []).filter(r => !mine.has(r.id) && !mine.has(r.lead) && r.id !== d.leadId).map(r => r.address)])];
    const like = known.find(k => sameKey(k) !== was && looksLike(v, k)); if (!like || known.some(k => sameKey(k) === sameKey(v))) return;
    const body = openModal("Is this the same property?");
    body.append(el("p", "", `You entered <b>${esc(v)}</b>. There is already a form for <b>${esc(like)}</b>.`));
    const y = el("button", "big gold", `Yes, use ${esc(like)}`); y.onclick = () => { closeModal(); putAddress(like); toast("Address updated."); }; body.append(y);
    const n = el("button", "big light", "No, it's a different property"); n.onclick = () => { closeModal(); d.other = [...(d.other || []), sameKey(v)]; saveDocs(); }; body.append(n); ownExit();
  }
  function putAddress(v) {                         // the address box and the form's name, without typing over handwriting
    const f = allFields().find(x => x.id === "property-address"), written = f && (cur.strokes[f.pageKey] || []).some(st => st.pts && inRect(strokeCentre(st), f, 4));
    if (f && !written) setText(f, v, false); else { noteAddress(v); touch(); redrawText("f0"); }
  }
  function noteAddress(v) { const d = cur.meta; if (v !== d.name && hasAddress(d) && !d.fixFrom) d.fixFrom = d.name; d.name = v; }      // remembers the wrong one until the other form is fixed too
  // The address was fixed on one form: the other form of the same house gets it too, so they stay in one folder.
  async function fixPair(d, old) {
    if (!old || !hasAddress(d) || d.name === old || old === "Untitled") return ""; let done = "";
    for (const x of partners(d)) {
      if (sameKey(x.name) !== sameKey(old) || x.name === d.name) continue;
      const r = wants(x) && remoteOf(x); if (r && r.rev > (x.sp.rev || 0) && sameKey(r.address) === sameKey(d.name)) continue;      // already fixed on another device: it comes in by itself
      try {
        const k = `d:${x.id}:`, text = (await DB.get(k + "text")) || {}, who = (await DB.get(k + "who")) || {};
        if (text["property-address"]) { text["property-address"] = d.name; if (me()) who["property-address"] = [me(), Date.now()]; await DB.tx("readwrite", s => { s.put(text, k + "text"); s.put(who, k + "who"); }); }
        x.name = d.name; x.updated = Math.max(Date.now(), (x.updated || 0) + 1); if (wants(x)) { x.sp.pdfOf = 0; x.sp.redo = true; } done = FORMS[x.type].title;
      } catch (e) { console.warn("other form not updated", e); }
    }
    return done;
  }

  /* ---------------- STG Team Files: each form is filed''')
sub('    if (id === "property-address" && cur.text[id]) { cur.meta.name = cur.text[id]; touch(); }', '    if (id === "property-address" && cur.text[id]) { noteAddress(cur.text[id]); touch(); }')
sub("    done.onclick = () => { closeModal(); setText(f, ta.value.trim()); };", '    done.onclick = () => { closeModal(); setText(f, ta.value.trim()); if (f.id === "property-address") checkAddress(); };')
sub('''      const f = allFields().find(x => x.id === "property-address"), written = f && (cur.strokes[f.pageKey] || []).some(st => st.pts && inRect(strokeCentre(st), f, 4));
      if (f && !written) setText(f, v, false); else { cur.meta.name = v; touch(); redrawText("f0"); }      // don't type over her handwriting
      then();''', "      putAddress(v); then();")
sub('''    else if (docs.length > 1) toast(`New ${FORMS[type].title} started. Everything else is saved in your list.`);
''', '''    else if (docs.length > 1) toast(`New ${FORMS[type].title} started. Everything else is saved in your list.`);
    if (name && !leadId) checkAddress();
''')

sub("    if (!docs.includes(m)) docs.push(m);\n    await saveDocs(); return { d: m, waiting", "    if (!docs.includes(m)) docs.push(m);\n    if (was && was !== m.name && hasAddress({ name: was })) await fixPair(m, was);      // someone else fixed the address\n    await saveDocs(); return { d: m, waiting")
sub("    const lead = form.lead && docs.find(x => spId(x) === form.lead), there", "    const was = d && d.name, lead = form.lead && docs.find(x => spId(x) === form.lead), there")

# ---- she goes by Susan; forms saved as "Sue" show Susan too
sub('const COLOURS = { Sue: "#1B55C0"', 'const COLOURS = { Susan: "#1B55C0"')
sub("  const colourOf = by =>", """  const RENAMED = { Sue: "Susan" }, nameNow = by => RENAMED[by] || by;          // names changed since forms were saved
  function freshNames(f) {
    if (!f) return f; if (f.by) f.by = nameNow(f.by); for (const w of Object.values(f.who || {})) w[0] = nameNow(w[0]);
    for (const a of Object.values(f.asks || {})) for (const x of a.list || a) if (x.by) x.by = nameNow(x.by);
    for (const x of [...(Array.isArray(f.ink) ? f.ink : Object.values(f.ink || {}).flat()), ...Object.values(f.photos || {}).flat()]) if (x.by) x.by = nameNow(x.by); return f;
  }
  const colourOf = by =>""")
sub("    unsaved = false;\n    buildPages();", "    unsaved = false;\n    freshNames({ who: cur.who, asks: cur.asks, ink: cur.strokes, photos: { all: Object.values(cur.photos).flat().map(pidOf) } });\n    buildPages();")
# a form opened in the background (to remake its PDF) says nothing and doesn't scroll
sub("  async function openDoc(meta) {", "  async function openDoc(meta, behind) {")
sub("    if (spot && spot.key) {", "    if (spot && spot.key && !behind) {")
sub("try { delete d.sp.redo; await openDoc(d);", "try { delete d.sp.redo; await openDoc(d, true);")
sub("    return { files, form: { v: 1,", "    return { files, form: freshNames({ v: 1,"); sub("asks: asksOut(asks), ink: inkOut(L, rooms, ink), photos } };", "asks: asksOut(asks), ink: inkOut(L, rooms, ink), photos }) };")
sub('remote = (await relay("GET", "/forms", { ms })).forms;', 'remote = (await relay("GET", "/forms", { ms })).forms; remote.forEach(freshNames);')
sub('j.message || "SharePoint didn\'t answer.", j)', 'j.message || "SharePoint didn\'t answer.", freshNames(j))')
sub('    try { link = (await DB.get("link")) || null; } catch (e) { link = null; }', """    try { link = (await DB.get("link")) || null; } catch (e) { link = null; }
    if (link && RENAMED[link.me]) { link.device = String(link.device || "").replace(link.me, nameNow(link.me)); link.me = nameNow(link.me); DB.set("link", link).catch(() => {}); }
    for (const d of docs) if (d.sp && d.sp.by) d.sp.by = nameNow(d.sp.by);""")

sub("Update the app here first.\");\n    return form;", "Update the app here first.\");\n    return freshNames(form);")

sub("  window.__app = { get cur()", "  window.__app = { looksLike, get cur()")
sub("    test: { set: async (id, v)", "    test: { tap: id => openTextEditor(allFields().find(f => f.id === id)), set: async (id, v)")

# ---- a PDF that couldn't be made is made again later
sub('catch (e) { console.warn("pdf for SharePoint", e); }', 'catch (e) { console.warn("pdf for SharePoint", e); d.sp.redo = true; }')

# ---- STG Team Files instead of SharePoint (what people read; not comments, and not the older What's new notes)
keep = s.index('    ["4.3 · Dec 31, 2026", ['); end = s.index("  ];", keep)
def words(part):
    out = []
    for line in part.split("\n"):
        t = line.strip()
        if not t.startswith("//") and "SharePoint is now called" not in t and "SharePoint" in line:
            code, _, com = line.partition("  // ") if "  // " in line else (line, "", "")
            code = code.replace("Get it from SharePoint", "Get it from STG Team Files").replace("SharePoint's sign-in", "The STG Team Files sign-in").replace('console.warn("SharePoint"', 'console.warn("filing"').replace("startSharePoint", "startFiling").replace("pdf for SharePoint", "pdf for filing").replace("pick the SharePoint folder", "pick the folder in STG Team Files").replace("in SharePoint", "in STG Team Files").replace("to SharePoint", "to STG Team Files").replace("from SharePoint", "from STG Team Files").replace("SharePoint", "STG Team Files")
            line = code + ("  // " + com if com else "")
        out.append(line)
    return "\n".join(out)
s = words(s[:keep]) + s[keep:end] + words(s[end:])
open("app.js", "w").write(s)

h = open("index.html").read()
h = h.replace("Your name and SharePoint settings", "Your name and STG Team Files settings").replace("SharePoint: not connected", "STG Team Files: not connected")
a = '    <button id="bExit" class="plain exit">Save &amp; exit</button>\n'; assert a in h
h = h.replace(a, '    <button id="bDrop" class="plain drop" hidden>Don\'t save</button>\n    <button id="bExit" class="plain exit">Close</button>\n'); open("index.html", "w").write(h)
w = open("sw.js").read(); assert w.count("stg-forms-4.3-2026-12-31") == 1; open("sw.js", "w").write(w.replace("stg-forms-4.3-2026-12-31", "stg-forms-4.4-2027-01-02"))

# ---- "this year" in the consultation (Listing Details already says it). The field keeps its id, so answers stay.
L = open("sheet-layout.json").read(); assert L.count("already paid for 2026? (e.g.") == 1; open("sheet-layout.json", "w").write(L.replace("already paid for 2026? (e.g.", "already paid for this year? (e.g."))
im = Image.open("services-card.png").convert("RGB"); g = ImageDraw.Draw(im); g.rectangle([0, 92, 1439, 126], fill=(255, 255, 255))
f = ImageFont.truetype("/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", 19); x = 0
for ch in "ANY SERVICES ALREADY PAID FOR THIS YEAR? (E.G. LAWN CARE, SNOW REMOVAL, PEST CONTROL)": g.text((x, 118), ch, font=f, fill=(90, 100, 120), anchor="ls"); x += f.getlength(ch) + .8
im.save("services-card.png")
