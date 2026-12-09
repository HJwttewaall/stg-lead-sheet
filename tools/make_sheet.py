"""Generate Sue's Marketing Consultation sheet (her original Listing Lead Sheet, updated Dec 8, 2026).

Writes consult-page-N.png (2x) and consult-layout.json (1x sheet units) into OUT.
Usage: python3 make_sheet.py /path/to/stg-lead-sheet
"""
import asyncio, json, re, sys
from playwright.async_api import async_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else "."
PREFIX = "consult-"

def slug(s):
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", s.lower())).strip("-")

def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;")

# ---------------- builders ----------------
def box(label, lines=1, w=None, fid=None):
    fid = fid or slug(label)
    h = 40 if lines <= 1 else 32 * lines + 2
    rules = "".join(f'<i class="rule" style="top:{32*k}px"></i>' for k in range(1, lines)) if lines > 1 else ""
    st = f'style="flex:0 0 {w}px"' if w else ""
    return (f'<div class="fld" {st}><div class="lbl">{esc(label)}</div>'
            f'<div class="box" data-id="{fid}" data-kind="text" data-lines="{lines}" data-label="{esc(label)}" style="height:{h}px">{rules}</div></div>')

def choice(label, options, w=None, fid=None):
    fid = fid or slug(label)
    st = f'style="flex:0 0 {w}px"' if w else ""
    return (f'<div class="fld" {st}><div class="lbl">{esc(label)} <span class="arw">▾</span></div>'
            f'<div class="box" data-id="{fid}" data-kind="choice" data-lines="1" data-label="{esc(label)}" '
            f'data-options="{esc("|".join(options))}" style="height:40px"></div></div>')

def checks(label, options, w=None, fid=None, inline_label=True):
    """A labelled group of tick boxes. Each option is its own field."""
    base = fid or slug(label)
    st = f'style="flex:0 0 {w}px"' if w else ""
    items = "".join(
        f'<span class="opt"><span class="cb" data-id="{base}-{slug(o)}" data-kind="check" data-lines="0" '
        f'data-label="{esc(label)}: {esc(o)}"></span>{esc(o)}</span>' for o in options)
    lab = f'<div class="lbl">{esc(label)}</div>' if label else ""
    return f'<div class="fld" {st}>{lab}<div class="opts">{items}</div></div>'

def tickrows(label, rows, fid):
    """Sub-heading plus rows of tick boxes (inclusions)."""
    out = f'<div class="sublbl">{esc(label)}</div>'
    for r in rows:
        out += '<div class="opts tight">' + "".join(
            f'<span class="opt"><span class="cb" data-id="{fid}-{slug(o)}" data-kind="check" data-lines="0" '
            f'data-label="{esc(label.title())}: {esc(o)}"></span>{esc(o)}</span>' for o in r) + "</div>"
    return out

def row(*cells):
    return '<div class="row">' + "".join(cells) + "</div>"

def section(title):
    return f'<div class="sec">{esc(title)}</div>'

def hint(t):
    return f'<div class="hint">{esc(t)}</div>'

def header(title):
    return (f'<div class="hdr"><h1><span class="tt">{esc(title)}</span></h1>'
            f'<div class="sub">Susan Taylor Real Estate Group</div></div>')

ROOMS = ["Kitchen", "Breakfast area", "Living", "Dining", "Family", "Master", "Master bath", "Bed #2",
         "Bed #3", "Bed #4", "Main bath", "Basement", "Laundry", "Backyard", "Additional"]

def rooms(names, start_index, top):
    out = ""
    for i, name in enumerate(names):
        rid = slug(name.replace("#", ""))
        y = top + i * 97
        bg = "beige" if (start_index + i) % 2 == 0 else ""
        out += (f'<div class="room {bg}" style="top:{y}px">'
                f'<div class="rname">{esc(name)}</div><div class="lbl rl">Dimensions</div>'
                f'<div class="box rsize" data-id="{rid}-size" data-kind="text" data-lines="1" data-label="{esc(name)}: dimensions"></div>'
                f'<div class="box rdet" data-id="{rid}-details" data-kind="text" data-lines="2" data-label="{esc(name)}: details"><i class="rule" style="top:42px"></i></div>'
                f'<div class="slotbox" data-slot="{rid}" data-room="{esc(name)}"></div></div>')
    return out

