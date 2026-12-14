"""4.0 (Harry, Dec 14, 2026): Listing Details in Sue's app. Run inside a copy of the app folder."""
s = open("app.js").read()
def rep(a, b, n=1):
    global s
    c = s.count(a); assert c == n, (a[:70], c); s = s.replace(a, b)

rep('const APP_VERSION = "3.8 · Dec 14, 2026";', 'const APP_VERSION = "4.0 · Dec 14, 2026";\n  const APP_NAME = "STG HomeBook";')
rep('''    sheet: { title: "Marketing Consultation", tag: "CONSULTATION", layout: "sheet-layout.json", prefix: "" },
  };''', '''    sheet: { title: "Marketing Consultation", tag: "FIRST VISIT", layout: "sheet-layout.json", prefix: "" },
    details: { title: "Listing Details", tag: "LISTING SIGNED", layout: "details-layout.json", prefix: "details-" },
  };''')
rep('''"bedroom3": "bed-3", "bedroom4": "bed-4", "yard": "backyard", "backyard": "backyard", "laundryroom": "laundry", "breakfast": "breakfast-area" };''',
    '''"bedroom3": "bed-3", "bedroom4": "bed-4", "yard": "backyard", "backyard": "backyard", "laundryroom": "laundry", "breakfast": "breakfast-area",
    "primarybedroom": "master", "primaryensuite": "master-bath", "powderroom": "main-floor-powder", "powder": "main-floor-powder", "mainfloorpowder": "main-floor-powder" };''')
rep('  function setTitle() {}           // her toolbar stays as it was; the property shows in Forms',
    '''  const brandHtml = t => esc(t).replace(/^STG/, "<b>STG</b>");
  function setTitle() {            // the top bar names the form she is in; the property shows in the list
    const b = $("#brand"); if (b) b.innerHTML = cur ? `<b>STG</b> ${esc(FORMS[cur.meta.type].title)}` : brandHtml(APP_NAME);
  }''')
rep('  function showHome() { document.body.className = "at-home"; renderHome(); window.scrollTo({ top: 0 }); }',
    '  function showHome() { document.body.className = "at-home"; const b = $("#brand"); if (b) b.innerHTML = brandHtml(APP_NAME); renderHome(); window.scrollTo({ top: 0 }); }')

# ---- the list: consultations grouped by appointment, Listing Details in their own group ----
rep('''    for (const d of docs) if (!d.appt) {''', '''    for (const d of docs) if (!d.appt && d.type !== "details") {''')
rep('''    if (!docs.length) { list.innerHTML = `<div class="empty-list">No consultations yet. Tap <b>New Marketing Consultation</b> above.</div>`; }
    const today = todayIso(), dated = d => isoDay(d.appt && d.appt.date) ? d.appt.date : "";
    const groups = [
      ["Today & upcoming", docs.filter(d => dated(d) && dated(d) >= today).sort((a, b) => dated(a).localeCompare(dated(b)) || b.updated - a.updated)],
      ["Past", docs.filter(d => dated(d) && dated(d) < today).sort((a, b) => dated(b).localeCompare(dated(a)) || b.updated - a.updated)],
      ["No appointment date yet", docs.filter(d => !dated(d)).sort((a, b) => b.updated - a.updated)],
    ];
    for (const [title, items] of groups) {
      if (!items.length) continue;
      list.append(el("h3", "group", `${esc(title)} <span>${items.length}</span>`));
      for (const d of items) {''', '''    if (!docs.length) { list.innerHTML = `<div class="empty-list">Nothing saved yet. Start a <b>Marketing Consultation</b> or <b>Listing Details</b> above.</div>`; }
    const today = todayIso(), dated = d => isoDay(d.appt && d.appt.date) ? d.appt.date : "";
    const cons = docs.filter(d => d.type !== "details"), dets = docs.filter(d => d.type === "details");
    const groups = [
      ["Today & upcoming", cons.filter(d => dated(d) && dated(d) >= today).sort((a, b) => dated(a).localeCompare(dated(b)) || b.updated - a.updated)],
      ["Listing Details", dets.slice().sort((a, b) => b.updated - a.updated)],
      ["Past consultations", cons.filter(d => dated(d) && dated(d) < today).sort((a, b) => dated(b).localeCompare(dated(a)) || b.updated - a.updated)],
      ["No appointment date yet", cons.filter(d => !dated(d)).sort((a, b) => b.updated - a.updated)],
    ];
    for (const [title, items] of groups) {
      if (!items.length) continue;
      list.append(el("h3", "group", `${esc(title)} <span>${items.length}</span>`));
      for (const d of items) {
        if (d.type === "details") {
          const lead = docs.find(x => x.id === d.leadId);
          const row = el("div", "frow");
          const open = el("button", "fopen", `<b><span class="tag details">LISTING DETAILS</span>${esc(d.name || "Untitled")}</b>
            <span class="appt">${lead ? `From the consultation: ${esc(lead.name || "Untitled")}` : "Started on its own"}</span>
            <small>Last updated ${fmtDate(d.updated)}${d.spot && d.spot.n ? ` · stopped on page ${d.spot.n}` : ""}</small>`);
          open.onclick = () => openDoc(d);
          const go = el("button", "fgo", "Open"); go.onclick = () => openDoc(d);
          const del = el("button", "fdel", "Delete"); del.onclick = () => confirmDelete(d);
          row.append(open, go, del); list.append(row); continue;
        }''')
