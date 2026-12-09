"""Find the write-in boxes and tick boxes on Sue's original page images (2x PNGs) and name them from the
printed labels (OCR). Output: fields list in 1x sheet units, the same shape the engine uses.
Usage: python3 detect_fields.py <repo> > fields.json"""
import json, re, subprocess, sys
import numpy as np
from PIL import Image

REPO = sys.argv[1]
SLOTS = json.load(open(f"{REPO}/layout.json"))["slots"]

def near(a, rgb, tol):
    return (np.abs(a - np.array(rgb)).sum(axis=2) <= tol)

def runs(mask_row, min_len):
    out, start = [], None
    for i, v in enumerate(list(mask_row) + [False]):
        if v and start is None: start = i
        if not v and start is not None:
            if i - start >= min_len: out.append((start, i - 1))
            start = None
    return out

def ocr(img, box, psm=7):
    x0, y0, x1, y1 = [int(v) for v in box]
    crop = img.crop((max(0, x0), max(0, y0), x1, y1)).convert("L")
    crop = crop.resize((crop.width * 2, crop.height * 2))
    crop.save("/tmp/_ocr.png")
    r = subprocess.run(["tesseract", "/tmp/_ocr.png", "-", "--psm", str(psm)], capture_output=True, text=True)
    return re.sub(r"\s+", " ", r.stdout).strip()

def slug(s):
    return re.sub(r"-+", "-", re.sub(r"[^a-z0-9]+", "-", s.lower())).strip("-")

def find_rects(a, rgb, tol, min_w, min_h):
    """Rounded rectangles with a thin border of colour rgb. Top edge = long horizontal run; scan down the
    middle for the bottom edge; then find the true left/right edges on the middle row."""
    m = near(a, rgb, tol)
    H, W = m.shape
    rects, used = [], []
    for y in range(H):
        for x0, x1 in runs(m[y], min_w):
            if any(u[0] - 3 <= y <= u[0] + 3 and u[1] <= (x0 + x1) // 2 <= u[2] for u in used): continue
            mx = (x0 + x1) // 2
            yy = y + 4
            while yy < H and not m[yy, mx]: yy += 1
            if yy >= H or yy - y < min_h: continue
            bot = runs(m[yy], min_w)
            if not any(b0 - 8 <= x0 and b1 + 8 >= x1 for b0, b1 in bot): continue
            mid = (y + yy) // 2
            lx = x0
            for xx in range(x0, max(0, x0 - 20), -1):
                if m[mid, xx]: lx = xx; break
            rx = x1
            for xx in range(x1, min(W, x1 + 20)):
                if m[mid, xx]: rx = xx; break
            rects.append((lx, y, rx - lx + 1, yy - y + 1))
            used.append((y, x0, x1)); used.append((yy, x0, x1))
            for k in range(1, 4): used.append((y + k, x0, x1)); used.append((yy + k, x0, x1))
    return rects

pages = []
for i in range(1, 6):
    img = Image.open(f"{REPO}/page-{i}.png").convert("RGB")
    a = np.asarray(img).astype(int)
    boxes = find_rects(a, (185, 191, 201), 30, 60, 40)
    checks = [r for r in find_rects(a, (140, 150, 168), 30, 30, 30) if r[2] < 60 and r[3] < 60]
    slot_px = [(s["x"] * 2, s["y"] * 2, s["w"] * 2, s["h"] * 2) for s in SLOTS if s["page"] == i - 1]
    # drop photo slots and the footer rule (thin) from boxes
    boxes = [b for b in boxes if b[3] > 40 and not any(abs(b[0] - s[0]) < 12 and abs(b[1] - s[1]) < 12 for s in slot_px)]
    pages.append((img, a, boxes, checks))

fields = []
for pi, (img, a, boxes, checks) in enumerate(pages):
    for (x, y, w, h) in sorted(boxes, key=lambda b: (b[1], b[0])):
        # rule lines inside a box tell how many writing lines it has
        inner = near(a[y + 6:y + h - 6, x + 20:x + w - 20], (227, 230, 235), 12)
        rule_rows = [r for r in range(inner.shape[0]) if inner[r].mean() > 0.6]
        groups = len([r for j, r in enumerate(rule_rows) if j == 0 or r - rule_rows[j - 1] > 3])
        lines = groups + 1 if groups else 1
        label = ocr(img, (x - 2, y - 30, x + w, y - 4))
        fields.append({"page": pi, "x": x / 2, "y": y / 2, "w": w / 2, "h": h / 2, "kind": "text", "lines": lines, "ocr": label})
    for (x, y, w, h) in sorted(checks, key=lambda b: (b[1], b[0])):
        opt = ocr(img, (x + w + 4, y - 4, x + w + 260, y + h + 4))
        fields.append({"page": pi, "x": x / 2, "y": y / 2, "w": w / 2, "h": h / 2, "kind": "check", "lines": 0, "ocr": opt})
print(json.dumps(fields, indent=0))
