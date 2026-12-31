# Browser rehearsal of 4.3: two devices, one stand-in SharePoint. Needs: static server on 8791 (repo root), node relay/dev-server.mjs on 8792.
import asyncio, json, urllib.request, urllib.parse, sys, re
from playwright.async_api import async_playwright
R="http://localhost:8792"; OUT="/tmp/v43"; fails=[]
def ctl(c, v=None, body=None):
    u=f"{R}/ctl/{c}"+(f"?v={urllib.parse.quote(v)}" if v is not None else ""); return urllib.request.urlopen(urllib.request.Request(u, data=body.encode() if body else None)).read().decode("utf8","replace")
def ok(c, m): print(("ok    " if c else "FAIL  ")+m); (None if c else fails.append(m))
P1="01 LEADS & CMAs / 73 Cornell Park Ave, Markham"
PHOTO="""async (color) => { const c=document.createElement('canvas'); c.width=640;c.height=480; const g=c.getContext('2d'); g.fillStyle=color; g.fillRect(0,0,640,480); g.fillStyle='#fff'; g.font='40px Arial'; g.fillText(color,40,80); return await new Promise(r=>c.toBlob(r,'image/jpeg',.8)); }"""
async def device(b, name, **kw):
    ctx=await b.new_context(viewport=kw.get("vp",{"width":1024,"height":1366}), has_touch=True, user_agent=kw.get("ua"), service_workers="block")
    pg=await ctx.new_page(); pg.errs=[]; pg.on("pageerror", lambda e: pg.errs.append(str(e)))
    await pg.goto("http://localhost:8791/relay/package.json"); await pg.evaluate("localStorage.setItem('test-relay','http://localhost:8792/v1'); localStorage.setItem('seen-version','4.3 · Dec 31, 2026')")
    await pg.goto("http://localhost:8791/"); await pg.wait_for_timeout(700); pg.ctx=ctx; return pg
devices={}
async def connect(pg, person):
    await pg.locator("#spset").click(); await pg.locator("#sheetBody .rchoice", has_text=person).click(); await pg.wait_for_selector("textarea.code")
    await pg.screenshot(path=OUT+"-code.png"); code=await pg.locator("textarea.code").input_value(); n,h=code.rsplit(": ",1)
    await pg.locator("#sheetBody button", has_text="Connect").click(); await pg.wait_for_timeout(500)
    early=await pg.locator("#sheetBody").inner_text()
    devices[n]=h; ctl("devices", body=json.dumps(devices)); await pg.locator("#sheetBody button", has_text="Connect").click(); await pg.wait_for_timeout(700); return code, early
async def new(pg, addr, kind="#homeNew"):
    await pg.locator(kind).click(); await pg.locator("#pname").fill(addr); await pg.locator("#sheetBody button", has_text="Start").click(); await pg.wait_for_timeout(900)
async def pen(pg, key, pts):
    await pg.evaluate("""async ([key, pts]) => { const c=document.querySelector(`.page[data-key="${key}"] canvas.ink`); c.scrollIntoView({block:'center'}); const r=c.getBoundingClientRect(); const f=(t,[x,y])=>c.dispatchEvent(new PointerEvent(t,{pointerType:'pen',pointerId:7,button:t==='pointermove'?-1:0,pressure:.6,clientX:r.left+x/816*r.width,clientY:r.top+y/1056*r.height,bubbles:true,cancelable:true})); f('pointerdown',pts[0]); await new Promise(z=>setTimeout(z,420)); pts.slice(1).forEach(p=>f('pointermove',p)); f('pointerup',pts[pts.length-1]); await new Promise(z=>setTimeout(z,800)); }""", [key, pts])
async def setf(pg, fid, v):
    await pg.evaluate("""async ([id,v]) => { const T=window.__app; await T.test.set(id,v); }""", [fid, v])
async def photo(pg, slot, color):
    await pg.evaluate(f"async ([s,c]) => {{ const b=await ({PHOTO})(c); await window.__app.test.photo(s,b); }}", [slot,color])
