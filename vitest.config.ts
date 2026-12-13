import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';
import { generateVapid } from './scripts/vapid.mjs';

export default defineConfig(async () => {
  const migrations = await readD1Migrations('./worker/migrations');
  const vapid = await generateVapid();
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: './wrangler.jsonc' },
        miniflare: {
          bindings: {
            MIGRATIONS: migrations,
            ALLOWED: 'paul@test.dev=paul,diane@test.dev=diane',
            MAIL_MODE: 'log',
            RESEND_API_KEY: 'test',
            BREVO_API_KEY: 'test',
            SENDER_EMAIL: 'sender@test.dev',
            VAPID_PUBLIC_KEY: vapid.publicKey,
            VAPID_PRIVATE_KEY: vapid.privateKey!,
            VAPID_SUBJECT: 'mailto:test@test.dev',
          },
        },
      }),
    ],
    test: { include: ['tests/worker/**/*.test.ts'], setupFiles: ['./tests/worker/setup.ts'] },
  };
});
