# 4.2 -> 4.3: forms go to SharePoint through the relay. Run once from the repo root.
import re
s=open("app.js").read()
def rep(a,b,n=1):
    global s; c=s.count(a); assert c==n,(c,a[:90]); s=s.replace(a,b)
rep('const APP_VERSION = "4.2 · Dec 30, 2026";','const APP_VERSION = "4.3 · Dec 31, 2026";')
rep('const BUILD = "stg-forms-4.2-2026-12-30";','const BUILD = "stg-forms-4.3-2026-12-31";')
# writing keeps its id, author and time when it is moved
s,n=re.subn(r'\{ pts: st\.pts\.map\(','{ ...st, pts: st.pts.map(',s); assert n==6,n
rep('const stroke = { pts: [pt] };','const stroke = { id: newId(), ...byMe(), t: Date.now(), pts: [pt] };')
# who wrote each answer
rep('text: {}, rooms: 0, undo: []','text: {}, who: {}, rooms: 0, undo: []')
rep('''if (tx && typeof tx === "object") cur.text = tx;
''','''if (tx && typeof tx === "object") cur.text = tx;
      cur.who = (await DB.get(`d:${id}:who`)) || {};
      if (stampInk(cur.strokes)) await DB.set(`d:${id}:ink`, cur.strokes);
''')
rep('''list.forEach((b, i) => { if (times[i]) TAKEN.set(b, times[i]); });
      }''','''list.forEach((b, i) => { if (times[i]) TAKEN.set(b, times[i]); });
        const pi = (await DB.get(`d:${id}:pi:${slot}`)) || []; list.forEach((b, i) => PID.set(b, pi[i] || { id: newId() }));
        if (pi.length !== list.length) await DB.set(`d:${id}:pi:${slot}`, list.map(pidOf));
      }''')
rep('''    if (value) cur.text[f.id] = value; else delete cur.text[f.id];
    syncMeta(f.id);''','''    if (value) cur.text[f.id] = value; else delete cur.text[f.id];
    signText(f.id); syncMeta(f.id);''')
rep('''  function setText(f, value,''','''  const signText = id => { if (me()) cur.who[id] = [me(), Date.now()]; };
  function setText(f, value,''')
rep('''      syncMeta(a.id); redrawText(a.pageKey); saveText();''','''      signText(a.id); syncMeta(a.id); redrawText(a.pageKey); saveText();''')
rep('''try { await DB.set(`d:${cur.meta.id}:text`, cur.text); touch();''','''try { await DB.set(`d:${cur.meta.id}:text`, cur.text); await DB.set(`d:${cur.meta.id}:who`, cur.who); touch();''')
rep('await DB.set(`d:${id}:text`, c.text); await DB.set(`d:${id}:ink`, c.strokes);','await DB.set(`d:${id}:text`, c.text); await DB.set(`d:${id}:who`, c.who); await DB.set(`d:${id}:ink`, c.strokes);')
rep('await DB.set(`d:${id}:pt:${slot}`, list.map(stampOf)); }\n      await DB.set("docs"','await DB.set(`d:${id}:pt:${slot}`, list.map(stampOf)); await DB.set(`d:${id}:pi:${slot}`, list.map(pidOf)); }\n      await DB.set("docs"')
rep('await DB.set(`d:${cur.meta.id}:pt:${id}`, list.map(stampOf)); }\n      else { await DB.del(k); await DB.del(`d:${cur.meta.id}:pt:${id}`); }','await DB.set(`d:${cur.meta.id}:pt:${id}`, list.map(stampOf)); await DB.set(`d:${cur.meta.id}:pi:${id}`, list.map(pidOf)); }\n      else { await DB.del(k); await DB.del(`d:${cur.meta.id}:pt:${id}`); await DB.del(`d:${cur.meta.id}:pi:${id}`); }')
rep('await DB.del(`d:${cur.meta.id}:pt:room-${n}`);','await DB.del(`d:${cur.meta.id}:pt:room-${n}`); await DB.del(`d:${cur.meta.id}:pi:room-${n}`);')
# two devices' clocks can differ: a change always counts as newer than what it changed
rep('cur.meta.updated = Date.now(); saveDocs(); }','cur.meta.updated = Math.max(Date.now(), (cur.meta.updated || 0) + 1); saveDocs(); }')
# consultation -> details: the authors come along
rep('if (lText[lf.id]) { text[df.id] = lText[lf.id]; got = true; }','if (lText[lf.id]) { text[df.id] = lText[lf.id]; if (lWho[lf.id]) who[df.id] = lWho[lf.id]; got = true; }')
rep('const text = {}, ink = {}, photos = {}, times = {};','const text = {}, ink = {}, photos = {}, times = {}, who = {}, lWho = (await DB.get(`d:${leadId}:who`)) || {};')
rep('await DB.set(`d:${detailsId}:text`, text); await','await DB.set(`d:${detailsId}:text`, text); await DB.set(`d:${detailsId}:who`, who); await')
# save & exit
rep('''    if (unsaved && !(await saveAll())) return;    // don't leave a form that isn't saved
    await saveDocs(); await leaveDoc();
    try { localStorage.removeItem("last-doc"); } catch (e) {}
    showHome(); toast("Saved. Tap it in your list to open it again.");
  }''','''    if (unsaved && !(await saveAll())) return;    // don't leave a form that isn't saved
    const d = cur.meta, filing = linkOn() && !(d.sp && d.sp.copy);
    if (filing && !hasAddress(d) && skip !== true) { askAddress(no => saveAndExit(no === true)); return; }
    await makePdfFor(); await saveDocs(); await leaveDoc();
    try { localStorage.removeItem("last-doc"); } catch (e) {}
    showHome();
    if (d.sp && d.sp.clash) askClash(d, newerThere(d));
    else toast(!filing || !hasAddress(d) ? "Saved. Tap it in your list to open it again." : navigator.onLine === false ? `Saved on ${HERE}. It goes to SharePoint when you're back online.` : "Saved. It's on its way to SharePoint.");
  }''')
