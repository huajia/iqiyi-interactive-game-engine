"""Release-side visual word checks. No network, subprocess model downloads or runtime payload."""
import base64
import gzip
import hashlib
import io
import json
from pathlib import Path
import re
import tempfile
import unicodedata
from urllib.parse import unquote_to_bytes
import xml.etree.ElementTree as ET

from PIL import Image

IMAGES = {'.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg'}
DATA = re.compile(
    r'data:(image/(?:png|jpeg|jpg|webp|gif|svg\+xml)|video/mp4|text/javascript|application/gzip)'
    r'((?:;[\w.+-]+(?:=[\w.+-]+)?)*)'
    r',([^\s"\'<>\\)]+)', re.I)
MODELS = {
    'Det': ('ch_PP-OCRv4_det_infer.onnx', 'd2a7720d45a54257208b1e13e36a8479894cb74155a5efe29462512d42f49da9'),
    'Rec': ('ch_PP-OCRv4_rec_infer.onnx', '48fc40f24f6d2a207a2b1091d3437eb3cc3eb6b676dc3ef9c37384005483683b'),
    'Cls': ('ch_ppocr_mobile_v2.0_cls_infer.onnx', 'e47acedf663230f8863ff1ab0e64dd2d82b838fceb5957146dab185a89d6215c'),
}


def reject_av1(streams, fail):
    for i, stream in enumerate(streams):
        if stream.get('codec_type') != 'video':
            continue
        name = str(stream.get('codec_name', '')).lower()
        tag = str(stream.get('codec_tag_string', '')).lower()
        if name == 'av1' or tag == 'av01':
            fail('VIDEO_AV1_FORBIDDEN', 'AV1 video stream %s (%s/%s). Export H.264 yuv420p instead.'
                 % (stream.get('index', i), name, tag))


def rules(value):
    text = ''.join(unicodedata.normalize('NFKC', value).casefold().split())
    return [word for word in ('game', '¥', '$') if word in text]


def create_engine():
    import rapidocr
    from rapidocr import RapidOCR
    # Supply all model paths explicitly. An empty visualizer font disables the
    # optional font download. This scanner never renders RapidOCR annotations.
    params = {'Global.font_path': '', 'Global.use_cls': False,
              'Global.text_score': 0.30, 'Det.limit_type': 'max',
              'Det.limit_side_len': 1152, 'EngineConfig.onnxruntime.intra_op_num_threads': 2,
              'EngineConfig.onnxruntime.inter_op_num_threads': 1}
    for key, (name, expected) in MODELS.items():
        file = Path(rapidocr.__file__).parent / 'models' / name
        if not file.is_file() or hashlib.sha256(file.read_bytes()).hexdigest() != expected:
            raise ValueError('Missing or changed local OCR model: ' + name)
        params[key + '.model_path'] = str(file)
    return RapidOCR(params=params)


def forked_currency(mask):
    """A narrow fallback for an isolated, high-contrast, double-bar currency icon."""
    import cv2
    import numpy as np
    x, y, w, h = cv2.boundingRect(mask.astype('uint8'))
    if h < 16 or not .42 <= w/h <= 1.25:
        return None
    glyph = cv2.resize(mask[y:y+h, x:x+w].astype('uint8'), (48, 64),
                       interpolation=cv2.INTER_NEAREST)
    widths = glyph.sum(axis=1)
    full = np.flatnonzero(widths >= 30)
    bands = np.split(full, np.where(np.diff(full) > 1)[0] + 1)
    if len(bands) != 2:
        return None
    upper, lower = bands
    if not (22 <= upper[0] < upper[-1]+1 <= 42 and upper[-1]+2 < lower[0] <= 51
            and lower[-1] <= 56 and max(len(upper), len(lower)) <= 10):
        return None
    post = glyph[lower[-1]+1:62]
    if post[:, 19:29].mean() < .25 or post[:, :16].any() or post[:, 32:].any():
        return None
    left, right = [], []
    for row in glyph[2:upper[0]-3]:
        cols = np.flatnonzero(row)
        if len(cols) < 2 or len(cols) > 27:
            continue
        left.append(cols[0])
        right.append(cols[-1])
    if len(left) < 13 or max(left[:3]) > 8 or min(right[:3]) < 39:
        return None
    if min(left[-3:]) < 9 or max(right[-3:]) > 38:
        return None
    if np.count_nonzero(glyph[2:14, 18:30]) > 5:
        return None
    return [x, y, x+w, y+h]


