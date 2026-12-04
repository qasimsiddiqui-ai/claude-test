# Draws fixtures/paper-bullion.jpg: a procedural render of gold bars in a vault
# (own work of this repository, CC0), the raster photo the Paper example frames.
#   python3 make-paper-bullion.py | ffmpeg -f rawvideo -pix_fmt rgb24 -s 1600x1200 -i - -vf gblur=sigma=1 -pix_fmt yuvj420p -q:v 3 fixtures/paper-bullion.jpg
# Needs numpy (the Kokoro venv has it).
import sys
import numpy as np

rng = np.random.default_rng(7)
W, H = 1600, 1200
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
img = np.zeros((H, W, 3), np.float32)
k = yy / H
img[..., 0] = 30 + 25 * k
img[..., 1] = 27 + 20 * k
img[..., 2] = 24 + 14 * k
img[yy >= 760] = (44, 38, 30)


def fill(poly, color):
    p = np.array(poly, np.float32)
    x0, y0 = np.floor(p.min(0)).astype(int)
    x1, y1 = np.ceil(p.max(0)).astype(int)
    x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, W), min(y1, H)
    X, Y = xx[y0:y1, x0:x1], yy[y0:y1, x0:x1]
    n = len(p)
    cross = [(p[(i + 1) % n, 0] - p[i, 0]) * (Y - p[i, 1]) - (p[(i + 1) % n, 1] - p[i, 1]) * (X - p[i, 0]) for i in range(n)]
    m = np.all([c >= 0 for c in cross], 0) | np.all([c <= 0 for c in cross], 0)
    img[y0:y1, x0:x1][m] = color


def bar(cx, cy, s, shade):
    w, dp, h, tw, td = 1.0 * s, 0.48 * s, 0.22 * s, 0.84 * s, 0.36 * s
    P = lambda x, y, z: (cx + (x - y) * 0.87, cy + (x + y) * 0.42 - z)
    b = [P(-w / 2, -dp / 2, 0), P(w / 2, -dp / 2, 0), P(w / 2, dp / 2, 0), P(-w / 2, dp / 2, 0)]
    t = [P(-tw / 2, -td / 2, h), P(tw / 2, -td / 2, h), P(tw / 2, td / 2, h), P(-tw / 2, td / 2, h)]
    g = lambda f: np.minimum(255, np.array([212, 167, 44]) * f * shade)
    fill([b[1], b[2], t[2], t[1]], g(0.62))
    fill([b[2], b[3], t[3], t[2]], g(0.9))
    fill(t, g(1.2))


s = 150
for layer, n in enumerate([5, 4, 3, 2]):
    for i in range(n):
        for j in (1, 0):
            bar(470 + i * s * 0.89 - j * s * 0.44 + layer * s * 0.45, 700 + j * s * 0.21 + i * s * 0.43 - layer * s * 0.27, s, 0.85 + 0.3 * rng.random())
dx, dy = (xx - W * 0.55) / W, (yy - H * 0.55) / H
v = np.maximum(0.25, 1 - 1.6 * (dx * dx + dy * dy))
img = img * v[..., None] + rng.normal(0, 3.5, img.shape)
sys.stdout.buffer.write(np.clip(img, 0, 255).astype(np.uint8).tobytes())
