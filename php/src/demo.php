<?php
/**
 * Démonstration en un clic : un compte fictif « demo » rempli de données relatives à la date du jour.
 * Remise à zéro automatique : les données sont régénérées dès que la date change (donc chaque nuit) ; cron.php le fait aussi.
 * Le compte de démo n'envoie aucun e-mail, ne peut ni changer de mot de passe ni inviter, ni envoyer de photos.
 */
const DEMO_EMAIL = 'demo@darsy.demo';

function estDemo_($c) { return $c && strtolower(s_($c['Email'] ?? '')) === DEMO_EMAIL; }
function refuserDemo_($c) { if (estDemo_($c)) erreur_('Indisponible dans la démonstration.'); }
/** Vrai si le compte actif (setTenant_) est celui de la démo : sert à bloquer les e-mails. */
function tenantDemo_() { global $CTX; return $CTX && $CTX['id'] !== '' && $CTX['id'] === s_(props_get_('DEMO_ID')); }

function compteDemo_() {
    $c = trouverParEmail_(DEMO_EMAIL);
    if ($c) return $c;
    $id = id_();
    ajouterCompte_(['ID' => $id, 'Email' => DEMO_EMAIL, 'Nom' => 'Famille Benali (démo)', 'Sel' => uuid_(), 'Hash' => hashNouveau_(bin2hex(random_bytes(16))),
        'Role' => 'client', 'Statut' => 'actif', 'Plan' => 'gratuit', 'Expiration' => '', 'Prix' => 0, 'SheetID' => 'sql', 'CreeLe' => gmdate('c'), 'Jeton' => '0']);
    props_set_('DEMO_ID', $id);
    return trouverParId_($id);
}

/** Remplit (ou remet à zéro) l'espace de la démo avec des données fictives centrées sur aujourd'hui. */
function remplirDemo_($c) {
    $auj = fmt_();
    setTenant_($c);
    foreach (['Enfants', 'Cours', 'Sessions', 'Versements', 'Ecole', 'ChauffeurPaie', 'Config'] as $t) viderTable_($t);
    $yanis = id_(); $lina = id_();
    append_('Enfants', ['ID' => $yanis, 'Nom' => 'Yanis']);
    append_('Enfants', ['ID' => $lina, 'Nom' => 'Lina']);
    $debut = addDays_($auj, -(jourSemaine_($auj) + 14)); // dimanche d'il y a 2 à 3 semaines : il y a du passé et de l'avenir
    $cours = [
        ['EnfantID' => $yanis, 'Matiere' => 'Mathématiques', 'Prof' => 'M. Karim', 'PrixMois' => 4000, 'SeancesMois' => 8, 'Jours' => 'Lun,Mer', 'Heure' => '16:30-18:00', 'Lieu' => 'Centre Al Amel', 'Chauffeur' => 1],
        ['EnfantID' => $yanis, 'Matiere' => 'Physique', 'Prof' => 'Mme Nadia', 'PrixMois' => 3000, 'SeancesMois' => 4, 'Jours' => 'Sam', 'Heure' => '10:00-11:30', 'Lieu' => 'Chez le prof'],
        ['EnfantID' => $lina, 'Matiere' => 'Anglais', 'Prof' => 'Mme Samira', 'PrixMois' => 2500, 'SeancesMois' => 8, 'Jours' => 'Dim,Mar', 'Heure' => '17:00-18:00', 'Lieu' => 'Centre Al Amel', 'Chauffeur' => 1],
        ['EnfantID' => $lina, 'Matiere' => 'Arabe (cours du soir)', 'Prof' => 'Cheikh Omar', 'PrixMois' => 0, 'SeancesMois' => 4, 'Jours' => 'Jeu', 'Heure' => '18:00-19:00', 'Lieu' => 'Mosquée du quartier', 'TarifLibre' => 1],
    ];
    $ids = [];
    foreach ($cours as $o) { $d = saveCours($o, $debut); $ids[] = end($d['cours'])['ID']; }
    // Le passé est « fait » (une absence pour l'exemple) ; l'avenir reste « prévu ».
    $i = 0;
    foreach (read_('Sessions') as $s) {
        if ($s['Date'] < $auj && $s['Statut'] === 'Prévue') { update_('Sessions', $s['ID'], ['Statut' => (++$i % 7 === 0) ? 'Ratée' : 'Faite']); }
    }
    // Trajets du chauffeur : les plus anciens sont confirmés, les récents restent « à confirmer ».
    foreach (read_('Sessions') as $s) if ($s['Statut'] === 'Faite' && $s['Date'] < addDays_($auj, -3) && in_array($s['CoursID'], [$ids[0], $ids[2]], true)) update_('Sessions', $s['ID'], ['Trajet' => 'oui']);
    // Paiements : Maths et Anglais réglés, Physique non réglé (pour voir « reste à payer »), Arabe : geste de remerciement.
    savePaiement(['CoursID' => $ids[0], 'Date' => $debut, 'Mois' => $debut, 'Montant' => 4000, 'Mode' => 'Espèces']);
    savePaiement(['CoursID' => $ids[2], 'Date' => $debut, 'Mois' => $debut, 'Montant' => 2500, 'Mode' => 'Virement']);
    savePaiement(['CoursID' => $ids[3], 'Date' => $debut, 'Mois' => $debut, 'Montant' => 500, 'Mode' => 'Espèces', 'Note' => 'Geste de remerciement']);
    saveConfig(['veille' => true, 'matin' => true, 'heureVeille' => '20:00', 'tarifTrajet' => 300]);
    props_set_('DEMO_JOUR', $auj);
    inval_('Sessions');
}

/** Public : ouvre la démonstration (crée le compte si besoin, remet les données à zéro si la date a changé). */
function demo() {
    $n = (int)cache_get_('demo_h');
    if ($n >= 300) erreur_('Trop de demandes en ce moment, réessaie plus tard.');
    cache_put_('demo_h', $n + 1, 3600);
    $c = compteDemo_();
    avecVerrou_(function () use ($c) { if (props_get_('DEMO_JOUR') !== fmt_()) remplirDemo_($c); });
    setTenant_(null);
    return ['token' => creerToken_($c, 1), 'compte' => vue_($c)];
}

/** Appelé par cron.php : remet la démo à zéro dès que la date a changé. */
function majDemoNuit_() {
    $c = trouverParEmail_(DEMO_EMAIL);
    if ($c && props_get_('DEMO_JOUR') !== fmt_()) avecVerrou_(function () use ($c) { remplirDemo_($c); });
}
