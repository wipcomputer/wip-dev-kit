#!/usr/bin/env python3
# Page Dictate: the reference server. MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Dev Kit.
# Made generic from a working site's admin tool (Dec 7). Python standard library only.
"""Page Dictate: an admin steps through a page item by item and dictates to an agent what to change.

    python3 serve.py                                   # the example, this computer only; prints the page's address
    python3 serve.py --adapter path/to/adapter.py      # your site's items
    python3 serve.py --lan                             # also from a phone on the same Wi-Fi (trusts that network)
    python3 serve.py --pending                         # the agent: print the notes not done yet, one JSON per line
    python3 serve.py --done <note id> "what I did"     # the agent: mark a note done

What it needs from the site: an adapter, a small Python file with

    def items():          # required. Called on every load, so the agent's edits show up.
        return [{"id": "...", "page": "...", "title": "...", "picture": "...", "quote": "...",
                 "label": ["line", "line"], "link": "https://..."}]
    MEDIA = "media"       # optional. The only folder pictures are served from (relative to the adapter file).
    TITLE = "Page name"   # optional. Shown at the top of the page.

Item fields: id (required, stable, unique), page, title (for the jump menu and the pop-up), picture (a path
inside MEDIA), quote (the text, for a text item), label (the current label as the site draws it: a list of
lines or one string), link (back to the item on the site). See SKILL.md.

It serves: / (page-dictate.html), /page-dictate.js, /site.css (only with --css), GET /api/items
({items, notes, title}), GET /api/notes, POST /api/notes (one note, appended to changes.jsonl), and
GET /media?p=<path inside MEDIA> (pictures only). Notes live in the data folder: changes.jsonl (the notes)
and done.json (the agent's marks). Keep both out of git. Nothing here publishes anything.

Who can write a note: only a browser holding this run's token. Each run makes a new random token and prints
the page's address with it (?k=...). Every request needs it, as ?k= or the X-Page-Dictate-Token header;
without it the answer is 403. A POST also needs Content-Type application/json and an Origin equal to
http://<Host>. It listens on 127.0.0.1 unless --lan is given. Note text is capped at MAX_TEXT characters.
"""
import argparse, hmac, importlib.util, json, mimetypes, os, secrets, socket, sys, threading, time, urllib.parse, uuid
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

HERE = os.path.dirname(os.path.abspath(__file__))
PICTURES = ('.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif')
MAX_BODY = 64 * 1024
MAX_TEXT = 4000      # characters in a note's text; longer writing belongs in WIP Computer Writer
LOCK = threading.Lock()
now_ms = lambda: int(time.time() * 1000)