rep('''        const go = el("button", "fgo", "Open"); go.onclick = () => openDoc(d);
        const del = el("button", "fdel", "Delete"); del.onclick = () => confirmDelete(d);
        row.append(open, go, del); list.append(row);
      }
    }''', '''        const go = el("button", "fgo", "Open"); go.onclick = () => openDoc(d);
        const has = docs.find(x => x.type === "details" && x.leadId === d.id);
        const det = el("button", "fdet", has ? "Listing<br>Details" : "Start<br>Details");
        det.onclick = () => startDetailsFromLead(d);
        const del = el("button", "fdel", "Delete"); del.onclick = () => confirmDelete(d);
        row.append(open, go, det, del); list.append(row);
      }
    }''')

# ---- carry-over: consultation (any layout version) -> Listing Details ----
start = s.index("  async function prefillFromLead(detailsId, leadId) {")
end = s.index("  async function createDoc(type, name, leadId) {")
s = s[:start] + r'''  // where each box of a consultation sits, for the number of rooms it has (the sections after the rooms flow)
  function leadGeometry(L, rooms) {
    const fields = [...(L.fields || [])], slots = [...(L.slots || [])], roomsAt = [];
    if (L.rooms) {
      const R = L.rooms, at = flow(L, rooms);
      for (let n = 1; n <= rooms; n++) { const p = at.pos[n]; if (p) roomsAt[n] = { pageKey: p.pageKey, notes: { x: R.x + R.notes.x, y: p.y + R.notes.y, w: R.notes.w, h: R.notes.h } }; }
      blocksGeom(L, rooms).forEach(b => { fields.push(...b.fields); slots.push(...b.slots); });
    }
    return { fields, slots, roomsAt };
  }
  const ALSO_COPY = { "do-you-live-in-the-property-now-yes": "occupied-by-owner" };   // same answer, different question
  async function prefillFromLead(detailsId, leadId) {
    const lead = docs.find(d => d.id === leadId);
    const L = await getLayout((lead && lead.type) || "sheet"), D = await getLayout("details");
    const lText = (await DB.get(`d:${leadId}:text`)) || {}, lInk = inkToMap(await DB.get(`d:${leadId}:ink`));
    const lRooms = L.rooms ? Math.max(0, +(await DB.get(`d:${leadId}:rooms`)) || 0) : 0;
    const G = leadGeometry(L, lRooms);
    const text = {}, ink = {}, photos = {}, times = {};
    const fld = (lay, id) => (lay.fields || []).find(f => f.id === id);
    const pushInk = (key, list) => { (ink[key] = ink[key] || []).push(...list); };
    let n = 0;
    for (const lf of G.fields) {
      if (NO_COPY.has(lf.id)) continue;
      const df = fld(D, ALSO_COPY[lf.id] || lf.id); if (!df || df.kind !== lf.kind) continue;
      let got = false;
      if (lText[lf.id]) { text[df.id] = lText[lf.id]; got = true; }
      const strokes = (lInk[lf.pageKey] || []).filter(st => st.pts && st.pts.length && inRect(strokeCentre(st), lf, 4));
      if (strokes.length) { pushInk(df.pageKey, moveStrokes(strokes, lf, df)); got = true; }
      if (got) n++;
    }
    // photos: every photo box the two forms share keeps its photos and the date each was taken
    const dSlots = new Set((D.slots || []).map(x => x.id));
    for (const ls of G.slots) {
      if (!dSlots.has(ls.id)) continue;
      const pv = asList(await DB.get(`d:${leadId}:p:${ls.id}`)); if (!pv.length) continue;
      const pt = (await DB.get(`d:${leadId}:pt:${ls.id}`)) || [];
      photos[ls.id] = pv; times[ls.id] = pv.map((_, i) => pt[i] || 0); n++;
    }
    // rooms she added: a matching name goes to that row; the rest go to Additional notes + the "Additional" photo box
    const extras = [];
    for (let r = 1; r <= lRooms; r++) {
      const name = lText[`room-${r}-name`] || "", notes = lText[`room-${r}-notes`] || "";
      const pv = asList(await DB.get(`d:${leadId}:p:room-${r}`)), pt = (await DB.get(`d:${leadId}:pt:room-${r}`)) || [];
      const g = G.roomsAt[r];
      const notesInk = g ? (lInk[g.pageKey] || []).filter(st => st.pts && st.pts.length && inRect(strokeCentre(st), g.notes, 4)) : [];
      if (!name && !notes && !pv.length && !notesInk.length) continue;
      const target = detailsRoomFor(name), df = target && fld(D, `${target}-details`);
      if (df) {
        if (notes) text[df.id] = text[df.id] ? `${text[df.id]}; ${notes}` : notes;
        if (notesInk.length && !(ink[df.pageKey] || []).some(st => inRect(strokeCentre(st), df, 2))) pushInk(df.pageKey, moveStrokes(notesInk, g.notes, df));
      } else if (name || notes) extras.push(`${name || "Room " + r}${notes ? ": " + notes : ""}`);
      const box = df ? target : "additional";
      if (pv.length) {
        photos[box] = [...(photos[box] || []), ...pv];
        times[box] = [...(times[box] || []), ...pv.map((_, i) => pt[i] || 0)];
      }
      n++;
    }
    if (extras.length) text["notes"] = "Other rooms from the consultation:\n" + extras.join("\n");
    if (!text["property-address"] && lead && lead.name && lead.name !== "Untitled") text["property-address"] = lead.name;
    await DB.set(`d:${detailsId}:text`, text); await DB.set(`d:${detailsId}:ink`, ink);
    for (const [slot, list] of Object.entries(photos)) {
      await DB.set(`d:${detailsId}:p:${slot}`, list);
      if ((times[slot] || []).some(Boolean)) await DB.set(`d:${detailsId}:pt:${slot}`, times[slot]);
    }
    return n;
  }

''' + s[end:]

