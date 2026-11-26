<?php
/**
 * Tests de la version PHP / MySQL :  php tests/test.php
 * Utilise une base de test (variables DARSY_TEST_DSN, DARSY_TEST_USER, DARSY_TEST_PASS ; par défaut mysql:host=localhost;dbname=darsy_test, darsy/darsy).
 * ATTENTION : toutes les tables de cette base sont vidées au début.
 */
define('DARSY_TEST', 1);
$GLOBALS['CFG_'] = [
    'db_dsn' => getenv('DARSY_TEST_DSN') ?: 'mysql:host=localhost;dbname=darsy_test;charset=utf8mb4', 'db_user' => getenv('DARSY_TEST_USER') ?: 'darsy', 'db_pass' => getenv('DARSY_TEST_PASS') ?: 'darsy',
    'timezone' => 'Africa/Algiers', 'app_url' => 'https://exemple.test/', 'public_url' => 'https://api.test/', 'mail_from' => '', 'cors_origins' => ['*'], 'secret' => 'secret-de-test',
];
date_default_timezone_set('Africa/Algiers');
require __DIR__ . '/../src/boot.php';
$MAIL_OUTBOX = [];

$ok = 0; $ko = 0;
function t($nom, $cond, $detail = '') { global $ok, $ko; if ($cond) $ok++; else { $ko++; echo "ÉCHEC : $nom $detail\n"; } }
function api($f, $args = [], $tok = '', $post = true) { return repondre_($f, $args, $tok, $post); }
function data($r) { if (!$r['ok']) throw new Exception('API : ' . $r['error']); return $r['data']; }
function erreurAttendue($nom, $r, $motif = '') { t($nom, !$r['ok'] && ($motif === '' || strpos($r['error'], $motif) !== false), json_encode($r)); }

// ---- base propre ----
foreach (pdo_()->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN) as $tb) pdo_()->exec("DROP TABLE `$tb`");
foreach (preg_split('/;\s*\n/', file_get_contents(__DIR__ . '/../schema.sql')) as $q) { $q = trim(preg_replace('/^--.*$/m', '', $q)); if ($q !== '') pdo_()->exec($q); }

// ---- installation et administrateur ----
try { installer('a@b.dz', 'court'); t('mot de passe admin trop court refusé', false); } catch (RuntimeException $e) { t('mot de passe admin trop court refusé', strpos($e->getMessage(), '10 caractères') !== false); }
installer('admin@exemple.dz', 'admin-mot-de-passe-long');
$adm = data(api('connexion', ['admin@exemple.dz', 'admin-mot-de-passe-long']))['token'];
erreurAttendue('mauvais mot de passe', api('connexion', ['admin@exemple.dz', 'faux']), 'incorrect');
erreurAttendue('connexion refusée en GET', api('connexion', ['admin@exemple.dz', 'admin-mot-de-passe-long'], '', false), 'refusée');
t('mode d\'inscription par défaut', data(api('modeInscription'))['mode'] === 'payante');
data(api('definirInscription', ['gratuite'], $adm));
erreurAttendue('API admin refusée sans jeton', api('listerComptes'), 'AUTH');

// ---- inscription et isolation entre familles ----
$ins = data(api('inscrire', [['Nom' => 'Famille Benali', 'Email' => 'Benali@x.dz', 'MotDePasse' => 'motdepasse1']]));
$A = $ins['token']; t('inscription automatique', $ins['statut'] === 'actif' && $A !== '');
erreurAttendue('e-mail déjà pris', api('inscrire', [['Nom' => 'Autre', 'Email' => 'benali@x.dz', 'MotDePasse' => 'motdepasse1']]), 'existe déjà');
erreurAttendue('mot de passe court', api('inscrire', [['Nom' => 'Autre', 'Email' => 'c@x.dz', 'MotDePasse' => 'abc']]), 'trop court');
$B = data(api('inscrire', [['Nom' => 'Famille Haddad', 'Email' => 'haddad@x.dz', 'MotDePasse' => 'motdepasse2']]))['token'];
erreurAttendue('jeton falsifié', api('getData', [], $A . 'x'), 'AUTH');
erreurAttendue('action inconnue', api('nimporte', [], $A), 'inconnue');
erreurAttendue('API admin refusée à un client', api('listerComptes', [], $A), 'AUTH');

