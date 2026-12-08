// Tests des règles de sécurité sur l'émulateur Firestore (aucun accès à la vraie base).
import { test, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';

const env = await initializeTestEnvironment({
  projectId: 'demo-calendrier',
  firestore: { rules: readFileSync('firestore.rules', 'utf8') }
});
after(() => env.cleanup());

// Les adresses sont lues dans les règles : rien à modifier ici
const [email] = readFileSync('firestore.rules', 'utf8').match(/[\w.+-]+@[\w-]+\.[\w.]+/);
const ok = { title: 'RDV', owner: 'paul', start: '2030-01-01T10:00:00.000Z', end: '2030-01-01T11:00:00.000Z' };
const as = (mail, verified = true) =>
  doc(env.authenticatedContext('u', { email: mail, email_verified: verified }).firestore(), 'calendar_events/a');

test('compte autorisé : écrit, lit, supprime', async () => {
  await assertSucceeds(setDoc(as(email), ok));
  await assertSucceeds(getDoc(as(email)));
  await assertSucceeds(deleteDoc(as(email)));
});
test('visiteur, inconnu ou e-mail non vérifié : refusés', async () => {
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'calendar_events/a')));
  await assertFails(getDoc(as('intrus@example.org')));
  await assertFails(setDoc(as(email, false), ok));
});
test('données invalides refusées', async () => {
  await assertFails(setDoc(as(email), { ...ok, title: '' }));
  await assertFails(setDoc(as(email), { ...ok, owner: 'x' }));
  await assertFails(setDoc(as(email), { ...ok, end: '2029-01-01T00:00:00.000Z' }));
});
