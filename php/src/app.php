<?php
/**
 * Darsy+ (PHP / MySQL) — application d'une famille : équivalent de Code.gs.
 * Les fonctions gardent le nom de celles d'Apps Script. Ce qui dépend de Google (Agenda, Drive, Sheets) est remplacé :
 *  - rappels : flux agenda .ics (abonnement) + e-mails de rappel envoyés par cron.php ;
 *  - photos des enfants : fichiers dans uploads/photos ;
 *  - emploi du temps du lycée : saisi dans l'appli (pas d'import depuis une feuille Google).
 */

const CONFIG_CLES_ = ['emailPere' => 'emailPere', 'emailMere' => 'emailMere', 'emailChauffeur' => 'emailChauffeur', 'tarifTrajet' => 'tarifTrajet', 'heureVeille' => 'heureVeille', 'veille' => 'rappelVeille', 'matin' => 'rappelMatin', 'uneHeure' => 'rappel1h', 'ecoleAgenda' => 'ecoleAgenda', 'ecoleAlerte' => 'rappelEcole', 'rappelFin' => 'rappelFin', 'alertePaiement' => 'alertePaiement'];
const TABLES_SAUVEGARDE_ = ['Enfants', 'Cours', 'Sessions', 'Versements', 'Ecole', 'ChauffeurPaie'];

function num_($v) { return is_numeric($v) ? $v + 0 : 0; }
function oui_($v) { return in_array(strtolower(s_($v)), ['1', 'true', 'oui'], true); }
function normMat_($s) {
    $s = mb_strtolower(s_($s), 'UTF-8');
    if (class_exists('Normalizer')) $s = preg_replace('/\p{Mn}/u', '', Normalizer::normalize($s, Normalizer::FORM_D));
    else $s = strtr($s, ['é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e', 'à' => 'a', 'â' => 'a', 'î' => 'i', 'ï' => 'i', 'ô' => 'o', 'ù' => 'u', 'û' => 'u', 'ç' => 'c']);
    return trim(preg_replace('/\s+/u', ' ', $s));
}
function joursIdx_($jours) { return array_values(array_filter(array_map(fn($x) => array_search(trim($x), DAYS, true), explode(',', s_($jours))), fn($i) => $i !== false)); }

// ===================== Réglages =====================
function configBrute_() { $m = []; foreach (read_('Config') as $r) $m[$r['Cle']] = s_($r['Valeur']); return $m; }
function getConfig() {
    $m = configBrute_();
    return [
        'emailPere' => $m['emailPere'] ?? '', 'emailMere' => $m['emailMere'] ?? '', 'emailChauffeur' => $m['emailChauffeur'] ?? '',
        'tarifTrajet' => num_($m['tarifTrajet'] ?? 0),
        'heureVeille' => preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', s_($m['heureVeille'] ?? '')) ? $m['heureVeille'] : '20:00',
        'veille' => ($m['rappelVeille'] ?? '') === '1', 'matin' => ($m['rappelMatin'] ?? '') === '1', 'uneHeure' => ($m['rappel1h'] ?? '') === '1',
        'ecoleAgenda' => ($m['ecoleAgenda'] ?? '') === '1', 'ecoleAlerte' => ($m['rappelEcole'] ?? '') === '1',
        'rappelFin' => ($m['rappelFin'] ?? '') !== '0', 'alertePaiement' => ($m['alertePaiement'] ?? '') !== '0',
    ];
}
function ecrireConfig_($cle, $valeur) {
    $existe = trouver_(read_('Config'), fn($r) => s_($r['Cle']) === $cle);
    if ($existe) update_('Config', $cle, ['Valeur' => $valeur]); else append_('Config', ['Cle' => $cle, 'Valeur' => $valeur]);
}
function saveConfig($o) {
    if (isset($o['emailPere'])) ecrireConfig_('emailPere', trim(s_($o['emailPere'])));
    if (isset($o['emailMere'])) ecrireConfig_('emailMere', trim(s_($o['emailMere'])));
    if (array_key_exists('heureVeille', $o) && $o['heureVeille'] !== null) {
        $h = trim(s_($o['heureVeille']));
        if (!preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $h)) erreur_('Heure invalide (HH:MM).');
        ecrireConfig_('heureVeille', $h);
    }
    if (isset($o['tarifTrajet'])) ecrireConfig_('tarifTrajet', s_(max(num_($o['tarifTrajet']), 0)));
    if (isset($o['emailChauffeur'])) {
        $e = strtolower(trim(s_($o['emailChauffeur'])));
        if ($e !== '' && !preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/', $e)) erreur_('E-mail du chauffeur invalide.');
        ecrireConfig_('emailChauffeur', $e);
    }
    foreach (['veille', 'matin', 'uneHeure', 'ecoleAgenda', 'ecoleAlerte', 'rappelFin', 'alertePaiement'] as $k)
        if (array_key_exists($k, $o) && $o[$k] !== null) ecrireConfig_(CONFIG_CLES_[$k], $o[$k] ? '1' : '0');
    return getData();
}

// ===================== Emploi du temps du lycée =====================
function saveEcole($o) {
    if (!empty($o['ID'])) update_('Ecole', $o['ID'], $o); else append_('Ecole', ['ID' => id_()] + $o);
    return getData();
}
function deleteEcole($id) { delete_('Ecole', $id); return getData(); }
function getEcole() { erreur_("L'import depuis une feuille Google n'existe pas dans cette version : saisis les créneaux du lycée dans l'appli."); }
function importEcoleDepuisLycee($enfantId) { return getEcole(); }
function listDrive($folderId = null) { erreur_("Les sujets (Google Drive) ne sont pas disponibles dans cette version."); }

