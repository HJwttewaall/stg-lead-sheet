"""Version 3 page changes (Harry, Dec 8, 2026), drawn on Sue's original page images (2x).
- page 1: title MARKETING CONSULTATION; Seller name(s) row becomes Seller name(s) | Appointment (time / place) | Date
- page 4: Master -> Primary bedroom, Master bath -> Primary ensuite
- page 5: Appointment & Notes section becomes Additional notes (bigger) + Additional photos box
- rooms-page.png + room-card.png: template for rooms added with "+ Add room" (copied from her own room rows)
Inputs: orig-page-1.png, orig-page-4.png, orig-page-5.png (her originals). Writes page-1/4/5.png, rooms-page.png,
room-card.png and v3-fields.json (field/slot changes in 1x units)."""
import json
from PIL import Image, ImageDraw, ImageFont

FB = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
FSB = "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"
ARROW = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
LABEL, BORDER, WHITE, NAVY, GOLD, BEIGE, INKNAME = (90, 100, 120), (185, 191, 201), (255, 255, 255), (27, 42, 73), (184, 144, 58), (245, 240, 230), (27, 42, 73)

def text(d, x, base, s, size=19, ls=0.8, color=LABEL, font=FB):
    for ch in s:
        f = ImageFont.truetype(font, size)
        d.text((x, base), ch, font=f, fill=color, anchor="ls"); x += f.getlength(ch) + ls
    return x

def width(s, size=19, ls=0.8, font=FB):
    f = ImageFont.truetype(font, size); return sum(f.getlength(c) for c in s) + ls * (len(s) - 1)

def label(d, x, box_top, s, wipe_to, bg=WHITE):
    d.rectangle([x - 4, box_top - 36, wipe_to, box_top - 6], fill=bg)
    text(d, x + 1, box_top - 14, s)

def box(d, x, y, w, h=80):
    d.rounded_rectangle([x, y, x + w - 1, y + h - 1], radius=6, outline=BORDER, width=2, fill=WHITE)

def dashed(d, x, y, w, h, dash=8, gap=6):
    for xx in range(x, x + w, dash + gap):
        d.line([xx, y, min(xx + dash, x + w), y], fill=BORDER, width=2); d.line([xx, y + h - 1, min(xx + dash, x + w), y + h - 1], fill=BORDER, width=2)
    for yy in range(y, y + h, dash + gap):
        d.line([x, yy, x, min(yy + dash, y + h)], fill=BORDER, width=2); d.line([x + w - 1, yy, x + w - 1, min(yy + dash, y + h)], fill=BORDER, width=2)

def header_text(d, bar_top, s):
    """Relabel a section bar (bar is 56px tall at 2x; gold accent at x 96-112)."""
    d.rectangle([114, bar_top + 4, 1532, bar_top + 52], fill=NAVY)
    text(d, 138, bar_top + 36, s, size=23, ls=2, color=WHITE)

out = {"fields": [], "slots": [], "drop": []}
def field(fid, lab, page, x, y, w, h=80, lines=1):
    out["fields"].append({"id": fid, "label": lab, "kind": "text", "lines": lines, "page": page, "pageKey": f"f{page}",
                          "x": x / 2, "y": y / 2, "w": w / 2, "h": h / 2})

# ---------------- page 1 ----------------
im = Image.open("orig-page-1.png").convert("RGB"); d = ImageDraw.Draw(im)
d.rectangle([132, 140, 1000, 192], fill=NAVY)                       # old title
t = "MARKETING CONSULTATION"
assert 139 + width(t, 54, 0.6, FSB) < 980
text(d, 139, 184, t, size=54, ls=0.6, color=WHITE, font=FSB)
y = 414                                                              # Seller name(s) box top (1x 207)
d.rectangle([90, y - 40, 1545, y + 84], fill=WHITE)
cols = [("SELLER NAME(S)", "seller-name-s", "Seller name(s)", 660),
        ("APPOINTMENT (TIME / PLACE)", "appointment-time-place", "Appointment (time / place)", 500),
        ("DATE", "date", "Date", 228)]
