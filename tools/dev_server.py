import contextlib
import json
import socket
import sys
import time
import urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / 'site'
UPSTREAM = 'https://public.facepunch.com/sbox/package/find/1?q=type:game%20sort:playersnow'
TTL_SECONDS = 60

cache = {'at': 0.0, 'body': b''}


# live player counts in the same compact shape the cloudflare worker returns, cached for TTL_SECONDS
def players_json():
    if time.time() - cache['at'] < TTL_SECONDS:
        return cache['body']
    request = urllib.request.Request(UPSTREAM, headers={'User-Agent': 'sbox-discovery'})
    with urllib.request.urlopen(request, timeout=15) as response:
        data = json.load(response)
    players = [
        {'ident': p['Ident'], 'title': p['Title'], 'players': (p.get('UsageStats') or {}).get('UsersNow') or 0}
        for p in data.get('Packages', [])
    ]
    body = json.dumps({'fetchedAt': int(time.time()), 'players': [p for p in players if p['players'] > 0]}).encode()
    cache.update(at=time.time(), body=body)
    return body


class DualStackServer(ThreadingHTTPServer):
    address_family = socket.AF_INET6

    # accepts ipv4 and ipv6 on one socket, so localhost works whichever the browser tries first
    def server_bind(self):
        with contextlib.suppress(Exception):
            self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        super().server_bind()


class Handler(SimpleHTTPRequestHandler):
    # tells browsers to fetch every file again, so edited modules are never mixed with stale cached ones
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    # serves /api/players from the cache, everything else as static files from site/
    def do_GET(self):
        if self.path.split('?')[0] != '/api/players':
            return super().do_GET()
        try:
            body, status = players_json(), 200
        except Exception as e:
            body, status = json.dumps({'fetchedAt': 0, 'players': [], 'error': str(e)}).encode(), 502
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


# runs the local site with the players proxy: python tools/dev_server.py [port]
def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    server = DualStackServer(('::', port), partial(Handler, directory=str(SITE)))
    print(f'serving http://localhost:{port}')
    server.serve_forever()


if __name__ == '__main__':
    main()