async def exit(pg, wait=2500): await pg.locator("#bExit").click(); await pg.wait_for_selector("#home", state="visible", timeout=30000); await pg.wait_for_timeout(wait)
row=lambda pg,t: pg.locator("#list .frow", has_text=t).first
async def main():
  async with async_playwright() as p:
    b=await p.chromium.launch()
    IPAD="Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1"
    sue=await device(b,"sue",ua=IPAD)
    # not connected: exactly as before
    ok(await sue.locator("#spbar").is_hidden() and "not connected" in await sue.locator("#spfoot").inner_text(), "not connected: only a small line at the bottom")
    await new(sue,"9 Old Form Rd, Markham"); await setf(sue,"bedrooms","3"); await exit(sue,400)
    await new(sue,""); await exit(sue,400)
    ok(json.loads(ctl("log"))==[], "not connected: nothing is ever sent"); await sue.screenshot(path=OUT+"-0-notconnected.png"); ok(await sue.locator("#list .sp:visible").count()==0,"not connected: no SharePoint marks on the list")
    await sue.locator("#spset").click(); await sue.wait_for_timeout(200); await sue.screenshot(path=OUT+"-1-who.png"); await sue.locator("#sheet [data-close]").first.click()
    code,early=await connect(sue,"Sue"); ok("Not added yet" in early, "code not added yet: says so"); ok(re.search(r"^Sue's iPad: [0-9a-f]{64}$",code) is not None,"setup code: "+code[:24]+"…")
    key=await sue.evaluate("__app.link.key"); ok(key not in code,"the key itself is never shown")
    ok("Which of the forms" in await sue.locator("#sheetBody").inner_text(),"asks which existing forms to send"); await sue.screenshot(path=OUT+"-2-choose.png")
    ok(await sue.locator(".sendlist .choice[disabled]").count()==1,"a form without an address can't be sent yet")
    await sue.locator("#sheetBody button", has_text="Send 1 form").click(); await sue.wait_for_timeout(5000)
    ok("01 LEADS & CMAs / 9 Old Form Rd, Markham / 1 Consultation & CMA / 9 Old Form Rd, Markham - Marketing Consultation.pdf" in json.loads(ctl("ls")),"existing form sent, with its PDF")
    # a new consultation, all kinds of content
    await new(sue,"73 Cornell Park Ave, Markham"); await setf(sue,"seller-name-s","Pat Morgan"); await setf(sue,"appointment-time-place","10am at the house")
    await pen(sue,"f0",[[200,300],[260,320],[320,300]]); await photo(sue,"kitchen","red"); await photo(sue,"kitchen","green")
    await sue.evaluate("__app.test.addRoom('Den / office')"); await sue.wait_for_timeout(500)
    geo=await sue.evaluate("__app.test.block('notes')"); await pen(sue,geo["pageKey"],[[200,geo["y"]+60],[260,geo["y"]+70],[330,geo["y"]+60]])
    before=await sue.evaluate("JSON.stringify([__app.cur.text, __app.cur.rooms, Object.entries(__app.cur.strokes).filter(e=>e[1].length).map(([k,l])=>[k,l.map(s=>s.pts.map(p=>[Math.round(p[0]),Math.round(p[1])]))]).sort()])")
    await exit(sue,3500); L=json.loads(ctl("ls"))
    ok(all(f"{P1} / {s}" in L for s in ["1 Consultation & CMA","2 Listing","3 Photos & Marketing","4 Offers & Closing"]),"Save & exit: folder and four subfolders")
    ok(f"{P1} / 1 Consultation & CMA / 73 Cornell Park Ave, Markham - Marketing Consultation.pdf" in L,"Save & exit: PDF in subfolder 1"); ok(sum("photo-" in x and "73 Cornell" in x for x in L)==2,"Save & exit: both photos")
    st=await row(sue,"73 Cornell").locator(".sp").inner_text(); ok("In SharePoint" in st and "Sue" in st,"list says: "+st); await sue.screenshot(path=OUT+"-3-home.png")
    ctl("log"); await row(sue,"73 Cornell").locator(".fgo").click(); await sue.wait_for_timeout(1200); await exit(sue,1500); ok(not any(x.startswith("PUT") for x in json.loads(ctl("log"))),"opened and closed without changes: nothing sent")
    # second device
    kin=await device(b,"kin",vp={"width":1360,"height":900}); await connect(kin,"Kinnaly"); await kin.wait_for_timeout(500)
    ok("73 Cornell Park Ave, Markham" in await kin.locator("#remote").inner_text(),"Kinnaly sees Sue's forms: "+(await kin.locator("#remote").inner_text()).replace("\n"," | ")[:150]); await kin.screenshot(path=OUT+"-4-kinnaly.png")
    await kin.locator("#remote .frow", has_text="73 Cornell").locator(".fgo").click(); await kin.wait_for_timeout(2500)
    after=await kin.evaluate("JSON.stringify([__app.cur.text, __app.cur.rooms, Object.entries(__app.cur.strokes).filter(e=>e[1].length).map(([k,l])=>[k,l.map(s=>s.pts.map(p=>[Math.round(p[0]),Math.round(p[1])]))]).sort()])")
    ok(json.loads(before)==json.loads(after),"opens on her laptop with the same answers, rooms and handwriting"); ok(await kin.evaluate("(__app.cur.photos.kitchen||[]).length")==2,"with both photos")
    ok(await kin.evaluate("__app.cur.who['seller-name-s'][0]==='Sue' && Object.values(__app.cur.strokes).flat().every(s=>s.by==='Sue'&&s.id&&s.t)"),"each answer and stroke knows Sue wrote it")
    await setf(kin,"bedrooms","4"); await kin.evaluate("__app.test.addRoom('Garage')"); await kin.wait_for_timeout(400); await exit(kin,3500)
    ok("Kinnaly" in await row(kin,"73 Cornell").locator(".sp").inner_text(),"Kinnaly's change saved")
    # Sue opens it again: Kinnaly's change comes first
    await sue.evaluate("__app.refreshRemote(5000)"); await sue.wait_for_timeout(300); ok("Newer version from Kinnaly" in await row(sue,"73 Cornell").locator(".sp").inner_text(),"Sue's list shows Kinnaly's newer version"); await sue.screenshot(path=OUT+"-5-newer.png")
    await row(sue,"73 Cornell").locator(".fgo").click(); await sue.wait_for_timeout(2500); ok(await sue.evaluate("__app.cur.text.bedrooms==='4' && __app.cur.rooms===2 && __app.cur.photos.kitchen.length===2"),"opening it brings in Kinnaly's change")
    # both change it
    await setf(sue,"baths","3"); await kin.evaluate("__app.refreshRemote(5000)"); await row(kin,"73 Cornell").locator(".fgo").click(); await kin.wait_for_timeout(1200); await setf(kin,"baths","2.5"); await exit(kin,3000)
    await exit(sue,2500); t=await row(sue,"73 Cornell").locator(".sp").inner_text(); ok("Kinnaly also changed this" in t,"both changed it: "+t)
    f=lambda: json.loads(ctl("file",[x for x in json.loads(ctl("ls")) if x.startswith(P1) and x.endswith("form.json")][0])); ok(f()["text"]["baths"]=="2.5","Kinnaly's copy was not overwritten")
    await row(sue,"73 Cornell").locator(".fgo").click(); await sue.wait_for_timeout(1500); ok("also changed this form" in await sue.locator("#sheetTitle").inner_text(),"Sue is asked which one to use"); await sue.screenshot(path=OUT+"-6-choose.png")
    await sue.locator("#sheetBody button", has_text="Open Kinnaly's version").click(); await sue.wait_for_timeout(2500); ok(await sue.evaluate("__app.cur.text.baths")=="2.5","opens Kinnaly's"); await exit(sue,1200)
    ok(await sue.evaluate("(async()=>{const d=__app.docs.find(d=>/my copy/.test(d.name)); return (await __app.DB.get('d:'+d.id+':text')).baths})()")=="3","Sue's own version is kept as a copy"); ok("Your copy" in await row(sue,"(my copy)").locator(".sp").inner_text(),"and is not sent")
    # use mine
    await row(sue,"73 Cornell").locator(".fgo").first.click() if False else None
    await sue.evaluate("__app.test.open('73 Cornell Park Ave, Markham')"); await sue.wait_for_timeout(1200); await setf(sue,"baths","5"); await kin.evaluate("__app.refreshRemote(5000)"); await kin.evaluate("__app.test.open('73 Cornell Park Ave, Markham')"); await kin.wait_for_timeout(1500); await setf(kin,"baths","6"); await exit(kin,2500); await exit(sue,2500)
    await sue.evaluate("__app.test.openForm('73 Cornell Park Ave, Markham')"); await sue.wait_for_timeout(1200); await sue.locator("#sheetBody button", has_text="Use mine instead").click(); await sue.wait_for_timeout(3500); ok(f()["text"]["baths"]=="5","'Use mine instead' replaces it"); 
    # no signal
    await sue.ctx.set_offline(True); await new(sue,"5 Offline Lane, Markham"); await photo(sue,"kitchen","blue"); await exit(sue,1500); t=await sue.locator("#spmsg").inner_text(); ok("No connection" in t and "1 form waiting" in t,"no signal: "+t); await sue.screenshot(path=OUT+"-7-offline.png")
    await sue.ctx.set_offline(False); await sue.wait_for_timeout(5000); ok(any("5 Offline Lane, Markham - Marketing Consultation.pdf" in x for x in json.loads(ctl("ls"))),"signal back: it sends itself")
    # drops half way through photos, then the page is closed and reopened
    await new(sue,"6 Dropped St, Markham"); await photo(sue,"kitchen","navy"); await photo(sue,"living","teal"); ctl("down","PUT .*/photos/"); await exit(sue,2500); ok("No connection" in await sue.locator("#spmsg").inner_text(),"dropped during photos: "+await row(sue,"6 Dropped").locator(".sp").inner_text())
    ctl("down",""); await sue.reload(); await sue.wait_for_timeout(4500); L=json.loads(ctl("ls")); ok(sum("6 Dropped" in x and "photo-" in x for x in L)==2 and any("6 Dropped" in x and x.endswith(".pdf") for x in L),"app reopened: photos and PDF finish")
    # reply lost after SharePoint saved it
    await sue.evaluate("__app.test.open('6 Dropped St, Markham')"); await sue.wait_for_timeout(900); await setf(sue,"bedrooms","2")
    # folder moved, typo, deleted
    ctl("move","73 Cornell Park Ave, Markham"); await exit(sue,2500); await sue.evaluate("__app.test.open('73 Cornell Park Ave, Markham')"); await sue.wait_for_timeout(900); await setf(sue,"bedrooms","7"); await exit(sue,3000); L=json.loads(ctl("ls")); ok(not any(x.startswith(P1) for x in L) and any(x.startswith("02 ACTIVE LISTINGS / 73 Cornell") for x in L),"folder moved to 02: saves there")
    ctl("remove","6 Dropped St, Markham"); await sue.evaluate("__app.test.open('6 Dropped St, Markham')"); await sue.wait_for_timeout(900); await setf(sue,"bedrooms","8"); await exit(sue,3500); L=json.loads(ctl("ls")); ok(sum("6 Dropped" in x and "photo-" in x for x in L)==2 and any("6 Dropped" in x and x.endswith(".pdf") for x in L),"folder deleted in SharePoint, then edited: filed again with its photos")
    ctl("wipe-list"); await sue.evaluate("__app.test.open('5 Offline Lane, Markham')"); await sue.wait_for_timeout(900); await setf(sue,"bedrooms","1"); await exit(sue,3500); ok("In SharePoint" in await row(sue,"5 Offline").locator(".sp").inner_text(),"list file deleted by mistake: carries on")
    # address missing
    await sue.evaluate("__app.test.create('sheet','')"); await sue.wait_for_timeout(900); await setf(sue,"seller-name-s","No Address"); await sue.locator("#bExit").click(); await sue.wait_for_timeout(400); ok("address" in (await sue.locator("#sheetTitle").inner_text()).lower(),"no address: asks for it"); await sue.screenshot(path=OUT+"-8-address.png")
    await sue.locator("#pname").fill("8 Asked Ave, Markham"); await sue.locator("#sheetBody button", has_text="Save").click(); await sue.wait_for_selector("#home",state="visible"); await sue.wait_for_timeout(3500); ok(any("8 Asked Ave" in x and x.endswith(".pdf") for x in json.loads(ctl("ls"))),"address given: filed")
    # details from the consultation
    await sue.locator("#list .frow", has_text="8 Asked").locator(".fdet").click(); await sue.wait_for_timeout(1500); await exit(sue,3500); ok("01 LEADS & CMAs / 8 Asked Ave, Markham / 2 Listing / 8 Asked Ave, Markham - Listing Details.pdf" in json.loads(ctl("ls")),"Listing Details goes in subfolder 2 of the same folder")
    # delete here only; reopen from SharePoint
    await sue.evaluate("__app.refreshRemote(5000)"); await row(sue,"9 Old Form").locator(".fdel").click(); txt=await sue.locator("#sheetBody").inner_text(); await sue.locator("#sheetBody button", has_text="Delete").click(); await sue.wait_for_timeout(500); ok("copy in SharePoint stays" in txt,"delete says the SharePoint copy stays")
    # switched off
    devices.pop("Sue's iPad"); ctl("devices",body=json.dumps(devices)); await sue.evaluate("__app.test.open('8 Asked Ave, Markham')"); await sue.wait_for_timeout(900); await setf(sue,"bedrooms","9"); await exit(sue,1500); t=await sue.locator("#spmsg").inner_text(); ok("switched off" in t and "waiting" in t,"device switched off: "+t)
    ok(not sue.errs and not kin.errs,"no errors in the app "+str((sue.errs+kin.errs)[:3])); await b.close()
  print("\nALL PASSED" if not fails else f"\n{len(fails)} FAILED: "+"; ".join(fails))
asyncio.run(main())