// ===================== Sessions (paquets de séances payés) =====================
function compteSession_($s) { return in_array($s['Statut'], ['Faite', 'Prévue', 'Ratée'], true); }
function estUnique_($c) { return oui_($c['SessionUnique'] ?? ''); }

/** Dates de début déduites des paiements, sinon de la 1ère séance (sans le cycle de rattrapage). */
function cycleStartsBase_($cId) {
    $pays = array_map('pstart_', array_filter(read_('Versements'), fn($x) => s_($x['CoursID']) === s_($cId)));
    $starts = array_values(array_unique($pays)); sort($starts);
    if (!$starts) {
        $sess = array_map(fn($s) => dateOnly_($s['Date']), array_filter(read_('Sessions'), fn($s) => s_($s['CoursID']) === s_($cId) && compteSession_($s)));
        sort($sess);
        if (!$sess) return [];
        $starts = [$sess[0]];
    }
    return $starts;
}
/** Fin d'une session : le lendemain de sa N-ième séance (faite, prévue ou ratée) à partir de `start`, sinon null. */
function sessionEnd_($c, $start, $n) {
    $ds = array_values(array_map(fn($s) => dateOnly_($s['Date']), array_filter(read_('Sessions'), fn($s) => s_($s['CoursID']) === s_($c['ID']) && compteSession_($s) && dateOnly_($s['Date']) >= $start)));
    sort($ds);
    return count($ds) >= $n ? addDays_($ds[$n - 1], 1) : null;
}
function cycleStarts_($c, $horizonJours = 0) {
    $starts = cycleStartsBase_($c['ID']);
    if (!$starts || estUnique_($c)) return $starts;
    $N = num_($c['SeancesMois'] ?? 0) ?: 8; $r1 = num_($c['Rattrapage'] ?? 0);
    $limite = addDays_(fmt_(), $horizonJours ?: 0);
    $cur = $starts[count($starts) - 1]; $k = (count($starts) === 1 && $r1 > 0) ? $r1 : $N;
    for ($g = 0; $g < 60; $g++) {
        $e = sessionEnd_($c, $cur, $k);
        if (!$e || $e > $limite) break;
        $starts[] = $e; $cur = $e; $k = $N;
    }
    return $starts;
}
/** Session en cours à la date `t` : ['cur' => début, 'end' => fin]. */
function sessionBounds_($c, $t) {
    $starts = cycleStarts_($c, 0);
    if (!$starts) return null;
    $idx = 0; foreach ($starts as $i => $s) if ($s <= $t) $idx = $i;
    $cur = $starts[$idx];
    if ($idx < count($starts) - 1) $end = $starts[$idx + 1];
    else {
        $N = num_($c['SeancesMois'] ?? 0) ?: 8; $r1 = num_($c['Rattrapage'] ?? 0);
        $end = sessionEnd_($c, $cur, ($idx === 0 && $r1 > 0) ? $r1 : $N) ?: addMonth_($cur, 1);
    }
    return ['cur' => $cur, 'end' => $end];
}
/** Prolonge automatiquement chaque cours : dès qu'une session approche de sa fin (7 jours), la suivante est planifiée. */
function ensureCycles_() {
    foreach (read_('Cours') as $c) {
        if (!trim(s_($c['Jours']))) continue;
        for ($i = 0; $i < 8; $i++) {
            $starts = cycleStarts_($c, 7);
            if (!$starts) break;
            if (!planPeriod_($c, $starts[count($starts) - 1])) break;
        }
    }
}
/** Planification sous verrou : deux appareils qui ouvrent l'appli en même temps ne créent pas les mêmes séances en double. */
function ensureCyclesVerrou_() {
    $nom = 'darsy_cy_' . substr(md5(tenantId_()), 0, 12);
    if (!sql_('SELECT GET_LOCK(?, 20) AS l', [$nom])->fetch()['l']) return;
    try { foreach (['Cours', 'Sessions', 'Versements'] as $n) inval_($n); ensureCycles_(); }
    finally { sql_('SELECT RELEASE_LOCK(?)', [$nom]); }
}
function getData() {
    $enfants = read_('Enfants');
    ensureCyclesVerrou_();
    return [
        'enfants' => $enfants, 'cours' => read_('Cours'), 'seances' => read_('Sessions'), 'paiements' => read_('Versements'),
        'ecole' => read_('Ecole'), 'config' => getConfig(), 'chauffeur' => resumeChauffeur_(), 'version' => VERSION,
    ];
}

// ===================== Sauvegarde / restauration =====================
function exporterBase() {
    $tables = [];
    foreach (TABLES_SAUVEGARDE_ as $n) { inval_($n); $tables[$n] = read_($n); }
    return ['app' => 'darsy', 'format' => 1, 'version' => VERSION, 'date' => gmdate('c'), 'tables' => $tables, 'config' => getConfig()];
}
function validerSauvegarde_($b) {
    if (!is_array($b) || (($b['app'] ?? '') !== 'darsy' && ($b['app'] ?? '') !== 'coursup') || !isset($b['tables'])) erreur_("Ce fichier n'est pas une sauvegarde Darsy+.");
    foreach (TABLES_SAUVEGARDE_ as $n) {
        $t = $b['tables'][$n] ?? null;
        if (!is_array($t)) erreur_('Sauvegarde incomplète : table « ' . $n . ' » absente.');
        foreach ($t as $o) if (!is_array($o) || !isset($o['ID']) || $o['ID'] === '') erreur_('Sauvegarde invalide : ligne sans identifiant dans « ' . $n . ' ».');
    }
}
function importerBase($b) {
    if (tenantDemo_()) erreur_('Indisponible dans la démonstration.');
    validerSauvegarde_($b);
    return avecVerrou_(function () use ($b) {
        $pdo = pdo_(); $pdo->beginTransaction();
        try {
            foreach (TABLES_SAUVEGARDE_ as $n) { viderTable_($n); appendMany_($n, $b['tables'][$n]); }
            $pdo->commit();
        } catch (Throwable $e) { $pdo->rollBack(); throw $e; }
        if (!empty($b['config'])) saveConfig($b['config']);
        return getData();
    });
}
function viderBase() {
    return avecVerrou_(function () { foreach (TABLES_SAUVEGARDE_ as $n) viderTable_($n); return getData(); });
}

