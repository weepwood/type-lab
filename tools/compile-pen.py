"""Build performance data from individually marked guide runs and the scanned contours.
Run with Python 3.11+, numpy and opencv-python-headless. No font database required."""

import base64
import heapq
import json
import math
import re
from pathlib import Path

import cv2 as cv
import numpy as np

root = Path("notation")


def read(f):
    return f.read_text(encoding="utf-8-sig")


data = json.loads(read(Path("assets/lanting.json")))
raw = {}
for i, row in re.findall(r"(\d+):\s*'([^']+)'", read(root / "first.js")):
    raw[int(i)] = [
        ([[int(t[:2]), int(t[2:])] for t in part.split()], "")
        for part in row.split("/")
    ]
for f in [*sorted(root.glob("ann*.txt")), root / "edits.txt"]:
    for line in read(f).splitlines():
        if not line.strip():
            continue
        i, *seq = line.split()
        i = int(i)
        if f.name != "edits.txt":
            assert i not in raw, (f, i)
        raw[i] = []
        for s in seq:
            pairs = re.findall(r"\d\d", s)
            assert len(pairs) >= 2 and len("".join(pairs)) == len(
                re.sub(r"\D", "", s)
            ), (i, s)
            raw[i].append(
                (
                    [[int(x) * 10 + 5, int(y) * 10 + 5] for x, y in pairs],
                    re.sub(r"\d", "", s),
                )
            )
assert sorted(raw) == list(range(324))
phrases = []
for line in read(root / "phrasing.txt").splitlines():
    text, pace, weight = line.split()
    assert len(text) == len(pace) == len(weight)
    for ch, s, p in zip(text, pace, weight):
        assert data[len(phrases)]["ch"] == ch
        phrases.append([int(s), int(p)])
assert len(phrases) == 324
for line in read(root / "horizontals.txt").splitlines():
    i, *pts = line.split()
    raw[int(i)] = [([[int(t[:2]), int(t[2:])] for t in pts], "!")]
for line in read(root / "insert.txt").splitlines():
    i, n, s = line.split()
    raw[int(i)].insert(
        int(n),
        ([[int(x) * 10 + 5, int(y) * 10 + 5] for x, y in re.findall(r"\d\d", s)], "+"),
    )
D = [(a, b, math.hypot(a, b)) for a in range(-1, 2) for b in range(-1, 2) if a or b]


def walk(a, b, cost):
    if a == b:
        return [a]
    tx, ty = b
    h, w = cost.shape
    q = [(0, 0, a)]
    prev = {}
    dist = {a: 0}
    while q:
        _, v, p = heapq.heappop(q)
        if p == b:
            break
        if v > dist[p]:
            continue
        x, y = p
        for dx, dy, t in D:
            xx = x + dx
            yy = y + dy
            if not (0 <= xx < w and 0 <= yy < h):
                continue
            vv = v + t * float(cost[yy, xx])
            u = (xx, yy)
            if vv >= dist.get(u, 1e9):
                continue
            dist[u] = vv
            prev[u] = p
            heapq.heappush(q, (vv + math.hypot(xx - tx, yy - ty), vv, u))
    out = [b]
    while out[-1] != a:
        out.append(prev[out[-1]])
    return out[::-1]


