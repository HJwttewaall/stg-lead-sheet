"""Version 3.1: rooms she adds go straight after "Additional" (page 5), before the notes & photos section,
which now flows after the last room. Builds the page 5 background without that section, the section as a
movable card, white + beige room rows, a "rooms (continued)" page and a blank page. Run after patch_v3.py."""
from PIL import Image, ImageDraw
WHITE, BEIGE = (255, 255, 255), (245, 240, 230)
o5 = Image.open("orig-page-5.png").convert("RGB"); v3 = Image.open("page-5.png").convert("RGB")
p4 = Image.open("orig-page-4.png").convert("RGB")
# page 5 without the bottom section (rooms end at 1x 759)
bg = o5.copy(); ImageDraw.Draw(bg).rectangle([90, 1522, 1545, 1998], fill=WHITE); bg.save("page-5-flow.png", optimize=True)
# the notes & photos section as a card (1x 720 x 237: 15 above the bar ... bottom of the boxes)
v3.crop((96, 1518, 1536, 1992)).save("notes-card.png", optimize=True)
# room rows: beige (Kitchen row) and white (Breakfast area row), room names blanked
for name, (y0, y1), fill in (("room-card.png", (192, 386), BEIGE), ("room-card-white.png", (386, 580), WHITE)):
    c = p4.crop((96, y0, 1536, y1)); ImageDraw.Draw(c).rectangle([4, 4, 320, 40], fill=fill); c.save(name, optimize=True)
# continuation page: her "ROOMS (CONTINUED)" header + footer, without the page number
cont = Image.new("RGB", o5.size, WHITE); cont.paste(o5.crop((0, 0, o5.width, 158)), (0, 0)); cont.paste(o5.crop((0, 2000, o5.width, 2112)), (0, 2000))
ImageDraw.Draw(cont).rectangle([1300, 2030, 1545, 2080], fill=WHITE); cont.save("rooms-page.png", optimize=True)
blank = Image.new("RGB", o5.size, WHITE); blank.paste(cont.crop((0, 2000, o5.width, 2112)), (0, 2000)); blank.save("blank-page.png", optimize=True)
print("ok")
