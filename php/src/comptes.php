<?php
/**
 * Darsy+ (PHP / MySQL) — comptes, connexion, inscription, licences et administration : équivalent de Comptes.gs.
 * Mots de passe : les comptes importés d'Apps Script gardent leur ancien hash (SHA-256 salé) jusqu'à la prochaine connexion,
 * où il est remplacé par un hash moderne (password_hash).
 */
const MODES_INSCRIPTION = ['gratuite', 'payante', 'fermee'];
const SESSION_JOURS = 30;
const MAX_ECHECS = 5, BLOCAGE_S = 15 * 60;
const MAX_INSCRIPTIONS_HEURE = 30;
const MAX_INVITES = 5, MAX_ENVOIS_HEURE = 20, REINIT_S = 3600, SUPPORT_JOURS = 30;
const APP_LIBRES_ = ['exporterBase']; // toujours permis, même abonnement suspendu : le client récupère ses données

function modeInscription_() { $m = props_get_('INSCRIPTION'); return in_array($m, MODES_INSCRIPTION, true) ? $m : 'payante'; }
function appUrl_() { return props_get_('APP_URL') ?: cfgApp_('app_url'); }

// ---------- Registre des comptes ----------
function compteDepuisLigne_($r) { $o = []; foreach (REG_COLS as $k) $o[$k] = $r[$k] ?? ''; return $o; }
function lireComptes_() { return array_map('compteDepuisLigne_', sql_('SELECT * FROM reg_comptes ORDER BY CreeLe, ID')->fetchAll()); }
function trouverParId_($id) {
    $r = sql_('SELECT * FROM reg_comptes WHERE ID=?', [(string)$id])->fetch();
    if (!$r) erreur_('Compte introuvable : ' . $id);
    return compteDepuisLigne_($r);
}
function trouverParEmail_($email) {
    $r = sql_("SELECT * FROM reg_comptes WHERE LOWER(TRIM(Email))=? AND Statut<>'supprime' LIMIT 1", [normEmail_($email)])->fetch();
    return $r ? compteDepuisLigne_($r) : null;
}
function ajouterCompte_($o) {
    $vals = []; foreach (REG_COLS as $k) $vals[] = array_key_exists($k, $o) ? valeurStockee_($o[$k]) : ($k === 'Jeton' ? '0' : '');
    sql_('INSERT INTO reg_comptes (' . implode(',', REG_COLS) . ') VALUES (' . implode(',', array_fill(0, count(REG_COLS), '?')) . ')', $vals);
}
function majCompte_($id, $patch) {
    trouverParId_($id);
    $set = []; $vals = [];
    foreach (REG_COLS as $k) if ($k !== 'ID' && array_key_exists($k, $patch)) { $set[] = "$k=?"; $vals[] = valeurStockee_($patch[$k]); }
    if ($set) { $vals[] = (string)$id; sql_('UPDATE reg_comptes SET ' . implode(',', $set) . ' WHERE ID=?', $vals); }
}
function journaliser_($action, $compteId = '', $detail = '') {
    try { sql_('INSERT INTO reg_journal (Date, Action, CompteID, Detail) VALUES (?,?,?,?)', [gmdate('Y-m-d\TH:i:s.000\Z'), $action, $compteId ?: '', $detail ?: '']); } catch (Throwable $e) { /* le journal ne bloque jamais */ }
}

