"""Edit Listing Details page images + layout in place (2x images, 1x layout coords).
Run from the repo folder. Idempotent only on a clean checkout of the page PNGs."""
import json, re
from PIL import Image, ImageDraw, ImageFont

FB = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
ARROW = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
FI = "/usr/share/fonts/truetype/liberation/LiberationSans-Italic.ttf"
NAVY, GOLD, BORDER, LABEL, WHITE = (27, 42, 73), (184, 144, 58), (185, 191, 201), (90, 100, 120), (255, 255, 255)
HINT = (100, 108, 126)

def text(d, x, base, s, size=19, ls=0.8, color=LABEL, font=FB):
    f = ImageFont.truetype(font, size)
    for ch in s:
        g = ImageFont.truetype(ARROW, size) if ch == "▾" else f
        d.text((x, base), ch, font=g, fill=color, anchor="ls")
        x += g.getlength(ch) + ls
    return x

def width(s, size=19, ls=0.8, font=FB):
    f = ImageFont.truetype(font, size)
    return sum(f.getlength(c) for c in s) + ls * (len(s) - 1)

def label(d, x, box_y2, s, bg=WHITE, wipe_to=None):
    """Replace the field label sitting above a box whose top is box_y2 (2x px)."""
    base = box_y2 - 13
    if wipe_to: d.rectangle([x - 4, base - 20, wipe_to, base + 6], fill=bg)
    return text(d, x, base, s)

def box(d, x, y, w, h):
    d.rounded_rectangle([x, y, x + w - 1, y + h - 1], radius=8, outline=BORDER, width=2, fill=WHITE)

L = json.load(open("details-layout.json"))
F = {f["id"]: f for f in L["fields"]}

# ---------- page 3 (f2): Systems ----------
im = Image.open("details-page-3.png").convert("RGB"); d = ImageDraw.Draw(im)
d.rectangle([90, 160, 1545, 410], fill=WHITE)            # rows 1-2 (labels + boxes)
GW, AGE, GAP = 707, 240, 26
rows = [  # (y of box at 1x, groups)
    (99,  [("FURNACE AGE", "furnace-owned-rented-age", "FURNACE: OWNED / RENTED", "furnace-owned-or-rented"),
           ("HOT WATER TANK AGE", "hot-water-tank-owned-rented-age", "HOT WATER TANK: OWNED / RENTED", "hot-water-tank-owned-or-rented")]),
    (162, [("A/C AGE", "a-c-owned-rented-age", "A/C: OWNED / RENTED", "a-c-owned-or-rented"), None]),
]
OPTS = ["Owned", "Rented", "Rent-to-own", "Other"]
new_fields = []
for y1, groups in rows:
    y2 = y1 * 2
    for gi, g in enumerate(groups):
        gx = 96 + gi * (GW + GAP)
        if g is None:   # full-width "if rented" box in the second group
            fid = "if-rented-company-monthly-cost"
            label(d, gx, y2, "IF RENTED: COMPANY & MONTHLY COST"); box(d, gx, y2, GW, 80)
            F[fid].update(x=gx / 2, y=y1, w=GW / 2, h=40); continue
        al, aid, cl, cid = g
        label(d, gx, y2, al); box(d, gx, y2, AGE, 80)
        cx = gx + AGE + GAP; cw = GW - AGE - GAP
        assert width(cl + " ▾") < cw, cl
        label(d, cx, y2, cl + " ▾"); box(d, cx, y2, cw, 80)
        f = F[aid]; f.update(label=al.capitalize().replace("A/c", "A/C"), x=gx / 2, y=y1, w=AGE / 2, h=40)
        new_fields.append(dict(id=cid, page=2, label=cl.capitalize().replace("A/c", "A/C"), kind="choice", lines=1,
                               x=cx / 2, y=y1, w=cw / 2, h=40, options=OPTS, pageKey="f2"))
