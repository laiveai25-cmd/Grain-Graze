"""End-to-end tests: real browser (Playwright + Chrome/Chromium), real app code, fake Supabase (mock_supabase.py).

Covers: sign in, recording, offline saving (with a photo), opening with no signal, automatic sending,
a failed send, changing an unsent entry, token refresh, owner Staff tab, removed access, demo mode.

Run from the repo root:  python3 tests/e2e/run_e2e.py
Needs: pip install playwright && playwright install chromium   (or set CHROME=/path/to/chrome)
"""
import json, os, shutil, socket, subprocess, sys, tempfile, time, urllib.request
from datetime import date, timedelta
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CHROME = os.environ.get('CHROME') or ('/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None)
RECEIPT = os.path.join(os.path.dirname(__file__), 'receipt.jpg')
results, procs = [], []


def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); port = s.getsockname()[1]; s.close(); return port


def serve(folder, port):
    procs.append(subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1'], cwd=folder, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))


def wait_up(url):
    for _ in range(50):
        try: urllib.request.urlopen(url, timeout=0.5); return
        except Exception: time.sleep(0.1)
    raise RuntimeError('server did not start: ' + url)


def copy_app(cfg_url):
    d = tempfile.mkdtemp(prefix='gg-e2e-')
    shutil.copytree(ROOT, d, dirs_exist_ok=True, ignore=shutil.ignore_patterns('tests', '.git', 'node_modules'))
    with open(os.path.join(d, 'config.js'), 'w') as f:
        f.write(f"window.GRAIN_GRAZE_CONFIG = {{ SUPABASE_URL: '{cfg_url}', SUPABASE_ANON_KEY: '{'test-key' if cfg_url else ''}' }};\n")
    return d


def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('PASS ' if ok else 'FAIL ') + name + ('' if ok else f'  -> {detail}'))


def mock(path, body=None):
    req = urllib.request.Request(MOCK + path, data=json.dumps(body or {}).encode() if body is not None else None, method='POST' if body is not None else 'GET', headers={'Content-Type': 'application/json'})
    return json.loads(urllib.request.urlopen(req).read() or b'{}')


def make_receipt():
    if os.path.exists(RECEIPT): return
    # a tiny valid JPEG (1x1 px) so the test needs no image library
    import base64
    open(RECEIPT, 'wb').write(base64.b64decode('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='))


def sign_in(pg, email, pw):
    pg.fill('input[name=email]', email); pg.fill('input[name=password]', pw); pg.click('#loginForm [type=submit]')
    pg.wait_for_selector('main.wrap', timeout=8000)


def save_form(pg, again=False):
    pg.click('#entryForm [data-again]' if again else '#entryForm [type=submit]:not([data-again])')
    pg.wait_for_timeout(700)


