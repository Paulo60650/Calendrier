"""Test de bout en bout : vrai serveur (wrangler dev), vraie base locale, deux téléphones simulés.
Prérequis : serveur lancé sur BASE avec MAIL_MODE=log et sortie dans LOG. Usage : python tests/e2e/e2e_test.py"""
import json, os, pathlib, re, sys, time
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('BASE', 'http://127.0.0.1:8787')
LOG = pathlib.Path(os.environ.get('LOG', '/tmp/wrangler.log'))
SHOTS = pathlib.Path(os.environ.get('SHOTS', '/tmp/shots')); SHOTS.mkdir(exist_ok=True, parents=True)
failures = []

import subprocess
subprocess.run(['npx', 'wrangler', 'd1', 'execute', 'calendrier', '--local', '--command', 'DELETE FROM records; DELETE FROM reminders; DELETE FROM login_tokens;'], check=True, capture_output=True)

def check(name, ok):
    print(('OK    ' if ok else 'ECHEC ') + name); sys.stdout.flush()
    if not ok: failures.append(name)

def magic_link(email):
    """Demande un lien et le lit dans le journal du serveur (MAIL_MODE=log)."""
    before = LOG.read_text() if LOG.exists() else ''
    return before

def login(ctx, email):
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text and 'ERR_INTERNET_DISCONNECTED' not in m.text else None)
    page.goto(BASE)
    page.get_by_label('Adresse e-mail').fill(email)
    mark = len(LOG.read_text()) if LOG.exists() else 0
    page.get_by_role('button', name='Recevoir mon lien').click()
    expect(page.get_by_text('un lien vient de partir')).to_be_visible()
    link = None
    for _ in range(40):
        found = re.findall(r'"link":"([^"]+)"', LOG.read_text()[mark:])
        if found: link = found[-1]; break
        time.sleep(0.25)
    assert link, 'lien magique introuvable dans le journal'
    page.goto(link)
    expect(page.get_by_role('button', name='Ajouter', exact=True)).to_be_visible()
    return page, errors