def load_adapter(path):
    spec = importlib.util.spec_from_file_location('page_dictate_adapter', path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    if not callable(getattr(mod, 'items', None)):
        sys.exit('Page Dictate: the adapter needs an items() function: ' + path)
    return mod


def read_done(data):
    """done.json: {"<note id>": "what the agent did"} or {"<note id>": {"done": "...", "doneAt": <ms>}}."""
    path = os.path.join(data, 'done.json')
    if not os.path.exists(path):
        return {}
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except ValueError:
        return {}


def read_notes(data):
    """Every note in changes.jsonl, with the agent's mark from done.json merged in."""
    marks, out, path = read_done(data), [], os.path.join(data, 'changes.jsonl')
    if os.path.exists(path):
        with open(path, encoding='utf-8') as f:
            for line in f:
                try:
                    n = json.loads(line)
                except ValueError:
                    continue
                m = marks.get(n.get('id'))
                if isinstance(m, dict):
                    n['done'], n['doneAt'] = m.get('done') or True, m.get('doneAt')
                elif m:
                    n['done'] = m
                out.append(n)
    return out


def mark_done(data, note_id, text):
    with LOCK:
        marks = read_done(data)
        marks[note_id] = {'done': text, 'doneAt': now_ms()}
        tmp = os.path.join(data, 'done.json.tmp')
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump(marks, f, ensure_ascii=False, indent=1)
        os.replace(tmp, os.path.join(data, 'done.json'))


def make_handler(cfg):
    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def send(self, code, body, ctype='application/json; charset=utf-8'):
            b = body if isinstance(body, bytes) else body.encode('utf-8')
            self.send_response(code)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(len(b)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('X-Robots-Tag', 'noindex')
            self.end_headers()
            self.wfile.write(b)

        def file(self, path, ctype):
            with open(path, 'rb') as f:
                return self.send(200, f.read(), ctype)

        def allowed(self, u):
            """This run's token, from ?k= or the X-Page-Dictate-Token header."""
            k = self.headers.get('X-Page-Dictate-Token') or urllib.parse.parse_qs(u.query).get('k', [''])[0]
            return hmac.compare_digest(k.encode('utf-8'), cfg['token'].encode('utf-8'))

        def do_GET(self):
            u = urllib.parse.urlparse(self.path)
            if not self.allowed(u):
                return self.send(403, '{}')
            if u.path == '/':
                return self.file(os.path.join(HERE, 'page-dictate.html'), 'text/html; charset=utf-8')
            if u.path == '/page-dictate.js':
                return self.file(os.path.join(HERE, 'page-dictate.js'), 'text/javascript; charset=utf-8')
            if u.path == '/site.css' and cfg['css']:
                return self.file(cfg['css'], 'text/css; charset=utf-8')
            if u.path == '/api/items':
                try:
                    items = list(cfg['adapter'].items())
                except Exception as e:
                    return self.send(500, json.dumps({'error': 'adapter: ' + str(e)}))
                return self.send(200, json.dumps({'title': cfg['title'], 'items': items, 'notes': read_notes(cfg['data'])}, ensure_ascii=False))
            if u.path == '/api/notes':
                return self.send(200, json.dumps({'notes': read_notes(cfg['data'])}, ensure_ascii=False))
            if u.path == '/media' and cfg['media']:
                rel = urllib.parse.parse_qs(u.query).get('p', [''])[0]
                path = os.path.realpath(os.path.join(cfg['media'], rel))
                if path.startswith(cfg['media'] + os.sep) and os.path.isfile(path) and os.path.splitext(path)[1].lower() in PICTURES:
                    return self.file(path, mimetypes.guess_type(path)[0] or 'application/octet-stream')
            return self.send(404, '{}')

        def do_POST(self):
            u = urllib.parse.urlparse(self.path)
            if not self.allowed(u):
                return self.send(403, '{}')
            if u.path != '/api/notes':
                return self.send(404, '{}')
            # Only this page may post: the browser must say the request came from this server (a missing Origin
            # is refused too), and the body must be JSON (a cross-site form can't send it without asking first).
            if self.headers.get('Origin') != 'http://' + (self.headers.get('Host') or ''):
                return self.send(403, '{}')
            if not (self.headers.get('Content-Type') or '').startswith('application/json'):
                return self.send(415, '{}')
            try:
                size = int(self.headers.get('Content-Length') or 0)
            except ValueError:
                size = 0
            if size <= 0 or size > MAX_BODY:
                return self.send(413, '{}')
            try:
                a = json.loads(self.rfile.read(size))
            except ValueError:
                return self.send(400, '{}')
            text = (a.get('text') or '').strip() if isinstance(a, dict) else ''
            item = a.get('item') if isinstance(a, dict) else None
            if not text or not isinstance(item, str) or not item or len(item) > 200:
                return self.send(400, '{}')
            if len(text) > MAX_TEXT:
                return self.send(413, json.dumps({'error': f'text is over {MAX_TEXT} characters'}))
            at = now_ms()
            num = lambda v: v if isinstance(v, (int, float)) and 0 < v <= at + 60000 else at
            note = {'id': uuid.uuid4().hex[:12], 'kind': 'change', 'page': str(a.get('page') or '')[:200], 'item': item,
                    'quote': str(a.get('quote') or '')[:MAX_TEXT], 'text': text, 'createdAt': num(a.get('createdAt')),
                    'sentAt': at, 'doneAt': None, 'done': None}
            with LOCK, open(os.path.join(cfg['data'], 'changes.jsonl'), 'a', encoding='utf-8') as f:
                f.write(json.dumps(note, ensure_ascii=False) + '\n')
            return self.send(200, json.dumps({'ok': True, 'note': note}, ensure_ascii=False))

    return H


def main():
    ap = argparse.ArgumentParser(description='Page Dictate: go through a page and dictate changes to the agent.')
    ap.add_argument('--adapter', default=os.path.join(HERE, 'example', 'adapter.py'), help='the site adapter (a .py file with items())')
    ap.add_argument('--media', help='the only folder pictures are served from (overrides the adapter\'s MEDIA)')
    ap.add_argument('--data', help='where changes.jsonl and done.json live (default: the adapter\'s folder)')
    ap.add_argument('--css', help='a stylesheet from the site, served as /site.css (its tokens: --bg, --fg, fonts)')
    ap.add_argument('--port', type=int, default=int(os.environ.get('PAGE_DICTATE_PORT', '8421')))
    ap.add_argument('--lan', action='store_true', help='listen on the local network too (default: this computer only)')
    ap.add_argument('--pending', action='store_true', help='print the notes not done yet and exit')
    ap.add_argument('--done', nargs=2, metavar=('NOTE_ID', 'WHAT'), help='mark a note done and exit')
    o = ap.parse_args()

    adapter_path = os.path.abspath(o.adapter)
    base = os.path.dirname(adapter_path)
    data = os.path.realpath(o.data or base)
    if o.pending:
        for n in read_notes(data):
            if not n.get('done'):
                print(json.dumps(n, ensure_ascii=False))
        return
    if o.done:
        if not any(n.get('id') == o.done[0] for n in read_notes(data)):
            sys.exit('Page Dictate: no note with id ' + o.done[0])
        mark_done(data, o.done[0], o.done[1])
        print('done', o.done[0])
        return

    adapter = load_adapter(adapter_path)
    media = os.path.abspath(o.media) if o.media else getattr(adapter, 'MEDIA', None)
    cfg = {'adapter': adapter, 'data': data, 'title': getattr(adapter, 'TITLE', '') or 'Page Dictate',
           'media': os.path.realpath(os.path.join(base, media)) if media else None,
           'css': os.path.realpath(o.css) if o.css else None, 'token': secrets.token_urlsafe(24)}
    os.makedirs(data, exist_ok=True)
    host = '0.0.0.0' if o.lan else '127.0.0.1'
    server = ThreadingHTTPServer((host, o.port), make_handler(cfg))
    print(f'Page Dictate, notes in {os.path.join(data, "changes.jsonl")}', flush=True)
    print(f'  this computer: http://localhost:{o.port}/?k={cfg["token"]}', flush=True)
    if o.lan:
        name = socket.gethostname()
        print(f'  same Wi-Fi:    http://{name if "." in name else name + ".local"}:{o.port}/?k={cfg["token"]}', flush=True)
    server.serve_forever()


if __name__ == '__main__':
    main()
