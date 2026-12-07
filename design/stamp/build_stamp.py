"""Draws the Squaberry company stamp (40 mm round seal) and writes every file in design/stamp/.

    python design/stamp/build_stamp.py

Needs fontTools (pip install fonttools brotli) and, for the PNGs, the repo's node_modules (sharp);
in a git worktree without node_modules, set NODE_PATH to another checkout's node_modules.
Everything is outlined, one colour, no live text: the mark comes from
public/assets/squaberry-mark-hand.svg (its carved highlights become knock-outs) and the lettering from
the Fraunces and Figtree files in design/logo-concepts/fonts. Units are millimetres; the rings are
drawn with a slight hand-made wobble like the icons. Output is deterministic.
"""
import math
import os
import re
import subprocess
from pathlib import Path

from fontTools.pens.basePen import BasePen
from fontTools.pens.transformPen import TransformPen
from fontTools.svgLib.path import parse_path
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parents[2]
FONTS = ROOT / 'design/logo-concepts/fonts'


# ---- geometry ------------------------------------------------------------------------------------
class Shape:
    """A filled path: contours of ('M', p) ('L', p) ('C', p1, p2, p3) ('Z',)."""

    def __init__(self, rule='nonzero'):
        self.ops = []
        self.rule = rule


class ShapePen(BasePen):
    def __init__(self, shape):
        super().__init__(None)
        self.s = shape

    def _moveTo(self, p):
        self.s.ops.append(('M', p))

    def _lineTo(self, p):
        self.s.ops.append(('L', p))

    def _curveToOne(self, p1, p2, p3):
        self.s.ops.append(('C', p1, p2, p3))

    def _qCurveToOne(self, p1, p2):
        p0 = self._getCurrentPoint()
        c1 = (p0[0] + 2 / 3 * (p1[0] - p0[0]), p0[1] + 2 / 3 * (p1[1] - p0[1]))
        c2 = (p2[0] + 2 / 3 * (p1[0] - p2[0]), p2[1] + 2 / 3 * (p1[1] - p2[1]))
        self.s.ops.append(('C', c1, c2, p2))

    def _closePath(self):
        self.s.ops.append(('Z',))

    _endPath = _closePath


def poly(shape, pts):
    shape.ops.append(('M', pts[0]))
    for p in pts[1:]:
        shape.ops.append(('L', p))
    shape.ops.append(('Z',))


def bounds(shapes):
    xs, ys = [], []
    for s in shapes:
        for op in s.ops:
            for p in op[1:]:
                xs.append(p[0]); ys.append(p[1])
    return min(xs), min(ys), max(xs), max(ys)


# ---- hand-drawn wobble ---------------------------------------------------------------------------
class Noise:
    """Smooth periodic wobble along a closed outline of length L (sum of a few low harmonics)."""

    def __init__(self, seed, L, amp, harmonics=(2, 3, 5, 8, 13)):
        self.L = L
        r = seed
        self.terms = []
        for k in harmonics:
            r = (r * 16807) % 2147483647
            ph = r / 2147483647 * 2 * math.pi
            r = (r * 16807) % 2147483647
            a = amp * (0.5 + r / 2147483647) / (1 + 0.35 * k)
            self.terms.append((k, ph, a))

    def __call__(self, s):
        return sum(a * math.sin(2 * math.pi * k * s / self.L + ph) for k, ph, a in self.terms)


def rr_centerline(x, y, w, h, r, step=0.15):
    """Dense points round a rounded rectangle (clockwise in SVG space), with outward normals."""
    pts = []
    def arc(cx, cy, a0, a1):
        n = max(4, int(math.radians(abs(a1 - a0)) * r / step))
        for i in range(n):
            a = math.radians(a0 + (a1 - a0) * i / n)
            pts.append(((cx + r * math.cos(a), cy + r * math.sin(a)), (math.cos(a), math.sin(a))))
    def line(p0, p1, nrm):
        n = max(1, int(math.dist(p0, p1) / step))
        for i in range(n):
            pts.append(((p0[0] + (p1[0] - p0[0]) * i / n, p0[1] + (p1[1] - p0[1]) * i / n), nrm))
    line((x + r, y), (x + w - r, y), (0, -1)); arc(x + w - r, y + r, -90, 0)
    line((x + w, y + r), (x + w, y + h - r), (1, 0)); arc(x + w - r, y + h - r, 0, 90)
    line((x + w - r, y + h), (x + r, y + h), (0, 1)); arc(x + r, y + h - r, 90, 180)
    line((x, y + h - r), (x, y + r), (-1, 0)); arc(x + r, y + r, 180, 270)
    return pts