// ---------- Mots de passe et sessions ----------
function hashMdp_($sel, $mdp) { return sha_($sel . ':' . $mdp); } // ancien format Apps Script (reconnu pour les comptes importés)
function hashNouveau_($mdp) { return password_hash(hash('sha256', (string)$mdp), PASSWORD_DEFAULT); }
function mdpValide_($c, $mdp) {
    $h = s_($c['Hash']); if ($h === '') return false;
    if ($h[0] === '$') return password_verify(hash('sha256', (string)$mdp), $h);
    return egal_(hashMdp_($c['Sel'], (string)$mdp), $h);
}
function verifierMdpFort_($m) {
    $m = s_($m);
    if (mb_strlen($m) < 8) erreur_('Mot de passe trop court (8 caractères minimum).');
    if (mb_strlen($m) > 100) erreur_('Mot de passe trop long.');
}
function signature_($payload) { return b64web_(hash_hmac('sha256', $payload, secret_(), true)); }
function creerToken_($c, $jours = null, $support = false) {
    $payload = implode('.', array_merge([$c['ID'], (int)(microtime(true) * 1000) + ($jours ?: SESSION_JOURS) * 864e5, $c['Jeton'] ?: '0'], $support ? ['S'] : []));
    return $payload . '~' . signature_($payload);
}
/** Retourne le compte lié au jeton, ou lève « AUTH: … » (le site renvoie alors à l'écran de connexion). */
function verifierToken_($token) {
    $bad = fn() => new RuntimeException('AUTH: session expirée, reconnecte-toi.');
    if (!$token || strpos((string)$token, '~') === false) throw $bad();
    [$payload, $sig] = explode('~', (string)$token, 2);
    if (!egal_($sig, signature_($payload))) throw $bad();
    $p = explode('.', $payload); $id = $p[0]; $exp = $p[1] ?? 0; $jeton = $p[2] ?? '0'; $mode = $p[3] ?? '';
    if (!((float)$exp > microtime(true) * 1000)) throw $bad();
    $r = sql_('SELECT * FROM reg_comptes WHERE ID=?', [$id])->fetch();
    if (!$r) throw $bad();
    $c = compteDepuisLigne_($r);
    if ($c['Statut'] === 'supprime' || s_($c['Jeton'] ?: '0') !== $jeton) throw $bad();
    return $mode === 'S' ? $c + ['_support' => true] : $c; // jeton « support » : ouvert par l'administrateur
}
function etatCompte_($c) {
    if ($c['Statut'] !== 'actif') return $c['Statut'];
    if ($c['Expiration'] && dateOnly_($c['Expiration']) < aujourdhui_()) return 'expire';
    return 'actif';
}
function proprio_($c) { return $c['ParentID'] ? trouverParId_($c['ParentID']) : $c; }
function etatEffectif_($c, $proprio = null) {
    if (!$c['ParentID']) return etatCompte_($c);
    if ($c['Statut'] !== 'actif') return $c['Statut'];
    $p = $proprio ?: proprio_($c);
    return $p['Statut'] === 'supprime' ? 'supprime' : etatCompte_($p);
}
function messageEtat_($etat, $c = null) {
    $m = [
        'attente' => "Ta demande de compte est en cours de validation. Tu seras prévenu dès qu'elle sera acceptée.",
        'suspendu' => 'Ton abonnement est suspendu. Contacte ton fournisseur Darsy+. Tu peux exporter tes données.',
        'expire' => "Ton abonnement a expiré" . ($c && $c['Expiration'] ? ' le ' . dateOnly_($c['Expiration']) : '') . '. Contacte ton fournisseur Darsy+. Tu peux exporter tes données.',
        'refuse' => 'Ta demande de compte a été refusée.', 'invite' => 'Invitation en attente.',
        'supprime' => 'Le compte principal est fermé. Contacte ton fournisseur Darsy+.', 'actif' => '',
    ];
    return $m[$etat] ?? '';
}
function vue_($c) {
    $o = []; foreach (REG_COLS as $k) if (!in_array($k, ['Sel', 'Hash', 'Jeton'], true)) $o[$k] = $c[$k];
    $o['Etat'] = $c['Role'] === 'admin' ? 'actif' : etatEffectif_($c);
    return $o;
}

