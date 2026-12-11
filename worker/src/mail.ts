export async function sendLoginLink(env: Env, to: string, link: string): Promise<void> {
  const mode: string = env.MAIL_MODE;
  if (mode === 'log') {
    console.log(JSON.stringify({ event: 'magic-link', to, link }));
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [to],
      subject: 'Votre lien de connexion au calendrier',
      text: `Bonjour,\n\nPour vous connecter, ouvrez ce lien (valable 15 minutes, utilisable une seule fois) :\n\n${link}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.`,
    }),
  });
  if (!res.ok) throw new Error(`Envoi du mail refusé (${res.status})`);
}
