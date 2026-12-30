"""3.9 / 4.1 (Sue via Harry, Dec 30, 2026):
- page 1: label now "Have you attempted to sell the home in the past? / Motivation for selling?"
- page 2: new open notes box at the bottom: "Upgrades or modifications" (10 lines)"""
from PIL import Image, ImageDraw, ImageFont
FB = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
WHITE, LABEL, BORDER, RULE = (255, 255, 255), (90, 100, 120), (185, 191, 201), (227, 230, 235)
X2 = lambda v: int(round(v * 2))
def text(d, x, base, s, size=19, ls=0.8, color=LABEL):
    f = ImageFont.truetype(FB, size)
    for ch in s: d.text((x, base), ch, font=f, fill=color, anchor="ls"); x += f.getlength(ch) + ls

p1 = Image.open("page-1.png").convert("RGB"); d = ImageDraw.Draw(p1)
d.rectangle([90, X2(754) - 36, 1540, X2(754) - 3], fill=WHITE)
text(d, 97, X2(754) - 14, "HAVE YOU ATTEMPTED TO SELL THE HOME IN THE PAST? / MOTIVATION FOR SELLING?")
p1.save("page-1.png")

p2 = Image.open("page-2.png").convert("RGB"); d = ImageDraw.Draw(p2)
x, y, w, lines = 48, 640, 720, 10; h = 32 * lines + 1.5
text(d, 97, X2(y) - 14, "UPGRADES OR MODIFICATIONS")
d.rounded_rectangle([X2(x), X2(y), X2(x + w), X2(y + h)], radius=8, outline=BORDER, width=2, fill=WHITE)
for k in range(1, lines): d.line([X2(x) + 16, X2(y + 32 * k), X2(x + w) - 16, X2(y + 32 * k)], fill=RULE, width=2)
p2.save("page-2.png")
print({"x": x, "y": y, "w": w, "h": h, "lines": lines})
