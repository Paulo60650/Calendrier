-- Données partagées : événements, listes, éléments de liste, dates spéciales.
CREATE TABLE records (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('event','list','item','date')),
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX records_updated ON records (updated_at);

-- Connexion par lien magique (seul le hachage du jeton est conservé).
CREATE TABLE login_tokens (
  hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX login_tokens_email ON login_tokens (email, created_at);

CREATE TABLE sessions (
  hash TEXT PRIMARY KEY,
  who TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE push_subs (
  endpoint TEXT PRIMARY KEY,
  who TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Rappels calculés à chaque modification, envoyés par la tâche planifiée.
CREATE TABLE reminders (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL,
  fire_at INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  target TEXT NOT NULL CHECK (target IN ('paul','diane','both')),
  sent INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX reminders_due ON reminders (sent, fire_at);
CREATE INDEX reminders_record ON reminders (record_id);
