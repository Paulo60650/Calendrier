"""Tests navigateur. Firebase est simulé (aucun accès à la vraie base), écran et profil Android.
Lancer : pip install playwright && playwright install chromium && python tests/app_test.py"""
import functools, http.server, pathlib, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
MOCK = """
const S = window.__store ||= { docs:{}, cb:null, err:null, seen:new Set(), fromCache:false };
S.emit = () => { if (!S.cb) return;
  const all = Object.entries(S.docs).map(([id,d]) => ({ id, data:() => d }));
  const added = all.filter(x => !S.seen.has(x.id)).map(doc => ({ type:'added', doc })); S.seen = new Set(all.map(x => x.id));
  S.cb({ docChanges:() => added, forEach:f => all.forEach(f), metadata:{ fromCache:S.fromCache } }); };
export const initializeApp = () => ({}), initializeFirestore = () => ({}), persistentLocalCache = () => ({}),
  getAuth = () => ({}), collection = () => 0, query = () => 0, orderBy = () => 0, doc = (d,c,id) => id;
export class GoogleAuthProvider {}
export const onAuthStateChanged = (a, cb) => { S.auth = cb; setTimeout(() => cb({ email:'paul@example.com' }), 0); };
export const signInWithPopup = async () => S.auth({}), signOut = async () => S.auth(null);
export const setDoc = (id, v) => { if (window.__deny) return Promise.reject(new Error('permission-denied'));
  S.docs[id] = { ...S.docs[id], ...v }; S.emit(); return window.__offline ? new Promise(() => {}) : Promise.resolve(); };
export const deleteDoc = async id => { delete S.docs[id]; S.emit(); };
export const onSnapshot = (q, o, cb) => { S.cb = cb; setTimeout(S.emit, 0); return () => { S.cb = null; }; };
"""

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
BASE = f"http://localhost:{server.server_port}/index.html"
failures = []

def check(name, ok):
    print(("OK    " if ok else "ECHEC ") + name)
    if not ok: failures.append(name)