rep('async function saveAndExit() {','async function saveAndExit(skip) {')
rep('$("#bExit").onclick = saveAndExit;','$("#bExit").onclick = () => saveAndExit();\n    $("#spset").onclick = setUp; $("#spme").onclick = linkMenu;')
rep('renderHome(); window.scrollTo({ top: 0 }); }','renderHome().then(() => { if (linkOn()) refreshRemote(15000).then(sync); }); window.scrollTo({ top: 0 }); }')
# the list
rep('` : ""}</small>`);\n          open.onclick = () => openDoc(d);\n          const go = el("button", "fgo", "Open"); go.onclick = () => openDoc(d);','` : ""}</small>${spHtml(d)}`);\n          open.onclick = () => openForm(d);\n          const go = el("button", "fgo", "Open"); go.onclick = () => openForm(d);')
rep('<small>Last updated ${fmtDate(d.updated)}${stopped}</small>`);\n        open.onclick = () => openDoc(d);\n        const go = el("button", "fgo", "Open"); go.onclick = () => openDoc(d);','<small>Last updated ${fmtDate(d.updated)}${stopped}</small>${spHtml(d)}`);\n        open.onclick = () => openForm(d);\n        const go = el("button", "fgo", "Open"); go.onclick = () => openForm(d);')
rep('${lead ? `From the consultation: ${esc(lead.name || "Untitled")}` : "Started on its own"}','${lead ? `From the consultation: ${esc(lead.name || "Untitled")}` : d.leadId ? "Started from a consultation" : "Started on its own"}')
rep('if (ver) ver.textContent = "Version " + APP_VERSION;','if (ver) ver.textContent = "Version " + APP_VERSION;\n    renderRemote(); paintSp();')
rep('if (existing) { openDoc(existing); toast(','if (existing) { openForm(existing); toast(')
rep('    docs.push(meta); await saveDocs(); await leaveDoc(); await openDoc(meta);','    if (linkOn()) meta.sp = { rev: 0 };\n    docs.push(meta); await makePdfFor(); await saveDocs(); await leaveDoc(); await openDoc(meta);')
# delete: only the copy here
rep('''from this iPad. It can't be undone. Save the PDF first if you need it.</p>`;''','''from ${HERE}. ${d.sp && d.sp.rev ? `The copy in SharePoint stays${linkOn() && dirty(d) ? ", but your latest changes haven't gone there yet" : ""}.` : "It can't be undone. Save the PDF first if you need it."}</p>`;''')
rep('from this iPad. The','from this iPad. The',s.count('from this iPad. The'))
# PDF button when connected
rep('body.innerHTML = `<p>Tap <b>Share / Save</b>, then <b>Save to Files</b> and pick the SharePoint folder.</p>`;','body.innerHTML = linkOn() ? `<p>Email it, print it or save a copy. <b>Save &amp; exit</b> already puts one in SharePoint.</p>` : `<p>Tap <b>Share / Save</b>, then <b>Save to Files</b> and pick the SharePoint folder.</p>`;')
s=s.replace('$("#busy").hidden = false;','busy("Making your PDF…");').replace('$("#busy").hidden = true;','busy(false);')
# news
rep('''  const WHATS_NEW = [
''','''  const WHATS_NEW = [
    ["4.3 · Dec 31, 2026", [
      "Forms can now file themselves in SharePoint, with no Microsoft sign-in. Harry connects each iPad once.",
      "Once connected: Save & exit makes the property's folder and saves the form, photos and PDF there. No signal? It waits, then sends itself.",
    ]],
''')
# start
rep('    try { await adoptEarlierSheet(); }','    const wake = await startSharePoint();\n    try { await adoptEarlierSheet(); }')
rep('if (start) await openDoc(start); else showHome();\n','if (start) { await openDoc(start); wake(); } else showHome();\n')
rep('openForms, saveAndExit };','openForms, saveAndExit, sync, pack, push, pull, refreshRemote, setUp, get link() { return link; }, get remote() { return remote; }, dirty, inkOut, inkIn };')
part=open("tools/sharepoint.part.js").read()
a='  /* ---------------- modal / toast ---------------- */\n'; rep(a,part+a)
open("app.js","w").write(s)

