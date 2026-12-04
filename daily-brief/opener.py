"""Opening title box for the daily briefs (US Brief / India · Asia · Europe Brief).

Draws a transparent 1080x1920 PNG: a boxed title with date and time at the top, and the day's top hooks as
highlighted chips under it. Overlay it on the first clone shot (the opening seconds).
  python3 opener.py story.json opener.png [background.jpg preview.png]
story.json fields: opener = {"title": "US BRIEF", "when": "FRI DEC 4, 2026 · 8:00 AM CT", "hooks": ["...", "...", "..."]}
Env: FONT_HEAD (condensed bold), FONT_BODY (bold).
"""
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

W, H = 1080, 1920
NAVY, GOLD, GOLD2, WHITE, INK = (11, 31, 58), (201, 162, 39), (231, 199, 102), (255, 255, 255), (7, 20, 38)
HEAD = os.environ.get('FONT_HEAD', '/usr/share/fonts/truetype/dejavu/DejaVuSansCondensed-Bold.ttf')
BODY = os.environ.get('FONT_BODY', '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')


def fit(d, text, path, size, maxw):
    while size > 18:
        f = ImageFont.truetype(path, size)
        if d.textlength(text, font=f) <= maxw:
            return f
        size -= 2
    return ImageFont.truetype(path, size)


def draw(op):
    im = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    x0, x1, y0 = 60, W - 60, 90
    # title box
    d.rounded_rectangle([x0, y0, x1, y0 + 300], radius=28, fill=NAVY + (235,), outline=GOLD + (255,), width=5)
    d.text((W // 2, y0 + 50), 'SIXXAB MONEY', font=ImageFont.truetype(BODY, 30), fill=GOLD2, anchor='mm')
    d.text((W // 2, y0 + 124), op['title'], font=fit(d, op['title'], HEAD, 92, x1 - x0 - 60), fill=WHITE, anchor='mm')
    d.text((W // 2, y0 + 198), op['when'], font=fit(d, op['when'], BODY, 34, x1 - x0 - 60), fill=GOLD2, anchor='mm')
    site = op.get('site', 'money.sixxab.com')
    fs = ImageFont.truetype(BODY, 34)
    sw = d.textlength(site, font=fs)
    d.rounded_rectangle([W // 2 - sw / 2 - 30, y0 + 228, W // 2 + sw / 2 + 30, y0 + 280], radius=26, fill=WHITE + (245,))
    d.text((W // 2, y0 + 254), site, font=fs, fill=NAVY, anchor='mm')
    # hook chips: in the lower band (chest area), above the name lower-third at y=1480, so the face stays clear
    n = len(op.get('hooks', [])[:3])
    y = 1450 - n * 100
    for h in op.get('hooks', [])[:3]:
        f = fit(d, h, HEAD, 46, x1 - x0 - 120)
        tw = d.textlength(h, font=f)
        bx0, bx1 = W // 2 - tw / 2 - 40, W // 2 + tw / 2 + 40
        d.rounded_rectangle([bx0, y, bx1, y + 80], radius=40, fill=GOLD2 + (245,))
        d.text((W // 2, y + 40), h, font=f, fill=INK, anchor='mm')
        y += 100
    return im


if __name__ == '__main__':
    st = json.load(open(sys.argv[1]))
    im = draw(st['opener'])
    im.save(sys.argv[2])
    if len(sys.argv) > 4:
        bg = Image.open(sys.argv[3]).convert('RGBA')
        s = max(W / bg.width, H / bg.height)
        bg = bg.resize((int(bg.width * s) + 1, int(bg.height * s) + 1))
        l, t = (bg.width - W) // 2, (bg.height - H) // 2
        bg = bg.crop((l, t, l + W, t + H))
        Image.alpha_composite(bg, im).convert('RGB').save(sys.argv[4])
