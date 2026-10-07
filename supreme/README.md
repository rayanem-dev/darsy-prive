# Supreme — administration de la revente de Coursup

**Dépôt privé (`coursup-prive`).** Ne jamais publier ce dossier (ni dans `lib`, ni dans `coursup`, ni en GitHub Pages).

| Fichier | Rôle | Qui le voit |
|---|---|---|
| `supreme.gs` | Back-office admin (Apps Script, compte du propriétaire) : clients, clés, suspension, journal | **Propriétaire seul** |
| `supreme.html` | Tableau de bord (à ouvrir en local ou à héberger derrière un accès privé) | Propriétaire seul |
| `supreme-build.js` | Fabrique les fichiers d'un client (`Code.gs`, `index.html`, `LISEZ-MOI.txt`) | Propriétaire seul |
| `licence.gs` | Contrôle de licence ajouté au `Code.gs` du client (aucun secret) | Client |
| `tests/` | `node tests/test.js` | — |

## Mise en service
1. Nouveau projet Apps Script → coller `supreme.gs` → exécuter `configurerSupreme('mot de passe de 10+ caractères', 'ID du classeur modèle Coursup')`.
2. Déployer en application web (exécuter en tant que moi) et noter l'URL `/exec`.
3. Ouvrir `supreme.html` (avec `supreme-build.js` et `licence.gs` à côté), saisir l'URL et le mot de passe.

## Vendre à un client
1. **Nouveau client** : un classeur séparé est copié depuis le modèle et une clé `CSP-XXXX-XXXX-XXXX-XXXX` est créée.
2. **📦 Fichiers** : télécharge `Code.gs` + `index.html` personnalisés (identifiants du propriétaire retirés).
3. Déployer le `Code.gs` du client en application web, saisir l'URL /exec dans Supreme, regénérer `index.html`.
4. Suspendre / prolonger / changer la clé depuis le tableau de bord.

## Protection du code
- **Le client ne reçoit que son propre `Code.gs`** : aucun mot de passe, aucun registre, aucun autre client.
- **Meilleure protection : déployer le script du client dans TON compte Google.** Le client ne reçoit que l'URL de l'appli et `index.html` ; il ne voit jamais le code serveur.
- Si le client déploie lui-même son `Code.gs`, il peut retirer le contrôle de licence : à réserver aux clients de confiance (ou changer la clé pour le couper côté Supreme n'aura alors plus d'effet).
- `index.html` reste du JavaScript lisible par nature (navigateur) : il ne contient aucun secret.
- Le mot de passe admin n'est jamais dans le code : haché (SHA-256 salé) dans les propriétés du script ; jeton de session 6 h ; 5 essais puis blocage 15 min.
- Suspension / expiration : l'appli du client est bloquée, mais **l'export de la base reste permis** (le client garde ses données).