$d = data(api('saveEnfant', [['Nom' => 'Yanis']], $A));
$yanis = $d['enfants'][0]['ID']; t('enfant créé', count($d['enfants']) === 1 && $d['enfants'][0]['Nom'] === 'Yanis');
t('l\'autre famille ne voit rien', data(api('getData', [], $B))['enfants'] === []);
data(api('saveEnfant', [['Nom' => 'Lina']], $B));
t('chaque famille garde ses données', count(data(api('getData', [], $A))['enfants']) === 1);

// ---- cours, planification, sessions ----
$lundi = (function () { $d = fmt_(); while (jourSemaine_($d) !== 1) $d = addDays_($d, 1); return $d; })();
$d = data(api('saveCours', [['EnfantID' => $yanis, 'Matiere' => 'Maths', 'Prof' => 'Karim', 'PrixMois' => 4000, 'SeancesMois' => 8, 'Jours' => 'Lun,Mer', 'Heure' => '16:30-18:00', 'Lieu' => 'Centre X', 'Chauffeur' => 1], $lundi], $A));
$cours = $d['cours'][0]; $cid = $cours['ID'];
t('nombres restitués en nombres', $cours['PrixMois'] === 4000 && $cours['SeancesMois'] === 8, json_encode($cours));
$prevues = array_values(array_filter($d['seances'], fn($s) => $s['Statut'] === 'Prévue' && $s['CoursID'] === $cid));
t('8 séances planifiées', count($prevues) === 8, (string)count($prevues));
t('séances aux jours habituels', count(array_filter($prevues, fn($s) => in_array(jourSemaine_($s['Date']), [1, 3], true))) === 8);
t('première séance au début demandé', min(array_column($prevues, 'Date')) === $lundi);
$d = data(api('getData', [], $A)); t('getData ne re-planifie pas en double', count(array_filter($d['seances'], fn($s) => $s['CoursID'] === $cid)) >= 8 && count(array_filter($d['seances'], fn($s) => $s['CoursID'] === $cid && $s['Date'] === $lundi)) === 1);

// ---- séances : faite, reportée, supprimée, restaurée ----
$s1 = $prevues[0]['ID']; $s2 = $prevues[1]['ID']; $s3 = $prevues[2]['ID'];
$d = data(api('saveSeance', [['ID' => $s1, 'Statut' => 'Faite', 'Trajet' => 'oui']], $A));
t('séance cochée', array_values(array_filter($d['seances'], fn($s) => $s['ID'] === $s1))[0]['Statut'] === 'Faite');
$nouvelle = addDays_($prevues[1]['Date'], 30);
$d = data(api('reporterSeance', [$s2, $nouvelle], $A));
$rep = array_values(array_filter($d['seances'], fn($s) => $s['ID'] === $s2))[0];
t('séance reportée', $rep['Statut'] === 'Reportée' && $rep['Note'] === 'reportée au ' . $nouvelle);
t('séance de remplacement créée', count(array_filter($d['seances'], fn($s) => $s['Date'] === $nouvelle && $s['Statut'] === 'Prévue' && strpos($s['Note'], 'reportée du') === 0)) === 1);
$d = data(api('deleteSeance', [$s3], $A)); t('suppression douce', array_values(array_filter($d['seances'], fn($s) => $s['ID'] === $s3))[0]['Statut'] === 'Supprimée');
$d = data(api('restoreSeance', [$s3], $A)); t('restauration', array_values(array_filter($d['seances'], fn($s) => $s['ID'] === $s3))[0]['Statut'] === 'Prévue');

// ---- paiements et session suivante ----
$d = data(api('savePaiement', [['CoursID' => $cid, 'Date' => $lundi, 'Mois' => $lundi, 'Montant' => 4000, 'Mode' => 'Espèces']], $A));
t('paiement enregistré (nombre)', $d['paiements'][0]['Montant'] === 4000);
$pid = $d['paiements'][0]['ID'];
$d = data(api('deletePaiement', [$pid], $A)); t('paiement supprimé', $d['paiements'] === []);