# ---------------- the pages ----------------
P = []

# Page 1: the sellers
P.append(header("Marketing Consultation") + section("Seller & Property") +
    row(box("Seller name(s)"), box("Consultation date & time", w=250)) +
    row(box("Property address")) +
    row(checks("Are you the only person on title?", ["Yes", "No"], w=230, fid="only-on-title"), box("Who else is on title?")) +
    row(checks("Do you live in the property now?", ["Yes", "No"], w=230, fid="live-in-property"), box("If no, where?")) +
    row(box("Is this a revenue property?"), box("Tenant occupied?"), box("Leased? (term / end date)")) +
    row(box("Ownership notes (names on title, occupancy, financing)", lines=2)) +
    row(box("Owner's mailing address")) +
    row(box("Home #"), box("Work #"), box("Mobile #")) +
    row(box("Email #1"), box("Email #2")) +
    section("About the Sale") +
    row(box("Have you attempted to sell the home in the past?")) +
    row(box("How did you hear of us?"), box("If referral, who?")))

# Page 2: the sale (cont.) + property details + systems
P.append(
    row(box("Where are you planning to move?"), box("Are you deciding immediately?")) +
    row(box("How long ago did you purchase the property?"), box("Possible selling price? $")) +
    row(box("Is there currently financing on the property?"), box("If yes, mortgage remaining (approx.)")) +
    row(box("Are you interviewing any other realtors?")) +
    section("Property Details") +
    row(box("Style"), box("Age of home", w=170), box("If under 7 years, builder's name")) +
    row(box("Condo complex / community name")) +
    row(box("Approx. size (sq. ft.)", w=170), choice("Sq. ft. source", ["MPAC", "Owner", "Plans", "Estimate", "Other"], w=200),
        box("# Bedrooms"), box("# Baths")) +
    row(box("Garage"), box("Additional parking space")) +
    row(box("Basement (bath / bedroom / rec room)"), box("Fireplace", w=230)) +
    row(box("Property taxes / year"), checks("Survey?", ["Yes", "No"], w=230, fid="survey")) +
    section("Systems & Updates (approximate years are fine)") +
    row(box("Furnace: age / year last replaced"), choice("Furnace: owned or rented?", ["Owned", "Rented", "Rent-to-own", "Other"], w=250)) +
    row(box("Hot water tank: age / year last replaced"), choice("Hot water tank: owned or rented?", ["Owned", "Rented", "Rent-to-own", "Other"], w=250)) +
    row(box("A/C: age / year last replaced"), choice("A/C: owned or rented?", ["Owned", "Rented", "Rent-to-own", "Other"], w=250)))

# Page 3: systems (cont.) + services & warranties
P.append(
    row(box("If rented: monthly cost & contract company (furnace / hot water tank / A/C)")) +
    row(box("When was the plumbing last replaced / updated?"), box("When was the electrical last updated?")) +
    row(box("Age of the roof"), box("Age of the windows")) +
    row(box("Recent updates / renovations in the past 5 years (what, when, approx. cost)", lines=4)) +
    section("Services & Warranties") +
    row(box("Any services already paid for this year? (e.g. lawn care, snow removal, pest control)", lines=3)) +
    row(box("Any transferable warranties? (roof, windows, appliances, furnace, etc.)", lines=3)))

