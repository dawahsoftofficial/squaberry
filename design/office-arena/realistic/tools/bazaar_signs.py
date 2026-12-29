# Paints the Desi bazaar's Urdu signs, wall writing, posters and truck art as one picture.
#   python bazaar_signs.py <out.webp> [preview.png] [more]
# With `more` it paints the second picture instead: the paan and naan shops, and the jokes on the walls.
# Letters are Noto Nastaliq Urdu (SIL Open Font License), read from the computer's own fonts. The list of what is
# where (AT in made-bazaar.js) is printed at the end.
import base64, glob, io, json, os, random, sys, tempfile
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter
import numpy as np

MORE = 'more' in sys.argv

SIZE = 2048
NAME = 'NotoNastaliqUrdu*.ttf'  # installed for everyone, or only for whoever runs this
FONT = next(f for d in (r'C:\Windows\Fonts', os.path.expandvars(r'%LOCALAPPDATA%\Microsoft\Windows\Fonts')) for f in glob.glob(os.path.join(d, NAME)))
at, html = {}, []

def art(kind, s=100):
    """Little painted pictures for the ends of the boards."""
    o = 'stroke="#2a1a10" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"'
    g = {
        'cup': f'<path {o} fill="#fff" d="M20 42h50l-6 38a8 8 0 0 1-8 7H34a8 8 0 0 1-8-7z"/><path {o} fill="none" d="M69 50c18-4 18 22-3 20"/><path {o} fill="#b5692f" d="M22 46h46l-1 8H23z"/><path fill="none" stroke="#fff" stroke-width="4" d="M35 34c-7-8 6-10 0-20M50 34c-7-8 6-10 0-20"/>',
        'kettle': f'<path {o} fill="#c9ced3" d="M24 86c-10-24 2-44 24-46 24 2 36 22 26 46z"/><path {o} fill="#c9ced3" d="M74 62l20-18 2 6-20 28z"/><path {o} fill="none" d="M28 44C30 12 68 12 72 44"/><circle {o} fill="#d3302f" cx="49" cy="36" r="5"/><path d="M34 80c-6-14-2-24 6-30" stroke="#fff" stroke-width="5" fill="none" opacity=".8"/>',
        'mango': f'<path {o} fill="#f7a823" d="M20 66c-6-28 20-48 40-40 26 8 26 44 6 56-18 10-42 4-46-16z"/><path {o} fill="#4f9a2f" d="M58 26c4-16 22-18 30-14-6 14-18 18-30 14z"/><path d="M30 64c-3-14 6-26 16-28" stroke="#fff" stroke-width="5" fill="none" opacity=".6"/>',
        'apple': f'<path {o} fill="#d3302f" d="M50 34c-14-12-38-2-34 22 4 22 18 34 34 28 16 6 30-6 34-28 4-24-20-34-34-22z"/><path {o} fill="none" d="M50 34c0-10 2-16 8-20"/><path {o} fill="#4f9a2f" d="M56 22c8-12 20-10 26-6-6 10-16 12-26 6z"/>',
        'cloth': f'<path {o} fill="#e8488b" d="M14 24h26v62H14z"/><path {o} fill="#f7c331" d="M38 24h26v62H38z"/><path {o} fill="#2f9fb8" d="M62 24h24v62H62z"/><path d="M14 40h72M14 54h72M14 68h72" stroke="#fff" stroke-width="3" stroke-dasharray="6 5"/>',
        'scissors': f'<path {o} fill="#dfe4e8" d="M30 12l24 44-6 6zM72 12L44 56l6 8z"/><circle {o} fill="none" stroke-width="7" cx="34" cy="76" r="11"/><circle {o} fill="none" stroke-width="7" cx="66" cy="76" r="11"/>',
        'tyre': f'<circle {o} fill="#1f2022" cx="50" cy="50" r="38"/><circle {o} fill="#c9ced3" cx="50" cy="50" r="19"/><circle fill="#1f2022" cx="50" cy="50" r="6"/><path d="M50 12v9M50 79v9M12 50h9M79 50h9M23 23l7 7M70 70l7 7M77 23l-7 7M30 70l-7 7" stroke="#8b8f94" stroke-width="4"/>',
        'samosa': f'<path {o} fill="#dd9433" d="M50 14c6 0 40 60 38 66-3 6-73 6-76 0-2-6 32-66 38-66z"/><path d="M38 44l-12 28M50 32v42M62 44l12 28" stroke="#a85f1a" stroke-width="4" fill="none"/>',
        'jalebi': '<g fill="none" stroke="#f08a1d" stroke-width="9" stroke-linecap="round"><path d="M50 50c4-6 12 0 8 8-6 12-26 8-28-8-2-20 18-30 36-22 22 10 24 40 4 54-20 12-50 4-56-22"/></g><g fill="none" stroke="#ffd27a" stroke-width="3" stroke-linecap="round"><path d="M50 50c4-6 12 0 8 8-6 12-26 8-28-8-2-20 18-30 36-22 22 10 24 40 4 54-20 12-50 4-56-22"/></g>',
        'sack': f'<path {o} fill="#d9b981" d="M24 36h52c14 22 10 46 2 52H22c-8-6-12-30 2-52z"/><path {o} fill="#d3302f" d="M24 36c8-20 44-20 52 0z"/><path d="M34 58h32M34 68h32" stroke="#8a6331" stroke-width="4"/>',
        'cane': f'<path {o} fill="#9cbf3b" d="M22 90L40 8l10 2-18 82zM42 90L56 8l10 2-14 82z"/><path d="M28 62l10 2M33 40l10 2M46 62l10 2M50 38l10 2" stroke="#4f6d1b" stroke-width="4"/><path {o} fill="#dff0b0" d="M62 48h26l-4 40H66z"/>',
        'needle': f'<path {o} fill="#dfe4e8" d="M18 84l56-62 6 5-58 60z"/><path fill="none" stroke="#e8488b" stroke-width="4" d="M76 24c20-10 16 28-6 26s-34 14-20 30 30 6 34-4"/>',
        'phone': f'<rect {o} fill="#1f2a44" x="28" y="10" width="44" height="80" rx="7"/><rect fill="#7fd0ee" x="33" y="20" width="34" height="54"/><circle fill="#dfe4e8" cx="50" cy="82" r="4"/>',
        'pot': f'<path {o} fill="#b8612e" d="M36 16h28l-4 14c26 8 30 40 10 58H30C10 70 14 38 40 30z"/><path d="M22 54h56M26 66h48" stroke="#f3d9b0" stroke-width="4" stroke-dasharray="7 5"/>',
        'book': f'<path {o} fill="#fff" d="M50 26c-12-10-28-10-40-6v58c12-4 28-4 40 6 12-10 28-10 40-6V20c-12-4-28-4-40 6z"/><path {o} d="M50 26v58"/><path d="M20 36h20M20 48h20M60 36h20M60 48h20" stroke="#3d72b5" stroke-width="4"/>',
        'shoe': f'<path {o} fill="#7a4522" d="M10 74c2-22 24-14 40-34l30 16c14 8 14 22 4 24H16c-4 0-6-2-6-6z"/><path {o} fill="#c98a4a" d="M44 42l30 12-14 14-26-12z"/>',
        'bulb': f'<path {o} fill="#ffe27a" d="M36 66C16 48 26 14 50 14s34 34 14 52z"/><path {o} fill="#9aa0a6" d="M37 66h26v18l-8 6H45l-8-6z"/>',
        'nan': f'<ellipse {o} fill="#ecc37e" cx="50" cy="52" rx="40" ry="30"/><path d="M30 44l8 6M46 36l8 6M62 44l8 6M38 60l8 6M56 62l8 4" stroke="#a5672a" stroke-width="5"/>',
        'sweet': f'<path {o} fill="#f7e8c8" d="M20 34l30-14 30 14-30 14z"/><path {o} fill="#e6c98f" d="M20 34v26l30 14V48z"/><path {o} fill="#d2ad69" d="M80 34v26L50 74V48z"/><path d="M42 32l8-4 8 4-8 4z" fill="#4f9a2f"/>',
        'flower': ''.join(f'<ellipse cx="50" cy="24" rx="13" ry="21" fill="#e8488b" stroke="#fff" stroke-width="3" transform="rotate({a} 50 50)"/>' for a in range(0, 360, 60)) + '<circle cx="50" cy="50" r="13" fill="#f7c331" stroke="#fff" stroke-width="3"/>',
        'rose': ''.join(f'<ellipse cx="50" cy="27" rx="15" ry="20" fill="{c}" stroke="#7a0f1c" stroke-width="2" transform="rotate({a} 50 50)"/>' for a, c in zip(range(0, 360, 72), ['#d3302f', '#e2483f'] * 3)) + '<path d="M42 50c0-10 16-10 16 0s-12 10-12 3 8-6 8-1" fill="none" stroke="#7a0f1c" stroke-width="4"/>',
    }[kind]
    return f'<svg viewBox="0 0 100 100" width="{s}" height="{s}" style="flex:none">{g}</svg>'

