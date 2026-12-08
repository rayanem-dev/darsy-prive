// Génère nouveautes.json (notes de version publiques lues par la vitrine) à partir de journal.json.
// Usage : node tools/nouveautes/generer.js SORTIE.json
// Contrôles : la version la plus récente du journal = site/version.json ; trois langues ; 1 à 2 phrases courtes ;
// aucun détail technique (sécurité, administration, base de données…) ; 20 versions au maximum, la plus récente d'abord.
const fs = require('fs'), path = require('path');
const racine = path.join(__dirname, '..', '..');
const sortie = process.argv[2];
if (!sortie) { console.error('Usage : node tools/nouveautes/generer.js SORTIE.json'); process.exit(1); }
const journal = JSON.parse(fs.readFileSync(path.join(__dirname, 'journal.json'), 'utf8'));
const courante = JSON.parse(fs.readFileSync(path.join(racine, 'site', 'version.json'), 'utf8')).version;
const cmp = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0); return 0; };
const interdit = /s[ée]curit[ée]|administrat|\badmin\b|base de donn[ée]es|database|mysql|\bphp\b|apps script|serveur|\bserver\b|\bapi\b|قاعدة البيانات|الأمان|الإدارة|الخادم/i;
journal.sort((a, b) => cmp(a.version, b.version));
const erreurs = [];
journal.forEach((v) => {
  if (!/^\d{4}\.\d{2}\.\d{2}\.\d+$/.test(v.version)) erreurs.push('version invalide : ' + v.version);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date)) erreurs.push('date invalide : ' + v.version);
  ['fr', 'en', 'ar'].forEach((l) => {
    const t = v[l];
    if (!Array.isArray(t) || t.length < 1 || t.length > 2 || t.some((s) => typeof s !== 'string' || !s.trim())) erreurs.push(`${v.version} : « ${l} » doit contenir 1 ou 2 phrases`);
    else t.forEach((s) => { if (s.length > 200) erreurs.push(`${v.version} : phrase trop longue (${l})`); if (interdit.test(s)) erreurs.push(`${v.version} : détail technique interdit (${l}) : ${s}`); });
  });
});
if (!journal.length || journal[0].version !== courante) erreurs.push(`la version la plus récente du journal (${journal[0] && journal[0].version}) doit être celle de site/version.json (${courante}) : ajoute une entrée à tools/nouveautes/journal.json`);
if (erreurs.length) { console.error(erreurs.map((e) => '✗ ' + e).join('\n')); process.exit(1); }
const versions = journal.slice(0, 20).map((v) => ({ version: v.version, date: v.date, fr: v.fr, en: v.en, ar: v.ar }));
fs.writeFileSync(sortie, JSON.stringify({ versions }, null, 1) + '\n');
console.log(`nouveautes.json : ${versions.length} version(s), la plus récente ${versions[0].version}`);
