# Generates track albedo + paint mask textures for the Blender grid scene.
import numpy as np, json
from PIL import Image, ImageDraw, ImageFont, ImageFilter
rng = np.random.default_rng(11)
PPM = 60                      # pixels per metre
X0, X1 = -10.0, 190.0         # track texture extent (m)
Y0, Y1 = -8.0, 8.0
W, H = int((X1 - X0) * PPM), int((Y1 - Y0) * PPM)
def px(x): return int((x - X0) * PPM)
def py(y): return int((Y1 - y) * PPM)
def noise(cx, cy):
    a = rng.random((H // cy + 3, W // cx + 3)).astype(np.float32)
    im = Image.fromarray((a * 255).astype(np.uint8)).resize(((W // cx + 3) * cx, (H // cy + 3) * cy), Image.BICUBIC)
    return np.asarray(im, np.float32)[:H, :W] / 255 - .5
def blur(a, r):
    return np.asarray(Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255
Y = np.arange(H)[:, None]; X = np.arange(W)[None, :]
ym = Y1 - Y / PPM   # metres
# asphalt tone from a photographed CC0 aerial asphalt texture (Poly Haven, aerial_asphalt_01), tiled with random mirrors
def photo_ground(w, h, seed):
    r = np.random.default_rng(seed)
    src = Image.open('asphalt_photo.jpg').convert('RGB')
    T = int(30 * PPM); src = src.resize((T, T), Image.LANCZOS)
    step = int(T * 0.7)
    acc = np.zeros((h + T, w + T, 3), np.float32); wt = np.zeros((h + T, w + T, 1), np.float32)
    win1 = np.sin(np.linspace(0, np.pi, T)) ** 2 + 1e-3
    win = (win1[:, None] * win1[None, :])[..., None]
    for ty in range(-step, h, step):
        for tx in range(-step, w, step):
            t = src
            if r.random() < .5: t = t.transpose(Image.FLIP_LEFT_RIGHT)
            if r.random() < .5: t = t.transpose(Image.FLIP_TOP_BOTTOM)
            a_ = np.asarray(t, np.float32) / 255
            y0, x0 = ty + step, tx + step
            if y0 < 0 or x0 < 0: continue
            hh = min(T, acc.shape[0] - y0); ww = min(T, acc.shape[1] - x0)
            acc[y0:y0 + hh, x0:x0 + ww] += a_[:hh, :ww] * win[:hh, :ww]; wt[y0:y0 + hh, x0:x0 + ww] += win[:hh, :ww]
    a = (acc / wt)[step:step + h, step:step + w]
    # restore contrast lost by blending
    m = a.mean((0, 1), keepdims=True); a = m + (a - m) * 1.35
    a = np.clip(a, 0, 1) ** 2.2  # to linear
    return a
photo = photo_ground(W, H, 3)
lum = photo.mean(-1)
base = lum / lum.mean() * 0.16
sp = rng.random((H, W)).astype(np.float32)
# off-line dust lighter near edges, rubbered centre lanes darker
lane = np.exp(-((ym - 4) / 2.2) ** 2) + np.exp(-((ym + 4) / 2.2) ** 2)
base *= 1 - 0.18 * lane * (0.7 + 0.6 * (noise(300, 20) + .5))
edge = np.clip((np.abs(ym) - 6.0) / 1.8, 0, 1)
base *= 1 + 0.18 * edge
# repaired patch
patch = blur((noise(500, 300) > 0.33).astype(np.float32), 6)
base *= 1 - 0.07 * patch
# slots
START = 178.0
slots = []
for i in range(22):
    fx = 172.0 - 8.0 * i
    fy = 4.0 if i % 2 == 0 else -4.0
    slots.append((fx, fy))
# launch / burnout marks forward from rear wheels
marks = np.zeros((H, W), np.float32)
for fx, fy in slots:
    for dy in (-0.8, 0.8):
        y = py(fy + dy)
        x0 = px(fx - 3.6); L = int(rng.uniform(6, 14) * PPM)
        xs = np.arange(x0, min(W, x0 + L))
        f = np.linspace(1, 0, len(xs)) ** 1.5
        marks[y - 7:y + 8, xs] += f[None, :]
marks = blur(np.clip(marks, 0, 1), 3) * (0.6 + 0.8 * (noise(20, 6) + .5))
base *= 1 - 0.65 * np.clip(marks, 0, 1)
# paint
pm = Image.new('L', (W, H), 0); d = ImageDraw.Draw(pm)
def R(x0, y0, x1, y1): d.rectangle([px(x0), py(y1), px(x1), py(y0)], fill=255)
R(X0, 7.6, X1, 7.8); R(X0, -7.8, X1, -7.6)                # edge lines
R(START, -7.6, START + 0.3, 7.6)                           # start line
# chequered band
cq = 0.5
for r, yy in enumerate(np.arange(-7.6, 7.6, cq)):
    for c, xx in enumerate(np.arange(START + 0.5, START + 0.5 + 3 * cq, cq)):
        if (r + c) % 2 == 0: R(xx, yy, xx + cq, yy + cq)
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', int(1.3 * PPM))
for i, (fx, fy) in enumerate(slots):
    hw, t, leg = 1.75, 0.15, 1.3
    R(fx - t, fy - hw, fx, fy + hw)
    R(fx - leg, fy + hw - t, fx, fy + hw); R(fx - leg, fy - hw, fx, fy - hw + t)
    tl = Image.new('L', (int(3 * PPM), int(1.8 * PPM)), 0)
    ImageDraw.Draw(tl).text((tl.width // 2, tl.height // 2), str(i + 1), font=font, fill=255, anchor='mm')
    tl = tl.rotate(90, expand=True)
    pm.paste(tl, (px(fx + 0.6), py(fy) - tl.height // 2), tl)
pm = np.asarray(pm, np.float32) / 255
wear = np.clip(0.6 + 1.5 * noise(6, 6) + 0.8 * noise(40, 40), 0, 1)
pm = blur(pm, 0.7) * np.clip(0.8 + 1.5 * (lum / lum.mean() - 1) + 0.4 * (sp - .5), .45, 1) * (0.7 + 0.3 * wear)
tint = photo / np.maximum(photo.mean(-1, keepdims=True), 1e-4)
alb = base[..., None] * (0.6 + 0.4 * tint) * np.array([.98, 1.0, 1.03])
alb = alb * (1 - pm[..., None]) + np.array([.72, .72, .70]) * pm[..., None]
Image.fromarray((np.clip(alb, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save('track_albedo.png')
Image.fromarray((pm * 255).astype(np.uint8)).save('track_paint.png')
json.dump(dict(slots=slots, start=START), open('slots.json', 'w'))
# kerb texture (red/white blocks, 1m each), 1 m wide
KW, KH = int(200 * PPM / 2), int(1.0 * PPM)
kx = np.arange(KW)[None, :] / (PPM / 2)
kb = (np.floor(kx) % 2 == 0)
k = np.where(kb[..., None], np.array([.55, .08, .07]), np.array([.78, .78, .76])) * np.ones((KH, 1, 1))
kp = photo_ground(KW, KH, 21).mean(-1, keepdims=True); kn = np.clip(kp / kp.mean(), .5, 1.4) ** 0.8
Image.fromarray((np.clip(k * kn, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save('kerb.png')
# pit lane ground (lighter, cleaner)
PW, PH = W, int(13 * PPM)
pp = photo_ground(PW, PH, 9)
pl = pp.mean(-1, keepdims=True)
pit = (pl / pl.mean() * 0.20) * (0.6 + 0.4 * pp / np.maximum(pl, 1e-4))
Image.fromarray((np.clip(pit, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save('pit_albedo.png')
# grass: mown stripes + clumps
GW, GH = 2000, 400
g1 = rng.random((GH // 4 + 2, GW // 4 + 2)); g = np.asarray(Image.fromarray((g1 * 255).astype(np.uint8)).resize((GW + 8, GH + 8), Image.BICUBIC), np.float32)[:GH, :GW] / 255
g2 = rng.random((GH // 40 + 2, GW // 40 + 2)); gb = np.asarray(Image.fromarray((g2 * 255).astype(np.uint8)).resize((GW + 80, GH + 80), Image.BICUBIC), np.float32)[:GH, :GW] / 255
xx = np.arange(GW)[None, :]
stripe = 0.08 * np.tanh(4 * np.sin(xx / 60 * np.pi))
fine = rng.random((GH, GW)) * 0.25
v = 0.75 + 0.25 * (g - .5) + 0.3 * (gb - .5) + stripe + fine - .12
gr = np.stack([0.05 * v, 0.13 * v, 0.035 * v], -1)
Image.fromarray((np.clip(gr, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).save('grass_albedo.png')
print('textures', W, H)
