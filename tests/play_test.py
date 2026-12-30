#!/usr/bin/env python3
"""Sail every level in headless Firefox and check the controls. Needs only Python 3 and Firefox."""
import functools, http.server, json, os, shutil, socket, subprocess, sys, tempfile, threading, time

GAME = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'game')
MAC = '/Applications/Firefox.app/Contents/MacOS/firefox'


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class Firefox:
    """Just enough of Firefox's Marionette protocol to open a page and run JavaScript in it."""

    def __init__(self, path, profile):
        with socket.socket() as s:
            s.bind(('127.0.0.1', 0))
            port = s.getsockname()[1]
        with open(os.path.join(profile, 'user.js'), 'w') as f:
            # no start page, so the tests work without a network
            f.write(f'user_pref("marionette.port", {port});'
                    'user_pref("browser.startup.page", 0);'
                    'user_pref("browser.startup.homepage_override.mstone", "ignore");')
        self.process = subprocess.Popen(
            [path, '--headless', '--marionette', '--no-remote', '--profile', profile],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(150):
            try:
                self.socket = socket.create_connection(('127.0.0.1', port), 1)
                break
            except OSError:
                time.sleep(.2)
        else:
            raise RuntimeError('Firefox did not start')
        self.socket.settimeout(60)
        self.stream, self.count = self.socket.makefile('rb'), 0
        self._read()
        self.call('WebDriver:NewSession', {})

    def _read(self):
        size = b''
        while not size.endswith(b':'):
            byte = self.stream.read(1)
            if not byte:
                raise RuntimeError('Firefox closed the connection')
            size += byte
        return json.loads(self.stream.read(int(size[:-1])))

    def call(self, method, params):
        self.count += 1
        data = json.dumps([0, self.count, method, params]).encode()
        self.socket.sendall(str(len(data)).encode() + b':' + data)
        reply = self._read()
        if reply[2]:
            raise RuntimeError(reply[2]['message'])
        return reply[3]

    def open(self, url):
        self.call('WebDriver:Navigate', {'url': url})
        time.sleep(1)
        self.js('window.E = []; addEventListener("error", e => E.push(e.message + " @ " + e.filename + ":" + e.lineno)); 0')

    def js(self, code):
        args = {'script': 'return window.eval(arguments[0])', 'args': [code], 'sandbox': None}
        return self.call('WebDriver:ExecuteScript', args)['value']

    def press(self, key):
        """Press and release a real key."""
        self.call('WebDriver:PerformActions', {'actions': [{'type': 'key', 'id': 'keys', 'actions': [
            {'type': 'keyDown', 'value': key}, {'type': 'keyUp', 'value': key}]}]})

    def quit(self):
        try:
            self.call('Marionette:Quit', {'flags': ['eForceQuit']})
        finally:
            self.process.wait(20)


failures = []


def check(name, ok, detail=''):
    print(('ok    ' if ok else 'FAIL  ') + name + ('' if ok or not detail else f'  ({detail})'), flush=True)
    if not ok:
        failures.append(name)


LEVEL = '''(() => {
  startGame(%d); p.invuln = 1e9;                      // nothing can sink you, so every level runs its full time
  for (let i = 0; i < 60 * 40; i++) {
    keys.KeyW = true; keys.KeyA = i %% 400 < 120; keys.KeyD = i %% 700 > 600;
    if (i %% 90 === 0) { const e = enemies.find(e => e.alive); if (e) p.bearing = Math.atan2(e.y - p.y, e.x - p.x); playerFire(); }
    update(1 / 60); if (i %% 300 === 0) draw();
  }
  const ok = [p.x, p.y, p.h, cam.x, cam.y, cam.z].every(Number.isFinite) && enemies.length > 0 && stats.shots > 5;
  letGo(); return ok;
})()'''
KEY = '(document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keydown", {code: "%s", bubbles: true, cancelable: true}))'


def run(browser, url):
    browser.open(url)
    check('the menu loads with five levels', browser.js('glOK && document.querySelectorAll(".lvl").length === 5'))
    names = browser.js('LEVELS.map(l => l.name)')
    for i, name in enumerate(names):
        ok = browser.js(LEVEL % i)
        errors = browser.js('E.splice(0)')
        check(f'level {i + 1}, {name}, runs', ok and not errors, str(errors))

    browser.js('startGame(0); keys.KeyA = true; dispatchEvent(new Event("blur")); 0')
    check('losing focus lets go of the keys', browser.js('!Object.values(keys).some(Boolean)'))
    browser.js(KEY % 'Escape')
    check('Escape pauses', browser.js('paused && !$("pause").hidden'))
    browser.js(KEY % 'Escape')
    check('Escape resumes', browser.js('!paused && $("pause").hidden'))
    browser.js('$("pauseBtn").click(); 0')
    check('the pause button pauses', browser.js('paused'))
    browser.js('$("pause").dispatchEvent(new PointerEvent("pointerdown", {bubbles: true, cancelable: true})); 0')
    check('tapping the pause screen resumes', browser.js('!paused'))

    touch = lambda kind, x, y: browser.js(f'canvas.dispatchEvent(new PointerEvent("pointer{kind}", {{pointerId: 7, clientX: {x}, clientY: {y}, bubbles: true, cancelable: true}})); 0')
    browser.js('startGame(0); 0')
    touch('down', 'wheel.x', 'wheel.y - wheel.r * .9')
    check('the left wheel sails', browser.js('wheel.x < W / 2 && wheel.active && wheel.ny < -.8 && stats.shots === 0'))
    touch('up', 'wheel.x', 'wheel.y')
    check('letting go of the wheel stops steering', browser.js('!wheel.active'))
    touch('down', 'dial.x', 'dial.y')
    touch('move', 'dial.x + dial.r * .5', 'dial.y')
    touch('up', 'dial.x + dial.r * .5', 'dial.y')
    check('dragging the right dial aims without firing', browser.js('dial.x > W / 2 && Math.abs(p.bearing - Math.PI / 2) < .01 && stats.shots === 0'))
    touch('down', 'dial.x', 'dial.y')
    touch('up', 'dial.x', 'dial.y')
    check('tapping the right dial fires', browser.js('stats.shots === 1'))

    browser.js('endGame("win"); 0')
    check('winning offers the next level', browser.js('state === "over" && !$("nextBtn").hidden'))
    # a real key press, so the browser does what it would for a player
    browser.js('$("levelsBtn").click(); document.querySelectorAll(".lvl")[2].focus(); 0')
    browser.press(' ')
    time.sleep(1.5)
    check('Space starts the level you moved to', browser.js('state === "play" && level === 2'), str(browser.js('[state, level]')))
    browser.press(' ')
    check('then Space fires', browser.js('stats.shots === 1'))
    browser.js('endGame("retreat"); $("levelsBtn").click(); glOK = false; document.activeElement.blur(); 0')
    browser.press(' ')
    time.sleep(.3)
    check('without graphics, Space leaves the menu alone', browser.js('state === "menu" && !$("menu").hidden'))
    check('no errors along the way', not browser.js('E.length'), str(browser.js('E')))


def main():
    path = os.environ.get('FIREFOX') or shutil.which('firefox') or (MAC if os.path.exists(MAC) else None)
    if not path:
        sys.exit('Firefox not found. Set the FIREFOX environment variable to its path.')
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=GAME))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        browser = Firefox(path, profile)
        try:
            run(browser, f'http://127.0.0.1:{server.server_port}/')
        finally:
            browser.quit()
    server.shutdown()
    print(f'{len(failures)} failed' if failures else 'all passed')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()
