<?php
/**
 * Darsy+ (version PHP / MySQL) — socle : configuration, base de données, aides générales.
 * Les noms de fonctions reprennent ceux de Code.gs / Comptes.gs (version Apps Script) pour faciliter les mises à jour :
 * quand l'une change, la fonction du même nom est à reporter dans l'autre (voir README.md, tableau de correspondance).
 */

// Version du serveur : à garder identique à VERSION de Code.gs et à APP_VERSION de index.html (dépôt public).
const VERSION = '2026.10.16.7';
const DAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const SHEETS = [
    'Enfants'       => ['ID', 'Nom', 'Photo', 'Email'],
    'Cours'         => ['ID', 'EnfantID', 'Matiere', 'Prof', 'PrixMois', 'SeancesMois', 'Jours', 'Heure', 'Rattrapage', 'PrixRattrapage', 'Lieu', 'FraisInscription', 'TarifLibre', 'SessionUnique', 'Chauffeur'],
    'Sessions'      => ['ID', 'Date', 'CoursID', 'Statut', 'Note', 'Avant', 'Heure', 'Trajet'],
    'Versements'    => ['ID', 'Date', 'CoursID', 'Mois', 'Montant', 'Mode', 'Note'],
    'Ecole'         => ['ID', 'EnfantID', 'Jour', 'Horaire', 'Matiere'],
    'Config'        => ['Cle', 'Valeur'],
    'ChauffeurPaie' => ['ID', 'Date', 'Debut', 'Fin', 'Montant', 'Trajets', 'Cles', 'Note'],
];
// Colonnes numériques (les autres restent du texte), comme les colonnes « texte » des feuilles Google Sheets.
const NUM_COLS = [
    'Cours' => ['PrixMois', 'SeancesMois', 'Rattrapage', 'PrixRattrapage', 'FraisInscription'],
    'Versements' => ['Montant'],
    'ChauffeurPaie' => ['Montant', 'Trajets'],
];
const REG_COLS = ['ID', 'Email', 'Nom', 'Sel', 'Hash', 'Role', 'Statut', 'Plan', 'Expiration', 'Prix', 'SheetID', 'AgendaID', 'EcoleID', 'Legacy', 'Note', 'CreeLe', 'DernierLogin', 'Version', 'Jeton', 'ParentID', 'Invitation'];

/** Configuration (config.php) ; peut être fixée par les tests avant le premier appel. */
function cfgApp_($cle = null, $defaut = null) {
    global $CFG_;
    if ($CFG_ === null) {
        $f = __DIR__ . '/../config.php';
        $CFG_ = is_file($f) ? (require $f) : [];
        $CFG_ += ['timezone' => 'Africa/Algiers', 'app_url' => 'https://rayanem-dev.github.io/darsy/', 'public_url' => '', 'mail_from' => '', 'cors_origins' => ['*'], 'secret' => ''];
        date_default_timezone_set($CFG_['timezone']);
    }
    return $cle === null ? $CFG_ : ($CFG_[$cle] ?? $defaut);
}

