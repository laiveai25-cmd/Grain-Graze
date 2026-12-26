"""A small stand-in for Supabase (auth, tables, photo storage, the staff function) for end-to-end tests.

It is NOT a security test: the real rules are checked by tests/db. It only answers the calls the app makes,
in the same shape Supabase does, so the live code path (js/data/supabase.js) and offline saving can be tested.

Run:  python3 tests/e2e/mock_supabase.py 8799
Extra test-only endpoints: POST /__reset, GET /__state, POST /__expire (expire every access token now).
"""
import json, re, sys, uuid, time, threading
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs, unquote

TABLES = ['chicken_batches', 'chicken_sales', 'chicken_deaths', 'feed_purchases', 'misc_expenses', 'goat_records', 'sheep_records']
LOCK = threading.Lock()


def fresh():
    users = {
        'aminu@test': {'id': 'aaaaaaaa-0000-4000-8000-000000000001', 'password': 'password1', 'full_name': 'Aminu', 'role': 'owner', 'active': True},
        'bashir@test': {'id': 'bbbbbbbb-0000-4000-8000-000000000002', 'password': 'password2', 'full_name': 'Bashir', 'role': 'worker', 'active': True},
    }
    db = {t: [] for t in TABLES}
    db['change_log'] = []
    return {'users': users, 'db': db, 'tokens': {}, 'refresh': {}, 'files': {}, 'calls': {'refresh': 0, 'insert': 0}}


S = fresh()


def now_iso():
    return time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime())


