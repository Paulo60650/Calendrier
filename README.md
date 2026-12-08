# Calendrier Paul & Diane

## Mise en service (dans cet ordre)
1. Exporter les événements actuels (bouton Export .ICS), par sécurité.
2. Console Firebase > Authentication > Méthode de connexion : activer **Google**.
3. Authentication > Paramètres > Domaines autorisés : ajouter `paulo60650.github.io` (ou votre domaine).
4. Publier les nouveaux fichiers sur GitHub, y compris `tests/` et `.github/`.
5. Vérifier que l'onglet **Actions** est vert (application + règles sur l'émulateur).
6. Dans `firestore.rules`, mettre vos deux adresses, puis coller le fichier dans Firestore > Règles > Publier.
7. Désactiver la connexion **anonyme**.

Ne pas publier vos adresses dans un dépôt public : les modifier seulement dans la console.

## Vérification sur vos deux téléphones
- [ ] Connexion Google, puis installation sur l'écran d'accueil
- [ ] Un troisième compte Google ne voit rien
- [ ] Un rendez-vous créé sur un téléphone apparaît sur l'autre, avec notification (application ouverte)
- [ ] En mode avion : ouverture, ajout, puis synchronisation au retour du réseau
- [ ] Export .ICS importé dans l'agenda : heure correcte et rappel 24 h

## Limite connue
Les notifications de l'application ne partent que lorsqu'elle est ouverte.