// ---------- API publique ----------
function modeInscription() { return ['mode' => modeInscription_()]; }
/** `rester` : « Rester connecté » (30 jours) ; faux = session courte (1 jour). Absent (ancien site) = 30 jours. */
function connexion($email, $motDePasse, $rester = null) {
    if (strtolower(trim(s_($email))) === 'demo' && s_($motDePasse) === 'demo') return demo(); // identifiant de démonstration « demo / demo »
    $cle = 'echecs_' . substr(sha_(normEmail_($email)), 0, 16);
    if ((int)cache_get_($cle) >= MAX_ECHECS) erreur_("Trop d'essais : réessaie dans 15 minutes.");
    $c = trouverParEmail_($email);
    $faux = function () use ($cle, $c) {
        cache_put_($cle, (int)cache_get_($cle) + 1, BLOCAGE_S);
        journaliser_('connexion-refusee', $c ? $c['ID'] : '', '');
        return new RuntimeException('E-mail ou mot de passe incorrect.');
    };
    if (!$c || !$c['Hash']) throw $faux();
    if (!mdpValide_($c, s_($motDePasse))) throw $faux();
    cache_remove_($cle);
    $maj = ['DernierLogin' => gmdate('c')];
    if ($c['Hash'][0] !== '$') $maj['Hash'] = hashNouveau_($motDePasse); // ancien hash → hash moderne
    majCompte_($c['ID'], $maj);
    return ['token' => creerToken_($c, $rester === false ? 1 : SESSION_JOURS), 'compte' => vue_($c)];
}
function creerClasseur_($nom) { return 'sql'; } // l'espace de données est créé à la demande (lignes de t_* portant l'identifiant du compte)
function inscrire($o) {
    $o = $o ?: []; $mode = modeInscription_();
    if ($mode === 'fermee') erreur_('Les inscriptions sont fermées pour le moment.');
    $nom = trim(s_($o['Nom'] ?? '')); $email = normEmail_($o['Email'] ?? '');
    if (mb_strlen($nom) < 2 || mb_strlen($nom) > 80) erreur_('Nom obligatoire (2 à 80 caractères).');
    if (!emailValide_($email)) erreur_('E-mail invalide.');
    verifierMdpFort_($o['MotDePasse'] ?? '');
    $n = (int)cache_get_('insc_h');
    if ($n >= MAX_INSCRIPTIONS_HEURE) erreur_('Trop de demandes en ce moment, réessaie plus tard.');
    cache_put_('insc_h', $n + 1, 3600);
    if (trouverParEmail_($email)) erreur_('Un compte existe déjà avec cet e-mail.');
    $auto = $mode === 'gratuite';
    $c = ['ID' => id_(), 'Email' => $email, 'Nom' => $nom, 'Sel' => uuid_(), 'Hash' => hashNouveau_($o['MotDePasse']), 'Role' => 'client',
        'Statut' => $auto ? 'actif' : 'attente', 'Plan' => $auto ? 'gratuit' : 'payant', 'Expiration' => '', 'Prix' => 0,
        'SheetID' => $auto ? creerClasseur_($nom) : '', 'CreeLe' => gmdate('c'), 'Jeton' => '0'];
    ajouterCompte_($c);
    journaliser_($auto ? 'inscription-auto' : 'demande-compte', $c['ID'], $nom . ' <' . $email . '>');
    if (!$auto) prevenir_(props_get_('ADMIN_EMAIL'), 'Darsy+ : nouvelle demande de compte', $nom . ' (' . $email . ') demande un compte. Ouvre ton tableau de bord Darsy+ pour la valider.');
    $c = trouverParId_($c['ID']);
    return ['statut' => $c['Statut'], 'token' => $auto ? creerToken_($c) : '', 'compte' => vue_($c)];
}

// ---------- API d'un compte connecté ----------
function moi($compte) {
    $v = vue_($compte); $v['message'] = messageEtat_($v['Etat'], $compte);
    $p = proprio_($compte); $v['sujets'] = false; // les sujets (Google Drive) n'existent pas dans cette version
    if ($compte['ParentID']) { $v['membre'] = true; $v['de'] = $p['Nom']; $v['Plan'] = $p['Plan']; $v['Expiration'] = $p['Expiration']; $v['SheetID'] = $p['SheetID']; }
    $v['invitationsMax'] = MAX_INVITES;
    if ($compte['Role'] === 'chauffeur') $v['chauffeur'] = true;
    if (!empty($compte['_support'])) $v['support'] = true;
    return $v;
}
function renommer($compte, $nom) {
    refuserDemo_($compte);
    $nom = trim(preg_replace('/\s+/u', ' ', s_($nom)));
    if (mb_strlen($nom) < 2 || mb_strlen($nom) > 80) erreur_('Nom obligatoire (2 à 80 caractères).');
    majCompte_($compte['ID'], ['Nom' => $nom]);
    journaliser_('renommer', $compte['ID'], $nom);
    return moi(trouverParId_($compte['ID']) + (!empty($compte['_support']) ? ['_support' => true] : []));
}
function changerMotDePasse($compte, $ancien, $nouveau) {
    refuserDemo_($compte);
    verifierMdpFort_($nouveau);
    if (!$compte['Hash'] || !mdpValide_($compte, s_($ancien))) erreur_('Mot de passe actuel incorrect.');
    $jeton = s_((int)$compte['Jeton'] + 1);
    majCompte_($compte['ID'], ['Sel' => uuid_(), 'Hash' => hashNouveau_($nouveau), 'Jeton' => $jeton]);
    journaliser_('mot-de-passe', $compte['ID'], '');
    return ['token' => creerToken_(['Jeton' => $jeton] + $compte)];
}