def profile(u, email):
    return {'id': u['id'], 'email': email, 'full_name': u['full_name'], 'role': u['role'], 'active': u['active'], 'created_at': '2026-11-01T00:00:00Z'}


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body=None, ctype='application/json'):
        raw = body if isinstance(body, (bytes, bytearray)) else (b'' if body is None else json.dumps(body).encode())
        self.send_response(code)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS')
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def body(self):
        n = int(self.headers.get('Content-Length') or 0)
        return self.rfile.read(n) if n else b''

    def user(self):
        tok = (self.headers.get('Authorization') or '').replace('Bearer ', '')
        t = S['tokens'].get(tok)
        if not t or t['exp'] < time.time():
            return None
        return t['email']

    def issue(self, email):
        at, rt = uuid.uuid4().hex, uuid.uuid4().hex
        S['tokens'][at] = {'email': email, 'exp': time.time() + 3600}
        S['refresh'][rt] = email
        u = S['users'][email]
        return {'access_token': at, 'refresh_token': rt, 'expires_in': 3600, 'user': {'id': u['id'], 'email': email}}

    def do_OPTIONS(self):
        self.send(200, {})

    def do_GET(self): self.route('GET')
    def do_POST(self): self.route('POST')
    def do_PATCH(self): self.route('PATCH')
    def do_PUT(self): self.route('PUT')
    def do_DELETE(self): self.route('DELETE')

    def route(self, method):
        global S
        with LOCK:
            url = urlparse(self.path)
            q = parse_qs(url.query)
            p = url.path
            raw = self.body()
            data = None
            if raw and (self.headers.get('Content-Type') or '').startswith('application/json'):
                data = json.loads(raw)
            # ---- test controls
            if p == '/__reset':
                S = fresh(); return self.send(200, {'ok': True})
            if p == '/__state':
                return self.send(200, {'db': S['db'], 'calls': S['calls'], 'users': {e: {k: v for k, v in u.items() if k != 'password'} for e, u in S['users'].items()}, 'files': list(S['files'])})
            if p == '/__insert':
                row = dict(data['row']); row.setdefault('id', str(uuid.uuid4())); row.setdefault('created_at', now_iso()); row.setdefault('created_by', S['users']['aminu@test']['id'])
                S['db'][data['table']].append(row); return self.send(200, row)
            if p == '/__expire':
                for t in S['tokens'].values():
                    t['exp'] = 0
                return self.send(200, {'ok': True})
            # ---- auth
            if p == '/auth/v1/token':
                gt = q.get('grant_type', [''])[0]
                if gt == 'password':
                    u = S['users'].get(data['email'])
                    if not u or u['password'] != data['password']:
                        return self.send(400, {'error_description': 'Invalid login credentials'})
                    return self.send(200, self.issue(data['email']))
                if gt == 'refresh_token':
                    S['calls']['refresh'] += 1
                    email = S['refresh'].pop(data['refresh_token'], None)  # single use, like Supabase
                    if not email:
                        return self.send(400, {'error_description': 'Invalid Refresh Token: Already Used'})
                    return self.send(200, self.issue(email))
            if p == '/auth/v1/recover':
                return self.send(200, {})
            email = self.user()
            if p.startswith('/auth/v1/') and not email:
                return self.send(401, {'msg': 'JWT expired'})
            if p == '/auth/v1/user':
                u = S['users'][email]
                if method == 'PUT':
                    u['password'] = data['password']
                return self.send(200, {'id': u['id'], 'email': email})
            if p == '/auth/v1/logout':
                return self.send(204)
            if not email:
                return self.send(401, {'message': 'JWT expired'})
            me = S['users'][email]
            # ---- tables
            m = re.match(r'^/rest/v1/(\w+)$', p)
            if m:
                return self.rest(m.group(1), method, q, data, me, email)
            # ---- storage
            if p == '/storage/v1/object/sign/receipts':  # many links at once
                return self.send(200, [{'path': x, 'signedURL': f'/object/sign/receipts/{x}?token=t', 'error': None} for x in data['paths']])
            m = re.match(r'^/storage/v1/object/sign/receipts/(.+)$', p)
            if m:
                return self.send(200, {'signedURL': f'/object/sign/receipts/{m.group(1)}?token=t'})
            m = re.match(r'^/storage/v1/object/receipts/(.+)$', p)
            if m and method == 'POST':
                S['files'][m.group(1)] = raw
                return self.send(200, {'Key': 'receipts/' + m.group(1)})
            if m and method == 'GET':
                return self.send(200, S['files'].get(m.group(1), b''), 'image/jpeg')
            # ---- staff function
            if p == '/functions/v1/staff':
                if me['role'] != 'owner' or not me['active']:
                    return self.send(403, {'message': 'Only an owner can add staff or set passwords.'})
                if data['action'] == 'create':
                    if data['email'] in S['users']:
                        return self.send(422, {'message': 'Someone already uses that email.'})
                    S['users'][data['email']] = {'id': str(uuid.uuid4()), 'password': data['password'], 'full_name': data['full_name'], 'role': data['role'], 'active': True}
                    return self.send(200, {'user': {'email': data['email']}})
                if data['action'] == 'set_password':
                    for u in S['users'].values():
                        if u['id'] == data['user_id']:
                            u['password'] = data['password']
                    return self.send(200, {'ok': True})
            return self.send(404, {'message': 'not found ' + p})

    def rest(self, table, method, q, data, me, email):
        idf = q.get('id', [''])[0].replace('eq.', '')
        if table == 'profiles':
            rows = [profile(u, e) for e, u in S['users'].items()]
            if method == 'GET':
                if idf:
                    rows = [r for r in rows if r['id'] == idf]
                elif not me['active']:
                    rows = []
                return self.send(200, rows)
            if method == 'PATCH':
                if me['role'] != 'owner':
                    return self.send(200, [])
                for e, u in S['users'].items():
                    if u['id'] == idf:
                        u.update({k: v for k, v in data.items() if k in ('role', 'active', 'full_name')})
                        return self.send(200, [profile(u, e)])
                return self.send(200, [])
        if table == 'change_log':
            return self.send(200, S['db']['change_log'] if me['role'] == 'owner' else [])
        if table not in S['db']:
            return self.send(404, {'message': 'relation does not exist'})
        if not me['active']:
            return self.send(403, {'message': 'permission denied'})
        rows = S['db'][table]
        if method == 'GET':
            lim, off = int(q.get('limit', ['1000'])[0]), int(q.get('offset', ['0'])[0])
            ordered = sorted(rows, key=lambda r: r['created_at'], reverse=True)
            return self.send(200, ordered[off:off + lim])
        if method == 'POST':
            S['calls']['insert'] += 1
            row = dict(data)
            row.setdefault('id', str(uuid.uuid4()))
            if any(r['id'] == row['id'] for r in rows):
                return self.send(409, {'code': '23505', 'message': f'duplicate key value violates unique constraint "{table}_pkey"'})
            if table == 'chicken_batches' and any(r['batch_code'] == row.get('batch_code') for r in rows):
                return self.send(409, {'code': '23505', 'message': 'duplicate key value violates unique constraint "chicken_batches_batch_code_key"'})
            if row.get('batch_id') and not any(b['id'] == row['batch_id'] for b in S['db']['chicken_batches']):
                return self.send(409, {'code': '23503', 'message': 'insert or update on table violates foreign key constraint'})
            row['created_by'], row['created_at'], row['updated_at'] = me['id'], now_iso(), None
            rows.append(row)
            return self.send(201, [row])
        for r in rows:
            if r['id'] == idf:
                if method == 'PATCH':
                    old = dict(r)
                    r.update(data); r['updated_at'] = now_iso()
                    S['db']['change_log'].insert(0, {'table_name': table, 'row_id': idf, 'action': 'edit', 'old_data': old, 'new_data': dict(r), 'changed_by': me['id'], 'changed_at': now_iso()})
                    return self.send(200, [r])
                if method == 'DELETE':
                    rows.remove(r)
                    S['db']['change_log'].insert(0, {'table_name': table, 'row_id': idf, 'action': 'delete', 'old_data': r, 'changed_by': me['id'], 'changed_at': now_iso()})
                    return self.send(200, [r])
        return self.send(200, [])


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8799
    ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
