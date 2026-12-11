// Secrets (jamais dans le dépôt) : définis avec `wrangler secret put` ou dans .dev.vars en local.
interface Env {
  ALLOWED: string;
  RESEND_API_KEY: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
}
