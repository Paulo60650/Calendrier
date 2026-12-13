export async function sendLoginLink(env: Env, to: string, link: string): Promise<void> {
  const mode: string = env.MAIL_MODE;
  if (mode === 'log') {
    console.log(JSON.stringify({ event: 'magic-link', to, link }));
    return;
  }
  const subject = 'Votre lien de connexion au calendrier';
  const text = `Bonjour,\n\nPour vous connecter, ouvrez ce lien (valable 15 minutes, utilisable une seule fois) :\n\n${link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.`;
  if (mode === 'brevo') {
    // Brevo : l'expéditeur (secret SENDER_EMAIL) doit être vérifié dans le compte Brevo, pas besoin de domaine.
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: 'Calendrier', email: env.SENDER_EMAIL }, to: [{ email: to }], subject, textContent: text }),
    });
    if (!res.ok) throw new Error(`Envoi du mail refusé (${res.status})`);
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [to],
      subject,
      text,
    }),
  });
  if (!res.ok) throw new Error(`Envoi du mail refusé (${res.status})`);
}
