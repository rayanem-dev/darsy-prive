<?php
/**
 * Rappels par e-mail (remplace les alertes Google Agenda). À lancer toutes les 15 minutes par le « cron » de l'hébergement :
 *   toutes les 15 minutes (étoile, barre oblique, 15) : php /chemin/vers/php/cron.php
 * Pour chaque famille active :
 *  - « la veille » (réglage veille, à l'heure heureVeille) : séances de demain, aux parents ; trajets de demain, au chauffeur ;
 *  - « le matin » (réglage matin, vers 7 h) : séances du jour, aux parents.
 * Chaque envoi n'a lieu qu'une fois (mémorisé dans reg_cache). Le flux .ics (lienAgenda) reste l'alternative sans e-mail.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/src/boot.php';
rappelsEmail_(time());
majDemoNuit_();