// ---------- Invitations de la famille ----------
function exigerTitulaire_($c) { if ($c['Role'] !== 'client' || $c['ParentID']) erreur_('Seul le titulaire du compte peut inviter.'); }
function membresDe_($id) { return array_values(array_filter(lireComptes_(), fn($c) => s_($c['ParentID']) === s_($id) && $c['Statut'] !== 'supprime')); }
function vueMembre_($c) { return ['ID' => $c['ID'], 'Email' => $c['Email'], 'Nom' => $c['Nom'] ?: '', 'Statut' => $c['Statut'] === 'invite' ? 'invite' : 'actif', 'CreeLe' => $c['CreeLe'], 'Role' => $c['Role']]; }
function invitations($compte) {
    exigerTitulaire_($compte); $tous = membresDe_($compte['ID']);
    return ['max' => MAX_INVITES, 'membres' => array_map('vueMembre_', array_values(array_filter($tous, fn($c) => $c['Role'] !== 'chauffeur'))), 'chauffeurs' => array_map('vueMembre_', array_values(array_filter($tous, fn($c) => $c['Role'] === 'chauffeur')))];
}
function envoyerInvitation_($proprio, $membre, $langue) {
    $lien = appUrl_() . '?invitation=' . $membre['Invitation'];
    $m = emailInvitation_($proprio, $lien, $langue, $membre['Role']);
    try { envoyerMail_($membre['Email'], $m['sujet'], $m['texte'], $m['html'], $proprio['Email']); }
    catch (Throwable $e) { majCompte_($membre['ID'], ['Statut' => 'supprime', 'Invitation' => '']); erreur_("L'e-mail n'a pas pu être envoyé : " . $e->getMessage()); }
}
function inviter($compte, $email, $langue = 'fr', $nom = '', $role = 'client') {
    refuserDemo_($compte);
    $role = $role === 'chauffeur' ? 'chauffeur' : 'client';
    exigerTitulaire_($compte);
    if (etatCompte_($compte) !== 'actif') erreur_('Ton abonnement doit être actif pour inviter.');
    $email = normEmail_($email);
    if (!emailValide_($email)) erreur_('E-mail invalide.');
    if ($email === normEmail_($compte['Email'])) erreur_("C'est déjà ton adresse.");
    if (trouverParEmail_($email)) erreur_('Un compte existe déjà avec cet e-mail.');
    $deja = membresDe_($compte['ID']);
    $nbCh = count(array_filter($deja, fn($c) => $c['Role'] === 'chauffeur')); $nbCl = count($deja) - $nbCh;
    if ($role === 'chauffeur' ? $nbCh >= 2 : $nbCl >= MAX_INVITES) erreur_($role === 'chauffeur' ? 'Deux chauffeurs au maximum.' : 'Tu as atteint le maximum de ' . MAX_INVITES . ' invitations.');
    $cle = 'env_' . $compte['ID']; $n = (int)cache_get_($cle);
    if ($n >= MAX_ENVOIS_HEURE) erreur_("Trop d'invitations envoyées : réessaie plus tard.");
    cache_put_($cle, $n + 1, 3600);
    $m = ['ID' => id_(), 'Email' => $email, 'Nom' => mb_substr(trim(s_($nom)), 0, 80), 'Sel' => '', 'Hash' => '', 'Role' => $role, 'Statut' => 'invite', 'Plan' => $role === 'chauffeur' ? 'chauffeur' : 'invité',
        'ParentID' => $compte['ID'], 'Invitation' => substr(str_replace('-', '', uuid_() . uuid_()), 0, 40), 'CreeLe' => gmdate('c'), 'Jeton' => '0'];
    ajouterCompte_($m);
    envoyerInvitation_($compte, $m, $langue);
    journaliser_('invitation', $compte['ID'], $email);
    return invitations($compte);
}
function membreDe_($compte, $id) {
    exigerTitulaire_($compte);
    $m = trouver_(lireComptes_(), fn($x) => s_($x['ID']) === s_($id) && s_($x['ParentID']) === s_($compte['ID']) && $x['Statut'] !== 'supprime');
    if (!$m) erreur_('Invitation introuvable.');
    return $m;
}
function renvoyerInvitation($compte, $id, $langue = 'fr') {
    refuserDemo_($compte);
    $m = membreDe_($compte, $id);
    if ($m['Statut'] !== 'invite') erreur_('Cette personne a déjà accepté.');
    envoyerInvitation_($compte, $m, $langue);
    journaliser_('invitation-renvoyee', $compte['ID'], $m['Email']);
    return invitations($compte);
}
function retirerMembre($compte, $id) {
    refuserDemo_($compte);
    $m = membreDe_($compte, $id);
    majCompte_($m['ID'], ['Statut' => 'supprime', 'Invitation' => '', 'Jeton' => s_((int)$m['Jeton'] + 1)]);
    journaliser_('membre-retire', $compte['ID'], $m['Email']);
    return invitations($compte);
}
function trouverInvitation_($code) {
    $mauvais = fn() => new RuntimeException('Invitation invalide ou expirée.');
    $code = s_($code);
    if (strlen($code) < 20) throw $mauvais();
    $r = sql_("SELECT * FROM reg_comptes WHERE Statut='invite' AND Invitation=?", [$code])->fetch();
    if (!$r || !egal_($r['Invitation'], $code)) throw $mauvais();
    $m = compteDepuisLigne_($r);
    $pr = sql_('SELECT * FROM reg_comptes WHERE ID=?', [$m['ParentID']])->fetch();
    if (!$pr || $pr['Statut'] === 'supprime') throw $mauvais();
    return ['membre' => $m, 'proprio' => compteDepuisLigne_($pr)];
}
function invitationInfo($code) { $r = trouverInvitation_($code); return ['email' => $r['membre']['Email'], 'de' => $r['proprio']['Nom'], 'nom' => $r['membre']['Nom'] ?: '', 'role' => $r['membre']['Role']]; }
function accepterInvitation($code, $nom, $motDePasse, $rester = null) {
    $r = trouverInvitation_($code); $nom = trim(s_($nom));
    if (mb_strlen($nom) < 2 || mb_strlen($nom) > 80) erreur_('Nom obligatoire (2 à 80 caractères).');
    verifierMdpFort_($motDePasse);
    majCompte_($r['membre']['ID'], ['Nom' => $nom, 'Sel' => uuid_(), 'Hash' => hashNouveau_($motDePasse), 'Statut' => 'actif', 'Plan' => $r['membre']['Role'] === 'chauffeur' ? 'chauffeur' : 'famille', 'Invitation' => '', 'DernierLogin' => gmdate('c')]);
    $c = trouverParId_($r['membre']['ID']);
    journaliser_('invitation-acceptee', $r['proprio']['ID'], $c['Email']);
    return ['token' => creerToken_($c, $rester === false ? 1 : SESSION_JOURS), 'compte' => vue_($c)];
}

