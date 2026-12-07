"""Voice note round trip + web player test: python3 test/browser/run_player.py [/path/to/chrome]

1. Records a voice note in the harness (real content/voice.js, fake mic), attaches it, and checks
   the "play it here" link lands in the message box.
2. Opens the web player (play/), serves that voice note at a fake Substack storage URL, pastes the
   CDN image link the way a recipient would, and checks it decodes and plays.
3. Checks the player rejects plain images and links to other sites without fetching them.
"""
import os, subprocess, sys, tempfile, time
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CHROME = sys.argv[1] if len(sys.argv) > 1 else '/usr/bin/google-chrome'
PORT = 8767
BASE = f'http://127.0.0.1:{PORT}'
ORIGINAL = 'https://substack-post-media.s3.amazonaws.com/public/images/11111111-2222-3333-4444-555555555555_800x200.png'
CDN = 'https://substackcdn.com/image/fetch/w_728,c_limit,f_auto,q_auto:good,fl_progressive:steep/https%3A%2F%2Fsubstack-post-media.s3.amazonaws.com%2Fpublic%2Fimages%2F11111111-2222-3333-4444-555555555555_800x200.png'
PLAIN = 'https://substack-post-media.s3.amazonaws.com/public/images/plain_800x200.png'

results = []


def check(name, cond, detail=''):
    results.append(bool(cond))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{detail}]' if detail else ''))


def wait(pg, js, timeout=15000):
    """Poll from Python: the player's CSP forbids the eval that wait_for_function relies on."""
    end = time.time() + timeout / 1000
    while time.time() < end:
        if pg.evaluate(js):
            return
        time.sleep(0.1)
    raise TimeoutError(js)


srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '--bind', '127.0.0.1'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, headless=True)
        ctx = b.new_context(viewport={'width': 1100, 'height': 900})

        # ---------- 1. record + attach in the harness ----------
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto(f'{BASE}/test/browser/voice-harness.html')
        pg.click('#composer')
        pg.keyboard.type('Hi there')
        host = '[data-stickstack-voice-host]'
        pg.wait_for_selector(f'{host} >> .mic:not([hidden])', timeout=10000)
        pg.click(f'{host} >> .mic')
        time.sleep(1.6)
        pg.click(f'{host} >> .stop')
        pg.wait_for_selector(f'{host} >> .attach:not([hidden])', timeout=10000)
        pg.click(f'{host} >> .attach')
        wait(pg, '() => window.harness.extracted')
        composer = pg.inner_text('#composer')
        check('voice note attached with audio inside', pg.evaluate('() => !!window.harness.extracted && window.harness.extracted.audio.length > 500'))
        check('play link added after the typed text', composer.startswith('Hi there') and 'https://anipotdar.github.io/stickstack/play/' in composer, composer)
        toast = pg.evaluate('() => window.harness.toasts.map(t => t.text).join(" | ")')
        check('toast mentions the link', 'link for people without StickStack' in toast, toast)
        check('link added once', composer.count('stickstack/play/') == 1)
        card = bytes(pg.evaluate('() => Array.from(window.harness.attached.bytes)'))
        duration = pg.evaluate('() => window.harness.extracted.durationMs')
        mime = pg.evaluate('() => window.harness.extracted.mime')
        print('recorded as', mime)

        # Once the upload shows up, the generic link becomes a tap-to-play link for this note.
        name = pg.evaluate('() => window.harness.lastOriginal.split("/").pop()')
        deep = 'https://anipotdar.github.io/stickstack/play/#v=' + name
        try:
            wait(pg, f'() => document.getElementById("composer").textContent.includes({deep!r})', timeout=10000)
        except TimeoutError:
            pass
        composer = pg.inner_text('#composer')
        check('link upgraded to tap-to-play once uploaded', deep in composer and composer.count('stickstack/play/') == 1 and composer.startswith('Hi there'), composer)

        # Copy-link button on the inline player.
        pg.wait_for_selector('[data-stickstack-voice-player] >> .ln', timeout=10000)
        pg.click('[data-stickstack-voice-player] >> .ln')
        wait(pg, '() => window.harness.copied')
        check('inline player copies the tap-to-play link', pg.evaluate('() => window.harness.copied') == deep)

        # Sent before the upload was seen: offer to add the link as a follow-up.
        pg.evaluate('() => { document.getElementById("composer").textContent = ""; window.harness.threadDelayMs = 2500; window.harness.toasts = []; }')
        pg.click('#composer')
        pg.click(f'{host} >> .mic')
        time.sleep(1.2)
        pg.click(f'{host} >> .stop')
        pg.wait_for_selector(f'{host} >> .attach:not([hidden])', timeout=10000)
        before = pg.evaluate('() => window.harness.lastOriginal')
        pg.click(f'{host} >> .attach')
        wait(pg, f'() => window.harness.lastOriginal !== {before!r} && document.getElementById("composer").textContent.includes("stickstack/play/")')
        pg.evaluate('() => { document.getElementById("composer").textContent = ""; }')  # "Send"
        wait(pg, '() => window.harness.toasts.some(t => t.action && t.action.label === "Add link")', timeout=10000)
        name2 = pg.evaluate('() => window.harness.lastOriginal.split("/").pop()')
        pg.evaluate('() => window.harness.runAction(window.harness.toasts.findIndex(t => t.action && t.action.label === "Add link"))')
        composer = pg.inner_text('#composer')
        check('after sending, offers a follow-up tap-to-play link', ('#v=' + name2) in composer and name2 != name, composer)
        check('harness had no page errors', not errs, '; '.join(errs))
        pg.close()

        plain = open(os.path.join(ROOT, 'test', 'fixtures', 'tiny.png'), 'rb').read()

        # ---------- 2. web player, from a pasted CDN link ----------
        requested = []

        def fake_storage(route):
            url = route.request.url
            requested.append(url)
            body = card if url == ORIGINAL else plain if url == PLAIN else None
            if body is None:
                return route.fulfill(status=404, body='')
            route.fulfill(status=200, body=body, headers={'content-type': 'image/png', 'access-control-allow-origin': '*'})

        ctx.route('https://substack-post-media.s3.amazonaws.com/**', fake_storage)
        for vp, label in [({'width': 1100, 'height': 900}, 'desktop'), ({'width': 375, 'height': 812}, 'mobile')]:
            pg = ctx.new_page()
            pg.set_viewport_size(vp)
            errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
            pg.goto(f'{BASE}/play/')
            pg.fill('#link', CDN)
            pg.click('#go')
            wait(pg, '() => window.__player.state.loaded || window.__player.state.error')
            st = pg.evaluate('() => window.__player.state')
            check(f'{label}: player loads the voice note from a CDN link', st['loaded'] and abs(st['durationMs'] - duration) < 5, str(st))
            check(f'{label}: fetched the original upload, not the CDN', ORIGINAL in requested and not any('substackcdn.com' in u for u in requested))
            pg.click('#play')
            wait(pg, '() => window.__player.state.position > 0.05', timeout=10000)
            check(f'{label}: audio plays', pg.evaluate('() => window.__player.state.position') > 0.05)
            pg.click('#play')
            check(f'{label}: pause works', not pg.evaluate('() => window.__player.state.playing'))
            overflow = pg.evaluate('() => document.documentElement.scrollWidth - document.documentElement.clientWidth')
            check(f'{label}: no horizontal scroll', overflow <= 0, str(overflow))

            # ---------- 3. what it refuses ----------
            requested.clear()
            pg.click('#reset')
            pg.fill('#link', PLAIN)
            pg.click('#go')
            wait(pg, '() => window.__player.state.error')
            st = pg.evaluate('() => window.__player.state')
            check(f'{label}: plain image is reported as not a voice note', not st['loaded'] and 'no recording' in st['error'], st['error'])

            requested.clear()
            pg.fill('#link', 'https://example.com/evil.png')
            pg.click('#go')
            wait(pg, '() => window.__player.state.error && window.__player.state.error.includes("Substack image link")')
            check(f'{label}: other sites are refused without a request', not requested)

            # A file dropped in works too (e.g. the sender's own download).
            tmp = os.path.join(tempfile.mkdtemp(prefix='stickstack-player-'), 'voice-note.png')
            open(tmp, 'wb').write(card)
            pg.set_input_files('#file', tmp)
            wait(pg, '() => window.__player.state.loaded')
            check(f'{label}: original file loads', pg.evaluate('() => window.__player.state.loaded'))
            os.remove(tmp)

            # #u= deep link
            pg.goto(f'{BASE}/play/#u=' + CDN.replace('%', '%25'))
            wait(pg, '() => window.__player.state.loaded || window.__player.state.error')
            check(f'{label}: #u= link opens straight into the player', pg.evaluate('() => window.__player.state.loaded'))

            # #v= tap-to-play link (what StickStack puts in messages)
            pg.goto(f'{BASE}/play/#v=' + ORIGINAL.rsplit('/', 1)[1])
            wait(pg, '() => window.__player.state.loaded || window.__player.state.error')
            check(f'{label}: #v= tap-to-play link opens straight into the player', pg.evaluate('() => window.__player.state.loaded'))
            requested.clear()
            pg.goto(f'{BASE}/play/#v=..%2F..%2Fevil.png')
            pg.reload()
            wait(pg, '() => window.__player.state.error')
            check(f'{label}: bad #v= link is refused without a request', not requested and not pg.evaluate('() => window.__player.state.loaded'))
            check(f'{label}: no page errors', not errs, '; '.join(errs))
            pg.close()

        # ---------- 4. browsers whose <audio> can't play the format (some iPhones) ----------
        pg = ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.add_init_script('HTMLMediaElement.prototype.canPlayType = () => "";')
        pg.goto(f'{BASE}/play/#v=' + ORIGINAL.rsplit('/', 1)[1])
        wait(pg, '() => window.__player.state.engine === "webaudio" || window.__player.state.error')
        st = pg.evaluate('() => window.__player.state')
        check('fallback: decodes with Web Audio when <audio> cannot', st['engine'] == 'webaudio' and not st['error'], str(st))
        pg.click('#play')
        wait(pg, '() => window.__player.state.position > 0.05', timeout=10000)
        check('fallback: plays', pg.evaluate('() => window.__player.state.playing'))
        pg.click('#play')
        check('fallback: pauses', not pg.evaluate('() => window.__player.state.playing'))
        check('fallback: no page errors', not errs, '; '.join(errs))
        pg.close()
        b.close()
finally:
    srv.terminate()

ok = all(results)
print(f'{sum(results)}/{len(results)} checks')
print('PLAYER OK' if ok else 'PLAYER FAIL')
sys.exit(0 if ok else 1)
