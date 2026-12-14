"""3.8 (Harry, Dec 14, 2026): Services & Warranties and Inclusions & Exclusions move after Systems & Updates.
- services-card.png: from page 2 (bar 610 -> block 15), h 294
- inclusions-card.png: from page 3 (bar 48 -> block 15), h 395
- page 2 loses Services & Warranties; page 3 is dropped
- printed "Page x of 5" removed from pages; the app numbers every page instead"""
from PIL import Image, ImageDraw
WHITE = (255, 255, 255); X2 = lambda v: int(round(v * 2))
p2, p3 = Image.open("page-2.png").convert("RGB"), Image.open("page-3.png").convert("RGB")

def block(src, y0, y1, h, top):          # 1x rows y0..y1 of src (x 48..768) -> block at rel (y0 - top)
    b = Image.new("RGB", (1440, X2(h)), WHITE)
    b.paste(src.crop((96, X2(y0), 1536, X2(y1))), (0, X2(y0 - top)))
    return b
block(p2, 603, 885, 294, 595).save("services-card.png")
block(p3, 43, 425, 395, 33).save("inclusions-card.png")

d = ImageDraw.Draw(p2); d.rectangle([0, X2(600), p2.width, X2(1000)], fill=WHITE); p2.save("page-2.png")
for n in ("page-1", "page-2", "page-4", "page-5-flow"):
    im = Image.open(f"{n}.png").convert("RGB"); ImageDraw.Draw(im).rectangle([1380, 2024, 1545, 2058], fill=WHITE); im.save(f"{n}.png")
print("ok")