def route(r):
    url = r.request.url
    if url.startswith("http://localhost"): return r.continue_()
    if "firebasejs" in url:
        return r.fulfill(body=MOCK, content_type="application/javascript", headers={"access-control-allow-origin": "*"})
    r.abort()

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(**p.devices["Pixel 7"], locale="fr-FR", timezone_id="Europe/Paris",
                              accept_downloads=True, service_workers="block")
    ctx.route("**/*", route)
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("dialog", lambda d: d.accept())
    page.goto(BASE)
    page.add_style_tag(content=".hidden{display:none!important}")
    page.wait_for_function("!!(window.__store && window.__store.cb)")
    page.evaluate("setIdentity('paul'); AppState.currentDate = new Date(2030,11,1); renderCurrentView()")
    js = page.evaluate

    def add(title, start, end, notes="", allday=False):
        js("openAddEventModal()")
        for field, value in (("title", title), ("start", start), ("end", end), ("notes", notes)):
            page.fill(f"#event-{field}-input", value)
        if allday: page.check("#event-allday-input")
        js("document.getElementById('form-event').requestSubmit()")
    exists = lambda t: js("t => AppState.events.some(e => e.title === t)", t)
    modal_open = lambda: js("!document.getElementById('modal-event').classList.contains('hidden')")
    pills = lambda t: js("t => [...document.querySelectorAll('.event-pill')].filter(e => e.textContent === t).length", t)

    add("Dîner", "2030-12-12T20:00", "2030-12-12T22:00", "a, b; c\\d\nligne2 " + "é" * 100)
    check("ajout d'un événement", exists("Dîner"))
    add("Vacances", "2030-12-21T09:00", "2030-12-27T18:00")
    check("événement de 7 jours affiché sur 7 jours", pills("Vacances") == 7)
    add("Inversé", "2030-12-15T18:00", "2030-12-15T10:00")
    check("fin avant début refusée", not exists("Inversé") and modal_open())
    evil = '<img src=x onerror="window.__xss=1">'
    add(evil, "2030-12-16T10:00", "2030-12-16T11:00", evil)
    for view in ("month", "week", "agenda"):
        js("v => { AppState.view = v; AppState.currentDate = new Date(2030,11,16); renderCurrentView() }", view)
    page.wait_for_timeout(300)
    check("XSS neutralisée (titre et notes)", not js("!!window.__xss"))
    add("Congé", "2030-12-30T00:00", "2030-12-31T23:59", allday=True)

    js("AppState.view='month'; AppState.currentDate=new Date(2031,0,31); navigateCalendar(1)")
    check("31 janvier + 1 mois = février", js("AppState.currentDate.getMonth()") == 1)

    js("setIdentity('diane'); openEditEventModal(AppState.events.find(e => e.title === 'Dîner'))")
    js("document.getElementById('form-event').requestSubmit()")
    check("créateur conservé après modification",
          js("(() => { const e = AppState.events.find(e => e.title === 'Dîner'); return e.createdBy + e.updatedBy })()") == "pauldiane")

    with page.expect_download() as dl: js("exportAllToICS()")
    raw = pathlib.Path(dl.value.path()).read_bytes()
    text = raw.decode().replace("\r\n ", "")
    check("ICS : lignes de 75 octets au plus", all(len(l) <= 75 for l in raw.split(b"\r\n")))
    check("ICS : texte échappé", "a\\, b\\; c\\\\d\\nligne2" in text)
    check("ICS : journée entière", "DTSTART;VALUE=DATE:20301230" in text and "DTEND;VALUE=DATE:20310101" in text)
    check("ICS : rappel 24h pour l'agenda du téléphone", "TRIGGER:-P1D" in text)

    # Chrome Android : le constructeur Notification est interdit
    js("""window.__notes = []; window.Notification = class { constructor() { throw new TypeError('Illegal constructor') } };
          Notification.permission = 'granted';
          AppState.swRegistration = { showNotification: async t => window.__notes.push(t) }; setIdentity('paul')""")
    js("""__store.docs.x = { title:'RDV de Diane', createdBy:'diane', owner:'diane',
          start:'2030-12-18T10:00:00.000Z', end:'2030-12-18T11:00:00.000Z' }; __store.emit()""")
    check("Android : rendez-vous distant affiché", exists("RDV de Diane"))
    check("Android : notification envoyée par le service worker", js("__notes") == ["Nouveau RDV par Diane"])
    js("""__notes.length = 0; const s = new Date(Date.now() + 3600000).toISOString();
          __store.docs.r = { title:'Bientôt', createdBy:'paul', owner:'paul', reminder24h:true, start:s, end:s };
          __store.emit(); checkReminders(); checkReminders()""")
    check("rappel 24h envoyé une seule fois", js("__notes.filter(t => t.startsWith('Rappel')).length") == 1)

    js("window.__offline = true"); add("Hors ligne", "2030-12-19T10:00", "2030-12-19T11:00")
    check("hors ligne : fenêtre fermée, événement visible", not modal_open() and exists("Hors ligne"))
    js("window.__offline = false; window.__deny = true"); add("Refusé", "2030-12-19T10:00", "2030-12-19T11:00")
    page.wait_for_timeout(200)
    check("accès refusé : message d'erreur", "permission-denied" in js("document.getElementById('toast-container').textContent"))

    js("document.getElementById('btn-logout').click()")
    check("déconnexion : écran de connexion, données masquées",
          js("!document.getElementById('modal-login').classList.contains('hidden') && AppState.events.length === 0"))
    errors = [e for e in errors if "tailwind is not defined" not in e]  # CDN coupé exprès
    if errors: print(errors)
    check("aucune erreur JavaScript", not errors)

    # Service worker réel : la page doit se recharger sans réseau
    sw_ctx = browser.new_context()
    s = sw_ctx.new_page()
    s.goto(BASE)
    s.evaluate("navigator.serviceWorker.ready.then(() => 1)")
    s.reload()
    server.shutdown(); server.server_close(); sw_ctx.set_offline(True)
    try:
        s.reload(); ok = "Calendrier" in s.title()
    except Exception:
        ok = False
    check("rechargement sans réseau", ok)
    browser.close()

raise SystemExit(1 if failures else 0)
