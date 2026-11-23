# Darsy+ — version PHP / MySQL (privé)

Serveur de Darsy+ pour un hébergement classique (PHP 8.1+ et MySQL / MariaDB), publié dans `api/` du site. Il remplace l'ancien serveur Apps Script (code gardé dans `archive-appsscript/`).

## Mise en service
1. Créer une base MySQL (utf8mb4) et copier `config.sample.php` en `config.php` (accès base, `app_url`, `mail_from`, `cors_origins`).
2. **Sans terminal :** ouvrir `https://darsy.jawladev.com/api/install.php`, saisir l'e-mail et le mot de passe admin : la page crée les tables puis se supprime (si un prochain déploiement la remet, elle répond « Déjà installé » et se supprime à nouveau). En ligne de commande : `php tools/install.php EMAIL_ADMIN 'MOT_DE_PASSE_ADMIN_LONG'` : crée les tables (`schema.sql`), la clé secrète et l'administrateur.
3. Publier le dossier `php/` **et** le dossier `admin/` (à côté) ; `src/`, `tools/`, `tests/`, `config.php` ne doivent pas être servis (`.htaccess` fourni pour Apache ; avec nginx, les interdire).
4. Rappels par e-mail : planifier `php /chemin/php/cron.php` toutes les 15 minutes (cron de l'hébergement).
5. Reprise depuis Apps Script : exporter l'onglet « Comptes » du registre en CSV → `php tools/importer-comptes.php comptes.csv`, puis chaque famille importe sa sauvegarde (Réglages → Sauvegarde) ou l'action `importerBase`.

## Ce qui est identique
Tout le modèle : enfants, cours, séances, sessions (paquets de N séances), tarif libre, session unique, rattrapage, paiements, chauffeur (trajets confirmés, paiements, espace chauffeur), comptes (client / membre invité / chauffeur / admin), invitations, mot de passe oublié, support, licences, sauvegarde / restauration, administration. Les anciens mots de passe d'Apps Script restent valables (hash modernisé à la première connexion).

## Ce qui est remplacé (dépend de Google)
| Apps Script | PHP / MySQL |
|---|---|
| Google Sheets (1 classeur par famille) | tables `t_*` avec `tenant_id` (voir `schema.sql`) |
| Registre des comptes (Sheets) | `reg_comptes`, `reg_journal`, `reg_props`, `reg_cache` |
| Google Agenda (événements, alertes, invitation du chauffeur) | flux `.ics` (action `lienAgenda`, avec rappels veille / matin / 1 h) + e-mails de `cron.php` (veille, matin ; trajets de demain au chauffeur). Les boutons de synchronisation de l'appli répondent « 0 » sans rien faire |
| Photos sur Drive | fichiers `uploads/photos/` |
| Sujets (Drive), import de l'emploi du temps du lycée depuis une feuille Google | indisponibles (le lycée se saisit dans l'appli) |
| MailApp | `mail()` de PHP (`mail_from`) |
| CacheService / LockService / PropertiesService | `reg_cache` / `GET_LOCK` / `reg_props` |

## Correspondance des fichiers (à garder synchronisés)
| Apps Script | PHP |
|---|---|
| `Code.gs` (famille : séances, sessions, paiements, chauffeur, config, sauvegarde) | `src/app.php` — **mêmes noms de fonctions** |
| `Comptes.gs` (comptes, invitations, admin, aiguillage `repondre_`) | `src/comptes.php`, e-mails dans `src/mail.php` |
| textes d'e-mails de `Comptes.gs` | `src/textes.php` **généré** : `node tools/gen-textes.js` |
| `read_` / `append_` / `update_` / `delete_` / `deleteWhere_` (feuilles) | `src/core.php` (mêmes noms, base MySQL) |
| `VERSION` | `VERSION` dans `src/core.php` (identique) |
| `SHEETS` | `SHEETS` dans `src/core.php` **et** `schema.sql` |

**Mise à jour après chaque évolution d'Apps Script** : reporter la fonction modifiée (même nom) dans `src/`, ajouter la colonne dans `SHEETS` + `schema.sql` (+ `ALTER TABLE` pour les bases existantes) si le modèle change, mettre `VERSION`, puis `php tests/test.php`.

## Tests
`php tests/test.php` (base de test MySQL : variables `DARSY_TEST_DSN`, `DARSY_TEST_USER`, `DARSY_TEST_PASS`, défaut `darsy_test` / `darsy` / `darsy` ; **toutes les tables de cette base sont vidées**). Couvre inscription, isolation des familles, planification, séances, paiements, chauffeur, invitations, mots de passe, anciens hash, limitation des essais, sauvegarde, flux `.ics`, administration et rappels.

## Sécurité
Requêtes préparées partout ; sessions signées (HMAC) et révocables (`Jeton`) ; mots de passe `password_hash` ; jamais de mot de passe en GET ; `uploads/` sans exécution de scripts ; `cors_origins` à limiter au site public ; mettre le site en HTTPS.

## Envoi automatique par FTP

Le workflow `.github/workflows/deploy-php.yml` envoie `php/` et `admin/` sur l'hébergement à chaque push sur `main`.
Dans GitHub (Settings > Secrets and variables > Actions) créer : `FTP_SERVER`, `FTP_USER`, `FTP_PASSWORD`,
`FTP_DIR` (dossier distant unique qui contiendra tout, avec `/` final : le contenu de `php/` à la racine et `admin/` dedans) et, si besoin, `FTP_PROTOCOL` (`ftps` par défaut, ou `ftp`).
`config.php` et `uploads/photos/` ne sont jamais écrasés : `config.php` se crée une seule fois sur le serveur.