// ---- changement de jours : purge des séances hors programme ----
$d = data(api('saveCours', [['ID' => $cid, 'Jours' => 'Mar', 'Purger' => true]], $A));
$fut = array_filter($d['seances'], fn($s) => $s['CoursID'] === $cid && $s['Statut'] === 'Prévue' && $s['Date'] >= fmt_());
t('plus de séance prévue un lundi/mercredi sauf reportée', count(array_filter($fut, fn($s) => in_array(jourSemaine_($s['Date']), [1, 3], true) && strpos($s['Note'], 'reportée du') !== 0)) === 0);
t('des séances le mardi existent', count(array_filter($fut, fn($s) => jourSemaine_($s['Date']) === 2)) > 0);

// ---- chauffeur : trajets, confirmation, paiement ----
data(api('saveConfig', [['tarifTrajet' => 300, 'emailChauffeur' => 'taxi@x.dz']], $A));
$d = data(api('getData', [], $A)); $ch = $d['chauffeur'];
t('résumé chauffeur présent', is_array($ch) && $ch['tarif'] === 300, json_encode($ch));
$tr = data(api('listeTrajets', [addDays_(fmt_(), -60), addDays_(fmt_(), 60)], $A));
$fait = array_values(array_filter($tr['trajets'], fn($x) => $x['faite']));
t('trajet fait compté (confirmé « oui »)', count($fait) === 1, json_encode($tr['trajets']));
$ap = data(api('apercuChauffeur', [addDays_($lundi, -1), addDays_(fmt_(), 60)], $A)); t('aperçu : 1 trajet à 300', $ap['n'] === 1 && $ap['montant'] === 300, json_encode($ap));
// une séance faite non confirmée n'est jamais payable
$aut = array_values(array_filter($d['seances'], fn($s) => $s['Statut'] === 'Prévue' && $s['CoursID'] === $cid))[0];
data(api('saveSeance', [['ID' => $aut['ID'], 'Statut' => 'Faite', 'Trajet' => '']], $A));
$tr = data(api('listeTrajets', [addDays_(fmt_(), -60), addDays_(fmt_(), 90)], $A));
t('trajet non confirmé : à confirmer, non payable', count(array_filter($tr['trajets'], fn($x) => $x['aConfirmer'])) >= 1);
$ap = data(api('apercuChauffeur', [addDays_($lundi, -1), addDays_(fmt_(), 90)], $A)); t('toujours 1 seul trajet payable', $ap['n'] === 1);
data(api('definirTrajets', [[$aut['ID']], 'non'], $A));
$tr = data(api('listeTrajets', [addDays_(fmt_(), -60), addDays_(fmt_(), 90)], $A)); t('trajet marqué non fait par lui', count(array_filter($tr['trajets'], fn($x) => $x['manque'])) >= 1);
erreurAttendue('valeur de trajet invalide', api('definirTrajets', [[$aut['ID']], 'peut-être'], $A), 'invalide');
$d = data(api('payerChauffeur', [addDays_($lundi, -1), addDays_(fmt_(), 90)], $A));
t('paiement chauffeur créé', $d['chauffeur']['paiements'][0]['Montant'] === 300 && $d['chauffeur']['aPayer']['n'] === 0, json_encode($d['chauffeur']['paiements']));
erreurAttendue('rien de plus à payer', api('payerChauffeur', [addDays_($lundi, -1), addDays_(fmt_(), 90)], $A), 'Aucun trajet');
erreurAttendue('trajet payé non modifiable', api('definirTrajets', [[$s1], ''], $A), 'déjà payé');
$pc = $d['chauffeur']['paiements'][0]['ID']; data(api('supprimerPaiementChauffeur', [$pc], $A));
t('paiement chauffeur annulé : à payer de nouveau', data(api('apercuChauffeur', [addDays_($lundi, -1), addDays_(fmt_(), 90)], $A))['n'] === 1);

