"""Squaberry business card: builds print-ready files for everyone in people.json.

    python design/business-card/build.py

For each person it writes, under design/business-card/:
  print/<slug>.pdf          two pages (front, back), 91 x 61 mm with 3 mm bleed, text as outlines
  print/<slug>-front.svg    the front, same size, text as outlines
  print/back.svg            the back (the same for everyone)
  editable/<slug>-front.svg the front with live, named text (#name, #role, #phone, #email, #website)
                            for editing in Illustrator, Inkscape or Figma (needs Fraunces and Figtree installed)
  proofs/<slug>.png         front and back side by side, trimmed, for a quick look

Needs: pip install fonttools brotli uharfbuzz segno pymupdf
(and zxing-cpp to check the QR code reads; the check is skipped without it).

The logo is read from the approved flat Pop logo files kept in logo/ beside this script, never
redrawn: the light lockup on the white front, and the mark from the dark lockup on the back. They
are copies, so later changes to the site's logo don't alter the cards. To use a new logo, replace
those two files (same viewBox, 15 9.5 366.18 85.5) and run this again.
"""
import io, json, re, sys
from pathlib import Path

import fitz  # PyMuPDF
import segno
import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
FONTS = ROOT / "design/logo-concepts/fonts"

# ---- size (mm) ------------------------------------------------------------------------------
W, H = 85, 55          # trim: UK business card
BLEED = 3              # added on every side
SAFE = 4               # keep text and logo inside this
M = 4.6                # the margin every element lines up to (logo top, text left, QR right)

# ---- colours (from the brand) ---------------------------------------------------------------
WHITE = "#FFFFFF"      # front ground
NIGHT = "#2A2060"      # back ground and QR code
CHAR = "#1C1C1C"       # name and contact text
DEEP = "#4E3F96"       # job title (the logo's deepest square)
VIOLET = "#7C55F7"     # icon tiles (a logo square)

# ---- type -----------------------------------------------------------------------------------
class Face:
    """A font instance that shapes text with HarfBuzz and returns it as SVG path outlines."""
    def __init__(self, file, **axes):
        buf = io.BytesIO()
        font = TTFont(FONTS / file)
        font.flavor = None                      # woff2 -> plain sfnt so HarfBuzz can read it
        font.save(buf)
        self.hbfont = hb.Font(hb.Face(hb.Blob(buf.getvalue())))
        self.hbfont.set_variations(axes)
        self.upem = self.hbfont.face.upem
        self.axes = axes

    def shape(self, text):
        buf = hb.Buffer()
        buf.add_str(text)
        buf.guess_segment_properties()
        hb.shape(self.hbfont, buf, {"kern": True, "liga": True})
        return buf.glyph_infos, buf.glyph_positions

    def width(self, text, size, tracking=0):
        _, pos = self.shape(text)
        return sum(p.x_advance for p in pos) * size / self.upem + tracking * len(pos)

    def outline(self, text, x, y, size, fill, tracking=0):
        infos, pos = self.shape(text)
        k = size / self.upem
        out, pen_x = [], 0
        for info, p in zip(infos, pos):
            pen = SVGPathPen(None)
            self.hbfont.draw_glyph_with_pen(info.codepoint, pen)
            d = pen.getCommands()
            if d:
                gx = x + (pen_x + p.x_offset) * k
                gy = y - p.y_offset * k
                out.append(f'<path transform="translate({gx:.3f} {gy:.3f}) scale({k:.6f} {-k:.6f})" d="{d}"/>')
            pen_x += p.x_advance + tracking / k
        return f'<g fill="{fill}">{"".join(out)}</g>'

NAME = Face("fraunces-latin.woff2", wght=600, SOFT=100, WONK=1, opsz=18)
ROLE = Face("figtree-latin.woff2", wght=600)
BODY = Face("figtree-latin.woff2", wght=500)
NAME_SIZE, ROLE_SIZE, BODY_SIZE = 5.4, 2.7, 2.6

def text(face, value, x, y, size, fill, field, live, tracking=0):
    if not live:
        return face.outline(value, x, y, size, fill, tracking)
    family = "Fraunces" if face is NAME else "Figtree"
    var = f"font-variation-settings:'SOFT' 100,'WONK' 1,'opsz' 18;" if face is NAME else ""
    ls = f' letter-spacing="{tracking}"' if tracking else ""
    return (f'<text id="{field}" x="{x}" y="{y}" fill="{fill}" font-family="{family}" font-weight="{face.axes["wght"]}" '
            f'font-size="{size}"{ls} style="{var}">{value}</text>')

