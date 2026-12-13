"""3.7 (Harry, Dec 13, 2026): Systems & Updates marked optional at the first visit (deficiency box moves out);
new "Deficiencies noticed today" block (notes + date-stamped photos), built from the Additional notes block."""
from PIL import Image, ImageDraw, ImageFont
FB = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
FI = "/usr/share/fonts/truetype/liberation/LiberationSans-Italic.ttf"
WHITE, LABEL, NAVY, HINT = (255, 255, 255), (90, 100, 120), (27, 42, 73), (100, 108, 126)
def text(d, x, base, s, size=19, ls=0.8, color=LABEL, font=FB):
    f = ImageFont.truetype(font, size)
    for ch in s: d.text((x, base), ch, font=f, fill=color, anchor="ls"); x += f.getlength(ch) + ls
def bar(d, top, s):                      # relabel a section bar (56px at 2x, gold accent 0-16)
    d.rectangle([18, top + 4, 1436, top + 52], fill=NAVY); text(d, 42, top + 36, s, size=23, ls=2, color=(255, 255, 255))

sc = Image.open("systems-card.png").convert("RGB"); d = ImageDraw.Draw(sc)
bar(d, 30, "SYSTEMS & UPDATES: OPTIONAL AT THIS VISIT")
d.rectangle([0, 96, 1440, 128], fill=WHITE)
text(d, 2, 120, "Fill in if it comes up. Full details are confirmed at listing (Listing Details). Approximate years are fine.", size=21, ls=0, color=HINT, font=FI)
sc.crop((0, 0, 1440, 1212)).save("systems-card.png")                    # 1x height 606 (deficiency box moved out)

dc = Image.open("notes-card.png").convert("RGB"); d = ImageDraw.Draw(dc)
bar(d, 30, "DEFICIENCIES NOTICED TODAY")
d.rectangle([0, 94, 950, 128], fill=WHITE); text(d, 1, 118, "WHAT YOU SEE: DAMAGE, WEAR, ANYTHING THE SELLER MENTIONS")
d.rectangle([962, 94, 1440, 128], fill=WHITE); text(d, 967, 118, "PHOTOS (DATE-STAMPED)")
dc.save("deficiencies-card.png")
print("ok")