def circle_centerline(cx, cy, r, step=0.15):
    n = int(2 * math.pi * r / step)
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n - math.pi / 2
        out.append(((cx + r * math.cos(a), cy + r * math.sin(a)), (math.cos(a), math.sin(a))))
    return out


def band(centerline, width, seed, wobble=0.25, thick=0.12):
    """A hand-drawn ring: the centre line drifts by `wobble` mm and each edge by `thick` mm."""
    L = sum(math.dist(centerline[i][0], centerline[(i + 1) % len(centerline)][0]) for i in range(len(centerline)))
    drift, eo, ei = Noise(seed, L, wobble), Noise(seed + 101, L, thick), Noise(seed + 202, L, thick)
    outer, inner, s = [], [], 0.0
    for i, (p, n) in enumerate(centerline):
        d = drift(s)
        o = width / 2 + eo(s)
        k = width / 2 + ei(s)
        outer.append((p[0] + n[0] * (d + o), p[1] + n[1] * (d + o)))
        inner.append((p[0] + n[0] * (d - k), p[1] + n[1] * (d - k)))
        s += math.dist(p, centerline[(i + 1) % len(centerline)][0])
    sh = Shape('evenodd')
    poly(sh, outer)
    poly(sh, inner[::-1])
    return sh


def soft_square(cx, cy, size, radius, deg):
    sh = Shape()
    pts = [p for p, _ in rr_centerline(-size / 2, -size / 2, size, size, radius, 0.08)]
    c, s = math.cos(math.radians(deg)), math.sin(math.radians(deg))
    poly(sh, [(cx + x * c - y * s, cy + x * s + y * c) for x, y in pts])
    return sh


# ---- lettering -----------------------------------------------------------------------------------
class Face:
    def __init__(self, file, axes):
        font = TTFont(FONTS / file)
        self.font = instantiateVariableFont(font, axes)
        self.gs = self.font.getGlyphSet()
        self.cmap = self.font.getBestCmap()
        self.cap = self.font['OS/2'].sCapHeight

    def run(self, text, cap_mm, tracking=0.0):
        """Glyph names with advances in mm for `text` set so capitals are `cap_mm` tall."""
        s = cap_mm / self.cap
        out = []
        for ch in text:
            g = self.cmap[ord(ch)]
            out.append((g, self.gs[g].width * s + tracking * cap_mm))
        if out:
            out[-1] = (out[-1][0], out[-1][1] - tracking * cap_mm)
        return s, out

    def width(self, text, cap_mm, tracking=0.0):
        return sum(a for _, a in self.run(text, cap_mm, tracking)[1])

    def draw(self, g, matrix):
        sh = Shape()
        self.gs[g].draw(TransformPen(ShapePen(sh), matrix))
        return sh


def line_text(face, text, cap, x, y, tracking=0.0, align='middle', angle=0.0):
    """Text on a straight baseline at (x, y), optionally rotated by `angle` degrees."""
    s, run = face.run(text, cap, tracking)
    total = sum(a for _, a in run)
    start = {'start': 0, 'middle': -total / 2, 'end': -total}[align]
    c, si = math.cos(math.radians(angle)), math.sin(math.radians(angle))
    shapes, cur = [], start
    for g, a in run:
        # local (u right, v up) -> svg: x + (cur+u)*(c, si) + v*(si, -c)
        ox, oy = x + cur * c, y + cur * si
        shapes.append(face.draw(g, (s * c, s * si, s * si, -s * c, ox, oy)))
        cur += a
    return shapes