# ---- logo (straight from the brand files) ---------------------------------------------------
def svg_inner(path):
    s = (ROOT / path).read_text("utf8")
    s = re.sub(r"<title>.*?</title>", "", s)
    return re.sub(r"^<svg[^>]*>|</svg>\s*$", "", s.strip())

LOGO_LIGHT = svg_inner("design/business-card/logo/squaberry-logo-light.svg")
LOGO_DARK = svg_inner("design/business-card/logo/squaberry-logo-dark.svg")
MARK_DARK = LOGO_DARK[LOGO_DARK.index("<g>"):LOGO_DARK.index("</g></g>") + 8]   # the five squares and leaf
LOGO_BOX = (15, 9.5, 366.18, 85.5)      # viewBox of the lockup files
MARK_H = 85.5                           # the mark spans y 9.5..95

def place(inner, x, y, scale, ox, oy):
    return f'<g transform="translate({x - ox*scale:.4f} {y - oy*scale:.4f}) scale({scale:.6f})">{inner}</g>'

# ---- icons: small flat glyphs (Material Icons, Apache-2.0) on soft-square tiles ---------------
GLYPH = {
    "phone": "M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z",
    "email": "M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z",
    "website": "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm6.93 6h-2.95c-.32-1.25-.78-2.45-1.38-3.56 1.84.63 3.37 1.91 4.33 3.56zM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96zM4.26 14C4.1 13.36 4 12.69 4 12s.1-1.36.26-2h3.38c-.08.66-.14 1.32-.14 2 0 .68.06 1.34.14 2H4.26zm.82 2h2.95c.32 1.25.78 2.45 1.38 3.56-1.84-.63-3.37-1.9-4.33-3.56zm2.95-8H5.08c.96-1.66 2.49-2.93 4.33-3.56C8.81 5.55 8.35 6.75 8.03 8zM12 19.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96zM14.34 14H9.66c-.09-.66-.16-1.32-.16-2 0-.68.07-1.35.16-2h4.68c.09.65.16 1.32.16 2 0 .68-.07 1.34-.16 2zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95c-.96 1.65-2.49 2.93-4.33 3.56zM16.36 14c.08-.66.14-1.32.14-2 0-.68-.06-1.34-.14-2h3.38c.16.64.26 1.31.26 2s-.1 1.36-.26 2h-3.38z",
}
TILE = 3.3

def contact_line(kind, value, baseline, live):
    ty = baseline - 2.6
    g = TILE * 0.66
    gs = g / 24
    return (f'<rect x="{M}" y="{ty:.2f}" width="{TILE}" height="{TILE}" rx="1" fill="{VIOLET}"/>'
            f'<path transform="translate({M + (TILE - g)/2:.4f} {ty + (TILE - g)/2:.4f}) scale({gs:.6f})" fill="{WHITE}" d="{GLYPH[kind]}"/>'
            + text(BODY, value, round(M + TILE + 1.7, 2), baseline, BODY_SIZE, CHAR, kind, live))

# ---- QR code: square modules, soft-square finder eyes ------------------------------------------
def qr_code(url, x, y, size, color):
    rows = [list(r) for r in segno.make(url, error="m").matrix]
    n = len(rows)
    eyes = [(0, 0), (n - 7, 0), (0, n - 7)]
    inside = lambda c, r: any(ex <= c < ex + 7 and ey <= r < ey + 7 for ex, ey in eyes)
    d = "".join(f"M{c} {r}h1v1h-1z" for r, row in enumerate(rows) for c, v in enumerate(row) if v and not inside(c, r))
    eye = "".join(
        f'<path fill-rule="evenodd" d="M{ex+2} {ey}h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2z'
        f'M{ex+2.2} {ey+1}h2.6a1.2 1.2 0 0 1 1.2 1.2v2.6a1.2 1.2 0 0 1-1.2 1.2h-2.6a1.2 1.2 0 0 1-1.2-1.2v-2.6a1.2 1.2 0 0 1 1.2-1.2z"/>'
        f'<rect x="{ex+2}" y="{ey+2}" width="3" height="3" rx=".9"/>' for ex, ey in eyes)
    return f'<g transform="translate({x:.4f} {y:.4f}) scale({size / n:.6f})" fill="{color}"><path d="{d}"/>{eye}</g>'

# ---- the two sides ---------------------------------------------------------------------------
def sheet(body, ground):
    """A 91 x 61 mm SVG: ground to the bleed edge, artwork placed on the 85 x 55 trim."""
    fw, fh = W + 2*BLEED, H + 2*BLEED
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{fw}mm" height="{fh}mm" viewBox="0 0 {fw} {fh}">'
            f'<rect width="{fw}" height="{fh}" fill="{ground}"/>'
            f'<g transform="translate({BLEED} {BLEED})">{body}</g></svg>\n')