x = 96
for lab, fid, nice, w in cols:
    label(d, x, y, lab, x + w); box(d, x, y, w); field(fid, nice, 0, x, y, w); x += w + 26
assert x - 26 == 96 + 1440, x
out["drop"] += ["seller-name-s", "appointment-time-place", "date", "additional-notes"]
im.save("page-1.png", optimize=True)

# ---------------- page 4: Primary bedroom / Primary ensuite ----------------
im = Image.open("orig-page-4.png").convert("RGB"); d = ImageDraw.Draw(im)
for slot_y, new in ((587, "Primary bedroom"), (684, "Primary ensuite")):   # 1x y of the Master / Master bath photo boxes
    top = slot_y * 2
    bg = im.getpixel((300, top + 4))
    d.rectangle([104, top + 2, 420, top + 32], fill=bg)
    text(d, 114, top + 24, new, size=25, ls=0, color=INKNAME)
im.save("page-4.png", optimize=True)
out["relabel"] = {"master": "Primary bedroom", "master-bath": "Primary ensuite"}

# ---------------- page 5: notes + extra photos ----------------
src5 = Image.open("orig-page-5.png").convert("RGB")
im = src5.copy(); d = ImageDraw.Draw(im)
bar_top = 1548                                                       # 1x 774: the APPOINTMENT & NOTES bar
assert im.getpixel((1400, bar_top + 20)) == NAVY, im.getpixel((1400, bar_top + 20))
header_text(d, bar_top, "ADDITIONAL NOTES & PHOTOS")
d.rectangle([90, bar_top + 58, 1545, 1992], fill=WHITE)
top = 1650; h = 324                                                  # boxes 1x 825..987
label(d, 96, top, "ADDITIONAL NOTES (ANYTHING THAT DOESN'T FIT ABOVE)", 1000)
box(d, 96, top, 940, h)
for k in range(1, 5): d.line([114, top + 64 * k, 96 + 940 - 18, top + 64 * k], fill=(227, 230, 235), width=2)
field("additional-notes", "Additional notes (anything that doesn't fit above)", 4, 96, top, 940, h, lines=5)
label(d, 1062, top, "ADDITIONAL PHOTOS", 1540)
dashed(d, 1062, top, 474, h)
out["slots"].append({"page": 4, "pageKey": "f4", "id": "extra-photos", "room": "Additional photos", "label": "Additional photos",
                     "x": 531, "y": top / 2, "w": 237, "h": h / 2})
im.save("page-5.png", optimize=True)

# ---------------- add-room template (from her Kitchen row on page 4) ----------------
p4 = Image.open("orig-page-4.png").convert("RGB")
card = p4.crop((96, 192, 1536, 386))                                 # Kitchen row: 1x x48..768, y96..193
cd = ImageDraw.Draw(card)
cd.rectangle([4, 4, 320, 40], fill=BEIGE)                            # blank the room name ("Kitchen")
card.save("room-card.png", optimize=True)
pg = Image.new("RGB", src5.size, WHITE); pg.paste(src5.crop((0, 0, src5.width, 160)), (0, 0))
pd = ImageDraw.Draw(pg); header_text(pd, 96, "ABOUT THE PROPERTY: ADDITIONAL ROOMS")
foot = src5.crop((0, 2000, src5.width, 2112)); pg.paste(foot, (0, 2000))
pd.rectangle([1300, 2030, 1545, 2080], fill=WHITE)                   # no "Page 5 of 5" on added pages
pg.save("rooms-page.png", optimize=True)
out["rooms"] = {"perPage": 9, "x": 48, "firstTop": 82, "w": 720, "h": 97, "gap": 0, "notesLines": 2, "nameBarW": 165,
                "name": {"x": 8, "y": 4, "w": 152, "h": 22}, "size": {"x": 8, "y": 42, "w": 149, "h": 29},
                "notes": {"x": 168.5, "y": 6, "w": 363, "h": 84.5}, "photo": {"x": 542, "y": 6, "w": 170, "h": 85},
                "bg": "rooms-page.png", "card": "room-card.png"}
json.dump(out, open("v3-fields.json", "w"), indent=1)
print("ok")
