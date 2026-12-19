# Serves the hero pictures for sunilkattikar.com, school.sixxab.com and library.sixxab.com.
# Only the names below are served (no open proxy). Each picture is fetched once, resized to a
# web size and returned as WebP; Vercel's edge cache keeps it for a year after that.
from http.server import BaseHTTPRequestHandler
from io import BytesIO
from urllib.parse import urlparse, parse_qs
from urllib.request import Request, urlopen
from PIL import Image

BASE = "https://media.everygen.ai/users/5CsPXUOC6B2P2tCfo9UCiuCFJXw4Limz/generated/"
PICS = {
    "school-ai": "f383d557-12b6-47b5-8212-91086fca05fc.jpg",
    "school-mentor": "55b71f3a-923e-47c9-a87b-907e84e4c24f.jpg",
    "library-nook": "754a752d-f92e-4165-9e0b-bb5ebcbed3d3.jpg",
    "library-reader": "3652133c-2f7d-41f3-84b6-660f9f3b217d.jpg",
    "founder-desk": "5c91afbf-eb7d-4e72-a548-9dff3aa76c8f.jpg",
    "founder-journey": "4a37f90b-2b3b-4c36-ab78-991ce96c50f2.jpg",
}
WIDTHS = (640, 960, 1400)


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        q = parse_qs(urlparse(self.path).query)
        name = (q.get("n") or [""])[0]
        try:
            w = int((q.get("w") or ["1400"])[0])
        except ValueError:
            w = 1400
        w = min(WIDTHS, key=lambda x: abs(x - w))
        if name not in PICS:
            self.send_response(404)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            self.wfile.write(b"not found")
            return
        try:
            req = Request(BASE + PICS[name], headers={"User-Agent": "sunilkattikar-site"})
            raw = urlopen(req, timeout=20).read()
            im = Image.open(BytesIO(raw)).convert("RGB")
            if im.width > w:
                im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
            buf = BytesIO()
            im.save(buf, "WEBP", quality=80, method=4)
            body = buf.getvalue()
        except Exception:
            self.send_response(502)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(b"picture unavailable")
            return
        self.send_response(200)
        self.send_header("Content-Type", "image/webp")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "public, max-age=86400, s-maxage=31536000, immutable")
        self.end_headers()
        self.wfile.write(body)