// ---- invitations (famille et chauffeur) ----
$MAIL_OUTBOX = [];
$i = data(api('inviter', ['taxi@x.dz', 'fr', 'Rachid', 'chauffeur'], $A)); t('invitation chauffeur', count($i['chauffeurs']) === 1);
t('e-mail d\'invitation envoyé', count($MAIL_OUTBOX) === 1 && strpos($MAIL_OUTBOX[0]['html'], '?invitation=') !== false && $MAIL_OUTBOX[0]['to'] === 'taxi@x.dz');
preg_match('/invitation=([a-f0-9]+)/', $MAIL_OUTBOX[0]['html'], $m); $code = $m[1];
t('infos d\'invitation', data(api('invitationInfo', [$code]))['role'] === 'chauffeur');
erreurAttendue('invitation invalide', api('invitationInfo', ['x']), 'invalide');
$acc = data(api('accepterInvitation', [$code, 'Rachid T', 'motdepasse3']));
$T = $acc['token']; t('chauffeur connecté', $acc['compte']['Role'] === 'chauffeur');
erreurAttendue('invitation à usage unique', api('invitationInfo', [$code]), 'invalide');
$esp = data(api('espaceChauffeur', [], $T)); t('espace chauffeur', $esp['tarif'] === 300 && $esp['de'] === 'Famille Benali', json_encode($esp));
erreurAttendue('le chauffeur ne voit pas la famille', api('getData', [], $T), 'réservé');
$i = data(api('inviter', ['maman@x.dz', 'ar', 'Maman', 'client'], $A)); t('membre invité', count($i['membres']) === 1);
preg_match('/invitation=([a-f0-9]+)/', end($MAIL_OUTBOX)['html'], $m);
$M = data(api('accepterInvitation', [$m[1], 'Maman', 'motdepasse4']))['token'];
t('le membre voit les données de la famille', count(data(api('getData', [], $M))['enfants']) === 1);
data(api('saveEnfant', [['Nom' => 'Sara']], $M)); t('le membre modifie les données de la famille', count(data(api('getData', [], $A))['enfants']) === 2);
erreurAttendue('un membre ne peut pas inviter', api('inviter', ['z@x.dz', 'fr', '', 'client'], $M), 'titulaire');
$ids = data(api('invitations', [], $A)); data(api('retirerMembre', [$ids['membres'][0]['ID']], $A));
erreurAttendue('membre retiré : session fermée', api('getData', [], $M), 'AUTH');

// ---- mot de passe : changement et oubli ----
erreurAttendue('ancien mot de passe faux', api('changerMotDePasse', ['faux', 'nouveaumdp1'], $A), 'incorrect');
$A2 = data(api('changerMotDePasse', ['motdepasse1', 'nouveaumdp1'], $A))['token'];
erreurAttendue('ancienne session fermée', api('getData', [], $A), 'AUTH'); t('nouvelle session valide', data(api('getData', [], $A2))['version'] === VERSION);
$MAIL_OUTBOX = [];
t('réinitialisation : réponse neutre', data(api('demanderReinit', ['inconnu@x.dz', 'fr']))['envoye'] === true && count($MAIL_OUTBOX) === 0);
data(api('demanderReinit', ['benali@x.dz', 'fr'])); t('e-mail de réinitialisation', count($MAIL_OUTBOX) === 1);
preg_match('/reinit=([a-f0-9]+)/', $MAIL_OUTBOX[0]['html'], $m);
$R = data(api('appliquerReinit', [$m[1], 'encoreunautre1']))['token']; t('réinitialisation appliquée', data(api('getData', [], $R))['version'] === VERSION);
erreurAttendue('lien à usage unique', api('appliquerReinit', [$m[1], 'encoreunautre2']), 'invalide');
$A = $R;

// ---- anciens hash Apps Script : reconnus puis modernisés ----
$sel = uuid_(); majCompte_(trouverParEmail_('haddad@x.dz')['ID'], ['Sel' => $sel, 'Hash' => hashMdp_($sel, 'motdepasse2')]);
$co = data(api('connexion', ['haddad@x.dz', 'motdepasse2'])); t('ancien hash accepté', $co['compte']['Email'] === 'haddad@x.dz');
t('hash modernisé à la connexion', trouverParEmail_('haddad@x.dz')['Hash'][0] === '$');

// ---- limitation des essais ----
for ($k = 0; $k < 5; $k++) api('connexion', ['haddad@x.dz', 'faux']);
erreurAttendue('blocage après 5 échecs', api('connexion', ['haddad@x.dz', 'motdepasse2']), 'Trop d\'essais');
cache_remove_('echecs_' . substr(sha_('haddad@x.dz'), 0, 16));