def live_tests(p, base):
    global MOCK
    browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']) if CHROME else p.chromium.launch()
    ctx = browser.new_context(viewport={'width': 390, 'height': 844})
    pg = ctx.new_page(); errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(base); pg.wait_for_selector('#loginForm')
    check('live: sign-in screen shows', pg.is_visible('text=Forgot password?'))

    # wrong password
    pg.fill('input[name=email]', 'bashir@test'); pg.fill('input[name=password]', 'nope'); pg.click('#loginForm [type=submit]')
    pg.wait_for_selector('.toast.bad'); check('live: wrong password explained', 'wrong' in pg.inner_text('.toast.bad'))
    sign_in(pg, 'bashir@test', 'password2')
    check('live: worker home after sign-in', pg.is_visible('text=What do you want to record?'))
    pg.wait_for_timeout(1500)  # let the service worker install and cache the app

    # online: bought chicks + a sale
    pg.click('.grid [data-kind=batch]'); pg.fill('input[name=qty]', '100'); pg.fill('input[name=price_each]', '900'); save_form(pg)
    st = mock('/__state')
    check('live: batch saved online', len(st['db']['chicken_batches']) == 1 and st['db']['chicken_batches'][0]['batch_code'])
    pg.click('.grid [data-kind=sale]'); pg.fill('input[name=qty]', '10'); pg.fill('input[name=price_each]', '5000'); save_form(pg, again=True)
    check('live: save & record another reopens the form with the batch kept', pg.is_visible('#entryForm') and pg.input_value('select[name=batch_id]') != '')
    pg.click('[data-act=close]')

    # ---- offline: save feed with a photo
    ctx.set_offline(True); pg.wait_for_timeout(300)
    check('offline: banner says no signal', 'No signal' in pg.inner_text('#syncbar'))
    pg.click('.grid [data-kind=feed]'); pg.click('label.choice:has-text("Goat feed")'); pg.fill('input[name=bags]', '3'); pg.fill('input[name=price_per_bag]', '15000')
    pg.set_input_files('input[data-photo] >> nth=1', RECEIPT); pg.wait_for_timeout(300)
    save_form(pg); pg.wait_for_selector('.toast:not(.bad)')
    msg = pg.locator('.toast').last.inner_text()
    check('offline: saved on the phone', 'Saved on this phone' in msg, msg)
    check('offline: entry shows "Waiting to send"', pg.is_visible('.entries >> text=Waiting to send'))
    check('offline: nothing reached the server yet', len(mock('/__state')['db']['feed_purchases']) == 0)

    # change the unsent entry while still offline
    pg.click('li[data-table=feed_purchases] >> nth=0'); pg.click('[data-act=edit]'); pg.fill('input[name=bags]', '4'); save_form(pg)
    check('offline: unsent entry can be changed', '4 bags' in pg.inner_text('li[data-table=feed_purchases] >> nth=0'))

    # open the app again with no signal
    pg.reload(); pg.wait_for_selector('main.wrap', timeout=8000)
    check('offline: app opens with no signal (no sign-in screen)', pg.is_visible('text=What do you want to record?'))
    check('offline: shows records saved on this phone', 'saved on this phone' in pg.inner_text('#syncbar'))
    check('offline: unsent entry still listed after reopening', pg.is_visible('.entries >> text=Waiting to send'))

    # a batch that will clash on the server (someone else recorded the same week meanwhile)
    two_weeks = (date.today() - timedelta(days=14)).isoformat()
    pg.click('.grid [data-kind=batch]'); pg.fill('input[name=bought_on]', two_weeks); pg.fill('input[name=qty]', '50'); pg.fill('input[name=price_each]', '800'); save_form(pg)
    code = mock('/__state')
    from_js = pg.evaluate(f"import('./js/core/calc.js').then(m => m.batchCode('{two_weeks}'))")
    mock('/__insert', {'table': 'chicken_batches', 'row': {'batch_code': from_js, 'bought_on': two_weeks, 'qty': 1, 'price_each': 1}})

    # ---- back online: everything sends by itself
    ctx.set_offline(False); pg.evaluate("window.dispatchEvent(new Event('online'))")
    pg.wait_for_timeout(3000)
    st = mock('/__state'); feed = st['db']['feed_purchases']
    check('online again: waiting entry sent automatically', len(feed) == 1 and feed[0]['bags'] == 4, json.dumps(feed))
    check('online again: photo uploaded and linked', len(feed) == 1 and feed[0].get('receipt_path') in st['files'], json.dumps(feed))
    check('online again: clashing batch shows "Not sent"', pg.is_visible('.entries >> text=Not sent'))
    pg.click('li:has(.pend.bad)'); check('failed entry explains why', 'Not sent' in pg.inner_text('.sheet'))
    pg.click('[data-act=del]'); pg.click('[data-ans="1"]'); pg.wait_for_timeout(500)
    check('failed entry can be deleted', not pg.is_visible('.entries >> text=Not sent'))
    sent_again = mock('/__state')['calls']['insert']
    pg.evaluate("import('./js/data/repo.js').then(m => m.repo.flush())"); pg.wait_for_timeout(500)
    check('nothing is sent twice', mock('/__state')['calls']['insert'] == sent_again)

    # ---- token refresh: many requests at once must refresh only once
    before = mock('/__state')['calls']['refresh']
    pg.evaluate("(() => { const s = JSON.parse(localStorage.getItem('grain-graze-session')); s.expires_at = 0; localStorage.setItem('grain-graze-session', JSON.stringify(s)); })()")
    pg.reload(); pg.wait_for_selector('main.wrap', timeout=8000)
    check('token refresh happens once for parallel requests', mock('/__state')['calls']['refresh'] - before == 1, mock('/__state')['calls'])
    check('still signed in after refresh', pg.is_visible('text=What do you want to record?'))

    # expired token + no signal: stays signed in
    pg.evaluate("(() => { const s = JSON.parse(localStorage.getItem('grain-graze-session')); s.expires_at = 0; localStorage.setItem('grain-graze-session', JSON.stringify(s)); })()")
    ctx.set_offline(True); pg.reload(); pg.wait_for_selector('main.wrap', timeout=8000)
    check('no signal + expired token: not signed out', pg.is_visible('text=What do you want to record?'))
    ctx.set_offline(False)
    pg.click('[data-act=logout]'); pg.wait_for_selector('#loginForm')

    # ---- owner: staff tab
    sign_in(pg, 'aminu@test', 'password1')
    check('owner: dashboard shows', pg.is_visible('text=At a glance'))
    pg.click('.bottom [data-tab=staff]'); pg.wait_for_selector('text=Add a worker')
    check('owner: staff list shows both people', pg.is_visible('.staff >> text=Bashir') and pg.is_visible('.staff >> text=Aminu'))
    pg.click('[data-act=staffadd]'); pg.fill('#staffForm input[name=full_name]', 'Musa'); pg.fill('#staffForm input[name=email]', 'musa@test.ng')
    pw = pg.input_value('#staffForm input[name=password]'); pg.click('#staffForm [type=submit]'); pg.wait_for_selector('text=Added ✓')
    check('owner: worker added through the staff function', 'musa@test.ng' in mock('/__state')['users'])
    pg.click('[data-act=close]'); pg.click('.staff li:has-text("Musa")'); pg.click('[data-act=staffaccess]'); pg.click('[data-ans="1"]'); pg.wait_for_timeout(600)
    check('owner: access removed', mock('/__state')['users']['musa@test.ng']['active'] is False)
    pg.click('.staff li:has-text("Aminu")')
    check('owner: cannot remove own access (no button)', not pg.is_visible('[data-act=staffaccess]'))
    pg.click('[data-act=close]')
    pg.click('[data-act=logout]'); pg.wait_for_selector('#loginForm')
    sign_in_removed = pg.fill('input[name=email]', 'musa@test.ng') or pg.fill('input[name=password]', pw) or pg.click('#loginForm [type=submit]')
    pg.wait_for_selector('.center-card', timeout=8000)
    check('removed person sees "Access removed"', 'Access removed' in pg.inner_text('.center-card'))
    check('live: no script errors', not errors, errors)
    browser.close()