// ---------- Mot de passe oublié ----------
/** Public. Répond toujours pareil (ne révèle pas si l'e-mail existe) ; 3 demandes par heure et par e-mail. */
function demanderReinit($email, $langue = 'fr') {
    $e = normEmail_($email);
    if (!emailValide_($e)) erreur_('E-mail invalide.');
    $cle = 'reinitn_' . substr(sha_($e), 0, 16); $n = (int)cache_get_($cle);
    if ($n >= 3) erreur_('Trop de demandes : réessaie dans une heure.');
    cache_put_($cle, $n + 1, REINIT_S);
    $c = trouverParEmail_($e);
    if ($c && $c['Hash']) {
        $code = substr(str_replace('-', '', uuid_() . uuid_()), 0, 40);
        cache_put_('reinit_' . sha_($code), $c['ID'], REINIT_S);
        $m = emailReinit_(appUrl_() . '?reinit=' . $code, $langue);
        try { envoyerMail_($c['Email'], $m['sujet'], $m['texte'], $m['html']); } catch (Throwable $x) { /* l'envoi échoue : on ne le révèle pas */ }
        journaliser_('mdp-oublie', $c['ID'], '');
    }
    return ['envoye' => true];
}
function appliquerReinit($code, $motDePasse, $rester = null) {
    $mauvais = fn() => new RuntimeException('Lien invalide ou expiré : refais une demande.');
    $code = s_($code);
    if (strlen($code) < 20) throw $mauvais();
    $cle = 'reinit_' . sha_($code); $id = cache_get_($cle);
    if (!$id) throw $mauvais();
    $c0 = trouverParId_($id);
    if ($c0['Statut'] === 'supprime') throw $mauvais();
    verifierMdpFort_($motDePasse);
    majCompte_($c0['ID'], ['Sel' => uuid_(), 'Hash' => hashNouveau_($motDePasse), 'Jeton' => s_((int)$c0['Jeton'] + 1), 'DernierLogin' => gmdate('c')]);
    cache_remove_($cle); cache_remove_('echecs_' . substr(sha_(normEmail_($c0['Email'])), 0, 16));
    journaliser_('mdp-reinitialise-lien', $c0['ID'], '');
    $c = trouverParId_($c0['ID']);
    return ['token' => creerToken_($c, $rester === false ? 1 : SESSION_JOURS), 'compte' => vue_($c)];
}

