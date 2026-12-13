"""Version 3.6 page changes (Harry, Dec 12, 2026), on Sue's original page images (2x).
- page 2: Year purchased removed (Garage | Additional parking space as originally); Systems & Updates moved out;
  Services & Warranties moved up from page 3 into the freed space
- page 3: Inclusions & Exclusions moves to the top
- systems-card.png: Systems & Updates as a block that flows after the rooms, with a note to the realtor and a
  new Known deficiencies box
- page-5-flow.png: Main floor powder added as a printed room after Main bath; rows re-alternate beige/white
Writes the images and v36.json (field moves, 1x units)."""
import json
from PIL import Image, ImageDraw, ImageFont

FB = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
FI = "/usr/share/fonts/truetype/liberation/LiberationSans-Italic.ttf"
WHITE, LABEL, BORDER, RULE, HINT, NAVY = (255, 255, 255), (90, 100, 120), (185, 191, 201), (227, 230, 235), (100, 108, 126), (27, 42, 73)
X2 = lambda v: int(round(v * 2))

def text(d, x, base, s, size=19, ls=0.8, color=LABEL, font=FB):
    f = ImageFont.truetype(font, size)
    for ch in s:
        d.text((x, base), ch, font=f, fill=color, anchor="ls"); x += f.getlength(ch) + ls

def paste(dst, src, y0, y1, ydst):          # copy 1x rows y0..y1 of src (full width) to ydst on dst
    dst.paste(src.crop((0, X2(y0), src.width, X2(y1))), (0, X2(ydst)))

o2, o3, o5 = (Image.open(f"orig-page-{i}.png").convert("RGB") for i in (2, 3, 5))
cur2 = Image.open("page-2.png").convert("RGB")
out = {}

# ---------- page 2 ----------
p2 = cur2.copy(); d2 = ImageDraw.Draw(p2)
paste(p2, o2, 409, 471, 409)                          # Garage row exactly as her original
d2.rectangle([0, X2(603), p2.width, X2(1003)], fill=WHITE)
paste(p2, o3, 274, 553, 605)                          # Services & Warranties (bar 279 -> 610)
paste(p2, o2, 1003, 1056, 1003)                       # her footer
p2.save("page-2.png")
out["services_dy"] = 331

# ---------- page 3 ----------
p3 = Image.new("RGB", o3.size, WHITE)
paste(p3, o3, 0, 48, 0)
paste(p3, o3, 559, 1000, 43)                          # Inclusions & Exclusions (bar 564 -> 48)
paste(p3, o3, 1003, 1056, 1003)
p3.save("page-3.png")
out["inclusions_dy"] = -516

# ---------- Systems & Updates block (flows after the rooms) ----------
H = 728
sc = Image.new("RGB", (1440, X2(H)), WHITE); ds = ImageDraw.Draw(sc)
sc.paste(o2.crop((96, X2(610), 1536, X2(638))), (0, X2(15)))          # her section bar
text(ds, 2, X2(60), "Note to realtor: approximate is fine. These can be confirmed with the seller later.", size=21, ls=0, color=HINT, font=FI)
sc.paste(o2.crop((96, X2(640), 1536, X2(956))), (0, X2(66)))          # furnace ... roof / windows (page 2)
sc.paste(o3.crop((96, X2(50), 1536, X2(266))), (0, X2(384)))          # if rented ... recent updates (page 3)
box_y = 622
text(ds, 2, X2(box_y) - 14, "KNOWN DEFICIENCIES (ANYTHING THAT NEEDS REPAIR OR ATTENTION)")
ds.rounded_rectangle([0, X2(box_y), 1439, X2(box_y + 98) - 1], radius=6, outline=BORDER, width=2, fill=WHITE)
for k in (1, 2): ds.line([18, X2(box_y + 32 * k), 1420, X2(box_y + 32 * k)], fill=RULE, width=2)
sc.save("systems-card.png")
out["systems"] = {"h": H, "from_p2_dy": 66 - 640, "from_p3_dy": 384 - 50, "deficiency": {"x": 0, "y": box_y, "w": 720, "h": 98}}

# ---------- page 5: Main floor powder after Main bath ----------
beige, white = Image.open("room-card.png").convert("RGB"), Image.open("room-card-white.png").convert("RGB")
rows = ["Bed #3", "Bed #4", "Main bath", "Main floor powder", "Basement", "Laundry", "Backyard", "Additional"]
p5 = Image.new("RGB", o5.size, WHITE)
paste(p5, o5, 0, 80, 0); paste(p5, o5, 1003, 1056, 1003)
d5 = ImageDraw.Draw(p5)
for i, name in enumerate(rows):
    top = 80 + 97 * i
    p5.paste(beige if i % 2 == 0 else white, (96, X2(top)))
    text(d5, 114, X2(top) + 36, name, size=25, ls=0, color=NAVY)
p5.save("page-5-flow.png")
out["page5"] = {"rows": rows, "start": 80, "end": 80 + 97 * len(rows), "powder_top": 371, "shift_from": 371, "shift_dy": 97}
json.dump(out, open("v36.json", "w"), indent=1)
print("ok", out["page5"]["end"])