def demo_tests(p, base):
    browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox']) if CHROME else p.chromium.launch()
    pg = browser.new_page(viewport={'width': 1280, 'height': 900}); errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(base); pg.evaluate('localStorage.clear(); sessionStorage.clear()'); pg.reload()
    pg.click('text=Open as Aminu'); pg.wait_for_selector('text=At a glance')
    for tab in ['chickens', 'goats', 'spending', 'entries', 'staff', 'overview']:
        pg.click(f'.side [data-tab={tab}]'); pg.wait_for_timeout(200)
    check('demo: every owner tab opens', not errors, errors)
    pg.click('[data-act=switchview]'); pg.wait_for_selector('text=What do you want to record?')
    pg.click('.grid [data-kind=goat]'); pg.click('label.choice:has-text("Goats sold")'); pg.fill('input[name=qty]', '1'); pg.fill('input[name=price_each]', '70000'); save_form(pg)
    pg.click('.grid [data-kind=goat]'); pg.click('label.choice:has-text("Goats sold")')
    check('demo: last goat-sale price remembered', pg.input_value('input[name=price_each]') == '70,000', pg.input_value('input[name=price_each]'))
    pg.click('[data-act=close]')
    check('demo: no script errors', not errors, errors)
    browser.close()


if __name__ == '__main__':
    make_receipt()
    mport, lport, dport = free_port(), free_port(), free_port()
    MOCK = f'http://127.0.0.1:{mport}'
    procs.append(subprocess.Popen([sys.executable, os.path.join(os.path.dirname(__file__), 'mock_supabase.py'), str(mport)]))
    live_dir, demo_dir = copy_app(MOCK), copy_app('')
    serve(live_dir, lport); serve(demo_dir, dport)
    try:
        wait_up(MOCK + '/__state'); wait_up(f'http://127.0.0.1:{lport}/'); wait_up(f'http://127.0.0.1:{dport}/')
        with sync_playwright() as p:
            live_tests(p, f'http://127.0.0.1:{lport}/')
            demo_tests(p, f'http://127.0.0.1:{dport}/')
    finally:
        for pr in procs: pr.terminate()
        shutil.rmtree(live_dir, ignore_errors=True); shutil.rmtree(demo_dir, ignore_errors=True)
    failed = [r for r in results if not r[1]]
    print(f'\n{len(results) - len(failed)} passed, {len(failed)} failed')
    sys.exit(1 if failed else 0)
