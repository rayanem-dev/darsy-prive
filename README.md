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