// ---- sauvegarde / restauration / flux agenda ----
$exp = data(api('exporterBase', [], $A)); t('export complet', $exp['app'] === 'darsy' && count($exp['tables']['Cours']) === 1);
data(api('viderBase', [], $A)); t('base vidée', data(api('getData', [], $A))['enfants'] === []);
$d = data(api('importerBase', [$exp], $A)); t('import : enfants et séances rétablis', count($d['enfants']) === 2 && count($d['seances']) === count($exp['tables']['Sessions']));
erreurAttendue('sauvegarde invalide refusée', api('importerBase', [['app' => 'x']], $A), 'pas une sauvegarde');
data(api('saveConfig', [['veille' => true, 'heureVeille' => '19:30']], $A));
$lien = data(api('lienAgenda', [], $A))['url'];
t('lien agenda', strpos($lien, 'https://api.test/index.php?ics=') === 0);
setTenant_(trouverParEmail_('benali@x.dz')); $ics = genererIcs_(); setTenant_(null);
t('flux .ics généré', strpos($ics, 'BEGIN:VCALENDAR') === 0 && strpos($ics, 'SUMMARY:📚') !== false && strpos($ics, 'TRIGGER:-PT') !== false);
erreurAttendue('heure de veille invalide', api('saveConfig', [['heureVeille' => '25:00']], $A), 'Heure invalide');

// ---- administration ----
$l = data(api('listerComptes', [], $adm)); t('liste des comptes', count($l) === 2);
$st = data(api('statistiques', [], $adm)); t('statistiques', $st['total'] === 2 && $st['actifs'] === 2);
$cid1 = trouverParEmail_('benali@x.dz')['ID'];
data(api('suspendreCompte', [$cid1], $adm));
erreurAttendue('compte suspendu : licence', api('getData', [], $A), 'LICENCE');
t('export libre malgré la suspension', data(api('exporterBase', [], $A))['app'] === 'darsy');
data(api('reactiverCompte', [$cid1], $adm)); t('compte réactivé', is_array(data(api('getData', [], $A))));
$sup = data(api('ouvrirSupport', [$cid1], $adm)); t('support : jeton et marque', $sup['compte']['support'] === true && data(api('moi', [], $sup['token']))['support'] === true);
data(api('prolongerCompte', [$cid1, 3], $adm)); t('abonnement prolongé', trouverParId_($cid1)['Expiration'] === addMonth_(aujourdhui_(), 3));
data(api('modifierCompte', [$cid1, ['Expiration' => '2000-01-01']], $adm));
erreurAttendue('abonnement expiré', api('getData', [], $A), 'expiré');
data(api('definirInscription', ['payante'], $adm));
$p = data(api('inscrire', [['Nom' => 'Famille Attente', 'Email' => 'attente@x.dz', 'MotDePasse' => 'motdepasse5']])); t('inscription payante : en attente', $p['statut'] === 'attente' && $p['token'] === '');
$ah = trouverParEmail_('attente@x.dz')['ID']; data(api('validerCompte', [$ah, 12, 2000], $adm)); t('compte validé', trouverParId_($ah)['Statut'] === 'actif');
data(api('definirInscription', ['fermee'], $adm)); erreurAttendue('inscriptions fermées', api('inscrire', [['Nom' => 'Zed', 'Email' => 'zed@x.dz', 'MotDePasse' => 'motdepasse6']]), 'fermées');
$mdp = data(api('reinitialiserMotDePasse', [$ah], $adm))['motDePasse']; t('mot de passe temporaire', strlen($mdp) === 12 && data(api('connexion', ['attente@x.dz', $mdp]))['compte']['Email'] === 'attente@x.dz');
data(api('supprimerCompte', [$ah, true], $adm)); t('compte supprimé : e-mail libéré', trouverParEmail_('attente@x.dz') === null);
t('journal tenu', count(data(api('journal', [20], $adm))) > 5);
t('interface admin servie à l\'admin', strlen(data(api('interfaceAdmin', [], $adm))['html']) > 1000);
erreurAttendue('interface admin refusée à un client', api('interfaceAdmin', [], $A), 'AUTH');