// ---------- API administrateur ----------
function listerComptes() {
    $tous = lireComptes_();
    return array_map(fn($c) => vue_($c) + ['Membres' => count(array_filter($tous, fn($m) => s_($m['ParentID']) === s_($c['ID']) && $m['Statut'] !== 'supprime'))],
        array_values(array_filter($tous, fn($c) => $c['Statut'] !== 'supprime' && $c['Role'] === 'client' && !$c['ParentID'])));
}
function statistiques() {
    $cl = listerComptes(); $dans30 = gmdate('Y-m-d', time() + 30 * 86400);
    $n = fn($etat) => count(array_filter($cl, fn($c) => $c['Etat'] === $etat));
    return ['total' => count($cl), 'actifs' => $n('actif'), 'attente' => $n('attente'), 'suspendus' => $n('suspendu'), 'expires' => $n('expire'),
        'expirentBientot' => count(array_filter($cl, fn($c) => $c['Etat'] === 'actif' && $c['Expiration'] && dateOnly_($c['Expiration']) <= $dans30)),
        'revenuMensuel' => array_sum(array_map(fn($c) => num_($c['Prix']), array_filter($cl, fn($c) => $c['Etat'] === 'actif')))];
}
function parametres() { return ['inscription' => modeInscription_(), 'version' => VERSION]; }
function definirInscription($mode) {
    if (!in_array($mode, MODES_INSCRIPTION, true)) erreur_('Mode invalide.');
    props_set_('INSCRIPTION', $mode); journaliser_('inscription-mode', '', $mode);
    return parametres();
}
function clientParId_($id) { $c = trouverParId_($id); if ($c['Role'] !== 'client') erreur_('Opération réservée aux comptes clients.'); return $c; }
function creerCompte($o) {
    $o = $o ?: []; $nom = trim(s_($o['Nom'] ?? '')); $email = normEmail_($o['Email'] ?? '');
    if ($nom === '') erreur_('Nom obligatoire.');
    if (!emailValide_($email)) erreur_('E-mail invalide.');
    if (trouverParEmail_($email)) erreur_('Un compte existe déjà avec cet e-mail.');
    $mdp = !empty($o['MotDePasse']) ? (string)$o['MotDePasse'] : mdpTemporaire_();
    verifierMdpFort_($mdp);
    $c = ['ID' => id_(), 'Email' => $email, 'Nom' => $nom, 'Sel' => uuid_(), 'Hash' => hashNouveau_($mdp), 'Role' => 'client', 'Statut' => 'actif',
        'Plan' => $o['Plan'] ?? 'payant', 'Expiration' => dateOnly_($o['Expiration'] ?? ''), 'Prix' => num_($o['Prix'] ?? 0),
        'SheetID' => trim(s_($o['SheetID'] ?? '')) ?: creerClasseur_($nom), 'AgendaID' => trim(s_($o['AgendaID'] ?? '')), 'EcoleID' => trim(s_($o['EcoleID'] ?? '')),
        'Legacy' => !empty($o['Legacy']) ? '1' : '', 'Note' => s_($o['Note'] ?? ''), 'CreeLe' => gmdate('c'), 'Jeton' => '0'];
    ajouterCompte_($c);
    journaliser_('creation', $c['ID'], $nom);
    return ['compte' => vue_(trouverParId_($c['ID'])), 'motDePasse' => !empty($o['MotDePasse']) ? '' : $mdp];
}
function validerCompte($id, $mois, $prix) {
    $c = clientParId_($id);
    if ($c['Statut'] !== 'attente') erreur_("Ce compte n'est pas en attente.");
    $n = (int)round(num_($mois));
    if ($n < 0 || $n > 60) erreur_('Durée invalide (0 à 60 mois ; 0 = sans expiration).');
    $patch = ['Statut' => 'actif', 'Plan' => 'payant', 'Prix' => num_($prix), 'Expiration' => ''];
    if (!$c['SheetID']) $patch['SheetID'] = creerClasseur_($c['Nom']);
    if ($n > 0) $patch['Expiration'] = ajouterMois_(aujourdhui_(), $n);
    majCompte_($id, $patch); journaliser_('validation', $id, $n . ' mois');
    prevenir_($c['Email'], 'Darsy+ : ton compte est activé', 'Bonne nouvelle ' . $c['Nom'] . ', ton compte Darsy+ est activé. Tu peux te connecter avec ton e-mail et ton mot de passe.');
    return vue_(trouverParId_($id));
}
function refuserCompte($id) { $c = clientParId_($id); majCompte_($id, ['Statut' => 'refuse', 'Jeton' => s_((int)$c['Jeton'] + 1)]); journaliser_('refus', $id, ''); return vue_(trouverParId_($id)); }
function suspendreCompte($id) { clientParId_($id); majCompte_($id, ['Statut' => 'suspendu']); journaliser_('suspension', $id, ''); return vue_(trouverParId_($id)); }
function reactiverCompte($id) {
    $c = clientParId_($id);
    if (!$c['SheetID']) erreur_("Ce compte n'a pas d'espace de données : utilise « Valider ».");
    majCompte_($id, ['Statut' => 'actif']); journaliser_('reactivation', $id, '');
    return vue_(trouverParId_($id));
}
function prolongerCompte($id, $mois) {
    $n = (int)round(num_($mois));
    if (!($n >= 1 && $n <= 60)) erreur_('Durée invalide (1 à 60 mois).');
    $c = clientParId_($id); $auj = aujourdhui_();
    if (!$c['SheetID']) erreur_("Ce compte n'a pas d'espace de données : utilise « Valider ».");
    $base = ($c['Expiration'] && dateOnly_($c['Expiration']) > $auj) ? dateOnly_($c['Expiration']) : $auj;
    majCompte_($id, ['Expiration' => ajouterMois_($base, $n), 'Statut' => 'actif']); journaliser_('prolongation', $id, $n . ' mois');
    return vue_(trouverParId_($id));
}
function modifierCompte($id, $patch) {
    clientParId_($id); $p = [];
    foreach (['Nom', 'Email', 'Plan', 'Prix', 'Expiration', 'AgendaID', 'EcoleID', 'Note'] as $k) if (is_array($patch) && array_key_exists($k, $patch)) $p[$k] = $patch[$k];
    if (isset($p['Email'])) {
        $p['Email'] = normEmail_($p['Email']);
        if (!emailValide_($p['Email'])) erreur_('E-mail invalide.');
        $autre = trouverParEmail_($p['Email']);
        if ($autre && s_($autre['ID']) !== s_($id)) erreur_('Un compte existe déjà avec cet e-mail.');
    }
    if (isset($p['Expiration'])) $p['Expiration'] = dateOnly_($p['Expiration']);
    majCompte_($id, $p); journaliser_('modification', $id, implode(',', array_keys($p)));
    return vue_(trouverParId_($id));
}
function reinitialiserMotDePasse($id) {
    $c = clientParId_($id); $mdp = mdpTemporaire_();
    majCompte_($id, ['Sel' => uuid_(), 'Hash' => hashNouveau_($mdp), 'Jeton' => s_((int)$c['Jeton'] + 1)]); journaliser_('mdp-reinitialise', $id, '');
    return ['motDePasse' => $mdp];
}
/** Support : l'administrateur ouvre n'importe quel compte client, sans connaître son mot de passe et sans restriction. Seul un journal d'audit est conservé. */
function ouvrirSupport($id) {
    $c = clientParId_($id);
    journaliser_('support-ouvert', $c['ID'], "par l'administrateur");
    return ['token' => creerToken_($c, SUPPORT_JOURS, true), 'compte' => vue_($c) + ['support' => true]];
}
/** Suppression douce : compte fermé (l'e-mail redevient libre). Si demandé, les données de la famille sont effacées. */
function supprimerCompte($id, $effacerDonnees = false) {
    $c = clientParId_($id);
    majCompte_($id, ['Statut' => 'supprime', 'Jeton' => s_((int)$c['Jeton'] + 1)]);
    if ($effacerDonnees) supprimerDonneesFamille_($id);
    journaliser_('suppression', $id, $effacerDonnees ? 'données effacées' : 'données conservées');
    return true;
}
function journal($limite = 100) {
    $r = sql_('SELECT Date, Action, CompteID, Detail FROM reg_journal ORDER BY n DESC LIMIT ' . max(1, min(1000, (int)$limite ?: 100)))->fetchAll();
    return array_map(fn($x) => ['Date' => $x['Date'], 'Action' => $x['Action'], 'CompteID' => $x['CompteID'], 'Detail' => $x['Detail']], $r);
}
/** L'interface d'administration n'est envoyée QU'À l'administrateur connecté (le fichier n'est jamais servi directement). */
function interfaceAdmin() {
    $f = __DIR__ . '/../admin/Admin.html';              // déploiement : dossier unique (admin/ dans php/)
    if (!is_file($f)) $f = __DIR__ . '/../../admin/Admin.html';  // dépôt : admin/ à côté de php/
    if (!is_file($f)) erreur_('Admin.html introuvable : copie le dossier admin/ dans le dossier du serveur.');
    return ['html' => file_get_contents($f)];
}