def front(p, shared, live=False):
    last = 50.3                                        # baseline of the last contact line
    lines = [("phone", p["phone"]), ("email", p.get("email", shared["email"])), ("website", shared["website"])]
    qr = 8.4 + TILE                                    # top of the phone tile to the bottom of the web tile
    body = (place(LOGO_LIGHT, M, M, 34 / LOGO_BOX[2], LOGO_BOX[0], LOGO_BOX[1])
            + text(NAME, p["name"], M, 31, NAME_SIZE, CHAR, "name", live, tracking=-0.05)
            + text(ROLE, p["role"], M, 35.6, ROLE_SIZE, DEEP, "role", live)
            + "".join(contact_line(k, v, last - 4.2 * (2 - i), live) for i, (k, v) in enumerate(lines))
            + qr_code(shared["qr_url"], W - M - qr, last - 8.4 - 2.6, qr, NIGHT))
    for value, face, size in [(p["name"], NAME, NAME_SIZE), (p["role"], ROLE, ROLE_SIZE)]:
        if M + face.width(value, size) > W - SAFE:
            sys.exit(f"'{value}' is too long for the card")
    if M + TILE + 1.7 + BODY.width(lines[1][1], BODY_SIZE) > W - M - qr - 2:
        sys.exit(f"'{lines[1][1]}' runs into the QR code")
    return sheet(body, WHITE)

def back():
    # Optical centre: the berry's bottom square (x 40..60 in the mark) sits on the card's middle
    # line; the leaf is left out so the berry reads as centred. Centred top to bottom as a whole.
    h = 30
    k = h / MARK_H
    x = W / 2 - (50 - 15) * k
    y = H / 2 - h / 2
    return sheet(place(MARK_DARK, x, y, k, 15, 9.5), NIGHT)

# ---- output ----------------------------------------------------------------------------------
MM = 72 / 25.4

def svg_to_pdf_page(svg):
    doc = fitz.open(stream=svg.encode("utf8"), filetype="svg")
    return fitz.open("pdf", doc.convert_to_pdf())

def build_pdf(svgs, path):
    out = fitz.open()
    for s in svgs:
        out.insert_pdf(svg_to_pdf_page(s))
    for page in out:
        page.set_bleedbox(page.mediabox)
        page.set_trimbox(fitz.Rect(BLEED*MM, BLEED*MM, (W + BLEED)*MM, (H + BLEED)*MM))
    out.set_metadata({"title": path.stem, "author": "Squaberry", "subject": "Business card 85 x 55 mm, 3 mm bleed"})
    out.save(path, garbage=4, deflate=True)
    return out

def proof(pdf, path):
    clip = lambda pg: fitz.Rect(BLEED*MM, BLEED*MM, (W + BLEED)*MM, (H + BLEED)*MM)
    shots = [pg.get_pixmap(dpi=200, clip=clip(pg)) for pg in pdf]
    gap = 40
    canvas = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, sum(s.width for s in shots) + gap * 3, shots[0].height + gap * 2), False)
    canvas.set_rect(canvas.irect, (40, 40, 40))
    x = gap
    for s in shots:
        s.set_origin(x, gap)
        canvas.copy(s, s.irect)
        x += s.width + gap
    canvas.save(path)

def check_qr(pdf, url):
    try:
        import zxingcpp
        from PIL import Image
    except ImportError:
        print("  (zxing-cpp not installed: QR check skipped)")
        return
    pix = pdf[0].get_pixmap(dpi=600)
    found = [r.text for r in zxingcpp.read_barcodes(Image.frombytes("RGB", (pix.width, pix.height), pix.samples))]
    if url not in found:
        sys.exit(f"QR code did not read back as {url} (got {found})")
    print(f"  QR reads: {url}")

def main():
    data = json.loads((HERE / "people.json").read_text("utf8"))
    shared = data["shared"]
    for d in ("print", "editable", "proofs"):
        (HERE / d).mkdir(exist_ok=True)
    b = back()
    (HERE / "print/back.svg").write_text(b, "utf8")
    for p in data["people"]:
        f = front(p, shared)
        (HERE / f"print/{p['slug']}-front.svg").write_text(f, "utf8")
        (HERE / f"editable/{p['slug']}-front.svg").write_text(front(p, shared, live=True), "utf8")
        pdf = build_pdf([f, b], HERE / f"print/{p['slug']}.pdf")
        proof(pdf, HERE / f"proofs/{p['slug']}.png")
        print(f"{p['name']}: print/{p['slug']}.pdf, print/{p['slug']}-front.svg, editable/{p['slug']}-front.svg")
        check_qr(pdf, shared["qr_url"])

if __name__ == "__main__":
    main()
