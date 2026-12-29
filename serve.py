# Shows the app on http://localhost:8000, only on this computer. Alt1 can keep using an old copy of a file for hours, so unlike
# python -m http.server this gives each version of a file an address of its own, and tells Alt1 to ask for every file again
import re
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

root = Path(__file__).resolve().parent


def with_version(match):
    file = root / match[2]

    return f"{match[1]}{match[2]}?{int(file.stat().st_mtime)}" if file.is_file() else match[0]


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        name = self.path.split("?")[0]

        if name in ("/", "/index.html", "/info.html"):
            page = (root / (name[1:] or "index.html")).read_text("utf-8")
            self.answer("text/html; charset=utf-8", re.sub(r'((?:src|href)=")((?:scripts|css)/[^"?]+)', with_version, page))
        elif name == "/appconfig.json":
            config = (root / "appconfig.json").read_text("utf-8")
            self.answer("application/json", config.replace('"./index.html"', '"./index.html?local"'))
        else:
            super().do_GET()

    def answer(self, kind, text):
        body = text.encode("utf-8")

        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 8000), partial(Handler, directory=str(root))).serve_forever()