def arc_text(face, text, cap, cx, cy, r, where='top', tracking=0.0, centre=None):
    """Text round a circle. Top text sits on radius r reading clockwise with letters pointing out;
    bottom text hangs from radius r reading anticlockwise with letters pointing in."""
    s, run = face.run(text, cap, tracking)
    total = sum(a for _, a in run)
    span = total / r
    shapes, cur = [], 0.0
    for g, a in run:
        mid = cur + a / 2
        if where == 'top':
            th = math.radians(-90 if centre is None else centre) - span / 2 + mid / r
            u, t = (math.cos(th), math.sin(th)), (-math.sin(th), math.cos(th))
        else:
            th = math.radians(90 if centre is None else centre) + span / 2 - mid / r
            u, t = (-math.cos(th), -math.sin(th)), (math.sin(th), -math.cos(th))
        px, py = cx + r * math.cos(th), cy + r * math.sin(th)
        m = (s * t[0], s * t[1], s * u[0], s * u[1], px - a / 2 * t[0], py - a / 2 * t[1])
        shapes.append(face.draw(g, m))
        cur += a
    return shapes, math.degrees(span)


# ---- brand artwork -------------------------------------------------------------------------------
def mark(cx, cy, height):
    """The hand-drawn Pop mark centred on (cx, cy); each square's carved highlight is knocked out."""
    svg = (ROOT / 'public/assets/squaberry-mark-hand.svg').read_text()
    vb = [float(v) for v in re.search(r'viewBox="([^"]+)"', svg).group(1).split()]
    s = height / vb[3]
    m = (s, 0, 0, s, cx - (vb[0] + vb[2] / 2) * s, cy - (vb[1] + vb[3] / 2) * s)
    shapes, cur = [], None
    for fill, d in re.findall(r'<path fill="([^"]+)" d="([^"]+)"', svg):
        if fill.upper() != '#1C1C1C':
            cur = Shape('evenodd')
            shapes.append(cur)
        parse_path(d, TransformPen(ShapePen(cur), m))
    return shapes, vb[2] * s


# ---- the seal ------------------------------------------------------------------------------------
fraunces = Face('fraunces-latin.woff2', {'wght': 700, 'SOFT': 100, 'WONK': 1, 'opsz': 36})
figtree = Face('figtree-latin.woff2', {'wght': 800})

NAME = 'SQUABERRY'
URL = 'SQUABERRY.CO.UK'
EST = None  # e.g. 'EST. 2011' puts the founding year under the mark (left out for now)


def round_seal(d=40.0):
    R, c = d / 2, d / 2
    out = [band(circle_centerline(c, c, R - 1.05), 1.5, 11, wobble=0.1, thick=0.05),
           band(circle_centerline(c, c, R - 7.0), 0.6, 23, wobble=0.07, thick=0.035)]
    mid = R - 3.95
    out += arc_text(fraunces, NAME, 3.1, c, c, mid - 1.55, 'top', tracking=0.16)[0]
    out += arc_text(figtree, URL, 2.15, c, c, mid + 1.08, 'bottom', tracking=0.14)[0]
    for side in (-1, 1):
        a = math.radians(0 if side > 0 else 180)
        out.append(soft_square(c + mid * math.cos(a), c + mid * math.sin(a), 1.7, 0.5, 8 * side))
    if EST:
        out += mark(c, c - 1.6, 11.6)[0]
        out += line_text(figtree, EST, 1.55, c, c + 8.0, tracking=0.16)
    else:
        out += mark(c, c, 14.2)[0]
    return out, (d, d)


# ---- output --------------------------------------------------------------------------------------
INK = {'black': '#1C1C1C', 'violet': '#7C55F7'}
PT = 72 / 25.4  # points per mm
MARGIN = 5.0    # mm of blank paper round the artwork in the PDFs


def fmt(v):
    return f'{v:.3f}'.rstrip('0').rstrip('.')


def path_d(shape):
    parts = []
    for op in shape.ops:
        if op[0] == 'Z':
            parts.append('Z')
        else:
            parts.append(op[0] + ' '.join(f'{fmt(x)} {fmt(y)}' for x, y in op[1:]))
    return ''.join(parts)


