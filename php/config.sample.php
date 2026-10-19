<?php
// Copier ce fichier en config.php (jamais versionné) et remplir les valeurs.
return [
    'db_dsn'   => 'mysql:host=localhost;dbname=darsy;charset=utf8mb4',
    'db_user'  => 'darsy',
    'db_pass'  => '',
    'timezone' => 'Africa/Algiers',                // fuseau des dates (équivalent du fuseau du script Apps Script)
    'app_url'  => 'https://rayanem-dev.github.io/darsy/', // site public (liens des e-mails, icônes)
    'public_url' => '',                            // URL de ce dossier (photos, flux agenda), ex. https://mon-site.dz/darsy-api/ ; vide = déduite de la requête
    'mail_from' => 'Darsy+ <no-reply@mon-site.dz>', // expéditeur des e-mails (domaine de l'hébergement conseillé)
    'cors_origins' => ['https://rayanem-dev.github.io'], // sites autorisés à appeler l'API ; ['*'] = tous
    'secret'   => '',                              // chaîne aléatoire longue (signature des sessions) ; générée par tools/install.php si vide
];