// ---- rappels par e-mail ----
data(api('modifierCompte', [$cid1, ['Expiration' => '']], $adm));
$tk = data(api('connexion', ['benali@x.dz', 'encoreunautre1']))['token'];
data(api('saveConfig', [['emailPere' => 'papa@x.dz', 'veille' => true, 'heureVeille' => '19:30', 'matin' => false]], $tk));
$demain = addDays_(fmt_(), 1);
$dem = data(api('getData', [], $tk)); $enf = $dem['enfants'][0]['ID'];
$c2 = data(api('saveCours', [['EnfantID' => $enf, 'Matiere' => 'Physique', 'Prof' => 'Nadia', 'PrixMois' => 1000, 'SeancesMois' => 4, 'Jours' => DAYS[jourSemaine_($demain)], 'Heure' => '10:00-11:30'], $demain], $tk))['cours'];
$MAIL_OUTBOX = []; $heureVeille = strtotime(fmt_() . ' 19:35:00');
$n = rappelsEmail_($heureVeille);
t('cron : rappel de la veille envoyé au parent', $n >= 1 && $MAIL_OUTBOX[0]['to'] === 'papa@x.dz' && strpos($MAIL_OUTBOX[0]['texte'], 'Physique') !== false, json_encode($MAIL_OUTBOX));
$MAIL_OUTBOX = []; t('cron : jamais deux fois le même rappel', rappelsEmail_($heureVeille) === 0 && !$MAIL_OUTBOX);
$MAIL_OUTBOX = []; t('cron : rien en dehors de l\'heure choisie', rappelsEmail_(strtotime(fmt_() . ' 12:00:00')) === 0);

// ---- démonstration ----
$MAIL_OUTBOX = [];
$dm = data(api('demo', []));
$dd = data(api('getData', [], $dm['token']));
t('démo : enfants, cours, séances et paiements fictifs', count($dd['enfants']) === 2 && count($dd['cours']) === 4 && count($dd['seances']) > 10 && count($dd['paiements']) === 3, count($dd['seances']) . ' séances');
t('démo : du passé fait et de l\'avenir prévu', count(array_filter($dd['seances'], fn($x) => $x['Statut'] === 'Faite')) > 0 && count(array_filter($dd['seances'], fn($x) => $x['Statut'] === 'Prévue' && $x['Date'] >= fmt_())) > 0);
erreurAttendue('démo : pas de changement de mot de passe', api('changerMotDePasse', ['x', 'NouveauMdp12345'], $dm['token']), 'démonstration');
erreurAttendue('démo : pas d\'invitation', api('inviter', ['a@b.dz'], $dm['token']), 'démonstration');
erreurAttendue('démo : pas d\'import', api('importerBase', [['app' => 'darsy', 'tables' => []]], $dm['token']), 'démonstration');
data(api('saveConfig', [['emailPere' => 'quelquun@x.dz', 'veille' => true, 'heureVeille' => '19:30']], $dm['token']));
$MAIL_OUTBOX = []; rappelsEmail_(strtotime(fmt_() . ' 19:35:00'));
t('démo : aucun e-mail envoyé à un tiers', !array_filter($MAIL_OUTBOX, fn($m) => $m['to'] === 'quelquun@x.dz'));
$dm2 = data(api('connexion', ['demo', 'demo']));
t('démo : identifiant « demo / demo » accepté', !empty($dm2['token']) && $dm2['compte']['Email'] === DEMO_EMAIL);
erreurAttendue('demo avec un autre mot de passe refusé', api('connexion', ['demo', 'autre']), 'incorrect');
data(api('saveEnfant', [['Nom' => 'Intrus']], $dm['token']));
props_set_('DEMO_JOUR', '2000-01-01'); majDemoNuit_();
$dd = data(api('getData', [], data(api('demo', []))['token']));
t('démo : remise à zéro quand la date change', count($dd['enfants']) === 2 && !array_filter($dd['enfants'], fn($e) => $e['Nom'] === 'Intrus'));
echo "\n", $ko ? "$ko échec(s), $ok réussis\n" : "Tous les tests passent ($ok)\n"; exit($ko ? 1 : 0);