class ContentScanner:
    def __init__(self, probe, run, scratch):
        self.probe, self.run, self.scratch = probe, run, scratch
        self.engine = None
        self.cache = {}
        self.decoded_bytes = 0

    def recognize(self, img):
        import numpy as np
        import cv2
        if self.engine is None:
            self.engine = create_engine()
        a = np.asarray(img.convert('RGBA'))
        alpha = a[:, :, 3]
        if not alpha.any():
            return []
        hits = {}
        for bg in ((255, 0) if alpha.min() < 255 else (255,)):
            if bg == 255 and alpha.min() == 255:
                rgb = a[:, :, :3]
            else:
                canvas = Image.new('RGB', img.size, (bg, bg, bg))
                canvas.paste(img, mask=Image.fromarray(alpha))
                rgb = np.asarray(canvas)
            bgr = np.ascontiguousarray(rgb[:, :, ::-1])
            gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
            if int(gray.max()) - int(gray.min()) < 5:
                continue
            h, w = gray.shape
            # Magnify small labels. Overlap large texture tiles so lettering
            # crossing a tile edge also gets a complete pass.
            scale = min(4, max(1, 152 / min(h, w)), max(1, 1152 / max(h, w)))
            windows = [(0, 0, w, h)]
            if max(w, h) > 1280:
                windows.extend((x, y, min(x + 1024, w), min(y + 1024, h))
                               for y in range(0, h, 832) for x in range(0, w, 832)
                               if min(w-x, h-y) > 16)
            for x, y, right, bottom in windows:
                tile = bgr[y:bottom, x:right]
                if scale > 1:
                    tile = cv2.resize(tile, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC)
                result = self.engine(tile, use_det=True, use_cls=False)
                if not result.txts:
                    continue
                for word, score, quad in zip(result.txts, result.scores, result.boxes):
                    pts = np.asarray(quad) / scale
                    box = [x+int(pts[:, 0].min()), y+int(pts[:, 1].min()),
                           x+int(pts[:, 0].max()), y+int(pts[:, 1].max())]
                    for term in rules(word):
                        if term not in hits or score > hits[term]['score']:
                            hits[term] = dict(term=term, score=round(float(score), 4), box=box)
            # Single symbols, tiny transparent buttons and edge-cropped labels
            # can be missed by the line detector. Run recognition on the ink.
            if not hits:
                ref = int(np.median(np.concatenate([gray[0], gray[-1], gray[:, 0], gray[:, -1]])))
                mask = np.abs(gray.astype('int16') - ref) >= 48
                fork = forked_currency(mask)
                if fork:
                    hits['¥'] = dict(term='¥', box=fork, score=None)
                    break
                x, y, bw, bh = cv2.boundingRect(mask.astype('uint8'))
                if (max(bw, bh) <= 768 or min(bw, bh) <= 180) and min(bw, bh) >= 5 and .18 <= bw/bh <= 16 and mask.mean() < .70:
                    pad = max(2, round(bh * .12))
                    patch = cv2.copyMakeBorder(bgr[y:y+bh,x:x+bw], pad, pad, pad, pad,
                                               cv2.BORDER_CONSTANT, value=(ref,)*3)
                    r = self.engine(patch, use_det=False, use_cls=False)
                    for word, score in zip(r.txts or (), r.scores or ()):
                        for term in rules(word):
                            if score >= (.46 if term == '¥' else .78):
                                hits[term] = dict(term=term, score=round(float(score), 4),
                                                  box=[x, y, x+bw, y+bh])
        return list(hits.values())

    def image(self, raw, svg, row, source):
        digest = hashlib.sha256(raw).hexdigest()
        key = digest, svg
        if key not in self.cache:
            findings = []
            if svg:
                from resvg_py import svg_to_bytes
                text = raw.decode('utf-8-sig')
                root = ET.fromstring(text)
                for node in root.iter():
                    if node.tag.split('}')[-1] == 'text':
                        for term in rules(''.join(node.itertext())):
                            findings.append(dict(term=term, method='svg-text', frame=0))
                    for name, value in node.attrib.items():
                        if name.split('}')[-1] == 'href' and node.tag.split('}')[-1] in ('image','use','feImage'):
                            if not value.strip().startswith(('#', 'data:')):
                                raise ValueError('External SVG content cannot be verified. Embed the image.')
                raw = svg_to_bytes(svg_string=text, width=1024, font_family='sans-serif')
            with Image.open(io.BytesIO(raw)) as im:
                count = getattr(im, 'n_frames', 1)
                for frame in range(count):
                    im.seek(frame)
                    if im.width * im.height > 32000000:
                        raise ValueError('Oversize image for OCR. Split the texture.')
                    for hit in self.recognize(im.convert('RGBA')):
                        findings.append(dict(**hit, method='ocr' if hit['score'] is not None else 'double-bar-shape', frame=frame))
            self.cache[key] = count, findings
        count, findings = self.cache[key]
        row.setdefault('imageChecks', []).append(dict(source=source, sha256=digest, frames=count))
        for hit in findings:
            row['findings'].append(dict(code='IMAGE_TEXT_FORBIDDEN', severity='error',
                detail='Prohibited image label: ' + hit['term'],
                evidence=dict(file=row['file'], source=source, **hit)))

    def inline_video(self, raw, row, source):
        with tempfile.NamedTemporaryFile(dir=self.scratch, suffix='.mp4', delete=False) as out:
            out.write(raw)
        file = Path(out.name)
        try:
            streams = json.loads(self.run([self.probe, '-v', 'error', '-show_streams',
                                           '-of', 'json', file])).get('streams', [])
            if not any(s.get('codec_type') == 'video' for s in streams):
                raise ValueError('Missing embedded video stream')
            reject_av1(streams, lambda code, msg: row['findings'].append(
                dict(code=code, severity='error', detail=msg, evidence=dict(file=row['file'], source=source))))
        finally:
            file.unlink(missing_ok=True)

    def inline(self, value, row, source, depth=0):
        for i, match in enumerate(DATA.finditer(value)):
            if depth > 3:
                raise ValueError('Nested media too deep for content audit')
            mime, options, encoded = match.groups()
            mime, options = mime.lower(), options.lower()
            if mime in ('application/gzip','text/javascript') and ';base64' not in options:
                continue
            payload = unquote_to_bytes(encoded)
            if ';base64' in options:
                block = re.match(rb'[A-Za-z0-9+/]+={0,2}', payload)
                if not block:
                    raise ValueError('Missing Base64 data')
                payload = base64.b64decode(block.group(), validate=True)
            if mime == 'application/gzip':
                if ';island-resource' not in options:
                    continue
                with gzip.GzipFile(fileobj=io.BytesIO(payload)) as gz:
                    payload = gz.read(16777217)
                if len(payload) > 16777216:
                    raise ValueError('Inline decompression budget exceeded')
            self.decoded_bytes += len(payload)
            if self.decoded_bytes > 134217728:
                raise ValueError('Inline content audit budget exceeded')
            label = source + '/inline-' + str(i)
            if mime.startswith('image/'):
                self.image(payload, mime == 'image/svg+xml', row, label)
                if mime == 'image/svg+xml':
                    self.inline(payload.decode('utf-8-sig'), row, label, depth+1)
            elif mime == 'video/mp4':
                self.inline_video(payload, row, label)
            else:
                self.inline(payload.decode('utf-8-sig'), row, label, depth+1)

    def inspect(self, file, row):
        ext = file.suffix.lower()
        if ext not in IMAGES | {'.js','.mjs','.html','.css','.json','.txt','.xml'}:
            return
        try:
            raw = file.read_bytes()
            if hashlib.sha256(raw).hexdigest() != row['sha256']:
                raise ValueError('Changed input between decode and visual inspection')
            if ext in IMAGES:
                self.image(raw, ext == '.svg', row, 'file')
                if ext != '.svg':
                    return
            value = raw.decode('utf-8-sig')
            if ext == '.json':
                obj = json.loads(value)
                stack = [obj]
                while stack:
                    obj = stack.pop()
                    if isinstance(obj, list):
                        stack.extend(obj)
                    elif isinstance(obj, dict):
                        if obj.get('encoding') == 'base64' and isinstance(obj.get('data'), str):
                            mime = str(obj.get('mime', '')).lower()
                            if mime.startswith(('image/', 'video/')):
                                self.inline('data:' + mime + ';base64,' + obj['data'], row, 'json')
                        stack.extend(obj.values())
                    elif isinstance(obj, str) and 'data:' in obj.lower():
                        self.inline(obj, row, 'json')
            else:
                self.inline(value, row, 'file')
        except Exception as exc:
            row['findings'].append(dict(code='MEDIA_CONTENT_UNVERIFIED', severity='error',
                detail=type(exc).__name__ + ': ' + str(exc)[:240],
                evidence=dict(file=row['file'])))
        finally:
            row['passed'] = not any(f['severity'] == 'error' for f in row['findings'])
