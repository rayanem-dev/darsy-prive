# darsy-prive

Partie **privée** de Darsy+ : le serveur Apps Script (comptes, licences, administration). Ne jamais publier ce dépôt.
Partie publique (l'interface web) : https://github.com/rayanem-dev/darsy — adresse : https://rayanem-dev.github.io/darsy/

## Fichiers (à coller dans le MÊME projet Apps Script)
| Fichier | Rôle |
|---|---|
| `Code.gs` | Application : séances, sessions, paiements, agenda, sauvegarde. Chaque appel travaille dans le classeur du compte connecté. |
| `Comptes.gs` | Comptes, connexion (e-mail + mot de passe), inscription gratuite ou payante, licences, actions d'administration. |
| `AdminUi.gs` | Tableau de bord admin, envoyé **uniquement** à l'administrateur connecté (généré, ne pas modifier). |

`admin/Admin.html` est la source du tableau de bord ; après toute modification : `node tools/gen-admin.js`.
Tests : `node tests/test.js`.

## Un seul site, une seule adresse
- **Admin** : se connecte sur le site → arrive sur son tableau de bord (comptes, demandes, expirations, mode d'inscription).
- **Client** : se connecte → arrive sur son Darsy+, avec **son propre classeur Google Sheets** (créé automatiquement, jamais mélangé avec les autres).
- **Nouveau venu** : « Créer un compte ». Mode d'inscription réglé dans le tableau de bord :
  - **gratuite** : compte et classeur créés tout de suite ;
  - **payante** : demande en attente, tu valides (durée + prix) après paiement (virement, CCP, main à la main) ;
  - **fermée** : plus d'inscription.

## Mise en service (une seule fois)
1. Dans ton projet Apps Script actuel, remplace `Code.gs` et ajoute deux fichiers : `Comptes.gs` et `AdminUi.gs`.
2. En haut de `Comptes.gs`, remplis le bloc `INSTALL` (e-mail + mot de passe admin ≥ 10 caractères ; `famille` = e-mail et mot de passe de TON compte famille pour migrer tes données actuelles sans rien perdre).
3. Choisis la fonction `installer` et clique sur **Exécuter** (accepte les autorisations). Puis **efface les mots de passe** du bloc `INSTALL`.
4. **Déployer → Gérer les déploiements → ✏️ → Nouvelle version** (l'adresse `/exec` ne change pas).
5. Ouvre le site et connecte-toi.

## Sécurité
- Mots de passe : jamais en clair, salés et hachés ; jamais envoyés dans une adresse (POST uniquement) ; 5 essais puis blocage de 15 minutes.
- Sessions : jeton signé (30 jours), révoqué si le mot de passe change ou si le compte est suspendu/supprimé.
- Chaque client est cloisonné dans son classeur. Les « Sujets » (Drive du propriétaire) ne sont ouverts qu'au compte d'origine, et seulement dans son dossier.
- Abonnement suspendu ou expiré : l'appli est bloquée mais **l'export des données reste permis**.
- Le code serveur et le tableau de bord admin ne sont jamais dans le dépôt public.

## Limites connues
- Tous les clients partagent les quotas Google de ton compte (suffisant pour quelques dizaines de familles).
- Les rappels Google Agenda ne sont activés que pour les comptes qui ont un `AgendaID` (champ modifiable par l'admin) : à industrialiser plus tard.
- Données des clients dans ton compte Google : prévoir une mention de confidentialité.

## Déploiement automatique GitHub → Apps Script
À chaque mise à jour de `main` touchant le serveur, `.github/workflows/deploy.yml` : vérifie (interface admin à jour, syntaxe, 68 tests, aucun mot de passe dans `INSTALL`), puis envoie le code dans Apps Script (`clasp push`) et publie une nouvelle version du déploiement existant (`clasp deploy -i`) : **l'adresse /exec ne change pas**. Si un contrôle échoue, rien n'est envoyé.

Configuration, une seule fois :
1. Active l'API : https://script.google.com/home/usersettings → « API Google Apps Script » = activée.
2. Sur ton ordinateur : `npm install -g @google/clasp@2.4.2`, puis `clasp login` (connecte-toi avec le compte propriétaire du script). Le fichier `~/.clasprc.json` est créé.
3. Dans ce dépôt : Settings → Secrets and variables → Actions → New repository secret :
   - `CLASPRC_JSON` = tout le contenu de `~/.clasprc.json` ;
   - `APPS_SCRIPT_ID` = l'identifiant du script (Apps Script → Paramètres du projet → ID du script) ;
   - `APPS_SCRIPT_DEPLOYMENT_ID` = l'ID du déploiement web actuel (Déployer → Gérer les déploiements → « ID du déploiement »).
4. Vérifie que le fuseau du projet (Paramètres du projet → Fuseau horaire) est bien celui de `appsscript.json` (`Africa/Algiers`) : sinon corrige le fichier avant le premier envoi, car il remplace le manifeste du projet.
5. Onglet Actions → « Déployer sur Apps Script » → Run workflow pour un premier essai.

Attention : `CLASPRC_JSON` donne accès à Apps Script de ton compte Google. Ne le colle jamais ailleurs ; en cas de doute, révoque l'accès sur https://myaccount.google.com/permissions et refais `clasp login`.
Le bloc `INSTALL` reste vide dans le dépôt : `installer()` se lance une fois à la main (les mots de passe ne passent jamais par GitHub).

## Invitations de la famille (e-mails)
Réglages → « Inviter ma famille » : jusqu'à 5 personnes par compte ; chaque invité reçoit un e-mail HTML avec un lien (`?invitation=CODE`), choisit son mot de passe et partage le classeur du titulaire (même abonnement). Le lien utilise `APP_URL` (propriété de script, par défaut `https://rayanem-dev.github.io/darsy/`).
**À faire une fois** : dans l'éditeur Apps Script, exécuter `autoriserMail` (accepter l'autorisation d'envoi d'e-mails) : sans ça, les invitations échouent avec « l'e-mail n'a pas pu être envoyé ». Quota Gmail : environ 100 e-mails par jour pour un compte gratuit.
