// Génère une paire de clés VAPID (Web Push). Usage : node scripts/vapid.mjs
const b64url = (buf) => Buffer.from(buf).toString('base64url');

export async function generateVapid() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { publicKey: b64url(raw), privateKey: jwk.d };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { publicKey, privateKey } = await generateVapid();
  console.log(`VAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${privateKey}`);
}
