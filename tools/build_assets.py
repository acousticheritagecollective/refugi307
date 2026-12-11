"""Embed assets so index.html also works when opened straight from disk (file://).
Run from the refugi307 folder:  python3 tools/build_assets.py"""
import base64, json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
A = root / 'assets'
b64 = lambda p: base64.b64encode((A / p).read_bytes()).decode()
data = {
    'gltf': (A / 'refugi307.gltf').read_text(),
    'ir': b64('ir_tunel03_stereo.wav'),
    'steps': b64('steps.wav'),
    'voice': b64('narration.mp3'),
    'voiceCa': b64('narration_ca.mp3'),
    'stepsMeta': json.loads((A / 'steps.json').read_text()),
    'cues': json.loads((A / 'narration_cues.json').read_text()),
    'cuesCa': json.loads((A / 'narration_ca_cues.json').read_text()),
    'spaces': json.loads((A / 'spaces.json').read_text()),
    'exits': json.loads((A / 'exits.json').read_text()),
}
(root / 'assets.js').write_text('window.R307_ASSETS=' + json.dumps(data, separators=(',', ':')) + ';\n')
faces = [('Stardos Stencil', 400, 'stardos-stencil-latin-400-normal.woff2'), ('Stardos Stencil', 700, 'stardos-stencil-latin-700-normal.woff2'),
         ('IBM Plex Mono', 400, 'ibm-plex-mono-latin-400-normal.woff2'), ('IBM Plex Mono', 500, 'ibm-plex-mono-latin-500-normal.woff2')]
css = ''.join(f"@font-face{{font-family:'{f}';font-weight:{w};font-style:normal;font-display:swap;src:url(data:font/woff2;base64,{b64('fonts/'+fn)}) format('woff2');}}\n" for f, w, fn in faces)
(root / 'fonts.css').write_text(css)
print('assets.js', (root / 'assets.js').stat().st_size, 'fonts.css', (root / 'fonts.css').stat().st_size)

# archival photos for the exit projections → slides.js (loaded lazily by the app)
sl = A / 'slides'
if (sl / 'slides.json').exists():
    from PIL import Image, ImageStat
    items = []
    for e in json.loads((sl / 'slides.json').read_text()):
        f = sl / e['file']
        mean = ImageStat.Stat(Image.open(f).convert('L').resize((32, 18))).mean[0] / 255
        items.append({'data': 'data:image/jpeg;base64,' + base64.b64encode(f.read_bytes()).decode(), 'mean': round(mean, 3)})
    meta = json.loads((sl / 'slides.json').read_text())
    for e, it in zip(meta, items): e['mean'] = it['mean']
    (sl / 'slides.json').write_text(json.dumps(meta, indent=1, ensure_ascii=False))
    (root / 'slides.js').write_text('window.R307_SLIDES=' + json.dumps(items, separators=(',', ':')) + ';\n')
    print('slides.js', (root / 'slides.js').stat().st_size, len(items), 'photos')