rep('''      const t = { date: todayIso() }; if (name) t["property-address"] = name;    // the form's name is the address''',
    '''      const t = type === "details" ? {} : { date: todayIso() }; if (name) t["property-address"] = name;    // the form's name is the address''')
rep('''    if (leadId) toast(copied ? `Copied ${copied} item${copied > 1 ? "s" : ""} from the Marketing Consultation, rooms and photos included.`
                             : "Linked to the Marketing Consultation. Its photos are in each photo box.");
    else if (docs.length > 1) toast("New consultation started. The one you were on is saved under Forms.");''',
    '''    if (leadId) toast(copied ? `Carried ${copied} answer${copied > 1 ? "s" : ""} over from the Marketing Consultation, rooms and photos included. Check each with the seller.`
                             : "Linked to the Marketing Consultation. Nothing to carry over yet.");
    else if (docs.length > 1) toast(`New ${FORMS[type].title} started. Everything else is saved in your list.`);''')
rep('''  function newSheet() {
    nameDialog("New Marketing Consultation", "", "Start", name => createDoc("sheet", name));
    $("#sheetBody").insertBefore(el("p", "tip", "The sheet you're on stays saved. Find it any time under Forms. The address is optional; you can write it on page 1."), $("#sheetBody").firstChild);
  }''', '''  function newSheet() {
    nameDialog("New Marketing Consultation", "", "Start", name => createDoc("sheet", name));
    $("#sheetBody").insertBefore(el("p", "tip", "Anything you're working on stays saved in your list. The address is optional; you can write it on page 1."), $("#sheetBody").firstChild);
  }
  function chooseNew() {                       // top bar "New": which form?
    const body = openModal("Start something new");
    const a = el("button", "newcard small", `<span class="tag lead">FIRST VISIT</span><b>Marketing Consultation</b><small>Sellers, the property, room by room, photos</small>`);
    const b = el("button", "newcard small", `<span class="tag details">LISTING SIGNED</span><b>Listing Details</b><small>The house reference for the team. Can start from a consultation.</small>`);
    a.onclick = () => { closeModal(); setTimeout(newSheet, 30); }; b.onclick = () => { closeModal(); setTimeout(newDetails, 30); };
    body.append(a, b);
  }''')
rep('''    const leads = docs.filter(d => d.type === "lead").sort((a, b) => b.updated - a.updated);''',
    '''    const leads = docs.filter(d => d.type !== "details").sort((a, b) => b.updated - a.updated);''')
rep('''      body.append(el("div", "lbl2", "Start from a Marketing Consultation (copies property details, rooms and photos)"));
      leads.slice(0, 6).forEach(l => {''', '''      body.append(el("div", "lbl2", "Start from a Marketing Consultation (carries over the property, rooms, photos and deficiencies)"));
      leads.slice(0, 8).forEach(l => {''')