// ---------- Aiguillage des appels ----------
const PUBLIC_FNS = ['modeInscription', 'demo', 'connexion', 'inscrire', 'invitationInfo', 'accepterInvitation', 'demanderReinit', 'appliquerReinit'];
const POST_SEULEMENT = ['connexion', 'inscrire', 'changerMotDePasse', 'accepterInvitation', 'appliquerReinit']; // jamais de mot de passe dans une URL
const CHAUFFEUR_FNS = ['espaceChauffeur'];
const COMPTE_FNS = ['moi', 'renommer', 'changerMotDePasse', 'invitations', 'inviter', 'renvoyerInvitation', 'retirerMembre'];
const ADMIN_FNS = ['listerComptes', 'statistiques', 'parametres', 'definirInscription', 'creerCompte', 'validerCompte', 'refuserCompte', 'suspendreCompte',
    'reactiverCompte', 'prolongerCompte', 'modifierCompte', 'reinitialiserMotDePasse', 'ouvrirSupport', 'supprimerCompte', 'journal', 'interfaceAdmin'];

/** Traite un appel d'API ; renvoie le tableau JSON { ok, data } ou { ok:false, error }. */
function repondre_($api, $args, $token, $viaPost) {
    try {
        $args = is_array($args) ? array_values($args) : [];
        $api = s_($api);
        if (in_array($api, POST_SEULEMENT, true) && !$viaPost) erreur_('Requête refusée.');
        if (in_array($api, PUBLIC_FNS, true)) return ['ok' => true, 'data' => $api(...$args)];
        $compte = verifierToken_($token);
        if (in_array($api, COMPTE_FNS, true)) return ['ok' => true, 'data' => $api($compte, ...$args)];
        if ($compte['Role'] === 'chauffeur') {
            if (!in_array($api, CHAUFFEUR_FNS, true)) erreur_('AUTH: accès réservé à la famille.');
            $proprioC = proprio_($compte);
            if (etatEffectif_($compte, $proprioC) !== 'actif') erreur_('LICENCE: ' . messageEtat_(etatEffectif_($compte, $proprioC), $compte));
            setTenant_($proprioC);
            try { return ['ok' => true, 'data' => $api($compte, ...$args)]; } finally { setTenant_(null); }
        }
        if (in_array($api, ADMIN_FNS, true)) {
            if ($compte['Role'] !== 'admin') erreur_("AUTH: accès réservé à l'administrateur.");
            return ['ok' => true, 'data' => $api(...$args)];
        }
        if (!isset(apiFns_()[$api])) erreur_('Action API inconnue : ' . $api);
        if ($compte['Role'] !== 'client') erreur_('AUTH: cette action est réservée aux comptes clients.');
        $proprio = proprio_($compte); // un membre invité travaille dans les données de son titulaire
        $etat = etatEffectif_($compte, $proprio);
        if ($etat !== 'actif' && empty($compte['_support']) && (!in_array($api, APP_LIBRES_, true) || !$proprio['SheetID'])) erreur_('LICENCE: ' . messageEtat_($etat, $compte));
        if (!empty($compte['_support']) && preg_match('/^(save|delete|restore|regler|reporter|supprimer|sync|resync)/', $api)) journaliser_('support-action', $compte['ID'], $api);
        setTenant_($proprio);
        try { return ['ok' => true, 'data' => $api(...$args)]; } finally { setTenant_(null); }
    } catch (Throwable $err) {
        if (!($err instanceof RuntimeException)) { error_log('Darsy+ : ' . $err); return ['ok' => false, 'error' => 'Erreur du serveur.']; }
        return ['ok' => false, 'error' => $err->getMessage()];
    }
}