// ===================== Enfants, cours, séances, paiements =====================
function saveEnfant($o) {
    if (!empty($o['ID'])) update_('Enfants', $o['ID'], $o); else append_('Enfants', ['ID' => id_()] + $o);
    return getData();
}
/** Planifie les séances « Prévue » d'un cours sur une session à partir de `start`, selon ses jours habituels. Sans doublon. */
function planPeriod_($c, $start, $depuis = null) {
    $days = joursIdx_($c['Jours'] ?? '');
    if (!$days || !$start) return 0;
    $start = substr(s_($start), 0, 10);
    $base = cycleStartsBase_($c['ID']);
    $premier = $base ? $base[0] : $start;
    $n = (num_($c['Rattrapage'] ?? 0) > 0 && $start === $premier) ? num_($c['Rattrapage']) : (num_($c['SeancesMois'] ?? 0) ?: 8);
    $apres = array_values(array_filter($base, fn($s) => $s > $start)); sort($apres);
    $suivant = $apres[0] ?? null;
    $all = array_values(array_filter(read_('Sessions'), fn($s) => s_($s['CoursID']) === s_($c['ID'])));
    $taken = array_flip(array_map(fn($s) => dateOnly_($s['Date']), $all));
    $count = count(array_filter($all, function ($s) use ($start, $suivant) {
        $d = dateOnly_($s['Date']);
        return $d >= $start && (!$suivant || $d < $suivant) && compteSession_($s);
    }));
    $debutScan = ($depuis && substr(s_($depuis), 0, 10) > $start) ? substr(s_($depuis), 0, 10) : $start;
    $rows = [];
    for ($i = 0; $i < 150 && $count < $n; $i++) {
        $ds = addDays_($debutScan, $i);
        if ($suivant && $ds >= $suivant) break;
        if (!in_array(jourSemaine_($ds), $days, true) || isset($taken[$ds])) continue;
        $rows[] = ['ID' => id_(), 'Date' => $ds, 'CoursID' => $c['ID'], 'Statut' => 'Prévue', 'Note' => ''];
        $count++;
    }
    appendMany_('Sessions', $rows); inval_('Sessions');
    return count($rows);
}
/** Réglage groupé : applique un champ (chauffeur, lieu) à plusieurs cours d'un coup. */
function reglerCours($ids, $champs) {
    foreach ((array)$ids as $id) {
        $o = [];
        foreach ((array)$champs as $k => $v) {
            if ($k === 'Chauffeur') $o[$k] = $v ? 1 : 0;
            elseif ($k === 'Lieu') $o[$k] = trim(s_($v));
        }
        if ($o) update_('Cours', $id, $o);
    }
    return getData();
}
function saveCours($o, $debut = null) {
    $purger = !empty($o['Purger']); unset($o['Purger']);
    if (!empty($o['ID'])) {
        $avant = trouver_(read_('Cours'), fn($x) => s_($x['ID']) === s_($o['ID'])) ?: [];
        update_('Cours', $o['ID'], $o);
        $norm = function ($s) { $a = array_values(array_filter(array_map('trim', explode(',', s_($s))), fn($x) => $x !== '')); sort($a); return implode(',', $a); };
        $joursChanges = array_key_exists('Jours', $o) && $norm($o['Jours']) !== $norm($avant['Jours'] ?? '');
        if ($joursChanges || (array_key_exists('Heure', $o) && trim(s_($o['Heure'])) !== trim(s_($avant['Heure'] ?? '')))) reprogrammerSeances_($o['ID'], $joursChanges);
        if ($purger) purgerHorsProgramme_($o['ID']);
    } else {
        $o['ID'] = id_();
        append_('Cours', $o);
        if ($debut) planPeriod_($o, $debut);
    }
    return getData();
}
/** Supprime les séances « Prévue » à venir qui tombent un jour qui n'est plus au programme du cours (sauf celles décalées volontairement : note « reportée du … »). */
function purgerHorsProgramme_($coursId) {
    $c = trouver_(read_('Cours'), fn($x) => s_($x['ID']) === s_($coursId));
    if (!$c) return 0;
    $joursOk = joursIdx_($c['Jours'] ?? '');
    if (!$joursOk) return 0;
    $t = fmt_(); $n = 0;
    foreach (read_('Sessions') as $s) {
        if (s_($s['CoursID']) !== s_($coursId) || $s['Statut'] !== 'Prévue' || dateOnly_($s['Date']) < $t || preg_match('/^reportée du/u', s_($s['Note']))) continue;
        if (in_array(jourSemaine_(dateOnly_($s['Date'])), $joursOk, true)) continue;
        delete_('Sessions', $s['ID']); $n++;
    }
    return $n;
}
/** Jours ou horaire d'un cours modifiés : les séances à venir qui ne suivent plus le planning sont retirées, puis la session en cours est complétée à partir d'aujourd'hui. */
function reprogrammerSeances_($coursId, $joursChanges) {
    $c = trouver_(read_('Cours'), fn($x) => s_($x['ID']) === s_($coursId));
    if (!$c) return;
    $t = fmt_(); $joursOk = joursIdx_($c['Jours'] ?? '');
    foreach (read_('Sessions') as $s) {
        if (s_($s['CoursID']) !== s_($coursId) || $s['Statut'] !== 'Prévue' || dateOnly_($s['Date']) < $t) continue;
        $jourOk = in_array(jourSemaine_(dateOnly_($s['Date'])), $joursOk, true);
        if ($joursChanges && !$jourOk && !preg_match('/^reportée du/u', s_($s['Note']))) delete_('Sessions', $s['ID']);
    }
    if ($joursOk) { $b = sessionBounds_($c, $t); if ($b) planPeriod_($c, $b['cur'], $t); }
}
/** Séance non faite : la marque « Reportée » et crée une nouvelle séance prévue à la nouvelle date. */
function reporterSeance($id, $newDate) {
    $s = trouver_(read_('Sessions'), fn($x) => s_($x['ID']) === s_($id));
    if (!$s) erreur_('Séance introuvable');
    update_('Sessions', $id, ['Statut' => 'Reportée', 'Note' => 'reportée au ' . $newDate]);
    append_('Sessions', ['ID' => id_(), 'Date' => $newDate, 'CoursID' => $s['CoursID'], 'Statut' => 'Prévue', 'Note' => 'reportée du ' . dateOnly_($s['Date'])]);
    return getData();
}
function saveSeance($o) {
    if (!empty($o['ID'])) update_('Sessions', $o['ID'], $o); else append_('Sessions', ['ID' => id_()] + $o);
    return getData();
}
/** Suppression « douce » : la séance passe au statut « Supprimée » (corbeille de l'appli) et peut être restaurée. */
function deleteSeance($id) {
    $s = trouver_(read_('Sessions'), fn($x) => s_($x['ID']) === s_($id));
    if ($s && $s['Statut'] !== 'Supprimée') update_('Sessions', $id, ['Statut' => 'Supprimée', 'Avant' => $s['Statut']]);
    return getData();
}
function restoreSeance($id) {
    $s = trouver_(read_('Sessions'), fn($x) => s_($x['ID']) === s_($id));
    if ($s && $s['Statut'] === 'Supprimée') update_('Sessions', $id, ['Statut' => $s['Avant'] ?: 'Prévue', 'Avant' => '']);
    return getData();
}
/** Enregistre un paiement. À la création, planifie les séances de la période payée (début = champ Mois). */
function savePaiement($o) {
    if (!empty($o['ID'])) update_('Versements', $o['ID'], $o);
    else {
        append_('Versements', ['ID' => id_()] + $o);
        $c = trouver_(read_('Cours'), fn($x) => s_($x['ID']) === s_($o['CoursID'] ?? ''));
        if ($c) planPeriod_($c, !empty($o['Mois']) ? $o['Mois'] : ($o['Date'] ?? ''));
    }
    return getData();
}
function deletePaiement($id) { delete_('Versements', $id); return getData(); }
function deleteCours($id) { deleteWhere_('Sessions', 'CoursID', $id); deleteWhere_('Versements', 'CoursID', $id); delete_('Cours', $id); return getData(); }
function deleteEnfant($id) {
    foreach (array_filter(read_('Cours'), fn($c) => s_($c['EnfantID']) === s_($id)) as $c) { deleteWhere_('Sessions', 'CoursID', $c['ID']); deleteWhere_('Versements', 'CoursID', $c['ID']); }
    deleteWhere_('Cours', 'EnfantID', $id); delete_('Enfants', $id);
    return getData();
}