// ---------- Base de données ----------
function pdo_() {
    global $PDO_;
    if (!$PDO_) {
        $c = cfgApp_();
        $PDO_ = new PDO($c['db_dsn'], $c['db_user'] ?? '', $c['db_pass'] ?? '', [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false,
        ]);
        if ($PDO_->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql') $PDO_->exec("SET NAMES utf8mb4");
    }
    return $PDO_;
}
$PDO_ = null;
function sql_($q, $p = []) { $s = pdo_()->prepare($q); $s->execute($p); return $s; }
function table_($name) { return 't_' . strtolower($name); }

// ---------- Aides générales ----------
function id_() { return substr(uuid_(), 0, 8); }
function uuid_() {
    $d = random_bytes(16); $d[6] = chr(ord($d[6]) & 0x0f | 0x40); $d[8] = chr(ord($d[8]) & 0x3f | 0x80);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($d), 4));
}
function sha_($s) { return hash('sha256', $s); }
function egal_($a, $b) { return hash_equals((string)$a, (string)$b); }
function b64web_($bin) { return strtr(base64_encode($bin), '+/', '-_'); }
function aujourdhui_() { return gmdate('Y-m-d'); }
function emailValide_($e) { return (bool)preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/', (string)$e) && strlen((string)$e) <= 120; }
function normEmail_($e) { return strtolower(trim((string)$e)); }
function mdpTemporaire_() { return substr(str_replace('-', '', uuid_()), 0, 12); }
function echapperHtml_($t) { return htmlspecialchars((string)$t, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function s_($v) { return (string)($v ?? ''); }
/** Date du jour (fuseau de config.php), « yyyy-MM-dd ». */
function fmt_($ts = null) { return date('Y-m-d', $ts ?? time()); }
function parseDate_($s) { $p = array_map('intval', explode('-', substr((string)$s, 0, 10))); return [$p[0] ?? 0, $p[1] ?? 1, $p[2] ?? 1]; }
/** Jour de la semaine d'une date « yyyy-MM-dd » : 0 = dimanche. */
function jourSemaine_($ds) { [$y, $m, $d] = parseDate_($ds); return (int)gmdate('w', gmmktime(12, 0, 0, $m, $d, $y)); }
function addDays_($s, $n) { [$y, $m, $d] = parseDate_($s); return gmdate('Y-m-d', gmmktime(12, 0, 0, $m, $d + $n, $y)); }
function addMonth_($s, $n) {
    [$y, $m, $d] = parseDate_($s);
    $dernier = (int)gmdate('t', gmmktime(12, 0, 0, $m + $n, 1, $y));
    return gmdate('Y-m-d', gmmktime(12, 0, 0, $m + $n, min($d, $dernier), $y));
}
function ajouterMois_($jour, $n) { return addMonth_($jour, $n); }
function pstart_($x) { $m = substr(s_(($x['Mois'] ?? '') !== '' ? $x['Mois'] : ($x['Date'] ?? '')), 0, 10); return strlen($m) === 7 ? $m . '-01' : $m; }
function dateOnly_($v) { return substr(s_($v), 0, 10); }
function uniq_($a) { $o = []; foreach ($a as $v) if ($v !== '' && $v !== null && !in_array($v, $o, true)) $o[] = $v; return $o; }
function trouver_($liste, $f) { foreach ($liste as $x) if ($f($x)) return $x; return null; }
/** Erreur « métier » : son message est renvoyé tel quel à l'appli. */
function erreur_($m) { throw new RuntimeException($m); }

// ---------- Réglages du serveur (équivalent PropertiesService) ----------
function props_get_($k) { $r = sql_('SELECT v FROM reg_props WHERE k=?', [$k])->fetch(); return $r ? $r['v'] : null; }
function props_set_($k, $v) { sql_('REPLACE INTO reg_props (k, v) VALUES (?, ?)', [$k, $v]); }
function secret_() {
    $s = cfgApp_('secret');
    if ($s) return $s;
    $s = props_get_('SECRET');
    if (!$s) { $s = bin2hex(random_bytes(32)); props_set_('SECRET', $s); }
    return $s;
}

// ---------- Mémoire temporaire (équivalent CacheService : limites d'essais, liens de réinitialisation) ----------
function cache_get_($k) {
    $r = sql_('SELECT v, exp FROM reg_cache WHERE k=?', [$k])->fetch();
    if (!$r) return null;
    if ((int)$r['exp'] < time()) { sql_('DELETE FROM reg_cache WHERE k=?', [$k]); return null; }
    return $r['v'];
}
function cache_put_($k, $v, $secondes) {
    sql_('REPLACE INTO reg_cache (k, v, exp) VALUES (?, ?, ?)', [$k, (string)$v, time() + $secondes]);
    if (random_int(1, 50) === 1) sql_('DELETE FROM reg_cache WHERE exp < ?', [time()]);
}
function cache_remove_($k) { sql_('DELETE FROM reg_cache WHERE k=?', [$k]); }

// ---------- Verrou (équivalent LockService) ----------
function avecVerrou_($fn, $secondes = 25) {
    $nom = 'darsy_' . substr(md5((string)($GLOBALS['CTX']['id'] ?? '')), 0, 12);
    if (!sql_('SELECT GET_LOCK(?, ?) AS l', [$nom, $secondes])->fetch()['l']) erreur_('Une autre opération est déjà en cours : réessaie dans un instant.');
    try { return $fn(); } finally { sql_('SELECT RELEASE_LOCK(?)', [$nom]); }
}

// ---------- Données d'une famille (équivalent des onglets : read_ / append_ / update_ / delete_) ----------
$CTX = null;           // famille courante : ['id' => identifiant du titulaire, 'legacy' => bool]
$READ_CACHE_ = [];     // lecture mémorisée pendant UNE requête
function setTenant_($c) { global $CTX, $READ_CACHE_; $CTX = $c ? ['id' => (string)$c['ID'], 'legacy' => (string)($c['Legacy'] ?? '') === '1'] : null; $READ_CACHE_ = []; }
function tenantId_() { global $CTX; if (!$CTX) erreur_('AUTH: aucun compte actif.'); return $CTX['id']; }
function inval_($name) { global $READ_CACHE_; unset($READ_CACHE_[$name]); }
function convertir_($name, $k, $v) {
    if ($v === null) return '';
    if (in_array($k, NUM_COLS[$name] ?? [], true) && $v !== '' && preg_match('/^-?\d+(\.\d+)?$/', $v)) return strpos($v, '.') !== false ? (float)$v : (int)$v;
    return $v;
}
function valeurStockee_($v) {
    if ($v === null) return '';
    if (is_bool($v)) return $v ? '1' : '0';
    if (is_array($v)) return json_encode($v, JSON_UNESCAPED_UNICODE);
    return (string)$v;
}
function read_($name) {
    global $READ_CACHE_;
    if (isset($READ_CACHE_[$name])) return $READ_CACHE_[$name];
    $cols = SHEETS[$name];
    $q = 'SELECT ' . implode(',', array_map(fn($c) => "`$c`", $cols)) . ' FROM ' . table_($name) . ' WHERE tenant_id=? ORDER BY n';
    $rows = [];
    foreach (sql_($q, [tenantId_()])->fetchAll() as $r) {
        $o = [];
        foreach ($cols as $k) $o[$k] = convertir_($name, $k, $r[$k]);
        $rows[] = $o;
    }
    return $READ_CACHE_[$name] = $rows;
}
function append_($name, $o) {
    $cols = SHEETS[$name]; $vals = [tenantId_()];
    foreach ($cols as $k) $vals[] = array_key_exists($k, $o) ? valeurStockee_($o[$k]) : '';
    sql_('INSERT INTO ' . table_($name) . ' (tenant_id,' . implode(',', array_map(fn($c) => "`$c`", $cols)) . ') VALUES (' . implode(',', array_fill(0, count($cols) + 1, '?')) . ')', $vals);
    inval_($name);
}
/** Ajoute plusieurs lignes d'un coup (équivalent d'un setValues groupé). */
function appendMany_($name, $lignes) { foreach ($lignes as $o) append_($name, $o); }
function cleNom_($name) { return $name === 'Config' ? 'Cle' : 'ID'; }
function update_($name, $id, $o) {
    $cle = cleNom_($name); $set = []; $vals = [];
    foreach (SHEETS[$name] as $k) if ($k !== $cle && array_key_exists($k, $o) && $o[$k] !== null) { $set[] = "`$k`=?"; $vals[] = valeurStockee_($o[$k]); }
    if (!$set) return;
    $vals[] = tenantId_(); $vals[] = (string)$id;
    sql_('UPDATE ' . table_($name) . ' SET ' . implode(',', $set) . " WHERE tenant_id=? AND `$cle`=?", $vals);
    inval_($name);
}
function delete_($name, $id) { sql_('DELETE FROM ' . table_($name) . ' WHERE tenant_id=? AND `' . cleNom_($name) . '`=?', [tenantId_(), (string)$id]); inval_($name); }
function deleteWhere_($name, $col, $val) {
    if (!in_array($col, SHEETS[$name], true)) return;
    sql_('DELETE FROM ' . table_($name) . " WHERE tenant_id=? AND `$col`=?", [tenantId_(), (string)$val]); inval_($name);
}
/** Vide une table de la famille courante (restauration, remise à zéro). */
function viderTable_($name) { sql_('DELETE FROM ' . table_($name) . ' WHERE tenant_id=?', [tenantId_()]); inval_($name); }
function supprimerDonneesFamille_($tenantId) { foreach (array_keys(SHEETS) as $n) sql_('DELETE FROM ' . table_($n) . ' WHERE tenant_id=?', [$tenantId]); }
