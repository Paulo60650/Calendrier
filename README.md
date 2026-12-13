# Calendrier Paul & Diane

Application installable (PWA) : agenda partagé, listes de courses, anniversaires et comptes à rebours, rappels par notification, hors ligne.

- **Application** : Vite + TypeScript, sans framework (`app/`)
- **Serveur** : Cloudflare Worker + base D1 + Durable Object pour la synchronisation en direct (`worker/`)
- **Connexion** : lien magique par e-mail, limité à deux adresses
- **Données** : `shared/` (types et validation partagés)

## Mise en service (une seule fois)

Prérequis : un compte Cloudflare (gratuit), Node 22.

```bash
npm ci
npx wrangler login
npx wrangler d1 create calendrier           # copier le database_id dans wrangler.jsonc
npx wrangler d1 migrations apply calendrier --remote   # (déjà fait via la console D1 : ne pas relancer)
node scripts/vapid.mjs                      # clés des notifications
```

Secrets (saisis dans le terminal, jamais écrits dans le dépôt) :

```bash
npx wrangler secret put ALLOWED             # ex. paul@exemple.fr=paul,diane@exemple.fr=diane
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put VAPID_SUBJECT       # mailto:votre-adresse
npx wrangler secret put RESEND_API_KEY      # clé de l'envoi d'e-mails (voir ci-dessous)
npm run deploy
```

### Envoi des liens de connexion
Sans nom de domaine, utiliser [Brevo](https://www.brevo.com) (gratuit, 300 e-mails/jour) : créer un compte, vérifier une adresse d'expéditeur, créer une clé API. Secrets : `BREVO_API_KEY` et `SENDER_EMAIL` (l'adresse vérifiée). `MAIL_MODE` vaut `brevo` dans `wrangler.jsonc` ; `resend` reste disponible si vous avez un domaine (secret `RESEND_API_KEY`, `MAIL_FROM`).

## Développement

```bash
cp .dev.vars.example .dev.vars   # puis : node scripts/vapid.mjs >> .dev.vars
npx wrangler d1 migrations apply calendrier --local
npm run build && npx wrangler dev   # http://localhost:8787, le lien de connexion s'affiche dans le terminal
npm test                            # serveur (24 tests)
python tests/e2e/e2e_test.py        # test complet avec deux téléphones simulés
```

## Limites connues
- Sur iPhone, les notifications exigent d'ajouter l'application à l'écran d'accueil.
- Les rappels sont vérifiés chaque minute : ils peuvent arriver avec jusqu'à une minute de retard.
- Les notifications réelles (téléphone) n'ont pas pu être testées automatiquement : l'envoi chiffré l'est, pas la réception.
