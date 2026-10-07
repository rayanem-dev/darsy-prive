/**
 * supreme-build — fabrique les fichiers d'UN client à partir du Code.gs et de l'index.html de Coursup.
 * Sans dépendance ; fonctionne dans Node (CLI) et dans le navigateur (supreme.html).
 *
 *   node supreme-build.js --code Code.gs --index index.html --licence licence.gs \
 *        --nom "Famille Dupont" --sheet <ID classeur> --cle CSP-XXXX-… --supreme-url https://script.google.com/…/exec \
 *        [--agenda <ID agenda Google>] [--script-url <URL /exec du client>] --out clients/famille-dupont
 */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.SupremeBuild = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  function echapper(s) { return String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/[\r\n]/g, ' '); }
  function remplacerUnique(src, re, rempl, nom) {
    const m = src.match(new RegExp(re.source, re.flags.replace('g', '') + 'g'));
    if (!m || m.length !== 1) throw new Error('Gabarit inattendu : « ' + nom + ' » trouvé ' + (m ? m.length : 0) + ' fois (1 attendu).');
    return src.replace(re, function (m, g1) { return rempl.split('$1').join(g1 || ''); });
  }
  function slug(nom) { return String(nom).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'client'; }

  /** Code.gs d'un client : son classeur, sa licence, le garde-fou sur l'API et sur le déclencheur quotidien. */
  function construireCode(codeGs, licenceGs, o) {
    if (!o.sheet || !o.cle || !o.supremeUrl) throw new Error('sheet, cle et supremeUrl sont obligatoires.');
    let c = codeGs;
    c = remplacerUnique(c, /const SS_ID = '[^']*';/, "const SS_ID = '" + echapper(o.sheet) + "';", 'SS_ID');
    c = remplacerUnique(c, /const FAMILLE_CAL_ID = '[^']*';/, "const FAMILLE_CAL_ID = '" + echapper(o.agenda || '') + "';", 'FAMILLE_CAL_ID');
    c = remplacerUnique(c, /const ECOLE_SS_ID = '[^']*';/, "const ECOLE_SS_ID = '';", 'ECOLE_SS_ID');
    c = remplacerUnique(c, /(const fn = API_FNS\[fnName\];\n)/, "$1    licenceGarde_(fnName);\n", 'garde API');
    c = c.replace(/(function syncCalendrier\(\) \{)/, "$1 licenceGarde_('syncCalendrier');");
    c = remplacerUnique(c, /(supprimerToutesAlertes, testAlerte, saveEnfantPhoto, supprimerDoublons)/, "$1, statutLicence", 'liste API');
    const lic = licenceGs.replace('__SUPREME_URL__', echapper(o.supremeUrl)).replace('__LICENCE_CLE__', echapper(o.cle));
    return '// Coursup — fichier client « ' + String(o.nom || '').replace(/[\r\n]/g, ' ') + ' » généré par Supreme. Ne pas modifier à la main : régénérer depuis Supreme.\n' + c + '\n\n' + lic;
  }
  /** index.html d'un client : pointe vers SON script. */
  function construireIndex(indexHtml, scriptUrl) {
    if (!scriptUrl) return indexHtml;
    return remplacerUnique(indexHtml, /var DEFAULT_API_URL = '[^']*';/, "var DEFAULT_API_URL = '" + echapper(scriptUrl) + "';", 'DEFAULT_API_URL');
  }
  function lisezMoi(o) {
    return 'COURSUP — ' + o.nom + '\n\n1. Ouvrir script.google.com > Nouveau projet, coller tout Code.gs.\n2. Déployer > Nouveau déploiement > Application web (exécuter en tant que moi, accès : tout le monde).\n3. Copier l\'URL /exec, la coller dans Réglages > URL de l\'API (ou la fournir à Supreme pour régénérer index.html).\n4. Exécuter une fois installerDeclencheurs() et autoriserDrive().\nClé de licence : ' + o.cle + '\n';
  }
  function construire(sources, o) {
    return {
      dossier: 'clients/' + slug(o.nom),
      fichiers: { 'Code.gs': construireCode(sources.code, sources.licence, o), 'index.html': construireIndex(sources.index, o.scriptUrl), 'LISEZ-MOI.txt': lisezMoi(o) }
    };
  }
  return { construire: construire, construireCode: construireCode, construireIndex: construireIndex, slug: slug };
});

if (typeof require === 'function' && typeof module === 'object' && require.main === module) {
  const fs = require('fs'), path = require('path');
  const a = {}; for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
  const lire = (k, def) => fs.readFileSync(a[k] || def, 'utf8');
  const B = module.exports;
  const r = B.construire({ code: lire('code'), index: lire('index'), licence: lire('licence', path.join(__dirname, 'licence.gs')) },
    { nom: a.nom, sheet: a.sheet, cle: a.cle, supremeUrl: a['supreme-url'], agenda: a.agenda, scriptUrl: a['script-url'] });
  const out = a.out || r.dossier;
  fs.mkdirSync(out, { recursive: true });
  Object.keys(r.fichiers).forEach(f => fs.writeFileSync(path.join(out, f), r.fichiers[f]));
  console.log('Fichiers client écrits dans ' + out);
}