// ===================== Photos des enfants =====================
function publicUrl_() {
    $u = cfgApp_('public_url');
    if ($u) return rtrim($u, '/') . '/';
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    return ($https ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost') . rtrim(dirname($_SERVER['SCRIPT_NAME'] ?? '/'), '/\\') . '/';
}
function saveEnfantPhoto($enfantId, $dataUrl) {
    if (tenantDemo_()) erreur_('Indisponible dans la démonstration.');
    if (!preg_match('#^data:image/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=\s]+)$#', s_($dataUrl), $m)) erreur_('Image invalide');
    $bin = base64_decode($m[2], true);
    if ($bin === false || strlen($bin) > 3 * 1024 * 1024 || @getimagesizefromstring($bin) === false) erreur_('Image invalide');
    $enfant = trouver_(read_('Enfants'), fn($e) => s_($e['ID']) === s_($enfantId));
    if (!$enfant) erreur_('Enfant introuvable');
    $dir = __DIR__ . '/../uploads/photos';
    if (!is_dir($dir)) @mkdir($dir, 0755, true);
    $pref = tenantId_() . '_' . preg_replace('/[^A-Za-z0-9]/', '', s_($enfantId)) . '_';
    foreach (glob($dir . '/' . $pref . '*') ?: [] as $f) @unlink($f); // anciennes photos de cet enfant
    $ext = $m[1] === 'jpeg' ? 'jpg' : $m[1];
    $nom = $pref . substr(bin2hex(random_bytes(6)), 0, 10) . '.' . $ext;
    if (file_put_contents($dir . '/' . $nom, $bin) === false) erreur_("Impossible d'enregistrer l'image.");
    update_('Enfants', $enfantId, ['Photo' => publicUrl_() . 'uploads/photos/' . $nom]);
    return getData();
}

// ===================== Rappels (remplacent Google Agenda) =====================
/** Sans Google Agenda : les rappels passent par le flux .ics (lienAgenda) et les e-mails de cron.php. */
function syncCalendrierManuel() { return ['n' => 0, 'more' => false, 'echecs' => []]; }
function resyncCalendrier() { return syncCalendrierManuel(); }
function supprimerToutesAlertes() { return ['n' => 0, 'more' => false]; }
function supprimerDoublons() { return ['n' => 0, 'more' => false]; }
function corrigerInvitesChauffeur($ancien = '') { return ['n' => 0, 'email' => normEmail_(getConfig()['emailChauffeur'])]; }
function testAlerte() {
    $cfg = getConfig(); $dest = uniq_([trim($cfg['emailPere']), trim($cfg['emailMere'])]);
    if (!$dest) erreur_("Indique d'abord l'e-mail du père ou de la mère (Réglages).");
    foreach ($dest as $d) envoyerMail_($d, '🔔 Test Darsy+', "Ceci est un message de test : les rappels Darsy+ arrivent bien à cette adresse.");
    return ['heure' => date('H:i'), 'echecs' => []];
}
function testerChauffeur() {
    $email = trim(getConfig()['emailChauffeur']);
    $coches = array_filter(read_('Cours'), fn($c) => oui_($c['Chauffeur']));
    $t = fmt_(); $lim = addDays_($t, 30); $ids = array_map(fn($c) => s_($c['ID']), $coches);
    $avenir = count(array_filter(read_('Sessions'), fn($s) => $s['Statut'] === 'Prévue' && in_array(s_($s['CoursID']), $ids, true) && dateOnly_($s['Date']) >= $t && dateOnly_($s['Date']) <= $lim));
    $r = ['email' => $email, 'coursCoches' => count($coches), 'seancesAVenir' => $avenir, 'invitationsDejaCreees' => 0, 'test' => null];
    if ($email === '') { $r['test'] = 'Aucun e-mail du chauffeur enregistré.'; return $r; }
    try { envoyerMail_($email, '🚕 Test Darsy+ — message au chauffeur', "Ceci est un message de test envoyé par Darsy+."); $r['test'] = 'ok'; $r['heure'] = date('H:i'); }
    catch (Throwable $e) { $r['test'] = 'Échec : ' . $e->getMessage(); }
    return $r;
}
/** Lien d'abonnement (Google Agenda, Apple, Outlook…) : séances à venir avec rappels, sans mot de passe (lien secret propre à la famille). */
function icsJeton_($tenantId) { return substr(hash_hmac('sha256', 'ics:' . $tenantId, secret_()), 0, 32); }
function lienAgenda() { return ['url' => publicUrl_() . 'index.php?ics=' . tenantId_() . '.' . icsJeton_(tenantId_())]; }
/** Séances « Prévue » des prochains jours regroupées comme dans l'agenda : même date, matière, prof et horaire = un seul événement. */
function groupesAVenir_($horizonJours) {
    $cours = read_('Cours'); $t = fmt_(); $lim = addDays_($t, $horizonJours); $g = [];
    foreach (read_('Sessions') as $s) {
        $d = dateOnly_($s['Date']);
        if ($s['Statut'] !== 'Prévue' || $d < $t || $d > $lim) continue;
        $c = trouver_($cours, fn($x) => s_($x['ID']) === s_($s['CoursID']));
        $h = trim(s_($s['Heure'])) ?: s_($c['Heure'] ?? '');
        if (!$c || !preg_match('/(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})/', $h, $m)) continue;
        $k = $d . '|' . normMat_($c['Matiere']) . '|' . normMat_($c['Prof']) . '|' . $h;
        $g[$k] ??= ['date' => $d, 'm' => $m, 'items' => []];
        $g[$k]['items'][] = ['s' => $s, 'c' => $c];
    }
    ksort($g);
    return array_values($g);
}
function icsEchapper_($t) { return str_replace(["\\", ';', ',', "\r\n", "\n"], ['\\\\', '\;', '\\,', '\\n', '\\n'], s_($t)); }
function icsHorodatage_($date, $h, $min) { return gmdate('Ymd\THis\Z', strtotime($date . sprintf(' %02d:%02d:00', $h, $min))); }
function genererIcs_() {
    $cfg = getConfig(); $enfants = read_('Enfants'); $L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Darsy+//FR", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Darsy+"];
    foreach (groupesAVenir_(60) as $gr) {
        $m = $gr['m'];
        $noms = uniq_(array_map(fn($x) => (trouver_($enfants, fn($e) => s_($e['ID']) === s_($x['c']['EnfantID'])) ?: ['Nom' => ''])['Nom'], $gr['items']));
        $profs = uniq_(array_map(fn($x) => trim(s_($x['c']['Prof'])), $gr['items'])); $lieux = uniq_(array_map(fn($x) => trim(s_($x['c']['Lieu'])), $gr['items']));
        $titre = '📚 ' . (count($noms) > 1 ? 'Enfants' : ($noms[0] ?? '')) . ' — ' . $gr['items'][0]['c']['Matiere'] . (count($profs) === 1 ? ' (' . $profs[0] . ')' : '');
        $ids = array_map(fn($x) => s_($x['s']['ID']), $gr['items']); sort($ids);
        $dtStart = strtotime($gr['date'] . sprintf(' %02d:%02d:00', $m[1], $m[2]));
        $L[] = 'BEGIN:VEVENT'; $L[] = 'UID:' . implode('-', $ids) . '@darsy'; $L[] = 'DTSTAMP:' . gmdate('Ymd\THis\Z');
        $L[] = 'DTSTART:' . icsHorodatage_($gr['date'], $m[1], $m[2]); $L[] = 'DTEND:' . icsHorodatage_($gr['date'], $m[3], $m[4]);
        $L[] = 'SUMMARY:' . icsEchapper_($titre);
        if (count($lieux) === 1) $L[] = 'LOCATION:' . icsEchapper_($lieux[0]);
        $mins = [];
        if ($cfg['veille']) { [$hv, $mv] = array_map('intval', explode(':', $cfg['heureVeille'])); $mins[] = min($m[1] * 60 + $m[2] + (24 * 60 - ($hv * 60 + $mv)), 40320); }
        if ($cfg['matin'] && ($m[1] * 60 + $m[2] - 7 * 60) > 0) $mins[] = $m[1] * 60 + $m[2] - 7 * 60;
        if ($cfg['uneHeure']) $mins[] = 60;
        foreach (array_unique($mins) as $mn) { $L[] = 'BEGIN:VALARM'; $L[] = 'ACTION:DISPLAY'; $L[] = 'DESCRIPTION:' . icsEchapper_($titre); $L[] = 'TRIGGER:-PT' . $mn . 'M'; $L[] = 'END:VALARM'; }
        $L[] = 'END:VEVENT';
    }
    $L[] = 'END:VCALENDAR';
    return implode("\r\n", $L) . "\r\n";
}

// ===================== Chauffeur de taxi : trajets, rémunération, paiements =====================
function debutSemaine_($dateStr) { return addDays_($dateStr, -jourSemaine_($dateStr)); } // la semaine commence le dimanche
function trajetsChauffeur_($du, $au) {
    $cours = array_filter(read_('Cours'), fn($c) => oui_($c['Chauffeur']));
    if (!$cours) return [];
    $parId = []; foreach ($cours as $c) $parId[s_($c['ID'])] = $c;
    $enfants = read_('Enfants'); $groupes = [];
    foreach (read_('Sessions') as $s) {
        $c = $parId[s_($s['CoursID'])] ?? null; $d = dateOnly_($s['Date']);
        if (!$c || $d < $du || $d > $au || ($s['Statut'] !== 'Prévue' && $s['Statut'] !== 'Faite')) continue;
        $heure = trim(s_($s['Heure'])) ?: s_($c['Heure']);
        $k = $d . '|' . normMat_($c['Matiere']) . '|' . normMat_($c['Prof']) . '|' . $heure;
        if (!isset($groupes[$k])) $groupes[$k] = ['cle' => $k, 'date' => $d, 'heure' => $heure, 'enfants' => [], 'lieu' => '', 'matiere' => $c['Matiere'], 'faite' => false, 'nbOui' => 0, 'nbNon' => 0, 'nbVide' => 0, 'prevues' => 0, 'ids' => []];
        $g = &$groupes[$k];
        $nom = (trouver_($enfants, fn($e) => s_($e['ID']) === s_($c['EnfantID'])) ?: ['Nom' => ''])['Nom'];
        if ($nom && !in_array($nom, $g['enfants'], true)) $g['enfants'][] = $nom;
        if (!$g['lieu'] && $c['Lieu']) $g['lieu'] = trim(s_($c['Lieu']));
        if ($s['Statut'] === 'Faite') {
            // « oui » = confirmé par la famille ; « non » = ce n'est pas lui (jamais payé) ; vide = pas encore confirmé (jamais payé)
            $tr = strtolower(s_($s['Trajet'])); $g['ids'][] = s_($s['ID']);
            if ($tr === 'oui') { $g['nbOui']++; $g['faite'] = true; } elseif ($tr === 'non') $g['nbNon']++; else $g['nbVide']++;
        } else $g['prevues']++;
        unset($g);
    }
    $out = [];
    foreach ($groupes as $g) { $g['manque'] = !$g['faite'] && $g['nbNon'] > 0 && $g['nbVide'] === 0 && $g['prevues'] === 0; $g['aConfirmer'] = !$g['faite'] && $g['nbVide'] > 0; $out[] = $g; }
    usort($out, fn($a, $b) => strcmp($a['date'] . $a['heure'], $b['date'] . $b['heure']));
    return $out;
}
function paiementsChauffeur_() {
    $l = array_map(function ($p) {
        $cles = json_decode(s_($p['Cles']) ?: '[]', true); if (!is_array($cles)) $cles = [];
        return ['ID' => $p['ID'], 'Date' => dateOnly_($p['Date']), 'Debut' => dateOnly_($p['Debut']), 'Fin' => dateOnly_($p['Fin']), 'Montant' => num_($p['Montant']), 'Trajets' => num_($p['Trajets']), 'Cles' => $cles, 'Note' => s_($p['Note'])];
    }, read_('ChauffeurPaie'));
    usort($l, fn($a, $b) => strcmp($b['Date'], $a['Date']));
    return $l;
}
function etatChauffeur_($du, $au) {
    $paies = paiementsChauffeur_(); $payes = [];
    foreach ($paies as $p) foreach ($p['Cles'] as $k) $payes[$k] = $p['Date'];
    $tarif = num_(configBrute_()['tarifTrajet'] ?? 0);
    $trajets = array_map(fn($t) => $t + ['paye' => isset($payes[$t['cle']]) && $t['faite'], 'payeLe' => ($t['faite'] && isset($payes[$t['cle']])) ? $payes[$t['cle']] : ''], trajetsChauffeur_($du, $au));
    return ['tarif' => $tarif, 'trajets' => $trajets, 'paiements' => $paies];
}
function bilanChauffeur_($e, $mois, $auj) {
    $m = fn($l) => ['n' => count($l), 'montant' => count($l) * $e['tarif']];
    $f = fn($l, $fn) => array_values(array_filter($l, $fn));
    $duMois = $f($e['trajets'], fn($x) => substr($x['date'], 0, 7) === $mois);
    return [
        'effectues' => $m($f($duMois, fn($x) => $x['faite'])), 'payes' => $m($f($duMois, fn($x) => $x['paye'])),
        'reste' => $m($f($e['trajets'], fn($x) => $x['faite'] && !$x['paye'])),
        'aVenir' => $m($f($duMois, fn($x) => !$x['faite'] && !$x['manque'] && !$x['aConfirmer'] && $x['date'] >= $auj)),
        'nonEffectues' => $m($f($duMois, fn($x) => $x['manque'])), 'aConfirmer' => $m($f($duMois, fn($x) => $x['aConfirmer'])),
        'prevu' => $m($f($duMois, fn($x) => !$x['manque'])),
    ];
}
function pastillesMois_($e, $mois) {
    $o = [];
    foreach ($e['trajets'] as $x) if (substr($x['date'], 0, 7) === $mois)
        $o[] = ['date' => $x['date'], 'heure' => $x['heure'], 'etat' => $x['faite'] ? ($x['paye'] ? 'paye' : 'fait') : ($x['manque'] ? 'manque' : ($x['aConfirmer'] ? 'confirmer' : 'prevu'))];
    return $o;
}
function resumeChauffeur_() {
    $t = fmt_(); $deb = debutSemaine_($t); $finSem = addDays_($deb, 6); $mois = substr($t, 0, 7);
    $e = etatChauffeur_(addDays_($t, -90), addDays_($t, 62));
    if (!$e['trajets'] && !$e['paiements'] && !$e['tarif']) return null;
    $f = fn($l, $fn) => array_values(array_filter($l, $fn));
    $dus = $f($e['trajets'], fn($x) => $x['faite'] && !$x['paye']);
    $sem = $f($e['trajets'], fn($x) => $x['date'] >= $deb && $x['date'] <= $finSem && !$x['manque']);
    $reste = $f($e['trajets'], fn($x) => !$x['faite'] && !$x['manque'] && !$x['aConfirmer'] && $x['date'] >= $t && substr($x['date'], 0, 7) === $mois);
    $bilan = bilanChauffeur_($e, $mois, $t);
    return [
        'tarif' => $e['tarif'], 'aConfirmer' => count($f($e['trajets'], fn($x) => $x['aConfirmer'])), 'mois' => $bilan, 'pastilles' => pastillesMois_($e, $mois),
        'aPrevoir' => ['n' => $bilan['reste']['n'] + $bilan['aVenir']['n'], 'montant' => $bilan['reste']['montant'] + $bilan['aVenir']['montant'], 'dus' => $bilan['reste'], 'aVenir' => $bilan['aVenir']],
        'aPayer' => ['n' => count($dus), 'montant' => count($dus) * $e['tarif']],
        'semaine' => ['n' => count($sem), 'faits' => count($f($sem, fn($x) => $x['faite'])), 'montant' => count($sem) * $e['tarif']],
        'aVenirMois' => ['n' => count($reste), 'montant' => count($reste) * $e['tarif']],
        'payeMois' => array_sum(array_map(fn($p) => $p['Montant'], $f($e['paiements'], fn($p) => substr($p['Date'], 0, 7) === $mois))),
        'paiements' => array_map(fn($p) => ['ID' => $p['ID'], 'Date' => $p['Date'], 'Debut' => $p['Debut'], 'Fin' => $p['Fin'], 'Montant' => $p['Montant'], 'Trajets' => $p['Trajets']], array_slice($e['paiements'], 0, 12)),
    ];
}
function dateIso_($d) { return (bool)preg_match('/^\d{4}-\d{2}-\d{2}$/', $d); }
function payerChauffeur($debut, $fin) {
    $debut = substr(s_($debut), 0, 10); $fin = substr(s_($fin), 0, 10);
    if (!dateIso_($debut) || !dateIso_($fin) || $debut > $fin) erreur_('Période invalide.');
    $e = etatChauffeur_($debut, $fin);
    if (!$e['tarif']) erreur_("Indique d'abord le tarif par trajet (Réglages).");
    $dus = array_values(array_filter($e['trajets'], fn($x) => $x['faite'] && !$x['paye']));
    if (!$dus) erreur_('Aucun trajet à payer sur cette période.');
    append_('ChauffeurPaie', ['ID' => id_(), 'Date' => fmt_(), 'Debut' => $debut, 'Fin' => $fin, 'Montant' => count($dus) * $e['tarif'], 'Trajets' => count($dus), 'Cles' => json_encode(array_map(fn($x) => $x['cle'], $dus), JSON_UNESCAPED_UNICODE), 'Note' => '']);
    return getData();
}
function listeTrajets($du = null, $au = null) {
    $t = fmt_(); $du = $du ? substr(s_($du), 0, 10) : addDays_($t, -120); $au = $au ? substr(s_($au), 0, 10) : addDays_($t, 45);
    $e = etatChauffeur_($du, $au);
    return [
        'tarif' => $e['tarif'],
        'trajets' => array_map(fn($x) => ['cle' => $x['cle'], 'date' => $x['date'], 'heure' => $x['heure'], 'enfants' => $x['enfants'], 'lieu' => $x['lieu'], 'ids' => $x['ids'], 'faite' => $x['faite'], 'manque' => (bool)$x['manque'], 'aConfirmer' => (bool)$x['aConfirmer'], 'prevu' => !$x['ids'], 'paye' => $x['paye'], 'payeLe' => $x['payeLe'] ?: ''], array_reverse($e['trajets'])),
        'paiements' => array_map(fn($p) => ['ID' => $p['ID'], 'Date' => $p['Date'], 'Debut' => $p['Debut'], 'Fin' => $p['Fin'], 'Montant' => $p['Montant'], 'Trajets' => $p['Trajets']], array_slice($e['paiements'], 0, 24)),
    ];
}
function definirTrajets($ids, $valeur) {
    $valeur = strtolower(s_($valeur));
    if (!in_array($valeur, ['oui', 'non', ''], true)) erreur_('Valeur invalide.');
    $liste = array_map('strval', (array)$ids);
    if (!$liste) return getData();
    $sess = array_values(array_filter(read_('Sessions'), fn($s) => in_array(s_($s['ID']), $liste, true) && $s['Statut'] === 'Faite'));
    if ($sess) {
        $ds = array_map(fn($s) => dateOnly_($s['Date']), $sess); sort($ds);
        $e = etatChauffeur_($ds[0], $ds[count($ds) - 1]);
        foreach ($e['trajets'] as $x) if ($x['paye'] && array_intersect($x['ids'], $liste)) erreur_("Trajet déjà payé : annule d'abord le paiement au chauffeur.");
    }
    foreach ($sess as $s) update_('Sessions', $s['ID'], ['Trajet' => $valeur]);
    return getData();
}
function apercuChauffeur($debut, $fin) {
    $e = etatChauffeur_(substr(s_($debut), 0, 10), substr(s_($fin), 0, 10));
    $dus = array_filter($e['trajets'], fn($x) => $x['faite'] && !$x['paye']);
    return ['n' => count($dus), 'tarif' => $e['tarif'], 'montant' => count($dus) * $e['tarif']];
}
function supprimerPaiementChauffeur($id) { delete_('ChauffeurPaie', $id); return getData(); }
/** Espace du chauffeur (compte de rôle « chauffeur ») : ses trajets, ses gains, ce qu'il a reçu. Rien d'autre de la famille. */
function espaceChauffeur($compte) {
    $t = fmt_(); $deb = debutSemaine_($t); $finSem = addDays_($deb, 6); $mois = substr($t, 0, 7);
    $e = etatChauffeur_(addDays_($t, -60), addDays_($t, 62));
    $f = fn($l, $fn) => array_values(array_filter($l, $fn));
    $sem = $f($e['trajets'], fn($x) => $x['date'] >= $deb && $x['date'] <= $finSem && !$x['manque']);
    $dus = $f($e['trajets'], fn($x) => $x['faite'] && !$x['paye']);
    $proprio = trouverParId_($compte['ParentID']);
    $vue = fn($x) => ['date' => $x['date'], 'heure' => $x['heure'], 'enfants' => $x['enfants'], 'lieu' => $x['lieu'], 'faite' => $x['faite'], 'manque' => (bool)$x['manque'], 'confirmer' => (bool)$x['aConfirmer'], 'paye' => $x['paye'], 'payeLe' => $x['payeLe'] ?: ''];
    return [
        'de' => $proprio['Nom'] ?? '', 'tarif' => $e['tarif'], 'aujourdhui' => $t, 'semaine' => ['debut' => $deb, 'fin' => $finSem],
        'totaux' => [
            'trajetsSemaine' => count($sem), 'gainSemaine' => count($sem) * $e['tarif'], 'aRecevoir' => count($dus) * $e['tarif'], 'trajetsARecevoir' => count($dus),
            'recuMois' => array_sum(array_map(fn($p) => $p['Montant'], $f($e['paiements'], fn($p) => substr($p['Date'], 0, 7) === $mois))),
            'recuTotal' => array_sum(array_map(fn($p) => $p['Montant'], $e['paiements'])),
        ],
        'mois' => bilanChauffeur_($e, $mois, $t), 'pastilles' => pastillesMois_($e, $mois),
        'cetteSemaine' => array_map($vue, $sem),
        'aVenir' => array_map($vue, array_slice($f($e['trajets'], fn($x) => $x['date'] > $finSem), 0, 30)),
        'recents' => array_map($vue, array_reverse(array_slice($f($e['trajets'], fn($x) => $x['date'] < $deb), -30))),
        'paiements' => array_map(fn($p) => ['Date' => $p['Date'], 'Debut' => $p['Debut'], 'Fin' => $p['Fin'], 'Montant' => $p['Montant'], 'Trajets' => $p['Trajets']], array_slice($e['paiements'], 0, 12)),
    ];
}

/** Table des actions autorisées pour un compte client (équivalent de API_FNS). */
function apiFns_() {
    static $t = null;
    return $t ??= array_flip(['getData', 'saveEnfant', 'saveCours', 'reglerCours', 'testerChauffeur', 'saveSeance', 'deleteSeance', 'restoreSeance',
        'savePaiement', 'deletePaiement', 'reporterSeance', 'deleteCours', 'payerChauffeur', 'supprimerPaiementChauffeur', 'apercuChauffeur', 'listeTrajets',
        'definirTrajets', 'corrigerInvitesChauffeur', 'deleteEnfant', 'listDrive', 'getEcole', 'saveEcole', 'deleteEcole', 'importEcoleDepuisLycee', 'saveConfig',
        'syncCalendrierManuel', 'resyncCalendrier', 'supprimerToutesAlertes', 'testAlerte', 'saveEnfantPhoto', 'supprimerDoublons', 'exporterBase', 'importerBase', 'viderBase', 'lienAgenda']);
}
