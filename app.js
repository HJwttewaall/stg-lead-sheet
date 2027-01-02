/* STG Lead Sheet: Sue's Listing Lead Sheet on the iPad.
   Her pages exactly as designed (page 2 updated Dec 8, 2026). Apple Pencil writes anywhere; a finger tap on a
   box types or dictates, ticks a box, or opens a pick list. Several photos per room. Every property is kept
   (Forms). Works offline. Exports PDF. Engine shared with STG Field Notes. */
(() => {
  const APP_VERSION = "4.4 · Jan 2, 2027";
  const BUILD = "stg-forms-4.4-2027-01-02";          // same as VERSION in sw.js
  const APP_NAME = "STG Marketing Consultation";
  "use strict";

  const SHEET_W = 816, SHEET_H = 1056;
  const INK = "#14213D", PEN_W = 2.1, ERASE_R = 11, PHOTO_MAX_SIDE = 4096, PHOTO_MAX_PIXELS = 2.4e6, WIDE = 2.1;
  const FORMS = {
    sheet: { title: "Marketing Consultation", tag: "FIRST VISIT", layout: "sheet-layout.json", prefix: "" },
    details: { title: "Listing Details", tag: "LISTING SIGNED", layout: "details-layout.json", prefix: "details-" },
  };
  // Room picker. "to" = the matching Listing Details row, so notes + photos carry over.
  const ROOM_CHOICES = [
    ["Bedroom 5", null], ["Bathroom", null], ["Powder room", null], ["Den / office", null], ["Sunroom", null], ["Rec room", null],
    ["Mudroom", null], ["Garage", null], ["Front exterior", null], ["Deck / patio", null], ["Storage", null], ["Other", null],
  ];
  const WALK_ORDER = 0;           // no "Next room" suggestion: her main rooms are printed on the sheet
  const ROOM_ALIASES = { master: "master", "masterbedroom": "master", "primary": "master", "masterbath": "master-bath", "ensuite": "master-bath",
    "living": "living", "dining": "dining", "family": "family", "bed2": "bed-2", "bed3": "bed-3", "bed4": "bed-4", "bedroom2": "bed-2",
    "bedroom3": "bed-3", "bedroom4": "bed-4", "yard": "backyard", "backyard": "backyard", "laundryroom": "laundry", "breakfast": "breakfast-area",
    "primarybedroom": "master", "primaryensuite": "master-bath", "powderroom": "main-floor-powder", "powder": "main-floor-powder", "mainfloorpowder": "main-floor-powder" };
  const norm = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  function detailsRoomFor(name) {
    const n = norm(name); if (!n) return null;
    for (const [label, to] of ROOM_CHOICES) if (to && norm(label) === n) return to;
    return ROOM_ALIASES[n] || null;
  }

  const ICON_CAM = '<svg viewBox="0 0 24 24"><path d="M4 8h3l1.6-2.4h6.8L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.6"/></svg>';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

  /* ---------------- storage ---------------- */
  const DB = {
    db: null,
    async open() {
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
    get(k) { return this.tx("readonly", s => s.get(k)); },
    set(k, v) { return this.tx("readwrite", s => { s.put(v, k); }); },
    del(k) { return this.tx("readwrite", s => { s.delete(k); }); },
    keys() { return this.tx("readonly", s => s.getAllKeys()); },
    delMany(ks) { return this.tx("readwrite", s => { ks.forEach(k => s.delete(k)); }); },
  };

  let docs = [], docsLoaded = false;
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
      await DB.set(`d:${id}:text`, c.text); await DB.set(`d:${id}:who`, c.who); await DB.set(`d:${id}:asks`, c.asks); await DB.set(`d:${id}:ink`, c.strokes); if (c.layout.rooms) await DB.set(`d:${id}:rooms`, c.rooms);
      for (const [slot, list] of Object.entries(c.photos)) { await DB.set(`d:${id}:p:${slot}`, list); await DB.set(`d:${id}:pt:${slot}`, list.map(stampOf)); await DB.set(`d:${id}:pi:${slot}`, list.map(pidOf)); }
      await DB.set("docs", docs); unsaved = false; if (cur === c) setSaved("Saved"); return true;
    } catch (e) { saveFailed(e); return false; }
  }
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const layouts = {};
  async function getLayout(type) {
    if (!layouts[type]) {
      const L = await fetch(FORMS[type].layout).then(r => r.json());
      for (const x of [...(L.slots || []), ...(L.fields || [])]) if (!x.pageKey) x.pageKey = "f" + x.page;
      if (!L.pageList) L.pageList = Array.from({ length: L.pages }, (_, i) => ({ key: "f" + i, bg: `${FORMS[type].prefix}page-${i + 1}.png` }));
      layouts[type] = L;
    }
    return layouts[type];
  }
  // stored formats: ink was an array by page index, photos were single Blobs
  const inkToMap = v => Array.isArray(v) ? Object.fromEntries(v.map((s, i) => ["f" + i, Array.isArray(s) ? s : []])) : (v && typeof v === "object" ? v : {});
  const asList = v => v ? (Array.isArray(v) ? v.filter(Boolean) : [v]) : [];

  /* ---------------- rooms she adds: they follow "Additional" on page 5, then the notes & photos section ---------------- */
  // Everything after the printed rooms flows: added room rows first, then the Additional notes & photos section.
  // Rows that don't fit go onto "Rooms (continued)" pages; the section goes onto a blank page if it doesn't fit.
  function flow(L, rooms) {
    const R = L.rooms, F = R.flow;
    let key = F.startKey, y = F.startY, k = 0;
    const pos = [], pages = [];
    const newPage = kind => { k++; key = "r" + k; y = kind === "rooms" ? F.contTop : F.blankTop; pages.push({ key, bg: kind === "rooms" ? R.bg : R.blankBg }); };
    for (let n = 1; n <= rooms; n++) { if (y + R.h > F.limit) newPage("rooms"); pos[n] = { pageKey: key, y }; y += R.h; }
    const blocks = (R.blocks || []).map(b => { if (y + b.h > F.limit) newPage("blank"); const at = { id: b.id, pageKey: key, y }; y += b.h; return at; });
    return { pos, blocks, pages };
  }
  function roomGeom(L, n) {                 // n is 1-based
    const R = L.rooms, at0 = flow(L, Math.max(n, cur ? cur.rooms : n)).pos[n];
    const cx = R.x, cy = at0.y, at = r => ({ x: cx + r.x, y: cy + r.y, w: r.w, h: r.h });
    return { pageKey: at0.pageKey, card: { x: cx, y: cy, w: R.w, h: R.h }, name: at(R.name), notes: at(R.notes), photo: at(R.photo), size: R.size ? at(R.size) : null };
  }
  // the blocks after the rooms, placed: card + their fields and photo boxes on whichever page they landed
  function blocksGeom(L, rooms) {
    const x = L.rooms.x, at = flow(L, rooms).blocks;
    return (L.rooms.blocks || []).map((b, i) => {
      const { pageKey, y } = at[i], put = r => ({ ...r, pageKey, x: x + r.x, y: y + r.y });
      return { id: b.id, src: b.src, pageKey, card: { x, y, w: L.rooms.w, h: b.h }, fields: (b.fields || []).map(put), slots: (b.slots || []).map(put) };
    });
  }
  const roomName = n => (cur && cur.text[`room-${n}-name`]) || "";
  function roomFields(n) {
    const g = roomGeom(cur.layout, n), nm = roomName(n) || `Room ${n}`;
    return [
      { id: `room-${n}-name`, kind: "room", room: n, pageKey: g.pageKey, lines: 1, label: `Room ${n}`, ...g.name },
      { id: `room-${n}-notes`, kind: "text", room: n, pageKey: g.pageKey, lines: cur.layout.rooms.notesLines, label: `${nm}: details`, ...g.notes },
      ...(g.size ? [{ id: `room-${n}-size`, kind: "text", room: n, pageKey: g.pageKey, lines: 1, label: `${nm}: size`, ...g.size }] : []),
    ];
  }
  const roomSlot = n => { const g = roomGeom(cur.layout, n); return { id: `room-${n}`, room: n, pageKey: g.pageKey, label: roomName(n) || `Room ${n}`, ...g.photo }; };
  const range = n => Array.from({ length: n }, (_, i) => i + 1);
  const allFields = () => [...(cur.layout.fields || []), ...(cur.layout.rooms ? [...range(cur.rooms).flatMap(roomFields), ...blocksGeom(cur.layout, cur.rooms).flatMap(b => b.fields)] : [])];
  const allSlots = () => [...(cur.layout.slots || []), ...(cur.layout.rooms ? [...range(cur.rooms).map(roomSlot), ...blocksGeom(cur.layout, cur.rooms).flatMap(b => b.slots)] : [])];
  const fieldsOn = key => allFields().filter(f => f.pageKey === key);
  const slotsOn = key => allSlots().filter(s => s.pageKey === key);
  const slotById = id => allSlots().find(s => s.id === id);

  /* ---------------- the open form ---------------- */
  let cur = null, tool = "pen";

  function cantOpen(meta, e) {
    console.warn("load failed", e); showHome();
    const body = openModal("Couldn't open this form just now");
    body.innerHTML = `<p><b>${esc(meta.name || "Untitled")}</b> is still saved on this device. Nothing was changed.</p>`;
    const b = el("button", "big gold", "Try again"); b.onclick = () => { closeModal(); openDoc(meta); }; body.append(b);
  }
  async function openDoc(meta, behind) {
    let layout;
    try { layout = await getLayout(meta.type); } catch (e) { cantOpen(meta, e); return; }
    cur = { meta, layout, pages: [], strokes: {}, photos: {}, photoUrls: {}, text: {}, who: {}, asks: {}, rooms: 0, undo: [], drawing: null, lastPenUp: 0 };
    const id = meta.id;
    try {
      cur.strokes = inkToMap(await DB.get(`d:${id}:ink`));
      const tx = await DB.get(`d:${id}:text`); if (tx && typeof tx === "object") cur.text = tx;
      cur.who = (await DB.get(`d:${id}:who`)) || {}; cur.asks = (await DB.get(`d:${id}:asks`)) || {};
      if (stampInk(cur.strokes)) await DB.set(`d:${id}:ink`, cur.strokes);
      const keys = (await DB.keys()).filter(k => String(k).startsWith(`d:${id}:p:`));
      for (const k of keys) {
        const slot = String(k).slice(`d:${id}:p:`.length), list = asList(await DB.get(k)); if (!list.length) continue;
        cur.photos[slot] = list;
        const times = (await DB.get(`d:${id}:pt:${slot}`)) || []; list.forEach((b, i) => { if (times[i]) TAKEN.set(b, times[i]); });
        const pi = (await DB.get(`d:${id}:pi:${slot}`)) || []; list.forEach((b, i) => PID.set(b, pi[i] || { id: newId() }));
        if (pi.length !== list.length) await DB.set(`d:${id}:pi:${slot}`, list.map(pidOf));
      }
      if (layout.rooms) cur.rooms = Math.max(0, +(await DB.get(`d:${id}:rooms`)) || 0);
    } catch (e) { cur = null; cantOpen(meta, e); return; }
    if (layout.rooms) await migrateOldLeadPhotos();
    if (layout.layoutVersion && (meta.lv || 0) < layout.layoutVersion) {
      try { const lv = meta.lv || 0; if (lv < 4) moveInkToV4(); else if (lv < 5) moveInkV4toV5(); else if (lv < 6) moveBlocksV5toV6(); movePagesToV6(); await DB.set(`d:${id}:ink`, cur.strokes); } catch (e) { console.warn("ink move failed", e); }
      meta.lv = layout.layoutVersion; saveDocs();
    }
    unsaved = false;
    freshNames({ who: cur.who, asks: cur.asks, ink: cur.strokes, photos: { all: Object.values(cur.photos).flat().map(pidOf) } });
    buildPages();
    setTitle(); setSaved("");
    document.body.className = "editing";
    window.scrollTo({ top: 0 });
    try { localStorage.setItem("last-doc", meta.id); } catch (e) {}
    cur.start = snapshot(); paintExit();
    const spot = meta.spot;
    if (spot && spot.key && !behind) {
      setTimeout(() => {
        const p = pageByKey(spot.key); if (!p) return;
        const r = p.el.getBoundingClientRect();
        window.scrollTo({ top: Math.max(0, window.scrollY + r.top + r.height * (spot.frac || 0) - barH() - 8) });
        toast(`Picked up where you left off${spot.n > 1 ? ` on page ${spot.n}` : ""}. Everything is saved.`);
      }, 120);
    }
  }
  // where she is: the page under the top bar, and how far down it
  const barH = () => { const b = $("#bar"); return b ? b.getBoundingClientRect().height : 64; };
  function spotNow() {
    if (!cur) return null;
    const y = barH() + 10;
    for (let i = 0; i < cur.pages.length; i++) {
      const r = cur.pages[i].el.getBoundingClientRect();
      if (r.bottom > y) return { key: cur.pages[i].key, n: i + 1, frac: Math.max(0, Math.min(1, (y - r.top) / r.height)) };
    }
    return null;
  }
  let spotTimer = null;
  function rememberSpot(now) {
    clearTimeout(spotTimer);
    const go = () => { const s = spotNow(); if (s && cur) { cur.meta.spot = s; saveDocs(); } };
    if (now) go(); else spotTimer = setTimeout(go, 500);
  }

  // Version 3.6 moved Systems & Updates after the rooms, Services & Warranties up to page 2, Inclusions to the
  // top of page 3, and added Main floor powder on page 5. Writing made before then moves with its boxes.
  function moveInkToV4() {
    const n = cur.rooms, M = cur.layout.moves;
    const old = (() => {                                     // where things were in 3.5
      let key = "f4", y = 759, k = 0; const pos = [];
      const np = kind => { k++; key = "r" + k; y = kind === "rooms" ? 80 : 33; };
      for (let i = 1; i <= n; i++) { if (y + 97 > 1000) np("rooms"); pos[i] = { key, y }; y += 97; }
      if (y + 237 > 1000) np("blank");
      return { pos, notes: { key, y } };
    })();
    const nf = flow(cur.layout, n), sys = nf.blocks.find(b => b.id === "systems"), notes = nf.blocks.find(b => b.id === "notes");
    const out = {}, put = (key, st, dy) => (out[key] = out[key] || []).push(dy ? { ...st, pts: st.pts.map(([x, y, p]) => [x, y + dy, p]) } : st);
    for (const [key, list] of Object.entries(cur.strokes)) for (const st of list) {
      if (!st.pts || !st.pts.length) continue;
      const cy = strokeCentre(st)[1];
      if (key === "f1" && cy >= 600) put(sys.pageKey, st, sys.y + M.p2ToSystems);
      else if (key === "f2" && cy < 270) put(sys.pageKey, st, sys.y + M.p3ToSystems);
      else if (key === "f2" && cy < 557) put("f1", st, M.servicesDy);
      else if (key === "f2") put("f2", st, M.inclusionsDy);
      else if (key === "f4" && cy >= M.p5ShiftFrom && cy < 759) put("f4", st, M.p5ShiftDy);
      else {
        let i = 1; for (; i <= n; i++) { const o = old.pos[i]; if (key === o.key && cy >= o.y && cy < o.y + 97) { const g = nf.pos[i]; put(g.pageKey, st, g.y - o.y); break; } }
        if (i > n) { if (key === old.notes.key && cy >= old.notes.y && cy < old.notes.y + 237) put(notes.pageKey, st, notes.y - old.notes.y); else put(key, st, 0); }
      }
    }
    cur.strokes = out;
  }
  // 3.7 moved the deficiency box out of Systems & Updates into its own section before Additional notes.
  function moveInkV4toV5() {
    const L = cur.layout, n = cur.rooms, M = L.moves5;
    const oldAt = (() => {                                   // where the blocks were in 3.6 (systems 728 tall, then notes)
      let key = L.rooms.flow.startKey, y = L.rooms.flow.startY, k = 0;
      const np = kind => { k++; key = "r" + k; y = kind === "rooms" ? L.rooms.flow.contTop : L.rooms.flow.blankTop; };
      for (let i = 1; i <= n; i++) { if (y + L.rooms.h > L.rooms.flow.limit) np("rooms"); y += L.rooms.h; }
      return M.oldBlocks.map(h => { if (y + h > L.rooms.flow.limit) np("blank"); const at = { key, y, h }; y += h; return at; });
    })();
    const nb = flow(L, n).blocks, by = id => nb.find(b => b.id === id);
    const [oSys, oNotes] = oldAt, out = {};
    const put = (key, st, dy) => (out[key] = out[key] || []).push(dy ? { ...st, pts: st.pts.map(([x, y, p]) => [x, y + dy, p]) } : st);
    for (const [key, list] of Object.entries(cur.strokes)) for (const st of list) {
      if (!st.pts || !st.pts.length) continue;
      const cy = strokeCentre(st)[1];
      if (key === oSys.key && cy >= oSys.y && cy < oSys.y + oSys.h) {
        const rel = cy - oSys.y;
        if (rel >= M.sysCut) put(by("deficiencies").pageKey, st, by("deficiencies").y + M.defDyRel - oSys.y);
        else put(by("systems").pageKey, st, by("systems").y - oSys.y);
      } else if (key === oNotes.key && cy >= oNotes.y && cy < oNotes.y + oNotes.h) put(by("notes").pageKey, st, by("notes").y - oNotes.y);
      else put(key, st, 0);
    }
    cur.strokes = out;
  }
  // 3.8 added Services & Warranties and Inclusions & Exclusions after Systems & Updates: the sections after them move down.
  function moveBlocksV5toV6() {
    const L = cur.layout, n = cur.rooms, M = L.moves6, F = L.rooms.flow;
    let key = F.startKey, y = F.startY, k = 0;
    const np = kind => { k++; key = "r" + k; y = kind === "rooms" ? F.contTop : F.blankTop; };
    for (let i = 1; i <= n; i++) { if (y + L.rooms.h > F.limit) np("rooms"); y += L.rooms.h; }
    const old = M.oldBlocks.map((h, i) => { if (y + h > F.limit) np("blank"); const at = { id: M.oldIds[i], key, y, h }; y += h; return at; });
    const nb = flow(L, n).blocks, ids = L.rooms.blocks.map(b => b.id), out = {};
    const put = (key, st, dy) => (out[key] = out[key] || []).push(dy ? { ...st, pts: st.pts.map(([x, y, p]) => [x, y + dy, p]) } : st);
    for (const [key, list] of Object.entries(cur.strokes)) for (const st of list) {
      if (!st.pts || !st.pts.length) continue;
      const cy = strokeCentre(st)[1], o = old.find(b => b.key === key && cy >= b.y && cy < b.y + b.h);
      if (o) { const b = nb[ids.indexOf(o.id)]; put(b.pageKey, st, b.y - o.y); } else put(key, st, 0);
    }
    cur.strokes = out;
  }
  // Writing in the two sections that left pages 2 and 3 goes with them.
  function movePagesToV6() {
    const L = cur.layout, M = L.moves6, nb = flow(L, cur.rooms).blocks, ids = L.rooms.blocks.map(b => b.id), out = {};
    const to = [[M.servicesFrom, nb[ids.indexOf("services")]], [M.inclusionsFrom, nb[ids.indexOf("inclusions")]]];
    const put = (key, st, dy) => (out[key] = out[key] || []).push(dy ? { ...st, pts: st.pts.map(([x, y, p]) => [x, y + dy, p]) } : st);
    for (const [key, list] of Object.entries(cur.strokes)) for (const st of list) {
      if (!st.pts || !st.pts.length) continue;
      const cy = strokeCentre(st)[1], m = to.find(([f]) => f.key === key && cy >= f.y0 && cy < f.y1);
      if (m) put(m[1].pageKey, st, m[1].y + m[0].dy); else put(key, st, 0);
    }
    cur.strokes = out;
  }
  // Earlier Listing Leads had 6 numbered photo boxes; turn each into a room card.
  async function migrateOldLeadPhotos() {
    const old = Object.keys(cur.photos).filter(k => /^photo-\d+$/.test(k)).sort((a, b) => a.slice(6) - b.slice(6));
    if (!old.length) return;
    let n = cur.rooms === 1 && !cur.photos["room-1"] && !roomName(1) ? 0 : cur.rooms;
    for (const k of old) {
      n++; cur.photos[`room-${n}`] = cur.photos[k]; delete cur.photos[k];
      const cap = cur.text[`${k}-caption`]; if (cap) { cur.text[`room-${n}-name`] = cap; delete cur.text[`${k}-caption`]; }
      await DB.set(`d:${cur.meta.id}:p:room-${n}`, cur.photos[`room-${n}`]); await DB.del(`d:${cur.meta.id}:p:${k}`);
    }
    cur.rooms = Math.max(1, n);
    await DB.set(`d:${cur.meta.id}:rooms`, cur.rooms); await DB.set(`d:${cur.meta.id}:text`, cur.text);
  }

  function buildPages() {
    const doc = $("#doc");
    cur.pages.forEach(p => ro.unobserve(p.el));
    Object.values(cur.photoUrls).flat().forEach(u => URL.revokeObjectURL(u)); cur.photoUrls = {};
    doc.innerHTML = ""; cur.pages = [];
    const L = cur.layout;
    for (const entry of L.pageList) {
      if (entry.dynamic === "rooms") flow(L, cur.rooms).pages.forEach(pg => makePage(pg.key, pg.bg, "flow"));
      else makePage(entry.key, entry.bg, "fixed");
    }
    if (L.rooms) {
      const card = (src, g, cls) => {
        const p = pageByKey(g.pageKey); if (!p) return null;
        const im = el("img", "roomcard " + (cls || "")); im.src = src; im.alt = ""; im.draggable = false;
        Object.assign(im.style, { left: pct(g.card.x, SHEET_W), top: pct(g.card.y, SHEET_H), width: pct(g.card.w, SHEET_W), height: pct(g.card.h, SHEET_H) });
        p.el.insertBefore(im, p.tcanvas); return p;
      };
      range(cur.rooms).forEach(n => {
        const g = roomGeom(L, n), p = card(roomCardSrc(n), g); if (!p) return;
        const bar = el("button", "roombar"); bar.setAttribute("aria-label", `Name room ${n}`);
        const barH = L.rooms.name.y * 2 + L.rooms.name.h;
        Object.assign(bar.style, { left: pct(g.card.x, SHEET_W), top: pct(g.card.y, SHEET_H), width: pct(L.rooms.nameBarW || g.card.w, SHEET_W), height: pct(barH, SHEET_H) });
        bar.onclick = () => openRoomPicker(n); p.el.append(bar);
      });
      blocksGeom(L, cur.rooms).forEach(b => card(b.src, b));
      // "Add a room" sits right after the last room (or after page 5)
      const last = pageByKey(cur.rooms ? roomGeom(L, cur.rooms).pageKey : L.rooms.flow.startKey);
      const add = el("button", "addroom", "<b>＋</b> Add a room <small>(goes after the last room, before the notes)</small>");
      add.onclick = addRoom; last.el.after(add);
    }
    for (const s of allSlots()) {
      const p = cur.pages.find(q => q.key === s.pageKey); if (!p) continue;
      const b = el("button", "slot"); b.dataset.id = s.id;
      Object.assign(b.style, { left: pct(s.x, SHEET_W), top: pct(s.y, SHEET_H), width: pct(s.w, SHEET_W), height: pct(s.h, SHEET_H) });
      b.addEventListener("click", () => openPhotoMenu(s.id));
      p.el.append(b); renderSlot(s.id);
    }
    cur.pages.forEach(p => { ro.observe(p.el); sizeCanvas(p, true); });
    paintTop();
  }
  // alternate beige / white like her printed rows (which colour comes first depends on the last printed row)
  const roomCardSrc = n => ((n % 2 === 1) === (cur.layout.rooms.firstCard !== "white") ? cur.layout.rooms.card : cur.layout.rooms.cardAlt);
  function makePage(key, bgSrc, kind) {
    const pe = el("section", "page"); pe.dataset.key = key;
    const bg = el("img", "bg"); bg.src = bgSrc; bg.alt = ""; bg.draggable = false;
    const tcanvas = el("canvas", "txt"), canvas = el("canvas", "ink");
    pe.append(bg, tcanvas, canvas); $("#doc").append(pe);
    const p = { key, kind, el: pe, bg, canvas, ctx: canvas.getContext("2d"), tcanvas, tctx: tcanvas.getContext("2d") };
    if (!cur.strokes[key]) cur.strokes[key] = [];
    cur.pages.push(p); bindInk(p);
    return p;
  }
  const pageByKey = key => cur.pages.find(p => p.key === key);

  async function leaveDoc() {
    if (!cur) return;
    await flushInk();
    cur.pages.forEach(p => ro.unobserve(p.el));
    Object.values(cur.photoUrls).flat().forEach(u => URL.revokeObjectURL(u));
    cur = null; $("#doc").innerHTML = "";
  }
  async function switchTo(meta) { await leaveDoc(); await openDoc(meta); try { localStorage.setItem("last-doc", meta.id); } catch (e) {} }

  const brandHtml = t => esc(t).replace(/^STG/, "<b>STG</b>");
  function setTitle() {            // the top bar names the form she is in; the property shows in the list
    const b = $("#brand"); if (b) b.innerHTML = cur ? `<b>STG</b> ${esc(FORMS[cur.meta.type].title)}` : brandHtml(APP_NAME);
  }
  function touch() { if (!cur) return; cur.meta.updated = Math.max(Date.now(), (cur.meta.updated || 0) + 1); saveDocs(); paintExit(); }

  const pct = (v, t) => (v / t * 100) + "%";
  const ro = new ResizeObserver(() => cur && cur.pages.forEach(p => sizeCanvas(p)));
  function sizeCanvas(p, force) {
    const r = p.el.getBoundingClientRect(); const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (w && (force || p.canvas.width !== w || p.canvas.height !== h)) {
      p.canvas.width = p.tcanvas.width = w; p.canvas.height = p.tcanvas.height = h; redraw(p.key); redrawText(p.key);
    }
  }

  /* ---------------- saving ---------------- */
  let saveTimer = null;
  function scheduleSave() { setSaved("…"); paintExit(true); clearTimeout(saveTimer); saveTimer = setTimeout(flushInk, 700); }
  async function flushInk() {
    if (!saveTimer || !cur) return;
    clearTimeout(saveTimer); saveTimer = null;
    try { await DB.set(`d:${cur.meta.id}:ink`, cur.strokes); touch(); setSaved("Saved"); }
    catch (e) { console.warn("save failed", e); saveFailed(e); }
  }
  // when each photo was taken, kept beside the photos and matched to the photo itself (so reorder/undo keep it)
  const TAKEN = new WeakMap();
  // a number = when it was taken; { added } = we only know when it was put in the form
  const stampOf = b => (TAKEN.has(b) ? TAKEN.get(b) : null);
  const stampText = b => { const t = stampOf(b); return !t ? "" : typeof t === "number" ? `Taken ${fmtTaken(t)}` : `Added ${fmtTaken(t.added)}`; };
  const fmtTaken = t => t ? new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";
  async function savePhotos(id) {
    const k = `d:${cur.meta.id}:p:${id}`, list = cur.photos[id] || [];
    try {
      if (list.length) { await DB.set(k, list); await DB.set(`d:${cur.meta.id}:pt:${id}`, list.map(stampOf)); await DB.set(`d:${cur.meta.id}:pi:${id}`, list.map(pidOf)); }
      else { await DB.del(k); await DB.del(`d:${cur.meta.id}:pt:${id}`); await DB.del(`d:${cur.meta.id}:pi:${id}`); }
      touch(); setSaved("Saved");
    } catch (e) { console.warn("photo save failed", e); saveFailed(e); }
  }
  // the camera's own date/time (EXIF DateTimeOriginal) from a JPEG, if it has one
  async function exifTaken(file) {
    try {
      const v = new DataView(await file.slice(0, 256 * 1024).arrayBuffer());
      if (v.getUint16(0) !== 0xFFD8) return null;
      let o = 2;
      while (o + 4 < v.byteLength) {
        const m = v.getUint16(o), len = v.getUint16(o + 2);
        if (m === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) {
          const t = o + 10, le = v.getUint16(t) === 0x4949, u16 = p => v.getUint16(p, le), u32 = p => v.getUint32(p, le);
          const tag = (ifd, want) => { const n = u16(ifd); for (let i = 0; i < n; i++) { const e = ifd + 2 + i * 12; if (u16(e) === want) return e; } return 0; };
          const ifd0 = t + u32(t + 4), ex = tag(ifd0, 0x8769); if (!ex) return null;
          const exif = t + u32(ex + 8), dt = tag(exif, 0x9003) || tag(exif, 0x9004); if (!dt) return null;
          const at = t + u32(dt + 8); let str = ""; for (let i = 0; i < 19; i++) str += String.fromCharCode(v.getUint8(at + i));
          const m2 = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(str);
          return m2 ? new Date(+m2[1], +m2[2] - 1, +m2[3], +m2[4], +m2[5], +m2[6]).getTime() : null;
        }
        if ((m & 0xFF00) !== 0xFF00) break;
        o += 2 + len;
      }
    } catch (e) {}
    return null;
  }
  async function saveText() {
    try { await DB.set(`d:${cur.meta.id}:text`, cur.text); await DB.set(`d:${cur.meta.id}:who`, cur.who); await DB.set(`d:${cur.meta.id}:asks`, cur.asks); cur.meta.asks = Object.keys(cur.asks).length; touch(); setSaved("Saved"); } catch (e) { console.warn("text save failed", e); saveFailed(e); }
  }
  function setSaved(t) {
    if (unsaved) return;                          // stays on NOT SAVED until everything is in
    $("#saved").classList.remove("bad");
    $("#saved").textContent = t === "Saved" ? `✓ Saved ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : t;
  }

  /* ---------------- ink ---------------- */
  const widthFor = pr => PEN_W * (0.45 + 0.9 * (pr || 0.5));
  function drawStroke(ctx, stroke, k, fromIdx = 1, plain) {
    const pts = stroke.pts;
    ctx.strokeStyle = ctx.fillStyle = inkOf(stroke.by, plain, INK); ctx.lineCap = "round"; ctx.lineJoin = "round";
    if (pts.length === 1) { ctx.beginPath(); ctx.arc(pts[0][0] * k, pts[0][1] * k, widthFor(pts[0][2]) * k / 2, 0, Math.PI * 2); ctx.fill(); return; }
    for (let i = Math.max(1, fromIdx); i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], prev = pts[i - 2] || a;
      const m1 = [(prev[0] + a[0]) / 2, (prev[1] + a[1]) / 2], m2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      ctx.lineWidth = widthFor((a[2] + b[2]) / 2) * k;
      ctx.beginPath(); ctx.moveTo(m1[0] * k, m1[1] * k); ctx.quadraticCurveTo(a[0] * k, a[1] * k, m2[0] * k, m2[1] * k); ctx.stroke();
      if (i === pts.length - 1) { ctx.beginPath(); ctx.moveTo(m2[0] * k, m2[1] * k); ctx.lineTo(b[0] * k, b[1] * k); ctx.stroke(); }
    }
  }
  function redraw(key) {
    const p = pageByKey(key); if (!p) return; const k = p.canvas.width / SHEET_W;
    p.ctx.clearRect(0, 0, p.canvas.width, p.canvas.height);
    for (const s of cur.strokes[key] || []) drawStroke(p.ctx, s, k);
  }

  /* ---------------- typed / dictated text, ticks, page numbers ---------------- */
  const TEXT_INK = "#163172", FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
  function wrap(ctx, text, maxW) {
    const out = [];
    for (const para of String(text).split(/\n/)) {
      let line = "";
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const t = line ? line + " " + word : word;
        if (ctx.measureText(t).width <= maxW || !line) line = t; else { out.push(line); line = word; }
      }
      out.push(line);
    }
    return out.filter((l, i, a) => l || a.length === 1);
  }
  function drawFieldText(ctx, f, value, k, bold, colour) {
    const padX = 6, padY = 3, x = f.x * k, w = (f.w - 2 * padX) * k;
    const single = f.lines <= 1;
    const text = single ? String(value).replace(/\s*\n\s*/g, " ") : String(value);
    const slotH = single ? f.h : f.h / f.lines;
    let size = Math.min(single ? 17 : 15.5, slotH * (single ? 0.55 : 0.48)), lines, lineH, cut = false;
    for (;;) {
      ctx.font = `${bold ? "bold " : ""}${size * k}px ${FONT}`;
      lines = wrap(ctx, text, w); lineH = size * 1.25;
      const cap = single ? Math.max(1, Math.floor((f.h - 2 * padY) / lineH)) : Math.max(f.lines, Math.floor((f.h - 2 * padY) / lineH));
      if (lines.length <= cap || size <= 8) { if (lines.length > cap) { cut = true; lines = lines.slice(0, cap); lines[cap - 1] = lines[cap - 1].replace(/.{0,2}$/, "…"); } break; }
      size -= 0.5;
    }
    ctx.fillStyle = colour || TEXT_INK; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
    if (!single && lines.length <= f.lines) lines.forEach((l, i) => ctx.fillText(l, x + padX * k, (f.y + (i + 1) * slotH - slotH * 0.3) * k));
    else { const top = f.y + (f.h - lines.length * lineH) / 2; lines.forEach((l, i) => ctx.fillText(l, x + padX * k, (top + (i + 0.8) * lineH) * k)); }
    return cut;
  }
  function drawTick(ctx, f, k, colour) {
    ctx.strokeStyle = colour || TEXT_INK; ctx.lineWidth = 2.6 * k; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath(); ctx.moveTo((f.x + f.w * 0.18) * k, (f.y + f.h * 0.55) * k);
    ctx.lineTo((f.x + f.w * 0.42) * k, (f.y + f.h * 0.8) * k); ctx.lineTo((f.x + f.w * 0.88) * k, (f.y + f.h * 0.18) * k); ctx.stroke();
  }
  let cutAnswers = [];
  function drawTexts(ctx, key, k, forPdf) {
    for (const f of fieldsOn(key)) {
      const ask = cur.asks[f.id], v = ask && !ask.pair ? ask.map(a => sayAnswer(f, a)).join("  /  ") : cur.text[f.id], colour = inkOf((cur.who[f.id] || [])[0], forPdf, TEXT_INK);
      if (ask && !forPdf) {
        const q = ask.pair && allFields().find(x => x.id === ask.pair), x1 = q ? Math.max(f.x + f.w, q.x + q.w) + 24 : f.x + f.w, pad = q ? 5 : 0;
        ctx.fillStyle = "rgba(240,180,41,.24)"; ctx.fillRect((f.x - pad) * k, (f.y - pad) * k, (x1 - f.x + 2 * pad) * k, (f.h + 2 * pad) * k); ctx.strokeStyle = "#C98A00"; ctx.lineWidth = 2 * k; ctx.strokeRect((f.x - pad) * k, (f.y - pad) * k, (x1 - f.x + 2 * pad) * k, (f.h + 2 * pad) * k);
      }
      if (!v && f.kind === "room" && !forPdf) {
        ctx.font = `italic ${12 * k}px ${FONT}`; ctx.fillStyle = "#8A6A22"; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
        ctx.fillText("Tap to name this room", (f.x + 2) * k, (f.y + f.h * 0.75) * k); continue;
      }
      if (!v) continue;
      if (f.kind === "check") drawTick(ctx, f, k, colour); else if (drawFieldText(ctx, f, f.kind === "date" && !ask ? fmtDay(v) : v, k, f.kind === "room", ask ? TEXT_INK : colour) && forPdf) cutAnswers.push(f);
    }
    const bn = cur.layout.banner, addr = cur.meta.name && cur.meta.name !== "Untitled" ? cur.meta.name : "";
    if (bn && addr && key === "f0") {
      let size = bn.size; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
      const room = bn.maxX - bn.x - 14;
      for (;;) { ctx.font = `bold ${size * k}px ${FONT}`; if (ctx.measureText(addr).width <= room * k || size <= 11) break; size -= 0.5; }
      let t = addr; while (ctx.measureText(t).width > room * k && t.length > 4) t = t.slice(0, -2);
      if (t !== addr) t = t.replace(/.$/, "…");
      ctx.fillStyle = "#B8903A"; ctx.fillRect(bn.x * k, (bn.y - size * 0.82) * k, 3 * k, size * 0.95 * k);
      ctx.fillStyle = "#FFFFFF"; ctx.fillText(t, (bn.x + 12) * k, bn.y * k);
    }
    const pn = cur.layout.pageNumber, idx = cur.pages.findIndex(p => p.key === key);
    if (pn && idx >= 0) {
      ctx.font = `${9.5 * k}px ${FONT}`; ctx.fillStyle = "#8C96A8"; ctx.textAlign = "right"; ctx.textBaseline = "alphabetic";
      ctx.fillText(`Page ${idx + 1} of ${cur.pages.length}`, pn.x * k, pn.y * k); ctx.textAlign = "left";
    }
  }
  function redrawText(key) {
    const p = pageByKey(key); if (!p) return; const k = p.tcanvas.width / SHEET_W;
    p.tctx.clearRect(0, 0, p.tcanvas.width, p.tcanvas.height); drawTexts(p.tctx, key, k);
  }
  function fieldAt(key, [x, y]) {
    let best = null;
    for (const f of fieldsOn(key)) {
      const pad = f.kind === "check" ? 9 : 5, extraR = f.kind === "check" ? 46 : 0;
      if (x >= f.x - pad && x <= f.x + f.w + pad + extraR && y >= f.y - pad && y <= f.y + f.h + pad) {
        // a direct hit on the box beats a hit on a neighbour's label area; then the smaller target wins
        const direct = x <= f.x + f.w + pad ? 0 : 1, a = f.w * f.h;
        if (!best || direct < best.direct || (direct === best.direct && a < best.a)) best = { f, a, direct };
      }
    }
    return best && best.f;
  }
  function syncMeta(id) {
    if (id === "property-address" && cur.text[id]) { noteAddress(cur.text[id]); touch(); }
    if (id === "date" || id === "appointment-time-place") { cur.meta.appt = { date: cur.text.date || "", where: cur.text["appointment-time-place"] || "" }; touch(); }
  }
  const signText = id => { if (me()) cur.who[id] = [me(), Date.now()]; };
  function setText(f, value, undoable = true) {
    if (undoable) pushUndo({ type: "text", id: f.id, pageKey: f.pageKey, prev: cur.text[f.id], who: cur.who[f.id], ask: cur.asks[f.id] });
    delete cur.asks[f.id];
    if (value) cur.text[f.id] = value; else delete cur.text[f.id];
    signText(f.id); syncMeta(f.id);
    redrawText(f.pageKey); saveText();
  }
  function openTextEditor(f) {
    const body = openModal(f.label);
    const ta = el("textarea", "dictate"); ta.rows = f.lines > 1 ? Math.min(8, f.lines * 2) : 2; ta.value = cur.text[f.id] || "";
    ta.addEventListener("blur", () => { try { window.getSelection().removeAllRanges(); } catch (e) {} });
    ta.setAttribute("autocapitalize", "sentences"); ta.setAttribute("enterkeyhint", "done"); body.append(ta);
    body.append(el("p", "tip", "Type, or tap the 🎤 on the keyboard and talk. You can also write here with the Pencil."));
    const done = el("button", "big gold", "Done"); body.append(done);
    done.onclick = () => { closeModal(); setText(f, ta.value.trim()); if (f.id === "property-address") checkAddress(); };
    if (ta.value) { const clr = el("button", "big light", "Clear this box"); body.append(clr); clr.onclick = () => { closeModal(); setText(f, ""); }; }
    if (f.lines <= 1) ta.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); done.click(); } });
    ta.focus();
    try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) {}
  }

  function openChoicePicker(f) {
    const body = openModal(f.label), curV = cur.text[f.id] || "";
    const grid = el("div", "roomgrid"); body.append(grid);
    for (const o of (f.options || []).filter(o => o !== "Other")) {
      const b = el("button", "rchoice" + (curV === o ? " sel" : ""), esc(o));
      b.onclick = () => { closeModal(); setText(f, o); }; grid.append(b);
    }
    if ((f.options || []).includes("Other")) {
      body.append(el("div", "lbl2", "Other: type or dictate"));
      const ta = el("textarea", "dictate"); ta.rows = 1; ta.value = f.options.includes(curV) ? "" : curV;
      ta.setAttribute("enterkeyhint", "done"); body.append(ta);
      const use = el("button", "big gold", "Use this"); body.append(use);
      use.onclick = () => { closeModal(); setText(f, ta.value.trim() || "Other"); };
      ta.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); use.click(); } });
    }
    if (curV) { const clr = el("button", "big light", "Clear"); body.append(clr); clr.onclick = () => { closeModal(); setText(f, ""); }; }
  }

  /* ---------------- dates: pick month and day, year filled in ---------------- */
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const isoDay = v => /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || ""));
  function fmtDay(v) { const m = isoDay(v); return m ? `${MONTHS[+m[2] - 1]} ${+m[3]}, ${m[1]}` : v; }
  const daysIn = (y, m) => new Date(y, m, 0).getDate();          // m is 1-12
  const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  // A real calendar: Sun - Sat, days under the right weekday, arrows to change month (the year follows).
  function openDatePicker(f) {
    const now = new Date(), m0 = isoDay(cur.text[f.id]);
    let y = m0 ? +m0[1] : now.getFullYear(), mo = m0 ? +m0[2] : now.getMonth() + 1, dd = m0 ? +m0[3] : now.getDate();
    let vy = y, vm = mo;                                       // the month on screen
    const body = openModal(f.label.replace(/\s*\(.*\)$/, ""));
    if (cur.text[f.id] && !m0) body.append(el("p", "tip", `Written before: ${esc(cur.text[f.id])}`));
    const head = el("div", "calhead"); body.append(head);
    const grid = el("div", "calgrid"); body.append(grid);
    const out = el("p", "datepreview"); body.append(out);
    const save = el("button", "big gold", "Save date"); body.append(save);
    const row = el("div", "daterow"); body.append(row);
    const today = el("button", "big light", "Today"); row.append(today);
    if (cur.text[f.id]) { const clr = el("button", "big light", "Clear"); row.append(clr); clr.onclick = () => { closeModal(); setText(f, ""); }; }
    const iso = (Y, M, D) => `${Y}-${String(M).padStart(2, "0")}-${String(D).padStart(2, "0")}`;
    const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const paint = () => {
      head.innerHTML = "";
      const prev = el("button", "calnav", "‹"), next = el("button", "calnav", "›"), t = el("b", "", `${FULL[vm - 1]} ${vy}`);
      prev.setAttribute("aria-label", "Previous month"); next.setAttribute("aria-label", "Next month");
      prev.onclick = () => { vm--; if (vm < 1) { vm = 12; vy--; } paint(); };
      next.onclick = () => { vm++; if (vm > 12) { vm = 1; vy++; } paint(); };
      head.append(prev, t, next);
      grid.innerHTML = "";
      ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].forEach(w => grid.append(el("span", "calwd", w)));
      const first = new Date(vy, vm - 1, 1).getDay(), n = daysIn(vy, vm), tIso = todayIso();
      for (let i = 0; i < first; i++) grid.append(el("span", "calblank", ""));
      for (let d = 1; d <= n; d++) {
        const k = iso(vy, vm, d), b = el("button", "calday" + (k === iso(y, mo, dd) ? " sel" : "") + (k === tIso ? " today" : ""), String(d));
        b.onclick = () => { y = vy; mo = vm; dd = d; paint(); }; grid.append(b);
      }
      out.textContent = fmtLongDay(iso(y, mo, dd));
    };
    save.onclick = () => { closeModal(); setText(f, iso(y, mo, dd)); };
    today.onclick = () => { closeModal(); setText(f, todayIso()); };
    paint();
  }

  /* ---------------- rooms ---------------- */
  // When rooms are added or removed the notes & photos section moves; Pencil writing inside it moves too.
  function moveNotesInk(from, to) {                // every block after the rooms moves; writing in it moves too
    const A = blocksGeom(cur.layout, from), B = blocksGeom(cur.layout, to), moved = {};
    A.forEach((a, i) => {
      const b = B[i]; if (a.pageKey === b.pageKey && a.card.y === b.card.y) return;
      const src = cur.strokes[a.pageKey] || [], keep = [];
      src.forEach(st => { if (st.pts && st.pts.length && !moved[st.__m] && inRect(strokeCentre(st), a.card, 2)) {
        const dy = b.card.y - a.card.y; (moved[b.pageKey] = moved[b.pageKey] || []).push({ ...st, pts: st.pts.map(([x, y, pr]) => [x, y + dy, pr]) });
      } else keep.push(st); });
      cur.strokes[a.pageKey] = keep;
    });
    for (const [k, list] of Object.entries(moved)) (cur.strokes[k] = cur.strokes[k] || []).push(...list);
    cur.undo = cur.undo.filter(u => u.type !== "ink" && u.type !== "erase");
  }
  async function addRoom() {
    moveNotesInk(cur.rooms, cur.rooms + 1);
    cur.rooms++; await DB.set(`d:${cur.meta.id}:rooms`, cur.rooms); await DB.set(`d:${cur.meta.id}:ink`, cur.strokes); touch();
    const n = cur.rooms; buildPages();
    const g = roomGeom(cur.layout, n), p = pageByKey(g.pageKey);
    if (p) { const r = p.el.getBoundingClientRect(); window.scrollBy({ top: r.top + r.height * (g.card.y / SHEET_H) - 90, behavior: "smooth" }); }
    openRoomPicker(n);
  }
  function openRoomPicker(n) {
    const f = roomFields(n)[0];
    const body = openModal(`Added room ${n}: what room is this?`);
    if (!roomName(n)) {
      const used = new Set(range(cur.rooms).map(m => roomName(m)));
      const last = range(n - 1).reverse().map(m => ROOM_CHOICES.findIndex(c => c[0] === roomName(m))).find(i => i >= 0 && i < WALK_ORDER);
      const next = ROOM_CHOICES.slice(0, WALK_ORDER).find((c, i) => !used.has(c[0]) && (last == null || i > last))
                || ROOM_CHOICES.slice(0, WALK_ORDER).find(c => !used.has(c[0]));
      if (next) { const nb = el("button", "big gold", `Next: ${esc(next[0])}`); nb.onclick = () => { closeModal(); setRoomName(n, next[0]); }; body.append(nb); }
    }
    const grid = el("div", "roomgrid"); body.append(grid);
    for (const [label] of ROOM_CHOICES) {
      const b = el("button", "rchoice" + (roomName(n) === label ? " sel" : ""), esc(label));
      b.onclick = () => { closeModal(); setRoomName(n, label); };
      grid.append(b);
    }
    body.append(el("div", "lbl2", "Or type / dictate a name"));
    const ta = el("textarea", "dictate"); ta.rows = 1; ta.value = ROOM_CHOICES.some(c => c[0] === roomName(n)) ? "" : roomName(n);
    ta.setAttribute("autocapitalize", "words"); ta.setAttribute("enterkeyhint", "done"); body.append(ta);
    const done = el("button", "big gold", "Use this name"); body.append(done);
    done.onclick = () => { closeModal(); setRoomName(n, ta.value.trim()); };
    ta.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); done.click(); } });
    if (n === cur.rooms) {
      const rm = el("button", "big danger", "Remove this room"); body.append(rm);
      rm.onclick = () => {
        if (!rm.dataset.armed) { rm.dataset.armed = "1"; rm.textContent = "Tap again to remove room, notes and photos"; return; }
        closeModal(); removeLastRoom();
      };
    }
    void f;
  }
  function setRoomName(n, name) {
    const f = roomFields(n)[0];
    setText(f, name);
    renderSlot(`room-${n}`);
  }
  async function removeLastRoom() {
    const n = cur.rooms, g = roomGeom(cur.layout, n);
    delete cur.text[`room-${n}-name`]; delete cur.text[`room-${n}-notes`]; delete cur.text[`room-${n}-size`];
    delete cur.photos[`room-${n}`]; await DB.del(`d:${cur.meta.id}:p:room-${n}`); await DB.del(`d:${cur.meta.id}:pt:room-${n}`); await DB.del(`d:${cur.meta.id}:pi:room-${n}`);
    cur.strokes[g.pageKey] = (cur.strokes[g.pageKey] || []).filter(st => !inRect(strokeCentre(st), g.card, 2));
    cur.undo = cur.undo.filter(a => (a.pageKey || a.page) !== g.pageKey && a.id !== `room-${n}`);
    moveNotesInk(cur.rooms, cur.rooms - 1); cur.rooms--;
    await DB.set(`d:${cur.meta.id}:rooms`, cur.rooms); await saveText(); await DB.set(`d:${cur.meta.id}:ink`, cur.strokes);
    buildPages(); toast("Room removed.");
  }

  /* ---------------- pointer handling ---------------- */
  function toSheet(p, e) {
    const r = p.canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * SHEET_W, (e.clientY - r.top) / r.height * SHEET_H, e.pressure || 0.5];
  }
  const isPenLike = e => e.pointerType === "pen" || e.pointerType === "mouse";
  let lastPointerType = "";

  function actOnField(f) {
    const ask = Object.entries(cur.asks).find(([id, a]) => id === f.id || a.pair === f.id);
    if (ask) return chooseAnswer(allFields().find(x => x.id === ask[0]), ask[1], f);
    if (f.kind === "check") setText(f, cur.text[f.id] ? "" : "x");
    else if (f.kind === "room") openRoomPicker(f.room);
    else if (f.kind === "choice") openChoicePicker(f);
    else if (f.kind === "date") openDatePicker(f);
    else openTextEditor(f);
  }
  function isPencilTap(stroke, ms) {
    if (ms > 350) return false;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of stroke.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return x1 - x0 < 4 && y1 - y0 < 4;
  }
  function bindInk(p) {
    const c = p.canvas;
    c.addEventListener("click", e => {
      if (!cur || lastPointerType !== "touch") return;     // Pencil taps are ink, not box taps
      const f = fieldAt(p.key, toSheet(p, e)); if (!f) return;
      actOnField(f);
    });
    c.addEventListener("pointerdown", e => {
      lastPointerType = e.pointerType;
      if (!cur || !isPenLike(e) || e.button > 0) return;
      e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch (_) {}
      const pt = toSheet(p, e);
      if (tool === "pen") {
        const stroke = { id: newId(), ...byMe(), t: Date.now(), pts: [pt] }; cur.strokes[p.key].push(stroke);
        cur.drawing = { p, stroke, id: e.pointerId, t0: Date.now() }; drawStroke(p.ctx, stroke, c.width / SHEET_W);
      } else { cur.drawing = { p, erased: [], id: e.pointerId }; eraseAt(p, pt); }
    });
    c.addEventListener("pointermove", e => {
      const d = cur && cur.drawing; if (!d || d.id !== e.pointerId) return;
      e.preventDefault();
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]; const k = c.width / SHEET_W;
      for (const ev of (evs.length ? evs : [e])) {
        const pt = toSheet(p, ev);
        if (d.stroke) {
          const last = d.stroke.pts[d.stroke.pts.length - 1];
          if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 0.4) continue;
          d.stroke.pts.push(pt); drawStroke(p.ctx, d.stroke, k, d.stroke.pts.length - 1);
        } else eraseAt(p, pt);
      }
    });
    const end = e => {
      const d = cur && cur.drawing; if (!d || d.id !== e.pointerId) return;
      const now = Date.now(), quiet = now - (cur.lastPenUp || 0) > 1200;     // not in the middle of writing
      cur.drawing = null; cur.lastPenUp = now;
      if (d.stroke && quiet && isPencilTap(d.stroke, now - d.t0)) {
        const f = fieldAt(p.key, d.stroke.pts[0]);
        if (f) {                                   // drop the dot, open the box instead
          const l = cur.strokes[p.key]; const i = l.lastIndexOf(d.stroke); if (i >= 0) l.splice(i, 1); redraw(p.key);
          actOnField(f); return;
        }
      }
      if (d.stroke) { pushUndo({ type: "ink", pageKey: p.key, stroke: d.stroke }); scheduleSave(); if (d.stroke.by && !$(`#who [data-by="${CSS.escape(d.stroke.by)}"]`)) paintTop(); }
      else if (d.erased.length) { pushUndo({ type: "erase", pageKey: p.key, items: d.erased }); scheduleSave(); }
    };
    c.addEventListener("pointerup", end); c.addEventListener("pointercancel", end);
  }
  function eraseAt(p, [x, y]) {
    const list = cur.strokes[p.key]; let hit = false;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].pts.some(q => Math.hypot(q[0] - x, q[1] - y) < ERASE_R)) { cur.drawing.erased.push({ stroke: list[i], idx: i }); list.splice(i, 1); hit = true; }
    }
    if (hit) redraw(p.key);
  }
  document.addEventListener("touchstart", e => {
    if ([...e.touches].some(t => t.touchType === "stylus") && e.target.closest && e.target.closest("canvas.ink")) e.preventDefault();
  }, { passive: false });
  document.addEventListener("touchmove", e => {
    if (!cur) return;
    const stylus = [...e.touches].some(t => t.touchType === "stylus");
    if (stylus || cur.drawing || Date.now() - cur.lastPenUp < 350) { if (e.cancelable) e.preventDefault(); }
  }, { passive: false });

  /* ---------------- undo ---------------- */
  function pushUndo(a) { cur.undo.push(a); if (cur.undo.length > 300) cur.undo.shift(); }
  function undo() {
    if (!cur) return; const a = cur.undo.pop(); if (!a) { toast("Nothing to undo."); return; }
    if (a.type === "ink") { const l = cur.strokes[a.pageKey] || []; const i = l.lastIndexOf(a.stroke); if (i >= 0) l.splice(i, 1); redraw(a.pageKey); scheduleSave(); }
    else if (a.type === "erase") { const l = cur.strokes[a.pageKey]; a.items.slice().reverse().forEach(it => l.splice(Math.min(it.idx, l.length), 0, it.stroke)); redraw(a.pageKey); scheduleSave(); }
    else if (a.type === "photos") setPhotos(a.id, a.prev, false);
    else if (a.type === "text") {
      if (a.prev) cur.text[a.id] = a.prev; else delete cur.text[a.id];
      signText(a.id); if (a.prev && a.who) cur.who[a.id] = a.who; if (a.ask) cur.asks[a.id] = a.ask; syncMeta(a.id); redrawText(a.pageKey); saveText(); paintTop(); const m = /^room-(\d+)-name$/.exec(a.id); if (m) renderSlot(`room-${m[1]}`);
    }
  }

  /* ---------------- photos (each box holds a list) ---------------- */
  let pendingSlot = null, pendingSource = "";
  // Up to 4 tiles: 1 fills; 2 side by side; 3 = big left + 2 stacked; 4+ = 2x2 (last tile shows +N)
  function mosaic(n, x, y, w, h, g) {
    if (n <= 1) return [[x, y, w, h]];
    const hw = (w - g) / 2, hh = (h - g) / 2;
    if (n === 2) return [[x, y, hw, h], [x + hw + g, y, hw, h]];
    if (n === 3) return [[x, y, hw, h], [x + hw + g, y, hw, hh], [x + hw + g, y + hh + g, hw, hh]];
    return [[x, y, hw, hh], [x + hw + g, y, hw, hh], [x, y + hh + g, hw, hh], [x + hw + g, y + hh + g, hw, hh]];
  }
  function renderSlot(id) {
    const b = document.querySelector(`.slot[data-id="${id}"]`); if (!b) return;
    (cur.photoUrls[id] || []).forEach(u => URL.revokeObjectURL(u)); delete cur.photoUrls[id];
    const list = cur.photos[id] || [];
    if (list.length) {
      const urls = cur.photoUrls[id] = list.map(x => URL.createObjectURL(x));
      const tiles = mosaic(list.length, 0, 0, 100, 100, list.length > 1 ? 2 : 0);
      b.innerHTML = tiles.map((t, i) => `<span class="tile" style="left:${t[0]}%;top:${t[1]}%;width:${t[2]}%;height:${t[3]}%"><img alt="" draggable="false" src="${urls[i]}">${
        i === 3 && list.length > 4 ? `<span class="more">+${list.length - 4}</span>` : ""}</span>`).join("") + `<span class="addchip">＋</span>`;
      b.classList.add("has"); b.style.background = "";
      b.querySelectorAll(".tile img").forEach(im => {
        im.onload = () => { if (im.naturalWidth / im.naturalHeight > WIDE) { im.style.objectFit = "contain"; im.parentNode.style.background = "#F1F3F6"; } };
      });
    } else {
      const s = slotById(id);
      b.innerHTML = `<span class="empty">${ICON_CAM}<span>${s && s.room ? "Tap to add photos" : "Tap to add photos"}</span></span>`;
      b.classList.remove("has"); b.style.background = "";
    }
  }
  function setPhotos(id, list, undoable = true) {
    if (undoable) pushUndo({ type: "photos", id, prev: (cur.photos[id] || []).slice() });
    if (list && list.length) cur.photos[id] = list.slice(); else delete cur.photos[id];
    renderSlot(id); savePhotos(id);
  }
  const addPhoto = (id, blob) => setPhotos(id, [...(cur.photos[id] || []), blob]);
  async function shrink(blob) {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const s = Math.min(1, PHOTO_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight), Math.sqrt(PHOTO_MAX_PIXELS / (img.naturalWidth * img.naturalHeight)));
      const c = el("canvas"); c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const out = await new Promise(r => c.toBlob(r, "image/jpeg", 0.86)); c.width = c.height = 0; return out;
    } finally { URL.revokeObjectURL(url); }
  }
  const slotLabel = s => s.label || s.room || s.id;

  function openPhotoMenu(id) {
    const slot = slotById(id); if (!slot) return;
    const n = (cur.photos[id] || []).length, lbl = slotLabel(slot);
    const body = openModal(/photo/i.test(lbl) ? lbl : `${lbl}: photos`);
    const btn = (html, cls, fn) => { const b = el("button", "big " + cls, html); b.onclick = fn; body.append(b); };
    btn(ICON_CAM.replace("<svg", '<svg width="24" height="24" style="fill:none;stroke:currentColor;stroke-width:1.8"') + (n ? "Take another photo" : "Take photo"), "", () => {
      pickCamera(id);
    });
    btn("Choose from Photos", "light", () => pickLibrary(id));
    body.append(el("p", "tip", "Pano: take it in the Camera app first, then choose it here. You can pick several at once."));
    btn("Paste from iPhone", "light", () => pasteInto(id));
    if (cur.meta.leadId) btn("Use a consultation photo", "light", () => pickFromLead(id));
    if (n) btn(`View or remove photos (${n})`, "light", () => openGallery(id));
  }

  function pickCamera(id) { pendingSlot = id; pendingSource = "camera"; closeModal(); $("#camInput").value = ""; $("#camInput").click(); }
  function pickLibrary(id) { pendingSlot = id; pendingSource = "library"; closeModal(); $("#libInput").value = ""; $("#libInput").click(); }
  function offerAnother(id) {
    const slot = slotById(id), n = (cur.photos[id] || []).length; if (!slot) return;
    const body = openModal(`${slotLabel(slot)}: ${n} photo${n > 1 ? "s" : ""} added`);
    const strip = el("div", "strip"); body.append(strip);
    const urls = (cur.photoUrls[id] || []).slice(-4);
    urls.forEach(u => { const im = el("img"); im.src = u; im.alt = ""; strip.append(im); });
    const b1 = el("button", "big", ICON_CAM.replace("<svg", '<svg width="24" height="24" style="fill:none;stroke:currentColor;stroke-width:1.8"') + "Take another photo");
    b1.onclick = () => pickCamera(id); body.append(b1);
    const b2 = el("button", "big light", "Choose from Photos"); b2.onclick = () => pickLibrary(id); body.append(b2);
    const b3 = el("button", "big gold", "Done"); b3.onclick = closeModal; body.append(b3);
  }

  function openGallery(id) {
    const slot = slotById(id), list = cur.photos[id] || [];
    const body = openModal(`${slotLabel(slot)}: ${list.length} photo${list.length > 1 ? "s" : ""}`);
    const grid = el("div", "gallery"); body.append(grid);
    const urls = list.map(b => URL.createObjectURL(b));
    list.forEach((blob, i) => {
      const cell = el("div", "gcell");
      const im = el("button", "gimg", `<img alt="" src="${urls[i]}">`);
      im.onclick = () => { const v = $("#viewer"); v.querySelector("img").src = urls[i]; v.querySelector(".vtime").textContent = stampText(blob); v.hidden = false; };
      const when = el("small", "gtime", stampText(blob) || "Date not recorded");
      const rm = el("button", "gdel", "Remove");
      rm.onclick = () => { const next = list.filter((_, j) => j !== i); setPhotos(id, next); if (next.length) openGallery(id); else closeModal(); toast("Photo removed. Tap Undo to bring it back."); };
      cell.append(im, when);
      if (i > 0) { const up = el("button", "gdel", "Make main"); up.onclick = () => { const next = [list[i], ...list.filter((_, j) => j !== i)]; setPhotos(id, next); openGallery(id); }; cell.append(up); }
      cell.append(rm); grid.append(cell);
    });
    onModalClose = () => setTimeout(() => urls.forEach(u => URL.revokeObjectURL(u)), 30000);
  }

  async function pasteInto(id) {
    closeModal();
    try {
      if (!navigator.clipboard || !navigator.clipboard.read) throw new Error("no clipboard");
      for (const it of await navigator.clipboard.read()) {
        const type = it.types.find(t => t.startsWith("image/"));
        if (type) { const b = await shrink(await it.getType(type)); TAKEN.set(b, { added: Date.now() }); addPhoto(id, b); toast("Photo added."); return; }
      }
      toast("No photo to paste. On the iPhone: open the photo, tap Share, then Copy. Then try again.");
    } catch (e) {
      if (e && e.name === "NotAllowedError") return;
      toast("Couldn't paste. On the iPhone: open the photo, tap Share, then Copy. Then tap Paste again.");
    }
  }

  async function docPhotos(docId) {
    const keys = (await DB.keys()).filter(k => String(k).startsWith(`d:${docId}:p:`));
    const out = [];
    for (const k of keys) {
      const list = asList(await DB.get(k)), t = (await DB.get(k.replace(":p:", ":pt:"))) || [];
      list.forEach((blob, i) => { if (t[i]) TAKEN.set(blob, t[i]); out.push({ key: k, blob }); });   // keep each photo's date
    }
    return out;
  }
  async function pickFromLead(id) {
    const lead = docs.find(d => d.id === cur.meta.leadId);
    const photos = lead ? await docPhotos(lead.id) : [];
    if (!photos.length) { closeModal(); toast(lead ? "That consultation has no photos." : "The linked consultation was deleted."); return; }
    const body = openModal(`From consultation: ${lead.name}`);
    const grid = el("div", "pick"); body.append(grid);
    const urls = [];
    photos.forEach(ph => {
      const u = URL.createObjectURL(ph.blob); urls.push(u);
      const b = el("button", "", `<img alt="" src="${u}">`);
      b.onclick = () => { closeModal(); addPhoto(id, ph.blob); toast("Photo added."); };
      grid.append(b);
    });
    onModalClose = () => urls.forEach(u => URL.revokeObjectURL(u));
  }

  /* ---------------- PDF ---------------- */
  const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  function drawPhotoInBox(ctx, img, bx, by, bw, bh) {
    ctx.save(); ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.clip();
    if (img.naturalWidth / img.naturalHeight > WIDE) {
      const r = Math.min(bw / img.naturalWidth, bh / img.naturalHeight), w = img.naturalWidth * r, h = img.naturalHeight * r;
      ctx.fillStyle = "#F1F3F6"; ctx.fillRect(bx, by, bw, bh); ctx.drawImage(img, bx + (bw - w) / 2, by + (bh - h) / 2, w, h);
    } else {
      const r = Math.max(bw / img.naturalWidth, bh / img.naturalHeight), sw = bw / r, sh = bh / r;
      ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, bx, by, bw, bh);
    }
    ctx.restore();
  }
  async function renderPageCanvas(p, scale) {
    const c = el("canvas"); c.width = SHEET_W * scale; c.height = SHEET_H * scale;
    const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(p.bg.complete && p.bg.naturalWidth ? p.bg : await loadImg(p.bg.src), 0, 0, c.width, c.height);
    if (cur.layout.rooms) {
      const draw = async (src, g) => { if (g.pageKey === p.key) ctx.drawImage(await loadImg(src), g.card.x * scale, g.card.y * scale, g.card.w * scale, g.card.h * scale); };
      for (const n of range(cur.rooms)) await draw(roomCardSrc(n), roomGeom(cur.layout, n));
      for (const b of blocksGeom(cur.layout, cur.rooms)) await draw(b.src, b);
    }
    for (const s of slotsOn(p.key)) {
      const list = cur.photos[s.id] || []; if (!list.length) continue;
      const bx = s.x * scale, by = s.y * scale, bw = s.w * scale, bh = s.h * scale;
      ctx.fillStyle = "#fff"; ctx.fillRect(bx, by, bw, bh);
      const tiles = mosaic(list.length, bx, by, bw, bh, list.length > 1 ? 2 * scale : 0);
      for (let i = 0; i < tiles.length; i++) {
        const [tx, ty, tw, th] = tiles[i];
        drawPhotoInBox(ctx, await loadImg(cur.photoUrls[s.id][i]), tx, ty, tw, th);
        if (i === 3 && list.length > 4) {
          ctx.fillStyle = "rgba(27,42,73,.6)"; ctx.fillRect(tx, ty, tw, th);
          ctx.fillStyle = "#fff"; ctx.font = `bold ${Math.min(th * 0.4, 22 * scale)}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.fillText(`+${list.length - 4}`, tx + tw / 2, ty + th / 2); ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
        }
      }
      ctx.strokeStyle = "#B9BFC9"; ctx.lineWidth = scale * 0.75; ctx.strokeRect(bx, by, bw, bh);
    }
    drawTexts(ctx, p.key, scale, true);
    for (const s of cur.strokes[p.key] || []) drawStroke(ctx, s, scale, 1, true);
    return c;
  }
  function pdfHead(pdf, title, right, PW, PH) {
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
      for (const l of pdf.splitTextToSize(String(cur.asks[f.id] ? cur.asks[f.id].map(a => sayAnswer(f, a)).join("  /  ") : cur.text[f.id]), PW - 72)) { room(14); pdf.setTextColor(27, 42, 73); pdf.setFont("helvetica", "normal"); pdf.setFontSize(10.5); pdf.text(l, 36, y); y += 14; }
      y += 14;
    }
  }
  async function buildPdf() {
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: "pt", format: "letter", compress: true });
    const PW = 612, PH = 792; cutAnswers = [];
    for (let i = 0; i < cur.pages.length; i++) {
      if (i) pdf.addPage();
      const c = await renderPageCanvas(cur.pages[i], 2);
      pdf.addImage(c.toDataURL("image/jpeg", 0.88), "JPEG", 0, 0, PW, PH, undefined, "FAST"); c.width = c.height = 0;
    }
    fullAnswerPages(pdf, cutAnswers, PW, PH);
    const items = [];
    for (const s of allSlots()) { const list = cur.photos[s.id] || []; list.forEach((b, i) => items.push({ s, b, url: cur.photoUrls[s.id][i], i, n: list.length })); }
    const per = 2, total = Math.ceil(items.length / per);
    for (let m = 0; m < items.length; m++) {
      const k = m % per;
      if (k === 0) {
        pdf.addPage();
        pdf.setFillColor(27, 42, 73); pdf.rect(36, 36, PW - 72, 26, "F"); pdf.setFillColor(184, 144, 58); pdf.rect(36, 36, 6, 26, "F");
        pdf.setTextColor(255, 255, 255); pdf.setFont("helvetica", "bold"); pdf.setFontSize(10.5);
        pdf.text(`PHOTOS  |  ${cur.meta.name || ""}`.toUpperCase().slice(0, 80), 50, 53);
        pdf.setDrawColor(185, 191, 201); pdf.setLineWidth(0.5); pdf.line(36, PH - 40, PW - 36, PH - 40);
        pdf.setTextColor(140, 150, 168); pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5);
        pdf.text(`Susan Taylor Real Estate Group  |  ${FORMS[cur.meta.type].title}  |  Confidential seller information`, 36, PH - 28);
        pdf.text(`Photos ${Math.floor(m / per) + 1} of ${total}`, PW - 36, PH - 28, { align: "right" });
      }
      const it = items[m], top = 78 + k * 328;
      pdf.setTextColor(27, 42, 73); pdf.setFont("helvetica", "bold"); pdf.setFontSize(12);
      pdf.text(slotLabel(it.s) + (it.n > 1 ? `  (${it.i + 1} of ${it.n})` : "") + (stampText(it.b) ? `   ·   ${stampText(it.b)}` : ""), 36, top + 10);
      const img = await loadImg(it.url);
      const maxW = PW - 72, maxH = 296, r = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
      const w = img.naturalWidth * r, h = img.naturalHeight * r;
      pdf.addImage(await blobToDataURL(it.b), "JPEG", 36 + (maxW - w) / 2, top + 18, w, h, undefined, "FAST");
    }
    return pdf.output("blob");
  }
  const blobToDataURL = b => new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(b); });
  const cleanName = s => (s || "").replace(/[\\/:*?"<>|]+/g, "-").trim();

  function openSaveDialog() {
    const body = openModal("Save as PDF");
    const def = `${cleanName(cur.meta.name) || "Property"} - ${FORMS[cur.meta.type].title}`;
    body.innerHTML = `<p>File name:</p><input type="text" id="fname" value="${esc(def)}" autocomplete="off">`;
    const go = el("button", "big gold", "Make PDF"); body.append(go);
    go.onclick = async () => {
      const name = cleanName($("#fname").value) || def;
      closeModal(); busy("Making your PDF…");
      try {
        await flushInk();
        const blob = await buildPdf(); busy(false);
        offerPdf(new File([blob], name.endsWith(".pdf") ? name : name + ".pdf", { type: "application/pdf" }));
      } catch (e) { console.error(e); busy(false); toast("Sorry, the PDF didn't work. Try again; your work is still here."); }
    };
  }
  function offerPdf(file) {
    const url = URL.createObjectURL(file); window.__lastPdf = file;
    const body = openModal("PDF ready");
    body.innerHTML = linkOn() ? `<p>Email it, print it or save a copy. <b>Save &amp; exit</b> already puts one in STG Team Files.</p>` : `<p>Tap <b>Share / Save</b>, then <b>Save to Files</b> and pick the folder in STG Team Files.</p>`;
    const canShare = navigator.canShare && navigator.canShare({ files: [file] });
    if (canShare) {
      const b = el("button", "big gold", "Share / Save"); body.append(b);
      b.onclick = async () => { try { await navigator.share({ files: [file], title: file.name }); closeModal(); } catch (e) {} };
    }
    const a = el("a", "big light", canShare ? "Open PDF" : "Download PDF"); a.href = url; a.download = file.name; a.target = "_blank";
    a.style.textDecoration = "none"; body.append(a);
    onModalClose = () => setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /* ---------------- Save & exit, and the list of consultations ---------------- */
  // How the form was when it was opened, so "Don't save" can put it back. Photos are kept by reference, not copied.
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
  const fmtDate = t => new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  async function saveAndExit(skip) {
    rememberSpot(true); await flushInk();
    if (unsaved && !(await saveAll())) return;    // don't leave a form that isn't saved
    const d = cur.meta, filing = linkOn(), same0 = !changed(), from = cur.start; let both = null;
    if (same0 && !from.fresh && !(wants(d) && dirty(d) && hasAddress(d))) { await saveDocs(); await leaveDoc(); try { localStorage.removeItem("last-doc"); } catch (e) {} showHome(); return; }      // only looked
    if (filing && !hasAddress(d) && skip !== true) { askAddress(no => saveAndExit(no === true)); return; }
    // someone else saved it meanwhile: put the two together before the PDF is made
    if (filing && d.sp && d.sp.rev && dirty(d) && navigator.onLine !== false && (await refreshRemote(2500)) && newerThere(d)) {
      busy(`Adding ${newerThere(d).by || "the other"}'s changes…`);
      try { await leaveDoc(); both = await combine(d); } catch (e) { console.warn("combined later", e); }
      await openDoc(d); if (!cur) { busy(false); return; } delete d.sp.redo;
    }
    const pair = await fixPair(d, d.fixFrom); delete d.fixFrom;
    await makePdfFor(); busy(false); await saveDocs(); await leaveDoc();
    try { localStorage.removeItem("last-doc"); } catch (e) {}
    showHome();
    if (both && both.asks) {
      const body = openModal(`${both.by}'s changes are in too`); body.append(el("p", "", `<b>${esc(d.name)}</b> now has both of your changes. ${askLine(both.asks)}`));
      const a = el("button", "big gold", "Choose now"); a.onclick = async () => { closeModal(); d.spot = null; await openDoc(d); setTimeout(nextAsk, 150); }; body.append(a);
      const b = el("button", "big light", "Later"); b.onclick = closeModal; body.append(b); ownExit();
    } else if (both) toast(`Saved. ${both.by}'s changes are in there too.`);
    else if (pair) toast(`Saved. The address is fixed on the ${pair} too.`);
    else toast(!filing || !hasAddress(d) ? "Saved. Tap it in your list to open it again." : navigator.onLine === false ? `Saved on ${HERE}. It goes to STG Team Files when you're back online.` : "Saved. It's on its way to STG Team Files.");
  }
  function showHome() { document.body.className = "at-home"; const b = $("#brand"); if (b) b.innerHTML = brandHtml(APP_NAME); renderHome().then(() => { if (linkOn()) refreshRemote(15000).then(sync); }); window.scrollTo({ top: 0 }); }
  async function renderHome() {
    const list = $("#list"); if (!list) return;
    // older entries don't carry the appointment yet: read it from the saved form once
    for (const d of docs) if (!d.appt && d.type !== "details") {
      try { const t = (await DB.get(`d:${d.id}:text`)) || {}; d.appt = { date: t.date || "", where: t["appointment-time-place"] || "" }; } catch (e) { d.appt = { date: "", where: "" }; }
    }
    saveDocs();
    list.innerHTML = "";
    if (!docs.length) { list.innerHTML = `<div class="empty-list">Nothing saved yet. Start a <b>Marketing Consultation</b> or <b>Listing Details</b> above.</div>`; }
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
            <span class="appt">${lead ? `From the consultation: ${esc(lead.name || "Untitled")}` : d.leadId ? "Started from a consultation" : "Started on its own"}</span>
            <small>Last updated ${fmtDate(d.updated)}${d.spot && d.spot.n ? ` · stopped on page ${d.spot.n}` : ""}</small>${spHtml(d)}`);
          open.onclick = () => openForm(d);
          const go = el("button", "fgo", "Open"); go.onclick = () => openForm(d);
          const del = el("button", "fdel", "Delete"); del.onclick = () => confirmDelete(d);
          row.append(open, go, del); list.append(row); continue;
        }
        const day = dated(d), a = d.appt || {};
        const tag = !day ? "" : day === today ? `<span class="atag today">Today</span>` : day > today ? `<span class="atag soon">Upcoming</span>` : `<span class="atag done">Done</span>`;
        const when = day ? fmtLongDay(day) : (a.date ? esc(a.date) : "Not set");
        const where = a.where ? ` · ${esc(a.where)}` : "";
        const stopped = d.spot && d.spot.n ? ` · stopped on page ${d.spot.n}` : "";
        const row = el("div", "frow");
        const open = el("button", "fopen", `<b>${esc(d.name || "Untitled")}</b>
          <span class="appt">${tag}Appointment: ${when}${where}</span>
          <small>Last updated ${fmtDate(d.updated)}${stopped}</small>${spHtml(d)}`);
        open.onclick = () => openForm(d);
        const go = el("button", "fgo", "Open"); go.onclick = () => openForm(d);
        const has = docs.find(x => x.type === "details" && x.leadId === d.id);
        const det = el("button", "fdet", has ? "Listing<br>Details" : "Start<br>Details");
        det.onclick = () => startDetailsFromLead(d);
        const del = el("button", "fdel", "Delete"); del.onclick = () => confirmDelete(d);
        row.append(open, go, det, del); list.append(row);
      }
    }
    const ver = $("#ver"); if (ver) ver.textContent = "Version " + APP_VERSION;
    renderRemote(); paintSp();
  }
  const fmtLongDay = iso => { const m = isoDay(iso); return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", year: "numeric" }) : iso; };
  const openForms = showHome;

  /* Lead -> Details: copy shared answers, typed text and the actual Pencil strokes, plus rooms */
  // Consultation -> Details: every field the two forms share (same id) flows through, as text and as
  // Pencil strokes. Personal details (phones, emails, ownership/mailing, financing, motivation, notes) are
  // not on the Details form, so they never copy. "notes" is excluded explicitly: same id, different purpose.
  const NO_COPY = new Set(["notes"]);
  function strokeCentre(st) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of st.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return [(x0 + x1) / 2, (y0 + y1) / 2];
  }
  const inRect = ([x, y], f, pad) => x >= f.x - pad && x <= f.x + f.w + pad && y >= f.y - pad && y <= f.y + f.h + pad;
  const moveStrokes = (strokes, from, to) => {
    const k = Math.min(to.w / from.w, to.h / from.h, 1);
    return strokes.map(st => ({ ...st, pts: st.pts.map(([x, y, pr]) => [to.x + (x - from.x) * k, to.y + (y - from.y) * k, pr]) }));
  };
  // where each box of a consultation sits, for the number of rooms it has (the sections after the rooms flow)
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
    const text = {}, ink = {}, photos = {}, times = {}, who = {}, lWho = (await DB.get(`d:${leadId}:who`)) || {};
    const fld = (lay, id) => (lay.fields || []).find(f => f.id === id);
    const pushInk = (key, list) => { (ink[key] = ink[key] || []).push(...list); };
    let n = 0;
    for (const lf of G.fields) {
      if (NO_COPY.has(lf.id)) continue;
      const df = fld(D, ALSO_COPY[lf.id] || lf.id); if (!df || df.kind !== lf.kind) continue;
      let got = false;
      if (lText[lf.id]) { text[df.id] = lText[lf.id]; if (lWho[lf.id]) who[df.id] = lWho[lf.id]; got = true; }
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
    await DB.set(`d:${detailsId}:text`, text); await DB.set(`d:${detailsId}:who`, who); await DB.set(`d:${detailsId}:ink`, ink);
    for (const [slot, list] of Object.entries(photos)) {
      await DB.set(`d:${detailsId}:p:${slot}`, list);
      if ((times[slot] || []).some(Boolean)) await DB.set(`d:${detailsId}:pt:${slot}`, times[slot]);
    }
    return n;
  }

  async function createDoc(type, name, leadId) {
    const now = Date.now();
    const meta = { id: newId(), type, name: name || "Untitled", leadId: leadId || null, created: now, updated: now, lv: 6 };
    let copied = 0;
    if (type === "details" && leadId) { try { copied = await prefillFromLead(meta.id, leadId); } catch (e) { console.warn("prefill failed", e); } }
    else {                                                    // a new consultation starts with today's date (she can change it)
      const t = type === "details" ? {} : { date: todayIso() }; if (name) t["property-address"] = name;    // the form's name is the address
      await DB.set(`d:${meta.id}:text`, t); if (me()) await DB.set(`d:${meta.id}:who`, Object.fromEntries(Object.keys(t).map(k => [k, [me(), now]])));
    }
    if (linkOn()) meta.sp = { rev: 0 };
    docs.push(meta); await makePdfFor(); await saveDocs(); await leaveDoc(); await openDoc(meta); if (!cur) return; cur.start.fresh = true;
    if (leadId) toast(copied ? `Carried ${copied} answer${copied > 1 ? "s" : ""} over from the Marketing Consultation, rooms and photos included. Check each with the seller.`
                             : "Linked to the Marketing Consultation. Nothing to carry over yet.");
    else if (docs.length > 1) toast(`New ${FORMS[type].title} started. Everything else is saved in your list.`);
    if (name && !leadId) checkAddress();
  }

  function nameDialog(title, initial, cta, onOk, extra) {
    const body = openModal(title);
    body.innerHTML = `<div class="lbl2">Property address</div><input type="text" id="pname" placeholder="e.g. 12 Bur Oak Ave" value="${esc(initial || "")}" autocomplete="off">`;
    if (extra) extra(body);
    const go = el("button", "big gold", cta); body.append(go);
    go.onclick = () => { const v = $("#pname").value.trim(); closeModal(); onOk(v); };
    setTimeout(() => { try { $("#pname").focus(); } catch (e) {} }, 50);
  }
  function newSheet() {
    nameDialog("New Marketing Consultation", "", "Start", name => createDoc("sheet", name));
    $("#sheetBody").insertBefore(el("p", "tip", "Anything you're working on stays saved in your list. The address is optional; you can write it on page 1."), $("#sheetBody").firstChild);
  }
  function chooseNew() {                       // top bar "New": which form?
    const body = openModal("Start something new");
    const a = el("button", "newcard small", `<span class="tag lead">FIRST VISIT</span><b>Marketing Consultation</b><small>Sellers, the property, room by room, photos</small>`);
    const b = el("button", "newcard small", `<span class="tag details">LISTING SIGNED</span><b>Listing Details</b><small>The house reference for the team. Can start from a consultation.</small>`);
    a.onclick = () => { closeModal(); setTimeout(newSheet, 30); }; b.onclick = () => { closeModal(); setTimeout(newDetails, 30); };
    body.append(a, b);
  }
  function newDetails() {
    let chosen = null;
    const leads = docs.filter(d => d.type !== "details").sort((a, b) => b.updated - a.updated);
    nameDialog("New Listing Details", "", "Start", name => createDoc("details", name || (chosen && chosen.name), chosen && chosen.id), body => {
      if (!leads.length) return;
      body.append(el("div", "lbl2", "Start from a Marketing Consultation (carries over the property, rooms, photos and deficiencies)"));
      leads.slice(0, 8).forEach(l => {
        const b = el("button", "choice", `${esc(l.name)}<small>Marketing Consultation · ${fmtDate(l.updated)}</small>`);
        b.onclick = () => {
          const on = chosen !== l; chosen = on ? l : null;
          body.querySelectorAll(".choice").forEach(x => x.classList.remove("sel")); if (on) b.classList.add("sel");
          const inp = $("#pname"); if (on && !inp.value.trim()) inp.value = l.name;
        };
        body.append(b);
      });
    });
  }
  function startDetailsFromLead(lead) {
    const existing = docs.find(d => d.type === "details" && d.leadId === lead.id);
    if (existing) { openForm(existing); toast("Opened the Listing Details already started for this property."); return; }
    createDoc("details", lead.name, lead.id);
  }
  function confirmDelete(d) {
    const body = openModal(`Delete "${d.name}"?`);
    body.innerHTML = `<p>This removes this ${esc(FORMS[d.type] ? FORMS[d.type].title : "form")} and its photos from ${HERE}. ${d.sp && d.sp.rev ? `The copy in STG Team Files stays${linkOn() && dirty(d) ? ", but your latest changes haven't gone there yet" : ""}.` : "It can't be undone. Save the PDF first if you need it."}</p>`;
    const b = el("button", "big danger", "Delete"); body.append(b);
    const back = el("button", "big light", "Keep it"); back.onclick = closeModal; body.append(back);
    b.onclick = async () => {
      closeModal();
      const wasCur = cur && cur.meta.id === d.id;
      if (wasCur) await leaveDoc();
      try { await DB.delMany((await DB.keys()).filter(k => String(k).startsWith(`d:${d.id}:`))); } catch (e) {}
      docs = docs.filter(x => x.id !== d.id); await saveDocs();
      if (wasCur) showHome(); else renderHome();
      toast("Deleted.");
    };
  }
  function rename() {
    nameDialog("Rename", cur.meta.name, "Save", v => {
      if (!v) return;
      const old = cur.meta.name, addr = cur.text["property-address"];
      cur.meta.name = v; touch(); setTitle(); redrawText("f0");
      if (!addr || addr === old) {                       // keep the address box in step with the name
        const f = allFields().find(x => x.id === "property-address");
        if (f) setText(f, v, false);
      }
    });
  }

  /* ---------------- addresses: spelling slips, and the two forms of one house ---------------- */
  const SHORT = { street: "st", avenue: "ave", av: "ave", crescent: "cres", cr: "cres", drive: "dr", boulevard: "blvd", road: "rd", court: "crt", ct: "crt", lane: "ln", place: "pl", unit: "", suite: "", apt: "" };   // as in relay.js
  const KINDS = new Set([...Object.values(SHORT).filter(Boolean), "way", "gate", "trail", "terrace", "circle", "square", "hill", "path", "row", "mews", "heights"]);
  const sameKey = s => String(s || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(" ").map(w => w in SHORT ? SHORT[w] : w).filter(Boolean).join(" ");
  function addrParts(s) {                          // "34 Larkfield Rd, Markham" -> number, street name, kind of street, other numbers (units)
    const w = sameKey(String(s || "").split(",")[0]).split(" "), no = /^\d+[a-z]?$/.test(w[0]) ? w.shift() : ""; if (!no || !w.length) return null;
    const i = w.findIndex((x, n) => n > 0 && KINDS.has(x)), name = (i > 0 ? w.slice(0, i) : w).filter(x => !/^\d+$/.test(x)).join(" ");
    return name && { no, name, kind: i > 0 ? w[i] : "", units: (sameKey(s).split(" ").slice(1).filter(x => /^\d+$/.test(x))).join() };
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

  /* ---------------- STG Team Files: each form is filed by the relay; no Microsoft sign-in on the device ---------------- */
  // The device makes its own key the first time and only ever shows the key's fingerprint (the "setup code").
  // Until a device is connected nothing here runs, and the app works exactly as before.
  const RELAY = (location.hostname === "localhost" && localStorage.getItem("test-relay")) || "https://stg-forms-relay.dawn-bread-2685.workers.dev/v1";
  // One fixed colour per person, the same on every device. Change them here.
  const COLOURS = { Susan: "#1B55C0", Kinnaly: "#1E7A46", Neemie: "#6B3FA0", Meliza: "#B4530F", Harry: "#5E6672" };
  const PEOPLE = Object.keys(COLOURS), SPARE = ["#0E7C86", "#9C2F5B", "#7A6612"];
  let colours = true; try { colours = localStorage.getItem("colours") !== "off"; } catch (e) {}
  const RENAMED = { Sue: "Susan" }, nameNow = by => RENAMED[by] || by;          // names changed since forms were saved
  function freshNames(f) {
    if (!f) return f; if (f.by) f.by = nameNow(f.by); for (const w of Object.values(f.who || {})) w[0] = nameNow(w[0]);
    for (const a of Object.values(f.asks || {})) for (const x of a.list || a) if (x.by) x.by = nameNow(x.by);
    for (const x of [...(Array.isArray(f.ink) ? f.ink : Object.values(f.ink || {}).flat()), ...Object.values(f.photos || {}).flat()]) if (x.by) x.by = nameNow(x.by); return f;
  }
  const colourOf = by => COLOURS[by] || SPARE[[...String(by)].reduce((n, c) => n + c.charCodeAt(0), 0) % SPARE.length];
  const inkOf = (by, plain, normal) => (!plain && colours && by ? colourOf(by) : normal);     // the PDF is always in one ink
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
      if (!r.ok) { let j = {}; try { j = await r.json(); } catch (e) {} throw new RelayError(j.error || "relay", j.message || "STG Team Files didn't answer.", freshNames(j)); }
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
  const wants = d => linkOn() && !!d.sp && !d.sp.off;

  async function pack(d) {
    const id = d.id, L = await getLayout(d.type), get = k => DB.get(`d:${id}:${k}`);
    const text = (await get("text")) || {}, who = (await get("who")) || {}, asks = (await get("asks")) || {}, ink = inkToMap(await get("ink")), rooms = L.rooms ? Math.max(0, +(await get("rooms")) || 0) : 0;
    if (stampInk(ink) && !(cur && cur.meta === d)) await DB.set(`d:${id}:ink`, ink);
    const photos = {}, files = [], pre = `d:${id}:p:`;
    for (const k of (await DB.keys()).filter(k => String(k).startsWith(pre))) {
      const slot = String(k).slice(pre.length), list = asList(await DB.get(k)), t = (await get(`pt:${slot}`)) || []; let pi = (await get(`pi:${slot}`)) || [];
      if (pi.length !== list.length) { pi = list.map((_, i) => pi[i] || { id: newId() }); await DB.set(`d:${id}:pi:${slot}`, pi); }
      photos[slot] = list.map((b, i) => ({ ...pi[i], t: t[i] || null })); list.forEach((b, i) => files.push({ id: pi[i].id, blob: b }));
    }
    for (const [slot, list] of Object.entries((await get("pm")) || {})) photos[slot] = [...(photos[slot] || []), ...list];   // photos that never arrived here: keep them listed
    const lead = d.leadId && docs.find(x => x.id === d.leadId);
    return { files, form: freshNames({ v: 1, id: spId(d), type: d.type, lv: d.lv || 0, name: d.name, lead: lead ? spId(lead) : d.leadId || null, created: d.created, updated: d.updated, appt: d.appt || null,
      app: APP_VERSION, by: me(), rooms, text, who, asks: asksOut(asks), ink: inkOut(L, rooms, ink), photos }) };
  }

  /* ----- two people, one form: box by box, against the last version both had -----
     Different boxes simply combine. The same box with two answers keeps both, marked, until someone picks.
     Handwriting and photos: everything new is kept; what one person erased since the last version stays erased. */
  const asksOut = a => Object.fromEntries(Object.entries(a).map(([id, l]) => [id, { list: [...l], ...(l.pair && { pair: l.pair }) }]));
  const asksIn = a => Object.fromEntries(Object.entries(a || {}).map(([id, o]) => { const l = o.list.slice(); if (o.pair) l.pair = o.pair; return [id, l]; }));
  const roomKey = (s, n) => s === `room-${n}` || String(s).startsWith(`room-${n}-`);
  function roomParts(f, n) {                       // everything that belongs to one added room
    const pick = o => Object.fromEntries(Object.entries(o || {}).filter(([k]) => roomKey(k, n)));
    return { text: pick(f.text), who: pick(f.who), asks: pick(f.asks), photos: pick(f.photos), ink: (f.ink || []).filter(s => s.at === `room-${n}`) };
  }
  function dropRoom(f, n) { for (const k of ["text", "who", "asks", "photos"]) for (const id of Object.keys(f[k])) if (roomKey(id, n)) delete f[k][id]; f.ink = f.ink.filter(s => s.at !== `room-${n}`); }
  function putRoom(f, parts, from, to) {
    const re = id => id.replace(`room-${from}`, `room-${to}`);
    for (const k of ["text", "who", "asks", "photos"]) for (const [id, v] of Object.entries(parts[k])) f[k][re(id)] = v;
    f.ink.push(...parts.ink.map(s => ({ ...s, at: `room-${to}` })));
  }
  function merge3(base, mine, theirs) {
    const full = f => { const c = JSON.parse(JSON.stringify(f || {})); for (const k of ["text", "who", "asks", "photos"]) c[k] = c[k] || {}; c.ink = c.ink || []; c.rooms = c.rooms || 0; return c; };
    const B = full(base), M = full(mine), T = full(theirs), out = { ...T, text: {}, who: {}, asks: {}, photos: {}, ink: [] };
    // rooms each of them added: theirs keep their place, mine go after
    if (M.rooms > B.rooms && T.rooms > B.rooms) {
      const shift = T.rooms - B.rooms; for (let n = M.rooms; n > B.rooms; n--) { const p = roomParts(M, n); dropRoom(M, n); putRoom(M, p, n, n + shift); }
      out.rooms = M.rooms + shift;
    } else if (M.rooms !== T.rooms && Math.min(M.rooms, T.rooms) < B.rooms) {   // one of them removed a room
      const less = M.rooms < T.rooms ? M : T, more = less === M ? T : M; let same = more.rooms <= B.rooms;
      const print = (f, n) => { const p = roomParts(f, n); return JSON.stringify([Object.entries(p.text).sort(), p.ink.map(s => s.id).sort(), Object.entries(p.photos).map(([k, l]) => [k, l.map(x => x.id)]).sort()]); };
      for (let n = less.rooms + 1; n <= more.rooms; n++) if (n > B.rooms || print(more, n) !== print(B, n)) same = false;
      for (let n = more.rooms; n > less.rooms; n--) if (same) dropRoom(more, n); else { dropRoom(less, n); putRoom(less, roomParts(more, n), n, n); }
      out.rooms = same ? less.rooms : more.rooms;                              // the other one still used it: keep it
    } else out.rooms = Math.max(M.rooms, T.rooms);
    // answers
    const at = (f, id) => (f.who[id] || [])[1] || 0, ask = (f, id) => ({ v: f.text[id] || "", by: (f.who[id] || [])[0] || f.by || "", t: at(f, id) });
    const take = (id, f) => { if (f.text[id]) out.text[id] = f.text[id]; if (f.who[id]) out.who[id] = f.who[id]; };
    for (const id of new Set([B, M, T].flatMap(f => Object.keys(f.text)))) {
      const b = B.text[id] || "", m = M.text[id] || "", t = T.text[id] || "";
      if (m === t) take(id, at(M, id) > at(T, id) && M.who[id] ? M : T); else if (m === b) take(id, T); else if (t === b) take(id, M);
      else { take(id, id === "property-address" || at(T, id) >= at(M, id) ? T : M); out.asks[id] = { list: [ask(M, id), ask(T, id)] }; }
    }
    for (const id of new Set([...Object.keys(M.asks), ...Object.keys(T.asks)])) {   // still open from before, unless one of them has picked
      if (out.asks[id]) continue; const m = M.asks[id], t = T.asks[id];
      if (m && t) { const seen = new Set(); out.asks[id] = { ...t, list: [...t.list, ...m.list].filter(a => { const k = a.by + "|" + a.v; return seen.has(k) ? false : seen.add(k); }) }; }
      else if (!B.asks[id]) out.asks[id] = m || t;
    }
    for (const id of Object.keys(out.text)) if (/-yes$/.test(id)) {                 // one ticked Yes, the other No
      const no = id.replace(/-yes$/, "-no"), both = f => f.text[id] && f.text[no]; if (!out.text[no] || both(M) || both(T)) continue;
      const y = M.text[id] ? M : T, n = M.text[no] ? M : T; out.asks[id] = { pair: no, list: [{ ...ask(y, id), v: "Yes" }, { ...ask(n, no), v: "No" }] };
    }
    // handwriting
    const ids = f => new Set(f.ink.map(s => s.id)), bi = ids(B), mi = ids(M), ti = ids(T);
    out.ink = [...T.ink.filter(s => mi.has(s.id) || !bi.has(s.id)), ...M.ink.filter(s => !ti.has(s.id) && !bi.has(s.id))];
    // photos
    for (const slot of new Set([M, T].flatMap(f => Object.keys(f.photos)))) {
      const b = (B.photos[slot] || []).map(p => p.id), m = M.photos[slot] || [], t = T.photos[slot] || [], has = (l, id) => l.some(p => p.id === id);
      const keep = p => (has(m, p.id) && has(t, p.id)) || !b.includes(p.id), moved = t.map(p => p.id).filter(i => b.includes(i)).join() !== b.filter(i => has(t, i)).join();
      const [first, second] = moved ? [t, m] : [m, t], list = [...first, ...second.filter(p => !has(first, p.id))].filter(keep); if (list.length) out.photos[slot] = list;
    }
    out.name = M.name !== B.name && T.name === B.name ? M.name : T.name; out.lead = T.lead || M.lead; out.lv = Math.max(M.lv || 0, T.lv || 0);
    out.appt = { date: out.text.date || "", where: out.text["appointment-time-place"] || "" };
    return out;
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
        Object.assign(sp, { rev: r.rev, sent, at: Date.now(), by: me(), url: r.folder, save: null, more: true }); delete sp.clash; await DB.set(`d:${d.id}:base`, form); await saveDocs();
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
  const isOpen = d => !!cur && cur.meta === d;
  const ready = d => d !== holding && wants(d) && dirty(d) && !(isOpen(d) && (d.sp.clash || cur.drawing || Date.now() - d.updated < idleFor(d)));
  async function sync() {
    if (!linkOn() || syncing || !docsLoaded) return;
    syncing = true; clearTimeout(retrySync); let bad = null;
    try {
      for (const d of docs.slice()) {
        if (!docs.includes(d) || !ready(d)) continue;
        sendingId = d.id; paintSp();
        try { await push(d); }
        catch (e) {
          if (e.code === "newer" && isOpen(d)) { d.sp.clash = { by: e.info.by }; toast(`${e.info.by || "Someone"} is working on this form too. Keep going: Save & exit puts both together.`); }
          else if (e.code === "newer") { try { await combine(d); } catch (x) { bad = x; break; } }
          else if (e.code === "no-address") d.sp.why = "address";
          else { console.warn("filing", e.code || e, e.message); bad = e; if (["offline", "device-off", "microsoft-login", "no-access"].includes(e.code)) break; }
        }
        await saveDocs();
      }
    } finally { syncing = false; sendingId = null; }
    trouble = bad ? { code: bad.code || "error", message: bad.message } : null;
    if (bad) retrySync = setTimeout(sync, 45000);
    paintSp();
    if (!bad && docs.some(ready)) return sync();
    if (!bad) refreshPdfs();
  }
  async function refreshRemote(ms) {
    if (!linkOn()) return false;
    try { remote = (await relay("GET", "/forms", { ms })).forms; remote.forEach(freshNames); remoteAt = Date.now(); if (trouble && trouble.code === "offline") trouble = null; renderRemote(); paintSp(); return true; }
    catch (e) { if (e.code !== "offline" || !trouble) trouble = { code: e.code, message: e.message }; paintSp(); return false; }
  }
  const remoteOf = d => (remote || []).find(r => r.id === spId(d));
  const newerThere = d => { const r = d.sp && d.sp.rev && remoteOf(d); return r && r.rev > d.sp.rev ? r : null; };

  /* ----- what comes back ----- */
  async function fetchForm(r) {
    let form;
    for (let i = 0; ; i++) {                        // the list can be a moment ahead of the file: wait for the version it names
      try { form = await relay("GET", `/forms/${r.id}`, { ms: 60000 }); if ((form.rev || 0) >= r.rev || i >= 2) break; } catch (e) { if (e.code !== "not-yet" || i >= 2) throw e; }
      await new Promise(z => setTimeout(z, 1200));
    }
    const L = await getLayout(form.type);
    if ((form.lv || 0) > Math.max(6, L.layoutVersion || 0) || form.v > 1) throw new RelayError("old-app", "This form was saved with a newer version of the app. Update the app here first.");
    return freshNames(form);
  }
  // write a whole form onto this device in one go: photos already here are kept, the rest are fetched
  async function store(form, r, d, theirs) {
    const L = await getLayout(form.type), here = {}, m = d || { id: r.id, type: form.type, created: form.created, spot: null }, before = (d && d.sp && d.sp.photos) || [];
    if (d) for (const k of (await DB.keys()).filter(k => String(k).startsWith(`d:${d.id}:p:`))) {
      const slot = String(k).slice(`d:${d.id}:p:`.length), list = asList(await DB.get(k)), pi = (await DB.get(`d:${d.id}:pi:${slot}`)) || []; list.forEach((b, i) => { if (pi[i]) here[pi[i].id] = b; });
    }
    const put = {}, miss = {}, got = [];
    for (const [slot, list] of Object.entries(form.photos || {})) {
      const ok = [];
      for (const p of list) {
        let b = here[p.id];
        if (!b) try { b = new Blob([await relay("GET", `/forms/${r.id}/photos/${p.id}`, { as: "blob", ms: 90000 })], { type: "image/jpeg" }); got.push(p.id); } catch (e) { if (e.code !== "no-photo") throw e; (miss[slot] = miss[slot] || []).push(p); continue; }
        ok.push([b, p]);
      }
      if (ok.length) { put[`p:${slot}`] = ok.map(x => x[0]); put[`pt:${slot}`] = ok.map(x => x[1].t || null); put[`pi:${slot}`] = ok.map(([, p]) => ({ id: p.id, ...(p.by && { by: p.by }) })); }
    }
    Object.assign(put, { text: form.text || {}, who: form.who || {}, asks: asksIn(form.asks), ink: inkIn(L, form.rooms || 0, form.ink), rooms: form.rooms || 0, base: theirs }); if (Object.keys(miss).length) put.pm = miss;
    const old = (await DB.keys()).filter(k => String(k).startsWith(`d:${m.id}:`));
    await DB.tx("readwrite", s => { old.forEach(k => s.delete(k)); for (const [k, v] of Object.entries(put)) s.put(v, `d:${m.id}:${k}`); });
    const was = d && d.name, lead = form.lead && docs.find(x => spId(x) === form.lead), there = new Set([...before, ...got, ...Object.values(theirs.photos || {}).flat().filter(p => here[p.id]).map(p => p.id)]);
    Object.assign(m, { name: form.name, updated: form.updated, appt: form.appt || undefined, lv: form.lv, asks: Object.keys(form.asks || {}).length, leadId: lead ? lead.id : form.lead || null });
    m.sp = { id: r.id, rev: theirs.rev, sent: theirs.updated, pdfOf: theirs.updated, at: Date.parse(r.updated) || Date.now(), by: theirs.by || r.by, url: r.webUrl, photos: [...there] };
    if (!docs.includes(m)) docs.push(m);
    if (was && was !== m.name && hasAddress({ name: was })) await fixPair(m, was);      // someone else fixed the address
    await saveDocs(); return { d: m, waiting: Object.values(miss).flat().length };
  }
  async function pull(r, d) { const form = await fetchForm(r); return store(form, r, d, form); }     // d = the copy on this device, if there is one
  // both changed it: put the two together here, then send the result like any other change
  async function combine(d) {
    if (!(await refreshRemote(15000))) throw new RelayError("offline", "No connection right now.");
    const r = remoteOf(d); if (!r) { delete d.sp.clash; Object.assign(d.sp, { rev: 0, sent: 0, photos: [] }); return null; }
    const theirs = await fetchForm(r), { form: mine } = await pack(d), form = merge3(await DB.get(`d:${d.id}:base`), mine, theirs);
    form.updated = Math.max(Date.now(), theirs.updated || 0, d.updated || 0) + 1;
    const { d: m } = await store(form, r, d, theirs); m.sp.sent = theirs.updated || 0; if (m.updated <= m.sp.sent) m.updated = m.sp.sent + 1; m.sp.pdfOf = 0; m.sp.redo = true; await saveDocs();
    renderNames(m); return { by: r.by || "Someone", asks: m.asks };
  }
  const renderNames = d => { if (!cur) renderHome(); };
  // the PDF of a form that was put together in the background is made again, from the start screen
  async function refreshPdfs() {
    for (const d of docs.filter(x => wants(x) && x.sp.redo)) {
      if (cur || syncing || document.hidden || document.body.className !== "at-home" || !$("#sheet").hidden || !$("#busy").hidden) return;
      busy("Updating the PDF…"); try { delete d.sp.redo; await openDoc(d, true); await makePdfFor(true); await leaveDoc(); } catch (e) { console.warn("pdf not updated", e); }
      try { localStorage.removeItem("last-doc"); } catch (e) {}
      await saveDocs(); busy(false); document.body.className = "at-home"; setTitle(); await renderHome();
    }
    if (docs.some(ready)) sync();
  }
  async function openRemote(r) {
    busy("Getting it from STG Team Files…");
    try { const { d, waiting } = await pull(r); busy(false); await openDoc(d); if (waiting) toast(`${waiting} photo${waiting > 1 ? "s are" : " is"} still on the way from the other device.`); }
    catch (e) { busy(false); toast(e.code === "offline" ? "No connection right now. Try again in a moment." : e.message); if (e.code === "deleted") refreshRemote(8000); }
  }
  // Opening a form: if someone else saved it since, bring that in first. Never holds her up when the signal is weak.
  async function openForm(d) {
    if (wants(d) && d.sp.rev && navigator.onLine !== false) {
      if (Date.now() - remoteAt > 20000) await refreshRemote(2500);
      const r = newerThere(d);
      if (r) {
        busy(`Getting ${r.by ? r.by + "'s" : "the latest"} changes…`);
        try { if (dirty(d)) await combine(d); else await pull(r, d); } catch (e) { toast(e.code === "offline" ? `No connection. This is the copy on ${HERE}.` : e.message); }
        busy(false);
      }
    }
    await openDoc(d); if (cur && Object.keys(cur.asks).length) toast(askLine(Object.keys(cur.asks).length) + " Tap a gold box to choose.");
  }
  // the app comes back to the front with a form open: if nothing was changed here, show the newer copy
  async function freshenOpen() {
    const c = cur; if (!c || !wants(c.meta) || dirty(c.meta) || !$("#sheet").hidden) return;
    const r = newerThere(c.meta); if (!r) return;
    try { const u = c.meta.updated; if (saveTimer || c.drawing) return; busy(`Getting ${r.by ? r.by + "'s" : "the latest"} changes…`); await pull(r, c.meta); if (cur === c && u <= c.meta.updated) { const m = c.meta; await leaveDoc(); await openDoc(m); toast(`Updated with ${r.by ? r.by + "'s" : "the latest"} changes.`); } }
    catch (e) {} finally { busy(false); }
  }
  const askLine = n => `${n} box${n > 1 ? "es have" : " has"} two answers.`;
  const sayAnswer = (f, a) => `${a.v ? (f.kind === "date" ? fmtDay(a.v) : a.v) : "(blank)"}${a.by ? ` (${a.by})` : ""}`;
  function chooseAnswer(f, ask, tapped) {
    const body = openModal(ask.pair ? f.label.replace(/[\s:,(-]*yes\)?$/i, "") || f.label : f.label);
    body.append(el("p", "", "Two answers were given. Which one is right?"));
    const done = (v, a) => {
      closeModal(); const undoWho = cur.who[f.id];
      if (ask.pair) { const no = allFields().find(x => x.id === ask.pair); setText(a.v === "Yes" ? no : f, ""); delete cur.asks[f.id]; saveText(); }
      else { setText(f, v); if (a) { cur.who[f.id] = [a.by, a.t || Date.now()]; saveText(); } }
      void undoWho; redrawText(f.pageKey); const m = /^room-(\d+)-name$/.exec(f.id); if (m) renderSlot(`room-${m[1]}`); paintTop();
      const left = Object.keys(cur.asks).length; toast(left ? askLine(left).replace("two answers", "two answers left") : "That's all of them.");
    };
    for (const a of ask) { const b = el("button", "choice answer", `${esc(a.v ? (f.kind === "date" ? fmtDay(a.v) : a.v) : "Leave it blank")}<small>${esc(a.by || "Someone")}${a.t ? ` · ${clock(a.t)}` : ""}</small>`); b.style.borderLeft = `6px solid ${colourOf(a.by)}`; b.onclick = () => done(a.v, a); body.append(b); }
    if (f.kind === "text" && !ask.pair) {
      const full = ask.filter(a => a.v);
      if (full.length > 1) { const b = el("button", "big light", "Keep both"); b.onclick = () => done(full.map(a => sayAnswer(f, a)).join(f.lines > 1 ? "\n" : "; ")); body.append(b); }
      const w = el("button", "big light", "Write something else"); w.onclick = () => { closeModal(); openTextEditor(f); }; body.append(w);
    }
    void tapped;
  }
  // above page 1: who wrote on this form, the colours switch, and the boxes that still need a choice
  function paintTop() {
    let t = $("#who"); if (!cur) return; if (!t) { t = el("div", "whobar"); t.id = "who"; } $("#doc").prepend(t); t.innerHTML = "";
    const names = [...new Set([...Object.entries(cur.who).filter(([id]) => cur.text[id]).map(([, w]) => w[0]), ...Object.values(cur.strokes).flat().map(s => s.by)].filter(Boolean))], n = Object.keys(cur.asks).length;
    t.hidden = !names.length && !n; if (t.hidden) return;
    const left = el("div", "names"); names.forEach(x => { const s = el("span", "name", esc(x)); s.dataset.by = x; s.style.setProperty("--c", colours ? colourOf(x) : "#A9B1BE"); left.append(s); }); t.append(left);
    const sw = el("button", "", colours ? "Hide colours" : "Show colours"); sw.onclick = () => { colours = !colours; try { localStorage.setItem("colours", colours ? "on" : "off"); } catch (e) {} cur.pages.forEach(p => { redraw(p.key); redrawText(p.key); }); paintTop(); }; t.append(sw);
    if (n) { const b = el("button", "asks", `${askLine(n)} <b>Show me</b>`); b.onclick = nextAsk; t.append(b); }
  }
  function nextAsk() {
    const f = allFields().find(x => cur.asks[x.id]), p = f && pageByKey(f.pageKey); if (!p) return;
    const r = p.el.getBoundingClientRect(); window.scrollTo({ top: Math.max(0, window.scrollY + r.top + r.height * (f.y / SHEET_H) - window.innerHeight * 0.3) }); setTimeout(() => actOnField(f), 250);
  }

  /* ----- leaving a form: the PDF the team reads is made here ----- */
  async function makePdfFor(quiet) {
    const d = cur && cur.meta; if (!d || !linkOn()) return;
    d.sp = d.sp || { rev: 0 }; delete d.sp.off;
    if (!hasAddress(d) || (!dirty(d) && d.sp.pdfOf === d.updated)) return;
    if (!quiet) busy("Saving…");
    try { const blob = await buildPdf(); await DB.set(`d:${d.id}:pdf`, blob); d.sp.pdfOf = d.updated; d.sp.more = true; } catch (e) { console.warn("pdf for filing", e); d.sp.redo = true; }
    if (!quiet) busy(false);
  }
  function askAddress(then) {
    const body = openModal("What's the address?");
    body.innerHTML = `<p>It names the property's folder in STG Team Files.</p><input type="text" id="pname" placeholder="e.g. 12 Bur Oak Ave, Markham" autocomplete="off">`;
    const ok = el("button", "big gold", "Save"); body.append(ok);
    ok.onclick = async () => {
      const v = $("#pname").value.trim(); if (!v) { $("#pname").focus(); return; }
      closeModal(); if (!cur) return;
      putAddress(v); then();
    };
    const no = el("button", "big light", `Not now: keep it on ${HERE}`); no.onclick = () => { closeModal(); then(true); }; body.append(no);
    setTimeout(() => { try { $("#pname").focus(); } catch (e) {} }, 50);
  }

  /* ----- on the start screen ----- */
  const clock = t => { const d = new Date(t), same = d.toDateString() === new Date().toDateString(); return d.toLocaleString([], same ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); };
  function spState(d) {
    if (!linkOn()) return null;
    const sp = d.sp; if (!sp || sp.off) return ["idle", `Only on ${HERE}`];
    const n = newerThere(d);
    if (sendingId === d.id) return ["busy", "Sending to STG Team Files…"];
    if (sp.why === "address") return ["warn", "Needs the address to go to STG Team Files"];
    if (sp.why === "open") return ["warn", "Open it once to send it to STG Team Files"];
    if (dirty(d)) return ["wait", "Waiting to go to STG Team Files"];
    if (n) return ["new", `Newer version from ${n.by || "the team"}`];
    if (d.asks) return ["wait", `${askLine(d.asks)} Open to choose`];
    return ["ok", `In STG Team Files${sp.at ? ` · ${clock(sp.at)}` : ""}${sp.by ? ` · ${sp.by}` : ""}`];
  }
  const spHtml = d => `<span class="sp" data-sp="${esc(d.id)}" hidden></span>`;
  function paintSp() {
    document.querySelectorAll(".sp[data-sp]").forEach(s => { const d = docs.find(x => x.id === s.dataset.sp), st = d && spState(d); s.hidden = !st; if (st) { s.className = "sp " + st[0]; s.textContent = st[1]; } });
    const bar = $("#spbar"); if (!bar) return;
    bar.hidden = !linkOn(); const foot = $("#spfoot"); foot.hidden = linkOn(); if (!linkOn()) return;
    const wait = docs.filter(d => wants(d) && dirty(d) && d.sp.why == null).length, off = docs.filter(d => !d.sp || d.sp.off).length;
    const T = { offline: "No connection", "device-off": `STG Team Files is switched off for ${HERE}. Ask Harry`, "microsoft-login": "The STG Team Files sign-in has expired. Tell Harry", "no-access": "STG Team Files isn't letting the app in. Tell Harry" };
    let cls = "ok", msg = "STG Team Files: up to date";
    if (syncing) { cls = "busy"; msg = `Sending to STG Team Files…${wait > 1 ? ` ${wait} forms` : ""}`; }
    else if (trouble) { cls = trouble.code === "offline" ? "wait" : "warn"; msg = (T[trouble.code] || trouble.message) + (wait ? `. ${wait} form${wait > 1 ? "s" : ""} waiting, safe on ${HERE}` : ""); }
    else if (wait) { cls = "wait"; msg = `${wait} form${wait > 1 ? "s" : ""} waiting to go to STG Team Files`; }
    else if (!navigator.onLine) { cls = "wait"; msg = "No connection"; }
    bar.className = "spbar " + cls; $("#spmsg").textContent = msg;
    const more = $("#spmore"); more.hidden = !(off || (wait && !syncing)); more.textContent = wait && !syncing ? "Send now" : `${off} only on ${HERE}: send`;
    more.onclick = () => (wait && !syncing ? sync() : chooseToSend());
    $("#spme").textContent = me(); $("#spme").style.setProperty("--c", colourOf(me()));
  }
  let showAllRemote = false;
  function renderRemote() {
    const box = $("#remote"); if (!box) return; box.innerHTML = ""; if (!linkOn() || !remote) return;
    const mine = new Set(docs.map(spId)), list = remote.filter(r => !mine.has(r.id)).sort((a, b) => String(b.updated).localeCompare(String(a.updated))); if (!list.length) return;
    box.append(el("h3", "group", `Also in STG Team Files <span>${list.length}</span>`));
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
    for (const p of PEOPLE) { const b = el("button", "rchoice person" + (me() === p ? " sel" : ""), esc(p)); b.style.setProperty("--c", colourOf(p)); b.onclick = () => then(p); grid.append(b); }
    body.append(el("div", "lbl2", "Someone else"));
    const inp = el("input"); inp.type = "text"; inp.id = "whoelse"; inp.placeholder = "First name"; inp.autocomplete = "off"; if (me() && !PEOPLE.includes(me())) inp.value = me(); body.append(inp);
    const ok = el("button", "big gold", "Use this name"); ok.onclick = () => { const v = inp.value.replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 30); if (v) then(v); else inp.focus(); }; body.append(ok);
  }
  function setUp() {
    if (link && link.key && !link.on) return showCode();
    pickName(`Who uses ${HERE}?`, "Each person has a colour, so the team can see who wrote what.", async name => {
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
      if (docs.some(d => d.sp && d.sp.off)) chooseToSend(true); else toast("Connected. Save & exit now files each form in STG Team Files.");
    };
  }
  const ownExit = () => { $("#sheet .card > [data-close]").hidden = true; };      // the box has its own way out
  function chooseToSend(first) {
    const list = docs.filter(d => !d.sp || d.sp.off).sort((a, b) => b.updated - a.updated); if (!list.length) return;
    const body = openModal(first ? "Connected ✓" : "Send to STG Team Files");
    body.append(el("p", "", `${first ? "From now on, Save & exit files each form in STG Team Files. " : ""}Which of the forms already on ${HERE} should go too? Leave out any tests.`));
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
    body.append(el("p", "", `Forms saved on ${HERE} go to STG Team Files under this name.`));
    const a = el("button", "big light", "Change the name"); a.onclick = () => pickName(`Who's using ${HERE}?`, "", async v => { link.me = v; await DB.set("link", link); closeModal(); paintSp(); toast(`Changes are now saved as ${v}.`); }); body.append(a);
    const b = el("button", "big light", "Show the setup code"); b.onclick = showCode; body.append(b);
    const c = el("button", "big danger", `Disconnect ${HERE}`); body.append(c);
    c.onclick = async () => { if (!c.dataset.armed) { c.dataset.armed = "1"; c.textContent = `Tap again. Forms stay on ${HERE}`; return; } link = null; remote = null; await DB.del("link"); closeModal(); renderHome(); toast("Disconnected. Nothing was deleted."); };
  }
  function busy(t) { const b = $("#busy"); b.hidden = !t; b.querySelector("p").textContent = t || "Making your PDF…"; }
  async function startFiling() {
    try { link = (await DB.get("link")) || null; } catch (e) { link = null; }
    if (link && RENAMED[link.me]) { link.device = String(link.device || "").replace(link.me, nameNow(link.me)); link.me = nameNow(link.me); DB.set("link", link).catch(() => {}); }
    for (const d of docs) if (d.sp && d.sp.by) d.sp.by = nameNow(d.sp.by);
    const wake = async () => { if (!linkOn() || document.hidden) return; if (await refreshRemote(15000)) freshenOpen(); sync(); };
    window.addEventListener("online", wake); window.addEventListener("offline", paintSp);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) wake(); });
    setInterval(() => { if (linkOn() && !document.hidden && docs.some(ready)) sync(); }, 20000);
    return wake;
  }

  /* ---------------- modal / toast ---------------- */
  let onModalClose = null;
  function openModal(title) {
    if (onModalClose) { onModalClose(); onModalClose = null; }
    $("#sheetTitle").textContent = title; const body = $("#sheetBody"); body.innerHTML = ""; $("#sheet").hidden = false; $("#sheet .card > [data-close]").hidden = false; return body;
  }
  function closeModal() {
    try { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); } catch (e) {}
    $("#sheet").hidden = true; if (onModalClose) { onModalClose(); onModalClose = null; }
  }
  let toastTimer;
  function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 4200); }
  function setTool(t) { tool = t; $("#tPen").classList.toggle("on", t === "pen"); $("#tEraser").classList.toggle("on", t === "eraser"); }

  /* ---------------- updates ---------------- */
  // What's new, shown once the first time each version opens. Newest first; keep it short and in Sue's words.
  const WHATS_NEW = [
    ["4.4 · Jan 2, 2027", [
      "Just looking? If you didn't change anything, the button says Close.",
      "Changed something by mistake? Tap Don't save. It asks first, then puts the form back the way it was when you opened it.",
      "Typed the wrong address? Tap the address box on page 1 and fix it. The folder and the PDFs follow, and so does the other form for that house. If it's very close to an address you already have, the app asks if it's the same property.",
      "SharePoint is now called STG Team Files in this app. It's the same place, and it isn't OneDrive.",
    ]],
    ["4.3 · Dec 31, 2026", [
      "Forms can now file themselves in SharePoint, with no Microsoft sign-in. Harry connects each iPad once.",
      "Once connected: Save & exit makes the property's folder and saves the form, photos and PDF there. No signal? It waits, then sends itself.",
      "Two people can work on the same form. Everything is put together, each person in their own colour. If the same box has two answers, it turns gold and you pick.",
    ]],
    ["4.2 · Dec 30, 2026", [
      "Safer saving: if something can't be saved, the top bar says NOT SAVED and the app keeps trying.",
      "Opens right away with weak signal. It no longer waits for the internet.",
      "Photos say Taken only when the real date is known. Otherwise they say Added.",
      "Upgrades or modifications now carries over to Listing Details (page 2).",
      "An answer too long for its box is printed in full at the back of the PDF.",
    ]],
    ["4.1 · Dec 30, 2026", [
      "Page 1: the question now reads \"Have you attempted to sell the home in the past? / Motivation for selling?\"",
      "Page 2: a big open box at the bottom for Upgrades or modifications.",
    ]],
    ["4.0 · Dec 14, 2026", [
      "Listing Details is back, in this app. The start screen has two choices: Marketing Consultation or Listing Details.",
      "Start Listing Details from a consultation (the Start Details button in your list): the property, rooms, photos, inclusions and deficiencies carry over. Check each with the seller.",
      "Listing Details uses the same wording as the consultation, and its last page is Deficiencies & Disclosure.",
      "The top bar's New button now asks which form to start.",
    ]],
    ["3.8 · Dec 14, 2026", [
      "Services & Warranties and Inclusions & Exclusions now come after Systems & Updates, near the end of the consultation.",
      "The old page 3 is gone, so the consultation is one page shorter. Page numbers now count every page, including added ones.",
      "Anything already written in those sections moves with them.",
    ]],
    ["3.7 · Dec 13, 2026", [
      "Systems & Updates is marked Optional at this visit: fill it in if it comes up; full details are confirmed at listing.",
      "New section after Systems: Deficiencies noticed today, with its own photo box. Note anything you see (damage, wear, what the seller mentions).",
      "Every photo now keeps the date and time it was taken. You'll see it under each photo (View or remove photos) and in the PDF.",
    ]],
    ["3.6 · Dec 12, 2026", [
      "Date: a real calendar now (Sun to Sat). Use the arrows to change month; tap the day.",
      "Page 2: Year purchased removed. Services & Warranties moved up to page 2; page 3 is Inclusions & Exclusions.",
      "Systems & Updates now comes after the rooms, with a note that these can be confirmed later, plus a new Known deficiencies box.",
      "Main floor powder is now a printed room on page 5, after Main bath.",
      "Anything you'd already written in those sections moved with them.",
    ]],
    ["3.5 · Dec 8, 2026", [
      "Your consultations list shows each appointment's date, time and place, plus when it was last updated.",
      "The list is grouped: Today & upcoming (soonest first), Past (most recent first), and No appointment date yet.",
    ]],
    ["3.4 · Dec 8, 2026", [
      "Save & exit (top bar, on every page): saves everything and takes you to your list of consultations.",
      "Tap a consultation to open it. It goes straight back to where you stopped.",
      "Switching to another app and back also returns you to the same spot.",
      "The top bar shows ✓ Saved and the time, so you always know it's saved.",
    ]],
    ["3.3 · Dec 8, 2026", [
      "Date (top of page 1): a new consultation starts with today's date. Tap it to change: pick the month and the day; the year is filled in.",
    ]],
    ["3.2 · Dec 8, 2026", []],
    ["3.1 · Dec 8, 2026", [
      "Rooms you add now go right after Additional on page 5, before the notes and photos.",
      "The Additional notes & photos section moves down to follow the last room. Anything written in it moves with it.",
    ]],
    ["3 · Dec 8, 2026", [
      "Apple Pencil: write anywhere on the sheet. A single Pencil tap on a box opens it to type or dictate; a tap on a tick box ticks it.",
      "Finger: tap any box to type or dictate (the 🎤 on the keyboard).",
      "It's now called Marketing Consultation.",
      "Appointment (time / place) and Date are at the top of page 1.",
      "Master is now Primary bedroom; Master bath is Primary ensuite.",
      "Add a room: tap \"+ Add a room\" after the last page. Name it, add size, details and photos.",
      "Page 5: a bigger Additional notes box and an Additional photos box for anything that doesn't fit elsewhere.",
    ]],
  ];

  let updating = false;
  function showUpdateBar() {
    const bar = $("#updbar"); if (!bar || !bar.hidden) return;
    bar.hidden = false;
    bar.onclick = async () => {
      if (cur) { try { await flushInk(); } catch (e) {} if (unsaved && !(await saveAll())) return; }
      bar.textContent = "Updating…"; updating = true;
      const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
      if (reg && reg.waiting) { reg.waiting.postMessage("switch"); setTimeout(() => location.reload(), 4000); } else location.reload();
    };
  }
  function showWhatsNew() {
    let seen = null; try { seen = localStorage.getItem("seen-version"); localStorage.setItem("seen-version", APP_VERSION); } catch (e) { return; }
    if (seen === APP_VERSION) return;
    // everything new since the version she last saw (all of it if she skipped one)
    const upto = WHATS_NEW.findIndex(w => w[0] === seen), items = (upto < 0 ? WHATS_NEW : WHATS_NEW.slice(0, upto)).flatMap(w => w[1]);
    if (!items.length) return;
    const body = openModal(`Updated: Version ${APP_VERSION}`);
    body.innerHTML = `<ul class="news">${items.map(t => `<li>${esc(t)}</li>`).join("")}</ul>`;
    const ok = el("button", "big gold", "Got it"); ok.onclick = closeModal; body.append(ok);
  }

  /* ---------------- the sheet saved by the earlier version ---------------- */
  // Before Dec 8, 2026 this app held one sheet: ink under "strokes", photos under "photo:<room>".
  // It becomes the first saved sheet, exactly as written. The original keys are left untouched.
  async function adoptEarlierSheet() {
    if (await DB.get("earlier-adopted")) return;
    const keys = await DB.keys();
    const ink = await DB.get("strokes");
    const photoKeys = keys.filter(k => String(k).startsWith("photo:"));
    const hasInk = Array.isArray(ink) && ink.some(p => Array.isArray(p) && p.length);
    if (hasInk || photoKeys.length) {
      const id = "earlier", now = Date.now();
      if (hasInk) await DB.set(`d:${id}:ink`, ink);
      for (const k of photoKeys) { const b = await DB.get(k); if (b) await DB.set(`d:${id}:p:${String(k).slice(6)}`, [b]); }
      if (!docs.some(d => d.id === id)) docs.push({ id, type: "sheet", name: "Consultation (started before Dec 8)", created: now, updated: now });
      await saveDocs();
    }
    await DB.set("earlier-adopted", Date.now());
  }

  /* ---------------- boot ---------------- */
  async function init() {
    $("#tPen").onclick = () => setTool("pen");
    $("#tEraser").onclick = () => setTool("eraser");
    $("#tUndo").onclick = undo;
    $("#bSave").onclick = openSaveDialog;
    $("#bExit").onclick = () => saveAndExit(); $("#bDrop").onclick = dontSave;
    $("#spset").onclick = setUp; $("#spme").onclick = linkMenu;
    $("#homeNew").onclick = newSheet;
    $("#homeDetails").onclick = newDetails;
    $("#bNew").onclick = chooseNew;
    document.querySelectorAll("[data-close]").forEach(b => b.onclick = () => { closeModal(); $("#viewer").hidden = true; });
    $("#sheet").addEventListener("click", e => { if (e.target.id === "sheet") closeModal(); });
    const onPicked = async e => {
      const files = [...(e.target.files || [])]; const id = pendingSlot; pendingSlot = null;
      if (!files.length || !id || !cur) return;
      try {
        const blobs = [];
        for (const f of files) {
          const when = (await exifTaken(f)) || (pendingSource === "camera" ? Date.now() : { added: Date.now() });
          const b = await shrink(f); TAKEN.set(b, when); blobs.push(b);
        }
        setPhotos(id, [...(cur.photos[id] || []), ...blobs]);
        offerAnother(id);
      } catch (err) { toast("Couldn't use that photo. Try again."); }
    };
    $("#camInput").addEventListener("change", onPicked);
    $("#libInput").addEventListener("change", onPicked);
    document.addEventListener("keydown", e => { if ((e.metaKey || e.ctrlKey) && e.key === "z" && cur) { e.preventDefault(); undo(); } });
    document.addEventListener("visibilitychange", () => { if (document.hidden) { rememberSpot(true); flushInk(); } });
    window.addEventListener("scroll", () => { if (cur) rememberSpot(false); }, { passive: true });
    window.addEventListener("pagehide", () => { rememberSpot(true); flushInk(); });

    try { docs = (await DB.get("docs")) || []; docsLoaded = true; }
    catch (e) {
      console.warn("storage unavailable", e); document.body.className = "at-home";
      const body = openModal("Couldn't read your saved forms just now");
      body.innerHTML = "<p>Your forms are still on this device. Nothing was changed. This can happen when the iPad has been asleep.</p>";
      const b = el("button", "big gold", "Try again"); b.onclick = () => location.reload(); body.append(b); return;
    }
    const wake = await startFiling();
    try { await adoptEarlierSheet(); } catch (e) { console.warn("earlier sheet not moved", e); }
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
    // didn't Save & exit last time: straight back to that consultation and spot; otherwise the list
    let last = null; try { last = localStorage.getItem("last-doc"); } catch (e) {}
    const start = docs.find(d => d.id === last);
    if (start) { await openDoc(start); wake(); } else showHome();
    showWhatsNew();
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
      // A home-screen app resumes instead of reloading, so check for an update each time it comes back to the front.
      // The new version downloads in full in the background, then waits. The gold bar appears; tapping it switches over.
      const offer = w => { if (!w || !navigator.serviceWorker.controller) return; const ch = new MessageChannel(); ch.port1.onmessage = e => { if (e.data !== BUILD) showUpdateBar(); }; w.postMessage("version", [ch.port2]); };
      navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
        offer(reg.waiting);
        reg.addEventListener("updatefound", () => { const w = reg.installing; if (w) w.addEventListener("statechange", () => { if (w.state === "installed") offer(w); }); });
        document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
      }).catch(() => {});
      navigator.serviceWorker.addEventListener("controllerchange", () => { if (updating) location.reload(); else offer(navigator.serviceWorker.controller); });
    }
  }

  window.__app = { looksLike, get cur() { return cur; }, get docs() { return docs; }, buildPdf, DB, showUpdateBar, openForms, saveAndExit, sync, pack, push, pull, refreshRemote, setUp, get link() { return link; }, get remote() { return remote; }, dirty, inkOut, inkIn, merge3, get colours() { return colours; },
    test: { tap: id => openTextEditor(allFields().find(f => f.id === id)), set: async (id, v) => { setText(allFields().find(f => f.id === id), v); await new Promise(r => setTimeout(r, 150)); }, photo: async (slot, b) => { TAKEN.set(b, Date.now()); addPhoto(slot, b); await new Promise(r => setTimeout(r, 200)); },
      addRoom: async name => { await addRoom(); closeModal(); setRoomName(cur.rooms, name); }, block: id => { const b = blocksGeom(cur.layout, cur.rooms).find(x => x.id === id); return { pageKey: b.pageKey, y: b.card.y }; },
      open: name => openDoc(docs.find(d => d.name === name)), openForm: name => openForm(docs.find(d => d.name === name)), create: createDoc } };   // test hooks (used by the browser tests)
  init();
})();