label(d, 96, 449, "ROOF: AGE / YEAR REPLACED", wipe_to=800)
F["roof-shingles-year-replaced"]["label"] = "Roof: age / year replaced"
sv = F["services-already-paid-for-lawn-care-snow-removal-pest-control"]
s = "SERVICES PAID FOR THIS YEAR (E.G. LAWN CARE, SNOW REMOVAL, PEST CONTROL)"
label(d, 96, sv["y"] * 2, s, wipe_to=1540); sv["label"] = "Services paid for this year (e.g. lawn care, snow removal, pest control)"
im.save("details-page-3.png", optimize=True)

# ---------- page 2 (f1): recent updates ----------
im = Image.open("details-page-2.png").convert("RGB"); d = ImageDraw.Draw(im)
up = F["upgrades-in-past-5-years-what-when-approx-cost"]
label(d, 96, up["y"] * 2, "RECENT UPDATES / RENOVATIONS (WHAT, WHEN, APPROX. COST)", wipe_to=1540)
up["label"] = "Recent updates / renovations (what, when, approx. cost)"
im.save("details-page-2.png", optimize=True)

# ---------- page 4 (f3): chattels ----------
im = Image.open("details-page-4.png").convert("RGB"); d = ImageDraw.Draw(im)
def header(base, s):
    d.rectangle([118, base - 24, 1530, base + 10], fill=NAVY)
    text(d, 138, base, s, size=23, ls=2, color=WHITE)
header(132, "CHATTELS INCLUDED")
d.rectangle([90, 158, 1545, 192], fill=WHITE)
text(d, 97, 180, "Ticked items stay with the property. Confirm appliances, window coverings and light fixtures.",
     size=21, ls=0, color=HINT, font=FI)
header(690, "STAYING, EXCLUDED, NEGOTIABLE")
cols = [("also-staying", "OTHER CHATTELS STAYING", "Other chattels staying"),
        ("leaving-with-seller", "EXCLUDED (LEAVING WITH SELLER)", "Excluded (leaving with seller)"),
        ("negotiable", "FURNITURE NEGOTIABLE (POOL TABLE…)", "Furniture negotiable (e.g. pool table, bookshelves)")]
for fid, s, lab in cols:
    f = F[fid]; x = round(f["x"] * 2)
    assert width(s) < f["w"] * 2, s
    label(d, x, f["y"] * 2, s, wipe_to=x + f["w"] * 2 - 4); f["label"] = lab
im.save("details-page-4.png", optimize=True)

# ---------- pages 5-6 (f4, f5): room dimensions ----------
for key, png in (("f4", "details-page-5.png"), ("f5", "details-page-6.png")):
    im = Image.open(png).convert("RGB"); d = ImageDraw.Draw(im)
    for f in L["fields"]:
        if f["pageKey"] != key or not f["id"].endswith("-size"): continue
        x, y2 = round(f["x"] * 2), f["y"] * 2
        bg = im.getpixel((x + 70, y2 - 40))
        base = y2 - 14
        d.rectangle([x - 2, base - 16, x + 200, base + 4], fill=bg)
        text(d, x, base, "DIMENSIONS", size=18, ls=1.0)
        f["label"] = f["label"].replace("size", "dimensions").replace("Size", "Dimensions")
    if key == "f4":
        d.rectangle([90, 158, 1545, 192], fill=WHITE)
        text(d, 97, 180, "Room dimensions and details. Tap a photo box to add or view photos.", size=21, ls=0, color=HINT, font=FI)
    im.save(png, optimize=True)

# insert the new choice fields right after their age boxes so tap order reads left to right
out = []
for f in L["fields"]:
    out.append(f)
    for nf in new_fields:
        if f["id"] == nf["id"].replace("-owned-or-rented", "-owned-rented-age"): out.append(nf)
L["fields"] = out
json.dump(L, open("details-layout.json", "w"), separators=(",", ":"))
print("ok", len(new_fields), "new choice fields")
