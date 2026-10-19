<?php
/**
 * Mise en service (en ligne de commande) :
 *   php tools/install.php admin@exemple.dz 'MotDePasseAdminLong'
 * Crée les tables (schema.sql), la clé secrète et le compte administrateur. Relançable sans risque
 * (met à jour l'administrateur ; les données existantes ne sont pas touchées).
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/../src/boot.php';
if ($argc < 3) { fwrite(STDERR, "Usage : php tools/install.php EMAIL_ADMIN MOT_DE_PASSE_ADMIN\n"); exit(1); }
foreach (preg_split('/;\s*\n/', file_get_contents(__DIR__ . '/../schema.sql')) as $q) { $q = trim(preg_replace('/^--.*$/m', '', $q)); if ($q !== '') pdo_()->exec($q); }
echo installer($argv[1], $argv[2]), "\n";
echo "Pense à effacer le mot de passe de l'historique du terminal.\n";
