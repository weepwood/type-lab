"""Extract contour, ink density and registration data. Requires opencv-python-headless and numpy."""

import base64
import json
from pathlib import Path

import cv2 as cv
import numpy as np

page = cv.imread("assets/shenlong.jpg")
k = page.shape[1] / 1760
b, g, r = cv.split(page.astype(np.float32))
# Red stamps are much brighter in the red channel than the ink.
level = r + np.maximum(0, r - g - 19) * 0.7
ink = np.clip((151 - level) / 99, 0, 1)
mask = (ink > 0.38).astype("uint8")
rows = [
    r.split()
    for r in Path("notation/columns.txt").read_text(encoding="utf8").splitlines()
    if r.strip()
]
centers = [int(r[0]) for r in rows]
entries = []
changes = {
    (3, "也"): [1412, 16, 1458, 54],
    (3, "羣"): [1409, 54, 1456, 108],
    (3, "賢"): [1405, 108, 1457, 156],
    (4, "有"): [1330, 13, 1378, 65],
    (4, "峻"): [1331, 65, 1378, 124],
    (4, "山"): [1377, 91, 1406, 124],
    (8, "是"): [1106, 5, 1154, 61],
    (10, "之"): [982, 502, 1023, 545],
}
N, labels, stats, means = cv.connectedComponentsWithStats(mask)


def take(ch, col, ix, rect):
    x, y, X, Y = [round(q * k) for q in changes.get((col, ch), rect)]
    core = labels[y:Y, x:X]
    ids, freq = np.unique(core, return_counts=True)
    takeIds = []
    for a, z in zip(ids, freq):
        if not a:
            continue
        u, v, w, h, area = stats[a]
        if area < 12 or z < 6 or z / area < 0.51:
            continue
        takeIds.append(int(a))
    if col == 4 and ch in "山峻":
        takeIds.append(371)
    if col == 17 and ix in (9, 10):
        takeIds.append(2205)
    if col == 22 and ix in (10, 11):
        takeIds.append(2282)
    if col == 1 and ix in (7, 8):
        takeIds.append(1188)
    if not takeIds:
        raise ValueError((ch, col))
    x = max(0, x - 25)
    y = max(0, y - 22)
    tile = np.isin(labels[y : Y + 23, x : X + 25], takeIds).astype("uint8")
    if col == 4 and ch in "山峻":
        yy, xx = np.indices(tile.shape)
        belongs = ((xx + x) / k > 1380) & (
            (yy + y) / k < 112 + ((xx + x) / k - 1380) * 0.25
        )
        tile[(labels[y : Y + 23, x : X + 25] == 371) & (belongs != (ch == "山"))] = 0
    for a, which, line, split, id1, id2 in [
        (2205, 17, 481, 0, 9, 10),
        (2282, 22, 494, 0, 10, 11),
        (1188, 1, 330, 0, 7, 8),
    ]:
        if col == which and ix in (id1, id2):
            yy, xx = np.indices(tile.shape)
            tile[
                (labels[y : Y + 23, x : X + 25] == a)
                & (((yy + y) / k < line) != (ix == id1))
            ] = 0
    u, v, w, h = cv.boundingRect(tile)
    if not w:
        print("missing", ch, col)
        return
    x += u
    y += v
    tile = tile[v : v + h, u : u + w]
    contours, _ = cv.findContours(tile, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE)
    # Winding encodes holes. Keep coordinates relative to the lower left corner.
    loops = []
    for path in contours:
        a = cv.approxPolyDP(path, 0.54, True).reshape(-1, 2)
        if len(a) < 3:
            continue
        a[:, 1] = h - a[:, 1]
        loops.append(a.ravel().tolist())
    shade = (ink[y : y + h, x : x + w] * 255 + 0.5).astype("uint8")
    entries.append(
        dict(
            ch=ch,
            col=col,
            i=ix,
            rect=[x, y, w, h],
            loops=loops,
            density=base64.b64encode(shade.tobytes()).decode(),
        )
    )


for j, (c, chars, *cuts) in enumerate(rows):
    cuts = list(map(int, cuts))
    assert len(chars) == len(cuts) - 1
    col = j + 1
    right = (centers[j] + centers[j - 1]) / 2 if j else 1589
    left = (centers[j] + centers[j + 1]) / 2 if j < 27 else 24
    for ix, (ch, start, end) in enumerate(zip(chars, cuts, cuts[1:])):
        if col == 4 and ix == 0:
            right = 1377
        if ch == "~":
            continue
        if col == 4 and ix == 1:
            take("崇", 4, 2, [1376, 37, 1409, 91])
            take("山", 4, 3, [1377, 91, 1406, 124])
        take(ch, col, ix + 1 + (2 if col == 4 and ix else 0), [left, start, right, end])
Path("assets/lanting.json").write_text(
    json.dumps(entries, ensure_ascii=False, separators=(",", ":")), encoding="utf8"
)
print(
    len(entries),
    len(set(e["ch"] for e in entries)),
    sum(e["ch"] == "之" for e in entries),
)
