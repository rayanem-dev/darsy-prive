# Darsy+ — dépôt PRIVÉ (serveur et administration)

- **Périmètre :** cette conversation concerne **uniquement Darsy+** (dépôts `darsy` et `darsy-prive`). Siraj (`da3m`, `da3m-site`) et `sijil-pro` sont d'autres applis, traitées dans leurs propres conversations : ne pas y toucher ici, et si une demande semble viser une autre appli, le dire et demander avant d'agir.
Ce dépôt est **privé** : il contient tout ce que les clients ne doivent jamais voir. L'interface publique est dans `rayanem-dev/darsy` (GitHub Pages).

- **`Code.gs`** (application) + **`Comptes.gs`** (comptes, licences, admin) + **`AdminUi.gs`** (généré par `node tools/gen-admin.js` depuis `admin/Admin.html`). Un seul serveur Apps Script pour tous les clients ; chaque compte a son classeur. Le propriétaire colle lui-même les fichiers dans Apps Script : penser à le rappeler quand ils changent.
- Ne jamais copier ces fichiers dans un dépôt public ni dans GitHub Pages.
- **Tests** : `node tests/test.js` avant chaque livraison (comptes, isolation entre clients, licences, sauvegarde).
- **Versions** : à chaque livraison, `VERSION` (`Code.gs`) = `APP_VERSION` (`index.html` du dépôt public) = `AAAA.MM.JJ.n`.
- **Langue** : répondre et écrire les commits en français. Livraison : pousser et fusionner directement dans `main` (autorisation permanente).
- Les autres habitudes du projet (vocabulaire session/séance, dépenses, tarif libre, semaine commençant le dimanche, `MIN_SERVER`) sont dans `CLAUDE.md` de `rayanem-dev/darsy`.
- Règle de sécurité : toute nouvelle action API de l'appli passe par `API_FNS` (compte client authentifié, classeur du compte) ; une action d'administration va dans `ADMIN_FNS` ; rien ne doit lire le Drive ou l'agenda du propriétaire sans passer par le contexte du compte (`CTX`).
- **Données personnelles** : jamais de vrais prénoms, e-mails ou photos dans les tests, captures de l'aide ou documents (noms fictifs : Yanis, Lina, familles Benali, Haddad…). Les captures de l'aide du dépôt public se régénèrent avec `tools/captures-aide.js` (`L=fr|ar|en`).

- **Version PHP / MySQL (`php/`) :** copie fonctionnelle du serveur pour un hébergement classique (voir `php/README.md`). **À chaque changement de `Code.gs` / `Comptes.gs`, reporter la fonction du même nom dans `php/src/` (même nom, même comportement), relancer `php php/tests/test.php` (base MySQL de test), et garder `VERSION` identique des deux côtés.** Ce qui dépend de Google (Agenda, Drive, Sheets) y est remplacé (flux .ics, e-mails de `cron.php`, fichiers) : ne pas chercher à le recopier. Si les textes d'e-mails changent : `node php/tools/gen-textes.js`.
