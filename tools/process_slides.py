"""Normalise archival photos for the Refugi 307 exit projections.
1280x720, unified black & white look, light restoration + EDSR super-resolution when upscaling.
usage: python3 tools/process_slides.py <src_dir> assets/slides
Requires opencv-contrib-python, pillow, pillow-jxl-plugin and the EDSR_x2.pb / EDSR_x4.pb models
(https://github.com/Saafke/EDSR_Tensorflow/tree/master/models) next to this script."""
import sys, os, json, cv2, numpy as np
import pillow_jxl  # noqa: F401  (JPEG XL support for PIL)
from PIL import Image

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
W, H = 1280, 720
EXCLUDE = {
    '496-1-1024x647.jpg',            # interior of a shelter, not the street outside
    '9783-1024x702.jpg',             # duplicate of "9783-1024x702 (1).jpg"
    'Catalunya-Barcelona-docuseries_0004_0_EFEDATA_Foto_9361916-1987-Emergency-workers-deal-with-casualties-of-the-hipercor-bombing-by-ETA.jpg',  # 1987
}
_sr = {}
def sr(img, f):
    if f not in _sr:
        m = cv2.dnn_superres.DnnSuperResImpl_create(); m.readModel(os.path.join(os.path.dirname(__file__), f'EDSR_x{f}.pb')); m.setModel('edsr', f); _sr[f] = m
    return _sr[f].upsample(img)

def trim_borders(g):
    h, w = g.shape
    def edge_ok(line): return line.std() < 9 and (line.mean() > 205 or line.mean() < 35)
    t = b = l = r = 0
    while t < h * 0.08 and edge_ok(g[t, :]): t += 1
    while b < h * 0.08 and edge_ok(g[h - 1 - b, :]): b += 1
    while l < w * 0.08 and edge_ok(g[:, l]): l += 1
    while r < w * 0.08 and edge_ok(g[:, w - 1 - r]): r += 1
    pad = 2 if (t or b or l or r) else 0
    return g[t + (pad if t else 0): h - b - (pad if b else 0), l + (pad if l else 0): w - r - (pad if r else 0)]

def upscale_to(g, tw, th):
    """g: grayscale crop. returns grayscale tw x th, super-resolved if enlarging a lot"""
    s = max(tw / g.shape[1], th / g.shape[0])
    if s > 1.45:
        g = cv2.fastNlMeansDenoising(g, None, h=5, templateWindowSize=7, searchWindowSize=21)  # JPEG blocks
        f = 2 if s <= 2.3 else 4
        g = cv2.cvtColor(sr(cv2.cvtColor(g, cv2.COLOR_GRAY2BGR), f), cv2.COLOR_BGR2GRAY)
    interp = cv2.INTER_AREA if g.shape[1] > tw else cv2.INTER_LANCZOS4
    return cv2.resize(g, (tw, th), interpolation=interp)

def cover_crop(g, aspect):
    h, w = g.shape
    if w / h > aspect:
        nw = int(round(h * aspect)); x0 = (w - nw) // 2; return g[:, x0:x0 + nw]
    nh = int(round(w / aspect)); y0 = int((h - nh) * 0.4); return g[y0:y0 + nh, :]

def tone(g, seed):
    lo, hi = np.percentile(g, (0.4, 99.6))
    lut = np.clip((np.arange(256) - lo) * 255.0 / max(1, hi - lo), 0, 255)
    # gentle S-curve, same for every photo
    x = lut / 255.0; lut = 255 * (x + 0.18 * x * (1 - x) * (2 * x - 1) * -1 * -1)
    g = cv2.LUT(g, np.clip(lut, 0, 255).astype(np.uint8))
    cl = cv2.createCLAHE(clipLimit=1.6, tileGridSize=(8, 8)).apply(g)
    g = cv2.addWeighted(g, 0.45, cl, 0.55, 0)
    blur = cv2.GaussianBlur(g, (0, 0), 1.3)
    g = cv2.addWeighted(g, 1.45, blur, -0.45, 0)                 # unsharp mask
    rng = np.random.default_rng(seed)
    grain = rng.normal(0, 5.5, (H // 2, W // 2)).astype(np.float32)
    grain = cv2.resize(grain, (W, H), interpolation=cv2.INTER_LINEAR)
    g = cv2.add(g.astype(np.float32), grain)
    return np.clip(g, 0, 255).astype(np.uint8)

files = sorted(f for f in os.listdir(SRC) if not f.startswith('.') and f not in EXCLUDE)
done = []
for i, f in enumerate(files):
    out = os.path.join(OUT, f'{len(done) + 1:02d}.jpg')
    g = np.array(Image.open(os.path.join(SRC, f)).convert('L'))
    g = trim_borders(g)
    a = g.shape[1] / g.shape[0]
    if 1.25 <= a <= 2.2:
        img = upscale_to(cover_crop(g, W / H), W, H)
    else:
        # portrait / square: whole photo centred over a blurred, darkened copy of itself
        fh = H; fw = int(round(a * fh))
        fg = upscale_to(g, fw, fh)
        bg = cv2.resize(cover_crop(g, W / H), (W // 8, H // 8), interpolation=cv2.INTER_AREA)
        bg = cv2.GaussianBlur(cv2.resize(bg, (W, H)), (0, 0), 18)
        bg = cv2.convertScaleAbs(bg, alpha=0.38)
        img = bg.copy(); x0 = (W - fw) // 2; img[:, x0:x0 + fw] = fg
        # soft shadow edges
        for k in range(14):
            al = (k + 1) / 15
            img[:, x0 + k] = (img[:, x0 + k] * al).astype(np.uint8); img[:, x0 + fw - 1 - k] = (img[:, x0 + fw - 1 - k] * al).astype(np.uint8)
    img = tone(img, i)
    cv2.imwrite(out, img, [cv2.IMWRITE_JPEG_QUALITY, 86, cv2.IMWRITE_JPEG_PROGRESSIVE, 1])
    done.append({'file': os.path.basename(out), 'source': f})
    print(len(done), f, g.shape, flush=True)
json.dump(done, open(os.path.join(OUT, 'slides.json'), 'w'), indent=1)
