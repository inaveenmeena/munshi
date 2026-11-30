"""Builds the transparent Munshi images and PWA icons from assets/munshi-source.png.

    python3 -m pip install pillow && python3 scripts/make-mascot.py

The background around the drawing is flood-filled from the top and sides
(not the bottom, so the open shirt stays white) and made transparent.
"""
from collections import deque
from PIL import Image, ImageDraw, ImageFilter

SRC, PUB = 'assets/munshi-source.png', 'web/public'
INK, LIME, SAND = (28, 27, 24), (250, 249, 246, 255), (239, 236, 228, 255)


def cut_out(path):
    im = Image.open(path).convert('L')
    w, h = im.size
    im = im.crop((14, 14, w - 14, h))  # drop the scan-frame lines
    w, h = im.size
    px = im.load()
    bg = bytearray(w * h)
    q = deque()

    def seed(x, y):
        if px[x, y] > 200 and not bg[y * w + x]:
            bg[y * w + x] = 1
            q.append((x, y))

    for x in range(w):
        seed(x, 0)
    for y in range(h):
        seed(0, y)
        seed(w - 1, y)
    while q:
        x, y = q.popleft()
        for nx, ny in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
            if 0 <= nx < w and 0 <= ny < h and not bg[ny * w + nx] and px[nx, ny] > 200:
                bg[ny * w + nx] = 1
                q.append((nx, ny))
    near = Image.frombytes('L', (w, h), bytes(v * 255 for v in bg)).filter(ImageFilter.MaxFilter(5)).load()
    out = Image.new('RGBA', (w, h))
    o = out.load()
    for y in range(h):
        for x in range(w):
            lum = px[x, y]
            if bg[y * w + x]:
                o[x, y] = (*INK, 0)
            elif near[x, y]:
                o[x, y] = (*INK, max(0, min(255, int((255 - lum) * 1.25))))
            else:
                o[x, y] = (lum, lum, lum, 255)
    return out.crop(out.getbbox())


def fit(m, h):
    return m.resize((round(m.width * h / m.height), h), Image.LANCZOS)


def save(img, path):
    img.convert('RGBA').quantize(colors=48, method=Image.FASTOCTREE, dither=Image.NONE).save(path, optimize=True)


def icon(m, size, scale, radius, path):
    c = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(c)
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=LIME)
    r, cx, cy = int(size * 0.36), size // 2, int(size * 0.46)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=SAND)
    f = fit(m, int(size * scale))
    c.alpha_composite(f, ((size - f.width) // 2, size - f.height))
    save(c, path)


if __name__ == '__main__':
    m = cut_out(SRC)
    save(fit(m, 560), f'{PUB}/munshi.png')
    save(fit(m, 160), f'{PUB}/munshi-sm.png')
    head = m.crop((0, 0, m.width, int(m.height * 0.75)))  # head and collar, for small avatars
    save(fit(head, 128), f'{PUB}/munshi-head.png')
    icon(m, 512, 0.88, 0, f'{PUB}/icon-512.png')
    icon(m, 192, 0.88, 0, f'{PUB}/icon-192.png')
    icon(m, 512, 0.70, 0, f'{PUB}/icon-maskable-512.png')
    icon(m, 180, 0.88, 0, f'{PUB}/apple-touch-icon.png')
    icon(m, 64, 0.92, 14, f'{PUB}/favicon.png')
    print('mascot + icons written')