# Page 4: inclusions & exclusions + showing preferences
P.append(section("Inclusions & Exclusions") +
    hint("Tick what is staying with the property. Confirm appliances, window coverings and light fixtures.") +
    tickrows("Appliances", [["Fridge", "Stove", "Built-in dishwasher", "Microwave / hood fan", "Washer", "Dryer"]], "appliances") +
    tickrows("Fixtures & systems", [["Light fixtures (ELF)", "Window coverings", "Alarm system", "Garage door opener + remotes"],
                                    ["Central vac"]], "fixtures") +
    tickrows("Extras", [["Humidifier", "Water softener / purifier", "Gas BBQ hook-up"]], "extras") +
    row(box("Other items staying", lines=4), box("Items leaving (exclusions)", lines=4),
        box("Furniture negotiable (e.g. pool table)", lines=4)) +
    section("Showing Preferences") +
    row(checks("Best days", ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], fid="best-days")) +
    row(checks("Best times", ["Morning", "Midday", "Afternoon", "Evening"], fid="best-times"),
        choice("Notice needed", ["None", "1 hour", "2 hours", "4 hours", "24 hours", "Other"], w=200)) +
    row(checks("Lockbox OK?", ["Yes", "No"], w=230, fid="lockbox-ok"),
        checks("Seller home during showings?", ["Yes", "No", "Sometimes"], fid="seller-home")) +
    row(box("Pets (where / instructions)"), box("Alarm / access instructions")) +
    row(box("Anything else the team should know?", lines=2)))

# Pages 5-6: rooms
P.append(section("About the Property: Rooms") +
    hint("Room dimensions and details (flooring, features, recent updates). Tap a photo box to add pictures.") +
    rooms(ROOMS[:8], 0, 98))
P.append(section("About the Property: Rooms (continued)") + rooms(ROOMS[8:], 8, 82) +
    '<div style="position:absolute;left:48px;right:48px;top:767px">' + section("Notes") +
    row(box("Additional notes", lines=4, fid="notes")) + "</div>")

CSS = """
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:"Liberation Sans",Arial,sans-serif;color:#1B2A49;background:#fff}
.page{width:816px;height:1056px;position:relative;padding:48px 48px 0;overflow:hidden;background:#fff}
.hdr{background:#1B2A49;height:93px;border-bottom:4px solid #B8903A;padding:20px 20px 0}
.hdr h1{font-family:"Liberation Serif","Times New Roman",serif;font-weight:bold;font-size:28px;letter-spacing:1px;color:#fff;line-height:34px;text-transform:uppercase;white-space:nowrap}
.hdr .sub{color:#B8903A;font-size:13px;margin-top:4px}
.sec{height:28px;background:#1B2A49;border-left:8px solid #B8903A;color:#fff;font-weight:bold;font-size:11.5px;letter-spacing:1px;padding-left:12px;line-height:28px;margin-top:15px;text-transform:uppercase}
.page>.sec:first-child{margin-top:0}
.row{display:flex;gap:13px}
.fld{flex:1;min-width:0}
.lbl{font-weight:bold;font-size:9.5px;letter-spacing:.4px;color:#5A6478;text-transform:uppercase;margin-top:9px;height:14px;line-height:14px;white-space:nowrap;overflow:hidden}
.arw{font-family:"DejaVu Sans";font-size:9px}
.box{border:1px solid #B9BFC9;border-radius:4px;position:relative;background:#fff;height:40px}
.rule{position:absolute;left:9px;right:9px;height:1px;background:#E3E6EB}
.opts{display:flex;align-items:center;gap:17px;height:40px;white-space:nowrap}
.opts.tight{height:29px}
.opt{display:flex;align-items:center;font-size:13px;color:#1B2A49}
.cb{width:21px;height:21px;border:1px solid #8C96A8;border-radius:3px;margin-right:8px;background:#fff;flex:0 0 21px}
.sublbl{font-weight:bold;font-size:9.5px;letter-spacing:.4px;color:#5A6478;text-transform:uppercase;margin-top:7px;height:14px;line-height:14px}
.hint{font-style:italic;font-size:11px;color:#646C7E;margin-top:6px;line-height:15px}
.room{position:absolute;left:48px;width:720px;height:97px}
.room.beige{background:#F5F0E6}
.rname{position:absolute;left:8px;top:6px;font-weight:bold;font-size:13.5px;color:#1B2A49}
.rl{position:absolute;left:8px;top:16px}
.rsize{position:absolute;left:8px;top:40px;width:150px;height:30px}
.rdet{position:absolute;left:168px;top:6px;width:362px;height:85px}
.slotbox{position:absolute;left:542px;top:6px;width:170px;height:85px;border:1px dashed #B9BFC9;border-radius:4px;background:#fff}
.foot{position:absolute;left:48px;right:48px;top:1009px;border-top:1px solid #B9BFC9;padding-top:7px;font-size:9.5px;color:#8C96A8}
"""

