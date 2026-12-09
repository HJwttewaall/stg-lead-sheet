"""Sue's sheet, page 2: changes Harry asked for on Dec 8, 2026. Everything else on the page is untouched.
- "Approx. age" box renamed "Age of home"
- Approx. size row: Approx. size | Source (pick list) | # Bedrooms | # Baths
- Garage row: Garage | Additional parking space | Year purchased
- Fireplace becomes a pick list (Gas, Electric, Other)
Input: orig-page-2.png (her original). Output: page-2.png + the field list for this page (1x units)."""
import json
from PIL import Image, ImageDraw, ImageFont

FB = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
ARROW = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
LABEL, BORDER, WHITE = (90, 100, 120), (185, 191, 201), (255, 255, 255)
SIZE, LS = 19, 0.8             # matches her printed labels (measured on the original, 2x)

im = Image.open("orig-page-2.png").convert("RGB"); d = ImageDraw.Draw(im)

def text(x, base, s):
    for ch in s:
        f = ImageFont.truetype(ARROW if ch == "▾" else FB, SIZE - (2 if ch == "▾" else 0))
        d.text((x, base), ch, font=f, fill=LABEL, anchor="ls"); x += f.getlength(ch) + LS

def label(x, box_top, s, wipe_to):
    d.rectangle([x - 4, box_top - 36, wipe_to, box_top - 6], fill=WHITE)
    text(x + 1, box_top - 14, s)

def box(x, y, w, h=80):
    d.rounded_rectangle([x, y, x + w - 1, y + h - 1], radius=6, outline=BORDER, width=2, fill=WHITE)

fields = []
def field(fid, lab, x, y, w, kind="text", options=None):
    f = {"id": fid, "label": lab, "kind": kind, "lines": 1, "page": 1, "pageKey": "f1", "x": x / 2, "y": y / 2, "w": w / 2, "h": 40}
    if options: f["options"] = options
    fields.append(f)

# 1. rename Approx. age -> Age of home (box stays where it is: 1x x=254 y=240 w=192)
label(508, 480, "AGE OF HOME", 508 + 384)
field("age-of-home", "Age of home", 508, 480, 385)

# 2. size row (1x y=366): four columns
y = 732
d.rectangle([90, y - 40, 1545, y + 84], fill=WHITE)
W4 = (1440 - 3 * 26) / 4
cols = [("APPROX. SIZE (SQ. FT.)", "approx-size-sq-ft", "Approx. size (sq. ft.)", None),
        ("SOURCE ▾", "sq-ft-source", "Source of square footage", ["MPAC", "Owner estimate", "Floor plans"]),
        ("# BEDROOMS", "bedrooms", "# Bedrooms", None),
        ("# BATHS", "baths", "# Baths", None)]
for i, (lab, fid, nice, opts) in enumerate(cols):
    x = round(96 + i * (W4 + 26)); w = round(W4)
    label(x, y, lab, x + w); box(x, y, w)
    field(fid, nice, x, y, w, "choice" if opts else "text", opts)

# 3. garage row (1x y=429): three columns, adds Year purchased
y = 858
d.rectangle([90, y - 40, 1545, y + 84], fill=WHITE)
W3 = (1440 - 2 * 26) / 3
for i, (lab, fid, nice) in enumerate([("GARAGE", "garage", "Garage"),
                                      ("ADDITIONAL PARKING SPACE", "additional-parking-space", "Additional parking space"),
                                      ("YEAR PURCHASED", "year-purchased", "Year purchased")]):
    x = round(96 + i * (W3 + 26)); w = round(W3)
    label(x, y, lab, x + w); box(x, y, w)
    field(fid, nice, x, y, w)

# 4. fireplace label gets the pick-list arrow (box stays: 1x x=496 y=492 w=271)
label(992, 984, "FIREPLACE ▾", 1540)
field("fireplace", "Fireplace", 992, 984, 542, "choice", ["Gas", "Electric", "Other"])

im.save("page-2.png", optimize=True)
json.dump(fields, open("page2-changed-fields.json", "w"), indent=1)
print("ok", len(fields))
