<?php
/**
 * Reprend les comptes de la version Apps Script (onglet « Comptes » du registre, exporté en CSV : Fichier → Télécharger → .csv).
 *   php tools/importer-comptes.php comptes.csv
 * Les identifiants, mots de passe (ancien hash, modernisé à la 1re connexion), rôles, statuts et abonnements sont conservés.
 * Les données de chaque famille (enfants, cours, séances, paiements) se reprennent ensuite avec sa sauvegarde :
 * dans l'appli Apps Script, « Réglages → Sauvegarde → Exporter », puis dans la nouvelle version « Importer » (ou l'action importerBase).
 * Les comptes déjà présents (même ID) sont ignorés : relançable sans risque.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/../src/boot.php';
if ($argc < 2 || !is_file($argv[1])) { fwrite(STDERR, "Usage : php tools/importer-comptes.php comptes.csv\n"); exit(1); }
$f = fopen($argv[1], 'r'); $entete = fgetcsv($f, 0, ',', '"', ''); $n = 0; $ignores = 0;
while (($l = fgetcsv($f, 0, ',', '"', '')) !== false) {
    if (count($l) < 2 || trim($l[0]) === '') continue;
    $o = []; foreach ($entete as $i => $k) if (in_array($k, REG_COLS, true)) $o[$k] = $l[$i] ?? '';
    if (sql_('SELECT 1 FROM reg_comptes WHERE ID=?', [$o['ID']])->fetch()) { $ignores++; continue; }
    if (($o['Jeton'] ?? '') === '') $o['Jeton'] = '0';
    ajouterCompte_($o); $n++;
}
echo "$n compte(s) importé(s), $ignores déjà présent(s).\n";