def page_html(inner):
    return (f'<section class="page">{inner}<div class="foot">Susan Taylor Real Estate Group&nbsp;&nbsp;|&nbsp;&nbsp;'
            f'Marketing Consultation&nbsp;&nbsp;|&nbsp;&nbsp;Confidential seller information</div></section>')

JS = """() => {
  const pg = document.querySelector('.page').getBoundingClientRect();
  const R = e => { const r = e.getBoundingClientRect(); return {x: r.left - pg.left, y: r.top - pg.top, w: r.width, h: r.height}; };
  const fields = [...document.querySelectorAll('[data-id]')].map(e => Object.assign({
      id: e.dataset.id, label: e.dataset.label, kind: e.dataset.kind, lines: +e.dataset.lines,
      options: e.dataset.options ? e.dataset.options.split('|') : undefined}, R(e)));
  const slots = [...document.querySelectorAll('[data-slot]')].map(e => Object.assign({id: e.dataset.slot, room: e.dataset.room}, R(e)));
  const tt = document.querySelector('.tt'); const hdr = document.querySelector('.hdr');
  const banner = tt ? {x: R(tt).x + R(tt).w + 18, y: R(tt).y + 26, maxX: R(hdr).x + R(hdr).w - 20, size: 20} : null;
  const bottoms = [...document.querySelectorAll('.page > *:not(.foot), .room, .box, .opts')].map(e => R(e).y + R(e).h);
  return {fields, slots, banner, bottom: Math.max(...bottoms)};
}"""

async def main():
    layout = {"width": 816, "height": 1056, "pages": len(P), "prefix": PREFIX, "fields": [], "slots": [],
              "pageNumber": {"x": 768, "y": 1023}}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await b.new_page(viewport={"width": 816, "height": 1056}, device_scale_factor=2)
        for i, inner in enumerate(P):
            await pg.set_content(f"<!doctype html><html><head><meta charset='utf-8'><style>{CSS}</style></head><body>{page_html(inner)}</body></html>")
            await pg.evaluate("document.fonts.ready")
            info = await pg.evaluate(JS)
            if info["bottom"] > 1000:
                print(f"!! page {i+1} overflows: bottom at {info['bottom']:.0f}")
            print(f"page {i+1}: {len(info['fields'])} fields, {len(info['slots'])} slots, bottom {info['bottom']:.0f}")
            for f in info["fields"]:
                if f.get("options") is None: f.pop("options")
                f.update(page=i, pageKey=f"f{i}"); layout["fields"].append(f)
            for s in info["slots"]:
                s.update(page=i, pageKey=f"f{i}", label=s["room"]); layout["slots"].append(s)
            if i == 0 and info["banner"]: layout["banner"] = info["banner"]
            await pg.screenshot(path=f"{OUT}/{PREFIX}page-{i+1}.png", clip={"x": 0, "y": 0, "width": 816, "height": 1056})
        await b.close()
    ids = [f["id"] for f in layout["fields"]]
    dup = {x for x in ids if ids.count(x) > 1}
    assert not dup, f"duplicate ids: {dup}"
    json.dump(layout, open(f"{OUT}/{PREFIX}layout.json", "w"), separators=(",", ":"))
    print("fields", len(ids), "slots", len(layout["slots"]))

asyncio.run(main())