with sync_playwright() as p:
    browser = p.chromium.launch()
    def phone(scheme='light'):
        return browser.new_context(**p.devices['Pixel 7'], locale='fr-FR', timezone_id='Europe/Paris', color_scheme=scheme, service_workers='allow')
    paul_ctx, diane_ctx = phone(), phone()
    paul, paul_err = login(paul_ctx, 'paul@test.dev')
    diane, diane_err = login(diane_ctx, 'diane@test.dev')
    check('Paul et Diane connectés par lien magique', True)
    check("l'adresse du lien est retirée de l'URL après connexion", '/login' not in paul.url and 'token' not in paul.url)

    # Un intrus ne reçoit rien
    anon = phone().new_page(); anon.goto(BASE)
    mark = len(LOG.read_text())
    anon.get_by_label('Adresse e-mail').fill('intrus@test.dev'); anon.get_by_role('button', name='Recevoir mon lien').click()
    expect(anon.get_by_text('un lien vient de partir')).to_be_visible(); time.sleep(0.5)
    check("adresse non autorisée : aucun lien généré", 'magic-link' not in LOG.read_text()[mark:])
    check('API fermée sans connexion', anon.evaluate("fetch('/api/sync').then(r => r.status)") == 401)

    # --- Événements en direct ---
    paul.get_by_role('button', name='Ajouter', exact=True).click()
    paul.get_by_label('Titre').fill('Dîner <img src=x onerror="window.__xss=1"> chez Léa')
    paul.get_by_label('Lieu').fill('12 rue des Lilas')
    paul.get_by_role('dialog').get_by_role('button', name='Nous deux').click()
    paul.get_by_role('button', name='Enregistrer').click()
    expect(paul.get_by_text('Événement ajouté')).to_be_visible()
    card = diane.get_by_role('button', name=re.compile('Dîner'))
    expect(card.first).to_be_visible(timeout=8000)
    check('Diane voit l’événement de Paul sans recharger', True)
    check('titre piégé affiché comme texte, jamais exécuté', not diane.evaluate('!!window.__xss') and 'onerror' in card.first.inner_text())
    paul.screenshot(path=str(SHOTS / 'agenda-clair.png'))

    # Modification par Diane
    card.first.click()
    diane.get_by_label('Lieu').fill('Chez Léa, 14 rue des Lilas')
    diane.get_by_role('button', name='Enregistrer').click()
    expect(paul.get_by_text('Chez Léa, 14 rue des Lilas').first).to_be_visible(timeout=8000)
    check('la modification de Diane arrive chez Paul', True)

    # Vue Semaine / Agenda
    paul.get_by_role('tab', name='Agenda').click()
    expect(paul.get_by_text('Dîner').first).to_be_visible()
    paul.get_by_role('tab', name='Semaine').click(); paul.screenshot(path=str(SHOTS / 'semaine.png'))

    # Jour choisi dans l'agenda + heure saisie au clavier ou glissée
    from datetime import date as _d, timedelta as _td
    target = _d.today() + _td(days=10)
    paul.get_by_role('tab', name='Mois').click()
    if target.month != _d.today().month:
        paul.get_by_role('button', name=re.compile('suivant', re.I)).first.click()
    paul.locator(f'.day:not(.out) .num', has_text=re.compile(f'^{target.day}$')).first.click()
    paul.get_by_role('button', name='Ajouter', exact=True).click()
    check('le + du bas crée à la date choisie dans l’agenda', paul.get_by_label('Début', exact=True).input_value() == target.isoformat())
    paul.get_by_label('Titre').fill('Rendez-vous dentiste')
    sbtn = paul.get_by_role('button', name='Heure de début', exact=True)
    ebtn = paul.get_by_role('button', name='Heure de fin', exact=True)
    sbtn.click()
    pop = paul.locator('dialog.tp-sheet')
    expect(pop).to_be_visible()
    cur_h = int(sbtn.inner_text().split(':')[0])
    pop.locator('.tp-list').nth(0).locator(f'.tp-item[data-i="{cur_h}"]').click()  # toucher le nombre central -> saisie
    paul.keyboard.type('18')   # passe tout seul aux minutes
    paul.keyboard.type('45')
    pop.get_by_role('button', name='OK').click()
    expect(pop).to_have_count(0)
    check('heure de début saisie au clavier (18:45)', sbtn.inner_text().strip() == '18:45')
    check('la fin suit le début (19:45)', ebtn.inner_text().strip() == '19:45')
    # Glisser verticalement la roulette des heures de fin
    ebtn.click()
    pop = paul.locator('dialog.tp-sheet')
    pop.locator('.tp-list').nth(0).evaluate('el => { el.scrollTop = 21 * 40; }')
    time.sleep(0.5)
    paul.screenshot(path=str(SHOTS / 'editeur-heure.png'))
    pop.get_by_role('button', name='OK').click()
    check('heure de fin réglée en faisant glisser (21:45)', ebtn.inner_text().strip() == '21:45')
    paul.get_by_role('button', name='Enregistrer').click()
    expect(paul.get_by_text('Événement ajouté')).to_be_visible()
    start = ''
    for _ in range(20):
        got = paul.evaluate("fetch('/api/sync').then(r => r.json())")
        ev = [r for r in got['records'] if r['kind'] == 'event' and r['data']['title'] == 'Rendez-vous dentiste']
        if ev: start = ev[0]['data']['start']; break
        time.sleep(0.25)
    from datetime import datetime as _dt, timezone as _tz
    from zoneinfo import ZoneInfo
    local_start = _dt.fromisoformat(start.replace('Z', '+00:00')).astimezone(ZoneInfo('Europe/Paris')) if start else None
    check('événement enregistré au bon jour et à la bonne heure', bool(local_start) and local_start.date() == target and (local_start.hour, local_start.minute) == (18, 45))
    paul.get_by_role('button', name=re.compile('Aujourd', re.I)).first.click()

    # Événement de plusieurs jours
    paul.get_by_role('tab', name='Mois').click()
    paul.get_by_role('button', name='Ajouter', exact=True).click()
    paul.get_by_label('Titre').fill('Vacances')
    paul.get_by_label('Toute la journée').check()
    start = paul.get_by_label('Début', exact=True).input_value()
    from datetime import date, timedelta
    end = (date.fromisoformat(start) + timedelta(days=3)).isoformat()
    paul.get_by_label('Fin', exact=True).fill(end)
    paul.get_by_role('button', name='Enregistrer').click()
    expect(paul.get_by_text('Événement ajouté')).to_be_visible()
    check('événement de 4 jours : 4 jours marqués dans le mois', paul.locator('.day:not(.out) .dots .dot:not(.birthday)').count() >= 4)

    # Validation : fin avant début
    paul.get_by_role('button', name='Ajouter', exact=True).click()
    paul.get_by_label('Titre').fill('Impossible')
    paul.get_by_label('Fin', exact=True).fill((date.fromisoformat(start) - timedelta(days=2)).isoformat())
    paul.get_by_role('button', name='Enregistrer').click()
    check('fin avant début refusée avec un message', paul.get_by_text('La fin doit être après le début').is_visible())
    paul.keyboard.press('Escape')

    # --- Listes partagées ---
    paul.get_by_role('button', name='Listes', exact=True).click()
    paul.get_by_role('button', name='Ajouter', exact=True).click()
    paul.get_by_label('Nom').fill('Courses'); paul.get_by_role('button', name='Enregistrer').click()
    diane.get_by_role('button', name='Listes', exact=True).click()
    expect(diane.get_by_role('button', name=re.compile('Courses'))).to_be_visible(timeout=8000)
    paul.get_by_role('button', name=re.compile('Courses')).click()
    for item in ('Lait', 'Pain'):
        paul.get_by_label('Nouvel élément').fill(item); paul.get_by_label('Nouvel élément').press('Enter')
    diane.get_by_role('button', name=re.compile('Courses')).click()
    expect(diane.get_by_text('Pain')).to_be_visible(timeout=8000)
    diane.get_by_role('checkbox', name='Lait', exact=True).check()
    expect(paul.get_by_role('checkbox', name='Lait', exact=True)).to_be_checked(timeout=8000)
    check('liste partagée : Diane coche, Paul le voit en direct', True)
    paul.screenshot(path=str(SHOTS / 'liste.png'))

    # --- Dates à retenir ---
    paul.get_by_role('button', name='Dates', exact=True).click()
    paul.get_by_role('button', name='Ajouter', exact=True).click()
    paul.get_by_label('Titre').fill('Anniversaire de Diane')
    paul.get_by_label('Date', exact=True).fill('1990-07-14')
    paul.get_by_role('button', name='Enregistrer').click()
    expect(paul.get_by_text('Anniversaire de Diane')).to_be_visible()
    diane.get_by_role('button', name='Dates', exact=True).click()
    expect(diane.get_by_text('Anniversaire de Diane')).to_be_visible(timeout=8000)
    check('anniversaire partagé', True)
    paul.screenshot(path=str(SHOTS / 'dates.png'))

    # --- Hors ligne ---
    paul.get_by_role('button', name='Agenda', exact=True).click()
    paul_ctx.set_offline(True)
    expect(paul.get_by_text('Hors ligne')).to_be_visible(timeout=8000)
    paul.get_by_role('button', name='Ajouter', exact=True).click()
    paul.get_by_label('Titre').fill('Ajouté sans réseau')
    paul.get_by_role('button', name='Enregistrer').click()
    expect(paul.get_by_text('Ajouté sans réseau').first).to_be_visible()
    check('hors ligne : événement enregistré et visible', True)
    paul.reload() if False else None
    paul_ctx.set_offline(False)
    expect(diane.get_by_role('button', name=re.compile('Ajouté sans réseau'))).to_be_visible(timeout=15000) if False else None
    diane.get_by_role('button', name='Agenda', exact=True).click()
    expect(diane.get_by_text('Ajouté sans réseau').first).to_be_visible(timeout=15000)
    check('retour du réseau : synchronisé chez Diane', True)

    # Rechargement sans réseau (service worker + stockage local)
    paul.wait_for_function("navigator.serviceWorker.controller !== null || navigator.serviceWorker.ready.then(() => true)")
    paul.reload(); paul.wait_for_timeout(800)
    paul_ctx.set_offline(True); paul.reload()
    expect(paul.get_by_text('Dîner').first).to_be_visible(timeout=8000)
    check('application rouverte sans réseau avec toutes les données', True)
    paul_ctx.set_offline(False)

    # --- Réglages ---
    paul.get_by_role('button', name='Réglages', exact=True).click()
    expect(paul.get_by_text('Notifications', exact=True)).to_be_visible()
    paul.screenshot(path=str(SHOTS / 'reglages.png'))
    with paul.expect_download() as dl:
        paul.get_by_role('button', name='Exporter', exact=True).click()
    ics = pathlib.Path(dl.value.path()).read_text()
    check('export .ics valide', ics.startswith('BEGIN:VCALENDAR') and 'SUMMARY:Dîner' in ics.replace('\r\n ', ''))

    # Thème sombre
    dark = phone('dark').new_page(); dark.goto(BASE)
    dark.get_by_label('Adresse e-mail').fill('x@x.dev'); dark.screenshot(path=str(SHOTS / 'connexion-sombre.png'))
    dctx = paul_ctx  # même session
    dpage = browser.new_context(**p.devices['Pixel 7'], locale='fr-FR', timezone_id='Europe/Paris', color_scheme='dark', storage_state=paul_ctx.storage_state()).new_page()
    dpage.goto(BASE); expect(dpage.get_by_role('button', name='Ajouter', exact=True)).to_be_visible(); dpage.wait_for_timeout(500)
    dpage.screenshot(path=str(SHOTS / 'agenda-sombre.png'))

    # Déconnexion
    paul.get_by_role('button', name='Quitter', exact=True).click(); paul.get_by_role('button', name='Se déconnecter').last.click()
    expect(paul.get_by_role('button', name='Recevoir mon lien')).to_be_visible(timeout=8000)
    check('déconnexion : retour à l’écran de connexion', True)
    check('aucune erreur JavaScript (Paul)', not paul_err)
    check('aucune erreur JavaScript (Diane)', not diane_err)
    if paul_err or diane_err: print(paul_err, diane_err)
    browser.close()

sys.exit(1 if failures else 0)
