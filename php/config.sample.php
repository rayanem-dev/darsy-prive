<?php
// Copier ce fichier en config.php (jamais versionné) et remplir les valeurs.
return [
    'db_dsn'   => 'mysql:host=localhost;dbname=darsy;charset=utf8mb4',
    'db_user'  => 'darsy',
    'db_pass'  => '',
    'timezone' => 'Africa/Algiers',                // fuseau des dates (équivalent du fuseau du script Apps Script)
    'app_url'  => 'https://darsy.jawladev.com/',     // adresse du site (liens et icônes des e-mails)
    'public_url' => '',                            // URL de ce dossier (photos, flux agenda), ex. https://darsy.jawladev.com/api/ ; vide = déduite de la requête (recommandé)
    'mail_from' => 'Darsy+ <no-reply@mon-site.dz>', // expéditeur des e-mails (domaine de l'hébergement conseillé)
    'cors_origins' => [],                          // site et API sont sur le même domaine : rien à autoriser ; ['*'] = tous
    'secret'   => '',                              // chaîne aléatoire longue (signature des sessions) ; générée par tools/install.php si vide
];