def svg(shapes, w, h, fill, mirror=False, size=True):
    body = ''.join(
        f'<path{" fill-rule=\"evenodd\"" if s.rule == "evenodd" else ""} d="{path_d(s)}"/>'
        for s in shapes if s.ops)
    if mirror:
        body = f'<g transform="matrix(-1 0 0 1 {fmt(w)} 0)">{body}</g>'
    dims = f' width="{fmt(w)}mm" height="{fmt(h)}mm"' if size else ''
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {fmt(w)} {fmt(h)}"{dims}>'
            f'<title>Squaberry company stamp</title><g fill="{fill}">{body}</g></svg>\n')


def pdf(shapes, w, h, mirror=False):
    """A one-page PDF at 100% size: the artwork in solid black (DeviceGray 0) with a margin."""
    pw, ph = (w + 2 * MARGIN) * PT, (h + 2 * MARGIN) * PT
    sx = -PT if mirror else PT
    tx = (MARGIN + w) * PT if mirror else MARGIN * PT
    ops = [f'0 g {fmt(sx)} 0 0 {fmt(-PT)} {fmt(tx)} {fmt(ph - MARGIN * PT)} cm']
    for s in shapes:
        if not s.ops:
            continue
        for op in s.ops:
            if op[0] == 'M':
                ops.append(f'{fmt(op[1][0])} {fmt(op[1][1])} m')
            elif op[0] == 'L':
                ops.append(f'{fmt(op[1][0])} {fmt(op[1][1])} l')
            elif op[0] == 'C':
                ops.append(' '.join(f'{fmt(x)} {fmt(y)}' for x, y in op[1:]) + ' c')
            else:
                ops.append('h')
        ops.append('f*' if s.rule == 'evenodd' else 'f')
    stream = '\n'.join(ops).encode()
    objs = [b'<< /Type /Catalog /Pages 2 0 R >>',
            b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {fmt(pw)} {fmt(ph)}] /Contents 4 0 R '
            f'/Resources << >> >>'.encode(),
            b'<< /Length ' + str(len(stream)).encode() + b' >>\nstream\n' + stream + b'\nendstream',
            b'<< /Title (Squaberry company stamp, 40 mm round' + (b', mirrored' if mirror else b'') +
            b') /Producer (design/stamp/build_stamp.py) >>']
    out, offsets = bytearray(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'), []
    for i, o in enumerate(objs, 1):
        offsets.append(len(out))
        out += f'{i} 0 obj\n'.encode() + o + b'\nendobj\n'
    xref = len(out)
    out += f'xref\n0 {len(objs) + 1}\n0000000000 65535 f \n'.encode()
    out += b''.join(f'{o:010d} 00000 n \n'.encode() for o in offsets)
    out += f'trailer\n<< /Size {len(objs) + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode()
    return bytes(out)


PNG_JS = """
const sharp = require('sharp');
const [svgFile, pngFile, px] = process.argv.slice(1);
sharp(require('fs').readFileSync(svgFile), { density: 96 * px / (40 / 25.4 * 96) })
  .resize(+px, +px).png().toFile(pngFile).catch((e) => { console.error(e); process.exit(1); });
"""


if __name__ == '__main__':
    out = Path(__file__).resolve().parent
    shapes, (w, h) = round_seal()
    x0, y0, x1, y1 = bounds([s for s in shapes if s.ops])
    assert x0 >= 0 and y0 >= 0 and x1 <= w and y1 <= h, 'artwork spills past 40 mm'
    base = 'squaberry-stamp-40mm'
    (out / f'{base}.svg').write_text(svg(shapes, w, h, '#000000'))
    (out / f'{base}-mirrored.svg').write_text(svg(shapes, w, h, '#000000', mirror=True))
    (out / f'{base}.pdf').write_bytes(pdf(shapes, w, h))
    (out / f'{base}-mirrored.pdf').write_bytes(pdf(shapes, w, h, mirror=True))
    env = dict(os.environ)
    env['NODE_PATH'] = os.pathsep.join(filter(None, [str(ROOT / 'node_modules'), env.get('NODE_PATH')]))
    for ink, colour in INK.items():
        src = out / f'{base}-{ink}.svg'
        src.write_text(svg(shapes, w, h, colour))
        subprocess.run(['node', '-e', PNG_JS, str(src), str(out / f'{base}-{ink}-1200.png'), '1200'],
                       check=True, env=env)
    print(f'ok: artwork {x1 - x0:.2f} x {y1 - y0:.2f} mm')
