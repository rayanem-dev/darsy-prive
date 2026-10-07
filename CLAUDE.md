# Coursup — dépôt PRIVÉ

Ce dépôt est **privé** : il contient tout ce que les clients ne doivent jamais voir. Le HTML public est dans `rayanem-dev/coursup` (GitHub Pages).

- **`Code.gs`** : copie du script Apps Script de Coursup (source de vérité, plus dans le dépôt public). Le propriétaire le colle lui-même dans Apps Script : penser à le rappeler quand il change.
- **`supreme/`** : administration de la revente (back-office `supreme.gs`, tableau de bord, générateur de fichiers clients, contrôle de licence, tests : `node supreme/tests/test.js`).
- Ne jamais copier `Code.gs` ni `supreme/` dans un dépôt public ni dans GitHub Pages.
- **Versions** : à chaque livraison, `VERSION` (`Code.gs`) = `APP_VERSION` (`index.html` du dépôt public) = `AAAA.MM.JJ.n`.
- **Langue** : répondre et écrire les commits en français. Livraison : pousser et fusionner directement dans `main` (autorisation permanente).
- Les autres habitudes du projet (vocabulaire session/séance, dépenses, tarif libre, semaine commençant le dimanche, `MIN_SERVER`) sont dans `CLAUDE.md` de `rayanem-dev/coursup`.