def put(name, x, y, w, h, inner, style='', solid=True):
    at[name] = [x, y, w, h]
    html.append(f'<div class="{"b" if solid else "i"}" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px;{style}">{inner}</div>')

def text(t, x, y, w, h, color, sh='none'):
    """A line of writing made as big as fits the box. Nastaliq climbs and hangs a lot, so it is measured by its ink."""
    return f'<span class="u" data-box="{x},{y},{w},{h}" style="color:{color};text-shadow:{sh}">{t}</span>'

def shadow(c, n=5): return ','.join(f'{i}px {i}px 0 {c}' for i in range(1, n + 1))

def board(name, i, title, sub, pic, bg, ink, edge, sh, size=0, border='solid', accent='#fff'):
    """One shop board, 680 by 168."""
    x, y = (i % 3) * 683, (i // 3) * 171
    inner = (f'<div class="fr" style="border:6px {border} {edge}"></div><div class="e" style="right:16px">{art(pic, 104)}</div><div class="e" style="left:16px">{art(pic, 104)}</div>'
             + text(title, 124, 15, 432, 102, ink, shadow(sh, 4)) + text(sub, 150, 119, 380, 36, accent))
    put(name, x, y, 680, 168, inner, f'background:{bg}')

G = lambda a, b: f'radial-gradient(ellipse at 50% 40%,{a},{b})'
L = lambda a, b: f'linear-gradient({a},{b})'
B = [
    ('chai', 'خان چائے ہوٹل', 'دودھ پتی، کڑک چائے، گرم پراٹھا', 'kettle', L('#c4201f', '#8d1213'), '#ffe34d', '#ffd23c', '#4a0808'),
    ('phal', 'تازہ پھل اور سبزی', 'روزانہ تازہ مال', 'mango', L('#1f8a3d', '#0f5a27'), '#fff', '#ffd23c', '#07351a', 66),
    ('kapra', 'گل کلاتھ ہاؤس', 'لان، کاٹن، ریشم، دوپٹے', 'cloth', G('#ec4b94', '#9a1557'), '#fff', '#ffe27a', '#560a30'),
    ('hajjam', 'بابو ہیئر کٹنگ', 'حجام: کٹنگ، شیو، مالش', 'scissors', L('#1b63b8', '#0d3d7c'), '#fff', '#e63a35', '#061f44', 70),
    ('puncture', 'استاد پنکچر شاپ', 'ٹائر، ٹیوب، ہوا، رم سیدھا', 'tyre', L('#ffd42e', '#f0ab12'), '#c4201f', '#1f2022', '#5e3406', 66, 'solid', '#1f2022'),
    ('samosa', 'گرم سموسے جلیبی', 'خستہ پکوڑے ہر شام', 'samosa', L('#ee6d1c', '#bb3d0c'), '#fff', '#ffe34d', '#5c1c04', 66),
    ('kiryana', 'نیو کریانہ سٹور', 'آٹا، چینی، دال، چاول، گھی', 'sack', L('#13897f', '#075149'), '#ffe34d', '#fff', '#022f2a', 70),
    ('masala', 'دیسی مصالحہ جات', 'خالص ہلدی، مرچ، دھنیا، زیرہ', 'sack', L('#f6b51f', '#e07a10'), '#7d1212', '#7d1212', '#fff2c0', 64, 'double', '#4a1505'),
    ('ras', 'گنے کا تازہ رس', 'ٹھنڈا، لیموں پودینہ والا', 'cane', L('#7fb52b', '#3c7a14'), '#fff', '#fff07a', '#1d4208', 68),
    ('darzi', 'ماسٹر ٹیلرز', 'شلوار قمیض کی بہترین سلائی', 'needle', G('#5b3fa8', '#2d1c62'), '#ffe27a', '#ffe27a', '#170c38'),
    ('mobile', 'موبائل ریپئرنگ', 'کور، چارجر، ہینڈ فری', 'phone', L('#12a5d8', '#0862a0'), '#fff', '#ffd42e', '#04325a', 68),
    ('general', 'لاہوری جنرل سٹور', 'ہر چیز مناسب دام پر', 'flower', L('#fdf3d8', '#f1dcaa'), '#1b63b8', '#c4201f', '#c9b277', 64, 'solid', '#c4201f'),
    ('mithai', 'دیسی مٹھائی گھر', 'برفی، لڈو، گلاب جامن', 'sweet', G('#c4201f', '#6d0d2a'), '#ffe9a8', '#ffd23c', '#350414', 66),
    ('bartan', 'برتن ہاؤس', 'مٹی، سٹیل اور تانبے کے برتن', 'pot', L('#f4ead2', '#dfc592'), '#a33a12', '#a33a12', '#cdae75', 72, 'double', '#4a2a12'),
    ('kitab', 'کتاب گھر', 'کاپیاں، کتابیں، سٹیشنری', 'book', L('#0f7a5c', '#064a37'), '#fff', '#ffd42e', '#02281d'),
    ('chappal', 'پشاوری چپل', 'اصلی چمڑا، پائیدار سلائی', 'shoe', L('#6b3a1c', '#3b1d0c'), '#ffd98a', '#e0a24a', '#1d0c03', 70),
    ('bijli', 'بجلی کا سامان', 'پنکھے، بلب، تار، سوئچ', 'bulb', L('#ffe34d', '#ffc21c'), '#12408c', '#12408c', '#fff8d0', 70, 'solid', '#c4201f'),
    ('tandoor', 'گرم نان، تندوری روٹی', 'صبح ناشتہ: نان چنے', 'nan', L('#a8231c', '#6e120f'), '#fff', '#ffc21c', '#380605', 58),
]
for i, b in enumerate(B): board(b[0], i, *b[1:])

# Painted straight on the walls, with their own ground.
y = 1030
put('ad-chai', 0, y, 760, 300, f'<div class="e" style="right:26px">{art("cup", 230)}</div>' + text('کڑک چائے', 30, 22, 470, 150, '#ffe34d', shadow('#3d0a05', 6)) + text('پیو اور تازہ دم رہو', 40, 190, 450, 88, '#fff', shadow('#3d0a05', 3)), 'background:#b3261e')
put('ad-lassi', 764, y, 640, 300, text('ٹھنڈی ٹھار لسی', 40, 22, 560, 156, '#fff', shadow('#0b2f63', 6)) + text('گرمی کا دیسی علاج', 90, 194, 460, 84, '#ffe34d', shadow('#0b2f63', 3)), 'background:#2178c9')
put('naqd', 1408, y, 320, 300, text('آج نقد', 30, 26, 260, 118, '#c4201f') + text('کل ادھار', 30, 158, 260, 118, '#12408c'), 'background:#fbf3df;box-shadow:inset 0 0 0 10px #c4201f')
put('wickets', 1732, y, 312, 300, '<svg viewBox="0 0 312 300" width="312" height="300"><g stroke="#f4f1e4" stroke-width="15" stroke-linecap="round" fill="none"><path d="M100 292V60M156 292V58M212 292V60M92 44h62M160 44h62"/></g></svg>', '', False)

# Writing with the wall showing through.
def ink(name, x, y, w, h, color, *lines): put(name, x, y, w, h, ''.join(text(t, *b, color) for t, b in lines), '', False)
y = 1334
ink('kachra', 0, y, 620, 170, '#b3150f', ('یہاں کچرا پھینکنا منع ہے', (12, 10, 596, 150)))
ink('parking', 624, y, 620, 170, '#12305f', ('یہاں گاڑی کھڑی نہ کریں', (12, 10, 596, 150)))
ink('kiraya', 1248, y, 796, 170, '#16181c', ('مکان کرائے کے لیے خالی ہے', (12, 10, 772, 150)))
y = 1508
ink('deewar', 0, y, 620, 170, '#16181c', ('دیوار پر لکھنا منع ہے', (12, 10, 596, 150)))
ink('tuition', 624, y, 620, 170, '#0f5a27', ('ٹیوشن سینٹر', (110, 6, 400, 92)), ('پہلی سے دسویں جماعت تک', (60, 104, 500, 60)))
ink('rasta', 1248, y, 440, 170, '#b3150f', ('راستہ بند نہیں ہے', (12, 20, 416, 130)))
put('aao', 1692, y, 352, 170, text('چائے ہوٹل', 112, 26, 228, 118, '#12305f') + '<svg class="e" style="left:10px" viewBox="0 0 90 60" width="90" height="60"><path d="M84 30H14M36 8L12 30l24 22" fill="none" stroke="#12305f" stroke-width="10" stroke-linecap="round"/></svg>', '', False)

# Truck art: panels and edging.
def panel(name, x, y, w, h, bg, inner, ring='#ffd42e'):
    dots = ''.join(f'<circle cx="{a}" cy="{b}" r="5" fill="#fff"/>' for a in range(14, w, 22) for b in (13, h - 13)) + ''.join(f'<circle cx="{a}" cy="{b}" r="5" fill="#fff"/>' for b in range(35, h - 20, 22) for a in (13, w - 13))
    put(name, x, y, w, h, f'<svg viewBox="0 0 {w} {h}" width="{w}" height="{h}" style="position:absolute;inset:0"><rect width="{w}" height="{h}" fill="#c4201f"/><rect x="4" y="4" width="{w-8}" height="{h-8}" fill="none" stroke="{ring}" stroke-width="3"/>{dots}<rect x="24" y="24" width="{w-48}" height="{h-48}" fill="{bg}" stroke="{ring}" stroke-width="5"/>{inner}</svg>')
def blossom(x, y, r, c, d='#ffd42e'): return f'<g transform="translate({x} {y})">' + ''.join(f'<ellipse cx="0" cy="{-r*.62}" rx="{r*.34}" ry="{r*.5}" fill="{c}" stroke="#fff" stroke-width="2" transform="rotate({a})"/>' for a in range(0, 360, 45)) + f'<circle r="{r*.3}" fill="{d}" stroke="#7a0f1c" stroke-width="2"/></g>'
def leaf(x, y, a, s=1, c='#2f9e44'): return f'<path transform="translate({x} {y}) rotate({a}) scale({s})" d="M0 0c14-20 44-20 60 0-16 20-46 20-60 0z" fill="{c}" stroke="#d7f5b0" stroke-width="2"/>'
def peacock(x, y, s, f=1):
    fan = ''.join(f'<g transform="rotate({a})"><path d="M0 0Q-9 -54 0 -98Q9 -54 0 0z" fill="#12826f" stroke="#ffe27a" stroke-width="1.5"/><ellipse cy="-90" rx="12" ry="15" fill="#1b63b8" stroke="#ffd42e" stroke-width="3"/><circle cy="-90" r="5" fill="#ec4b94"/></g>' for a in range(-80, 81, 16))
    return f'<g transform="translate({x} {y}) scale({s*f} {s})">{fan}<path d="M-14 26C-26-8-2-18-4-40c-1-14 16-18 20-6 3 12-6 16-2 28 8 20 10 34-4 46z" fill="#1748a8" stroke="#ffe27a" stroke-width="3"/><path d="M15-44l13 5-13 4z" fill="#f7a823"/><circle cx="8" cy="-45" r="3" fill="#fff"/><path d="M2-55l-5-14M7-56v-15M12-55l6-13" stroke="#ffe27a" stroke-width="3"/></g>'
y = 1682
panel('truck-mor', 0, y, 460, 240, '#0f5a7a', peacock(140, 176, 1.05) + peacock(320, 176, 1.05, -1) + blossom(230, 76, 38, '#ec4b94') + blossom(230, 180, 28, '#fff') + leaf(196, 122, 200, .8) + leaf(264, 122, -20, .8))
hill = '<path d="M27 170L120 74l52 54 64-82 100 124z" fill="#6d5aa8"/><path d="M212 76l24-30 34 42-22-6-14 10z" fill="#fff"/><path d="M27 160h406v53H27z" fill="#2f9e44"/><path d="M200 213c10-30 50-36 40-53h30c6 24-34 30-30 53z" fill="#7fd0ee"/><path d="M330 160v-34h44v34z" fill="#fdf3d8" stroke="#7a4522" stroke-width="3"/><path d="M322 128l30-24 30 24z" fill="#c4201f"/><circle cx="380" cy="66" r="19" fill="#ffe34d"/>'
panel('truck-hill', 464, y, 460, 240, '#8fd3f4', hill + leaf(60, 196, -30, .7, '#137a33') + blossom(100, 188, 20, '#ec4b94') + blossom(290, 192, 18, '#fff'))
panel('truck-phool', 928, y, 460, 240, '#4a1a7a', ''.join(blossom(*p) for p in [(110, 120, 58, '#ec4b94', '#ffd42e'), (230, 120, 66, '#fff', '#ec4b94'), (350, 120, 58, '#f08a1d', '#ffe27a')]) + ''.join(leaf(*p) for p in [(150, 60, -20, .8), (150, 182, 20, .8), (300, 60, 200, .8), (300, 182, 160, .8)]))
def words(name, x, w, bg, a, b, c1='#ffe34d', c2='#fff'):
    put(name, x, y, w, 240, f'<div class="fr" style="border:9px dotted #fff;background:{bg}"></div>' + text(a, 34, 26, w - 68, 104, c1, shadow('#1d0c03', 4)) + text(b, 40, 138, w - 80, 78, c2, shadow('#1d0c03', 3)), 'background:#c4201f')
words('horn', 1392, 330, '#0f5a27', 'ہارن دو', 'راستہ لو')
words('pyar', 1726, 318, '#12408c', 'دیکھ مگر', 'پیار سے')
y = 1926
def strip(name, x, w, base, a, b, c):
    n = w // 60; s = ''.join(f'<g transform="translate({30 + i * 60} 29)"><path d="M0-25L25 0 0 25-25 0z" fill="{a}" stroke="#fff" stroke-width="3"/><circle r="9" fill="{b}"/><path d="M30-29L46-14 30 0 14-14zM30 29L46 14 30 0 14 14z" fill="{c}" transform="scale(.9)"/></g>' for i in range(n))
    put(name, x, y, w, 58, f'<svg viewBox="0 0 {w} 58" width="{w}" height="58"><rect width="{w}" height="58" fill="{base}"/>{s}</svg>')
strip('patti1', 0, 660, '#c4201f', '#ffd42e', '#12408c', '#1f8a3d')
strip('patti2', 664, 660, '#12408c', '#ec4b94', '#ffe34d', '#ee6d1c')
strip('patti3', 1328, 660, '#1f8a3d', '#fff', '#c4201f', '#ffd42e')

# Paper stuck on walls, along the bottom.
y = 1986
def slip(name, i, bg, color, t, _=0): put(name, i * 292, y, 288, 60, text(t, 12, 5, 264, 50, color), f'background:{bg}')
slip('slip1', 0, '#ffe34d', '#b3150f', 'کرکٹ میچ، بروز اتوار')
slip('slip2', 1, '#f6f1e2', '#16181c', 'کاریگر کی ضرورت ہے', 32)
slip('slip3', 2, '#f79ac0', '#2d1c62', 'سیل! سیل! سیل!', 34)
slip('slip4', 3, '#bfe6c4', '#0f3d1f', 'پلمبر دستیاب ہے', 34)
slip('slip5', 4, '#fff', '#c4201f', 'پانی ضائع نہ کریں', 34)
slip('slip6', 5, '#ffd9a0', '#12305f', 'دکان کھلی ہے', 34)
slip('slip7', 6, '#f6f1e2', '#0f5a27', 'صفائی کا خیال رکھیں', 32)

# The second picture (bazaar-more.webp): 2048 by 1024. Writing goes straight on the wall, jokes included.
if MORE:
    at.clear(); html.clear()
    dog = '<svg class="e" style="left:14px" viewBox="0 0 120 90" width="150" height="112"><path d="M22 40c-2-16 6-26 18-24l10 8h34c12 0 18 8 18 20v32h-9V58H46v18h-9V56c-10 0-14-6-15-16zM102 34c8-6 10-14 6-24" fill="none" stroke="#b3150f" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/><circle cx="36" cy="30" r="3.4" fill="#b3150f"/></svg>'
    donkey = '<svg class="e" style="left:14px" viewBox="0 0 120 90" width="150" height="112"><path d="M14 40l12-16 2-20 8 16 6-14 2 20 10 14h40c10 0 14 6 14 14v24h-9V60H54v18h-9V54L34 44l-14 4zM108 54c6 4 6 12 4 18" fill="none" stroke="#12305f" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/><circle cx="30" cy="32" r="3" fill="#12305f"/></svg>'
    leafy = f'<svg viewBox="0 0 100 100" width="104" height="104"><path d="M50 92C10 70 6 34 26 18c10-8 20-2 24 8 4-10 14-16 24-8 20 16 16 52-24 74z" fill="#2f9e44" stroke="#0f3d1f" stroke-width="4"/><path d="M50 30v58M50 48L30 36M50 48l20-12M50 66L30 54M50 66l20-12" stroke="#bfe6a0" stroke-width="3" fill="none"/></svg>'
    def big(name, x, y, title, sub, pic, bg, c, edge, sh, accent): put(name, x, y, 680, 168, f'<div class="fr" style="border:6px solid {edge}"></div><div class="e" style="right:16px">{pic}</div><div class="e" style="left:16px">{pic}</div>' + text(title, 124, 15, 432, 102, c, shadow(sh, 4)) + text(sub, 150, 119, 380, 36, accent), f'background:{bg}')
    big('paan', 0, 0, 'شاہی پان شاپ', 'میٹھا پان، سادہ پان، ادھار بند', leafy, L('#1f8a3d', '#0a4a1e'), '#ffe34d', '#ffd23c', '#04260e', '#fff')
    big('naan', 683, 0, 'گرما گرم نان', 'روغنی نان، کلچہ، تندوری روٹی', art('nan', 104), L('#ffd42e', '#ee9a12'), '#a8180f', '#a8180f', '#fff2c0', '#3d0a05')
    big('tv', 1366, 0, 'استاد ٹی وی ہوٹل', 'چائے پیو، فلم مفت دیکھو', art('cup', 104), L('#6a2c91', '#331050'), '#fff', '#ffd42e', '#1a0528', '#ffe27a')
    def wall(name, x, y, w, h, color, *lines, pic=''): put(name, x, y, w, h, pic + ''.join(text(t, *b, color) for t, b in lines), '', False)
    wall('peshab', 0, 180, 1000, 200, '#b3150f', ('جو یہاں پیشاب کرے وہ کتا ہے', (180, 12, 806, 176)), pic=dog)
    wall('gadha', 1020, 180, 1000, 200, '#12305f', ('یہاں کوڑا پھینکنے والا گدھا ہے', (180, 12, 806, 176)), pic=donkey)
    wall('thook', 0, 390, 1000, 200, '#0f5a27', ('پان تھوکنے والے کی', (20, 8, 960, 96)), ('شادی نہیں ہو گی', (150, 108, 700, 86)))
    wall('rishta', 1020, 390, 1000, 200, '#16181c', ('ضرورتِ رشتہ', (260, 4, 480, 92)), ('لڑکا سارا دن گیم کھیلتا ہے', (40, 104, 920, 90)))
    wall('shadi', 0, 600, 1000, 200, '#b3150f', ('محبت میں ناکامی؟', (180, 4, 640, 94)), ('چائے پی لیں', (260, 104, 480, 90)))
    wall('baba', 1020, 600, 1000, 200, '#12305f', ('پہنچا ہوا بابا', (260, 4, 480, 92)), ('وائی فائی کا پاسورڈ بھی بتاتا ہے', (30, 104, 940, 90)))
    wall('malik', 0, 810, 1000, 190, '#0f5a27', ('انتظار کریں، مالک سو رہا ہے', (20, 10, 960, 170)))
    put('udhaar', 1020, 810, 640, 200, f'<div class="fr" style="border:8px solid #c4201f"></div>' + text('ادھار مانگ کر', 40, 18, 560, 84, '#c4201f') + text('ہماری دوستی خراب نہ کریں', 40, 108, 560, 74, '#12408c'), 'background:#fbf3df')
    put('sadak', 1680, 810, 360, 200, f'<div class="fr" style="border:7px solid #fff"></div>' + text('لاہور', 40, 20, 280, 88, '#fff') + '<svg viewBox="0 0 120 40" width="180" height="60" style="position:absolute;left:90px;top:124px"><path d="M112 20H14M34 4L12 20l22 16" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round"/></svg>', 'background:#13713a')

page = f'''<!doctype html><html lang="ur" dir="rtl"><meta charset="utf-8"><style>
@font-face{{font-family:N;src:url(data:font/ttf;base64,{base64.b64encode(open(FONT, "rb").read()).decode()});font-weight:400 700}}
*{{margin:0}}body{{width:{SIZE}px;height:{SIZE}px;position:relative;background:transparent;font-family:N}}
.b,.i{{position:absolute;overflow:hidden}}.fr{{position:absolute;inset:4px}}.e{{position:absolute;top:50%;transform:translateY(-50%);line-height:0}}
.u{{position:absolute;font-weight:700;line-height:1;white-space:nowrap}}
</style><body>{''.join(html)}</body></html>'''

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist']); g = b.new_page(viewport={'width': SIZE, 'height': SIZE})
    f = os.path.join(tempfile.mkdtemp(), 's.html'); open(f, 'w', encoding='utf-8').write(page); g.goto('file:///' + f.replace(os.sep, '/')); assert g.evaluate("document.fonts.load('700 40px N', 'چائے').then((f) => f.length)"); g.evaluate('document.fonts.ready')
    g.evaluate(r'''() => { const x = document.createElement('canvas').getContext('2d'); x.direction = 'rtl'; x.textAlign = 'center'; for (const e of document.querySelectorAll('.u')) {
      const [l, t, w, h] = e.dataset.box.split(',').map(Number); x.font = '700 100px N'; const m = x.measureText(e.textContent), W = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, H = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent, k = Math.min(w / W, h / H);
      e.style.fontSize = k * 100 + 'px'; const c = document.createElement('canvas'); c.width = w + 40; c.height = h + 40; c.style.cssText = `position:absolute;left:${l - 20}px;top:${t - 20}px`; const d = c.getContext('2d'); d.direction = 'rtl'; d.textAlign = 'center'; d.font = `700 ${k * 100}px N`;
      const X = 20 + w / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2 * k, Y = 20 + h / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 * k, s = getComputedStyle(e), sh = [...s.textShadow.matchAll(/(rgb\([^)]*\)) (\d+)px/g)].reverse(); for (const [, col, n] of sh) { d.fillStyle = col; d.fillText(e.textContent, X + +n, Y + +n); } d.fillStyle = s.color; d.fillText(e.textContent, X, Y); e.replaceWith(c); } }''')
    im = Image.open(io.BytesIO(g.screenshot(omit_background=True))).convert('RGBA'); b.close()

# Wear: brush marks, dust, chips and fading, so nothing looks printed yesterday.
random.seed(7); np.random.seed(7)
def cloud(cells, blur=0):
    n = Image.fromarray((np.random.rand(cells, cells) * 255).astype('uint8')).resize((SIZE, SIZE), Image.BICUBIC); return n.filter(ImageFilter.GaussianBlur(blur)) if blur else n
rgb = im.convert('RGB'); a = im.getchannel('A'); arr = np.asarray(rgb).astype('float32')
big = np.asarray(cloud(14)).astype('float32') / 255; mid = np.asarray(cloud(90)).astype('float32') / 255
streak = np.asarray(Image.fromarray((np.random.rand(16, 700) * 255).astype('uint8')).resize((SIZE, SIZE), Image.BICUBIC)).astype('float32') / 255
arr *= (0.86 + 0.2 * big + 0.1 * (mid - 0.5) + 0.14 * (streak - 0.5))[..., None]
dust = np.clip((big * 0.6 + streak * 0.5 - 0.5) * 0.75, 0, 0.34)[..., None]; arr = arr * (1 - dust) + np.array([196, 172, 138], 'float32') * dust
chips = Image.new('L', (SIZE, SIZE), 0); d = ImageDraw.Draw(chips)
for _ in range(1500):
    x, y, r = random.random() * SIZE, random.random() * SIZE, random.random() ** 3 * 9 + 1
    d.polygon([(x + r * random.uniform(.4, 1.3) * c, y + r * random.uniform(.4, 1.3) * s) for c, s in [(1, 0), (.5, .87), (-.5, .87), (-1, 0), (-.5, -.87), (.5, -.87)]], fill=random.randint(110, 210))
for _ in range(130):
    x, y = random.random() * SIZE, random.random() * SIZE; d.line([x, y, x + random.uniform(-60, 60), y + random.uniform(-14, 14)], fill=random.randint(50, 120), width=1)
c = (np.asarray(chips).astype('float32') / 255 * np.clip(mid * 2.2 - 0.6, 0, 1))[..., None]; arr = arr * (1 - c) + np.array([150, 132, 112], 'float32') * c
out = Image.fromarray(np.clip(arr, 0, 255).astype('uint8')).convert('RGBA')
al = np.asarray(a).astype('float32') / 255; ys, xs = np.mgrid[0:SIZE, 0:SIZE]
band = (ys >= 172) & ((ys < 806) | (xs < 1010)) if MORE else ((ys >= 1334) & (ys < 1680)) | ((ys >= 1030) & (ys < 1332) & (xs >= 1732))
thin = np.clip(1.25 - 0.75 * np.clip(mid * 1.6 + streak * 0.6 - 0.75, 0, 1) - 1.6 * np.asarray(chips).astype('float32') / 255, 0, 1)
al = np.where(band, al * thin, al); out.putalpha(Image.fromarray((al * 255).astype('uint8')))
# Colour under the see-through parts, so edges don't go dark when the picture is shrunk.
fill = out.convert('RGB').filter(ImageFilter.GaussianBlur(6)); w = Image.fromarray((np.clip(al, 0, 1) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(6))
q = np.asarray(fill).astype('float32') / np.maximum(np.asarray(w).astype('float32')[..., None] / 255, 0.02); keep = (np.asarray(a) > 60)[..., None]
out = Image.fromarray(np.where(keep, np.asarray(out.convert('RGB')), np.clip(q, 0, 255)).astype('uint8')).convert('RGBA'); out.putalpha(Image.fromarray((al * 255).astype('uint8')))
if MORE: out = out.crop((0, 0, SIZE, SIZE // 2))
out.save(sys.argv[1], 'WEBP', quality=58, method=6, alpha_quality=50)
if len(sys.argv) > 2:
    back = Image.new('RGBA', out.size, '#cbb894'); back.alpha_composite(Image.open(sys.argv[1]).convert('RGBA')); back.convert('RGB').save(sys.argv[2])
print(os.path.getsize(sys.argv[1]) // 1024, 'KB'); print(json.dumps(at).replace('"', "'"))