// ---------- Installation (tools/install.php) ----------
function installer($adminEmail, $adminMotDePasse) {
    if (!emailValide_($adminEmail)) erreur_('Adresse e-mail administrateur invalide.');
    if (mb_strlen((string)$adminMotDePasse) < 10) erreur_("Mot de passe administrateur : 10 caractères minimum.");
    secret_();
    props_set_('ADMIN_EMAIL', normEmail_($adminEmail));
    if (!props_get_('INSCRIPTION')) props_set_('INSCRIPTION', 'payante');
    $adm = trouver_(lireComptes_(), fn($c) => $c['Role'] === 'admin');
    $hash = hashNouveau_($adminMotDePasse);
    if ($adm) majCompte_($adm['ID'], ['Email' => normEmail_($adminEmail), 'Sel' => uuid_(), 'Hash' => $hash, 'Jeton' => s_((int)$adm['Jeton'] + 1)]);
    else ajouterCompte_(['ID' => id_(), 'Email' => normEmail_($adminEmail), 'Nom' => 'Administrateur', 'Sel' => uuid_(), 'Hash' => $hash, 'Role' => 'admin', 'Statut' => 'actif', 'Plan' => 'admin', 'CreeLe' => gmdate('c'), 'Jeton' => '0']);
    return 'Administrateur prêt : ' . $adminEmail . '.';
}