def build(i):
    d = data[i]
    _, _, w, h = d["rect"]
    mask = np.zeros((h, w), np.uint8)
    cv.fillPoly(
        mask,
        [np.array(p, np.int32).reshape(-1, 2) * [1, -1] + [0, h] for p in d["loops"]],
        1,
    )
    ink = np.frombuffer(base64.b64decode(d["density"]), np.uint8).reshape(h, w) / 255
    dt = cv.distanceTransform(np.pad(mask, 1), cv.DIST_L2, 5)[1:-1, 1:-1]
    y, x = np.indices((h, w))
    scale = np.array([w, h]) / 100
    # Keep the given order, align landmarks to the local centre of ink.
    ridge = cv.dilate(dt, np.ones((5, 5), np.uint8)) - dt
    reward = dt * 0.72 - ridge * 0.76 + ink * 1.7

    def align(a):
        u, v = a * scale
        score = (
            reward
            * (
                0.76
                if i in [0, 1, 2, 3, 10, 18, 19, 20, 87, 88, 89, 90, 91, 92, 93, 94]
                else 1
            )
            - (((x - u) / scale[0]) ** 2 + ((y - v) / scale[1]) ** 2) * 0.034
        )
        k = np.argmax(np.where(mask, score, -1e6))
        return (int(k % w), int(k // w))

    cost = 1 + 1.36 * ridge + 0.39 * (1 - ink) + np.where(mask, 0, 6.8)
    used = np.zeros_like(dt)
    out = []
    # Respect small fissures in dry brushwork. Longer blank spans are airborne.
    for n, (points, accent) in enumerate(raw[i]):
        guide = list(map(align, points))
        path = [guide[0]]
        for a, b in zip(guide, guide[1:]):
            ax, ay = a
            bx, by = b
            normal = ((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / max(
                1, math.dist(a, b)
            )
            local = cost + normal**2 * 0.042 + used
            if d["ch"] == "一":
                path.extend(
                    tuple(np.rint(q).astype(int))
                    for q in np.linspace(a, b, 1 + int(math.dist(a, b)))[1:]
                )
            else:
                path += walk(a, b, local)[1:]
        # Collapse small loops introduced when two anchors snap onto the same junction.
        simple = []
        for j, pt in enumerate(path):
            # Bound by elapsed samples, not stack distance. Retain deliberate reversals.
            if simple and pt == simple[-1][1]:
                continue
            k = next(
                (
                    z
                    for z in range(len(simple) - 1, max(-1, len(simple) - 6), -1)
                    if simple[z][1] == pt and j - simple[z][0] <= 4
                ),
                None,
            )
            if k is not None and d["ch"] != "之":
                simple = simple[: k + 1]
            else:
                simple.append((j, pt))
        path = [p for _, p in simple]
        parts = [[]]
        gap = 0
        for a in path:
            u, v = a
            if not mask[v, u]:
                gap += 1
                continue
            if gap >= 3 and d["ch"] != "一":
                parts.append([])
            parts[-1].append(a)
            gap = 0
        for part in parts:
            if len(part) < 2:
                continue
            pts = np.array(part, np.int32)
            # Remove dithering and retraced excursions shorter than the brush radius.
            pts = cv.approxPolyDP(pts, 1.17, False).reshape(-1, 2)
            if len(pts) < 2 or cv.arcLength(pts, False) < 2:
                continue
            if (
                len(pts) == 2
                and math.dist(*pts) < 4
                and np.all(used[pts[:, 1], pts[:, 0]] > 0)
            ):
                continue
            track = []
            for a, b in zip(pts, pts[1:]):
                for t in np.arange(0, 1, 1 / math.ceil(math.dist(a, b) / 5)):
                    track.append(a + t * (b - a))
            track.append(pts[-1])
            coords = []
            for j, (u, v) in enumerate(track):
                width = dt[round(v), round(u)]
                tone = ink[round(v), round(u)]
                f = 0.075 + min(0.79, width * 0.107) + 0.12 * tone
                if j == 0:
                    f *= 0.78
                if j == len(track) - 1:
                    f *= 1 if "!" in accent else (0.3 if "." in accent else 0.55)
                if "." in accent:
                    f *= 0.78
                if "~" in accent and abs(j / len(track) - 0.5) < 0.15:
                    f *= 0.6
                coords += [round(u * 10), round(v * 10), min(98, round(f * 100))]
            out.append([n, accent, coords])
            cv.polylines(used, [pts], False, 1.85, 3)

    # Exclude redundant passes wholly inside already covered ink.
    cover = np.zeros_like(mask)
    keep = set()
    for j in sorted(range(len(out)), key=lambda j: (out[j][1] == "+", -len(out[j][2]))):
        _, ac, r = out[j]
        a = np.rint(np.array(r).reshape(-1, 3)[:, :2] / 10).astype(np.int32)
        line = cv.polylines(np.zeros_like(mask), [a], False, 1, 1)
        new = int((line * (1 - cover)).sum())
        if new < min(3, line.sum()) and keep:
            continue
        if ac == "+" and (new < 4 or new < 0.55 * line.sum()):
            continue
        keep.add(j)
        cv.polylines(cover, [a], False, 1, 4)
    return dict(parts=[r for j, r in enumerate(out) if j in keep], beat=phrases[i])


if __name__ == "__main__":
    from concurrent.futures import ProcessPoolExecutor

    with ProcessPoolExecutor(6) as ex:
        result = list(ex.map(build, range(324), chunksize=5))
    print(sum(len(x["parts"]) for x in result), "runs")
    assert all(q["parts"] for q in result)
    Path("assets/pen.json").write_text(
        json.dumps(result, separators=(",", ":")), encoding="utf8"
    )