h=open("index.html").read()
def hr(a,b):
    global h; assert h.count(a)==1,a[:60]; h=h.replace(a,b)
hr('''  <div id="list"></div>
''','''  <div id="spbar" class="spbar" hidden><span id="spmsg"></span><button id="spmore" hidden></button><button id="spme" class="spme" aria-label="Your name and SharePoint settings"></button></div>
  <div id="list"></div>
  <div id="remote"></div>
  <p id="spfoot" class="spfoot" hidden>SharePoint: not connected <button id="spset">Set up</button></p>
''')
open("index.html","w").write(h)
c=open("app.css").read()+'''
/* 4.3: SharePoint */
.spbar { display: flex; align-items: center; gap: 10px; background: #fff; border-radius: 12px; padding: 10px 12px 10px 14px; margin: 0 0 12px; font-size: 15px; box-shadow: 0 1px 6px rgba(27,42,73,.1); border-left: 5px solid #3D8B5F; }
.spbar[hidden], .sp[hidden], .spfoot[hidden], .spbar button[hidden] { display: none; }
.spbar.busy, .spbar.wait { border-left-color: var(--gold); } .spbar.warn { border-left-color: #A12A2A; }
#spmsg { flex: 1; line-height: 1.35; }
.spbar button { min-height: 44px; border-radius: 10px; border: 1.5px solid var(--line); background: #fff; padding: 0 14px; font-size: 14.5px; font-weight: 600; color: var(--navy); }
.spbar .spme::after { content: " ▾"; color: var(--muted); }
#list .fopen .sp, .sp { font-size: 13.5px; font-weight: 600; color: var(--muted); display: inline-flex; align-items: center; gap: 7px; margin-top: 2px; }
.sp::before { content: ""; width: 9px; height: 9px; border-radius: 50%; background: #A9B1BE; flex: none; }
.sp.ok { color: #2F6F4B; } .sp.ok::before { background: #3D8B5F; }
.sp.wait::before, .sp.busy::before { background: var(--gold); } .sp.new { color: #1F5FA8; } .sp.new::before { background: #1F5FA8; }
.sp.warn { color: #A12A2A; } .sp.warn::before { background: #A12A2A; }
#remote { display: flex; flex-direction: column; gap: 10px; margin-top: 10px; } #remote h3.group { margin: 18px 4px 2px; font-size: 14px; letter-spacing: .6px; text-transform: uppercase; color: var(--muted); }
#remote h3.group span { background: #DDE2EA; color: var(--navy); border-radius: 10px; padding: 1px 8px; margin-left: 6px; font-size: 12px; }
#remote .frow { background: #fff; border-radius: 14px; padding: 8px; box-shadow: 0 1px 6px rgba(27,42,73,.1); } #remote .fopen { border: 0; padding: 8px 10px; gap: 4px; }
.spfoot { text-align: center; font-size: 14px; color: var(--muted); margin: 26px 0 0; } .spfoot button { min-height: 44px; border: 0; background: none; color: #1F5FA8; font-weight: 700; padding: 0 10px; }
textarea.code { width: 100%; font: 14px/1.5 ui-monospace, Menlo, monospace; padding: 12px; border: 1.5px solid var(--line); border-radius: 12px; color: var(--navy); background: #F7F8FA; resize: none; word-break: break-all; -webkit-user-select: text; user-select: text; }
.sendlist { max-height: 42vh; overflow: auto; margin: 0; } .choice:disabled { opacity: .55; }
.sendlist .choice.sel::after { content: "✓"; float: right; color: var(--gold); font-weight: 800; margin-top: -20px; }
'''
open("app.css","w").write(c)
w=open("sw.js").read(); assert "stg-forms-4.2-2026-12-30" in w; open("sw.js","w").write(w.replace("stg-forms-4.2-2026-12-30","stg-forms-4.3-2026-12-31"))