rep('''    body.innerHTML = `<p>This removes this consultation and its photos from this iPad. It can't be undone. Save the PDF first if you need it.</p>`;''',
    '''    body.innerHTML = `<p>This removes this ${esc(FORMS[d.type] ? FORMS[d.type].title : "form")} and its photos from this iPad. It can't be undone. Save the PDF first if you need it.</p>`;''')
rep('''    showHome(); toast("Saved. Tap a consultation to open it again.");''', '''    showHome(); toast("Saved. Tap it in your list to open it again.");''')
rep('''    $("#homeNew").onclick = newSheet;
    $("#bNew").onclick = newSheet;''', '''    $("#homeNew").onclick = newSheet;
    $("#homeDetails").onclick = newDetails;
    $("#bNew").onclick = chooseNew;''')
rep('''  const WHATS_NEW = [
''', '''  const WHATS_NEW = [
    ["4.0 · Dec 14, 2026", [
      "Listing Details is back, in this app. The start screen has two choices: Marketing Consultation or Listing Details.",
      "Start Listing Details from a consultation (the Start Details button in your list): the property, rooms, photos, inclusions and deficiencies carry over. Check each with the seller.",
      "Listing Details uses the same wording as the consultation, and its last page is Deficiencies & Disclosure.",
      "The top bar's New button now asks which form to start.",
    ]],
''')
open("app.js", "w").write(s)

h = open("index.html").read()
def hrep(a, b):
    global h
    assert h.count(a) == 1, a[:60]; h = h.replace(a, b)
hrep('<div class="brand"><b>STG</b> Marketing Consultation</div>', '<div class="brand" id="brand"><b>STG</b> HomeBook</div>')
hrep('''  <button id="homeNew" class="newcard"><b>＋ New Marketing Consultation</b><small>Starts with today's date. Everything saves as you go.</small></button>
  <h2>Your consultations</h2>
  <p class="hint">Tap one to open it. It opens where you stopped.</p>''', '''  <div class="newrow">
    <button id="homeNew" class="newcard"><span class="tag lead">FIRST VISIT</span><b>＋ Marketing Consultation</b><small>Sellers, the property, room by room, photos. Starts with today's date.</small></button>
    <button id="homeDetails" class="newcard"><span class="tag details">LISTING SIGNED</span><b>＋ Listing Details</b><small>The house reference for the team. Can start from a consultation.</small></button>
  </div>
  <h2>Your forms</h2>
  <p class="hint">Tap one to open it. It opens where you stopped. Everything saves as you go.</p>''')
hrep("<title>STG Marketing Consultation</title>", "<title>STG HomeBook</title>")
open("index.html", "w").write(h)

c = open("app.css").read()
c += '''
/* 4.0: two forms */
.newrow { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
@media (max-width: 600px) { .newrow { grid-template-columns: 1fr; } }
.newrow .newcard { height: 100%; }
.newcard.small { padding: 14px 16px 16px; } .newcard.small b { font-size: 19px; }
.tag { display: inline-block; font-size: 10.5px; font-weight: 800; letter-spacing: .8px; padding: 3px 7px; border-radius: 5px; align-self: flex-start; margin-right: 8px; vertical-align: 2px; }
.tag.lead { background: #F5F0E6; color: #8A6A22; }
.tag.details { background: #E7EBF3; color: var(--navy); }
.fdet { border: 1.5px solid var(--navy); background: #fff; color: var(--navy); font-weight: 700; border-radius: 12px; padding: 0 12px; font-size: 13.5px; line-height: 1.15; }
.pick { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; max-height: 50vh; overflow: auto; }
.pick button { padding: 0; border: 0; background: #EEF0F4; border-radius: 8px; overflow: hidden; aspect-ratio: 4/3; }
.pick img { width: 100%; height: 100%; object-fit: cover; display: block; }
.choice { text-align: left; height: auto; min-height: 52px; padding: 10px 14px; border-radius: 12px; border: 1.5px solid var(--line); background: #fff; font-size: 16px; color: var(--navy); }
.choice.sel { border-color: var(--gold); box-shadow: 0 0 0 2px var(--gold) inset; }
.choice small { display: block; color: var(--muted); font-size: 12.5px; }
'''
open("app.css", "w").write(c)

w = open("sw.js").read()
assert "lls-v3.8-2026-12-14" in w
w = w.replace("lls-v3.8-2026-12-14", "lls-v4.0-2026-12-14")
w = w.replace('"sheet-layout.json", ', '"sheet-layout.json", "details-layout.json", "details-page-1.png", "details-page-2.png", "details-page-3.png", "details-page-4.png", "details-page-5.png", "details-page-6.png", "details-page-7.png", ')
open("sw.js", "w").write(w)
print("patched")
