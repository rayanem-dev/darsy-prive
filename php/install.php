<?php
/**
 * Page d'installation (à ouvrir UNE fois dans le navigateur : https://…/api/install.php).
 * Crée les tables, la clé secrète et le compte administrateur, puis SE SUPPRIME.
 * Une fois un administrateur créé, elle refuse de s'exécuter (et tente de se supprimer encore).
 * Prérequis : api/config.php déjà en place (accès à la base).
 */
require __DIR__ . '/src/boot.php';
header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store');
header('X-Robots-Tag: noindex');

function page_($titre, $corps) {
    echo '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Installation Darsy+</title>'
       . '<style>body{font:16px system-ui,sans-serif;background:#f4f5fb;margin:0;padding:24px;color:#1c1f33}main{max-width:420px;margin:8vh auto;background:#fff;border-radius:14px;padding:24px;box-shadow:0 4px 24px #0001}'
       . 'h1{font-size:1.3rem;margin:0 0 14px}label{display:block;margin:12px 0 4px;font-weight:600}input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #c9cde6;border-radius:8px;font:inherit}'
       . 'button{margin-top:18px;width:100%;padding:12px;border:0;border-radius:8px;background:#3b5bdb;color:#fff;font:inherit;font-weight:700;cursor:pointer}.err{color:#b42318}.ok{color:#067647}</style></head><body><main><h1>'
       . htmlspecialchars($titre) . '</h1>' . $corps . '</main></body></html>';
    exit;
}
function supprimer_() { @unlink(__FILE__); return !is_file(__FILE__); }

try {
    pdo_();
} catch (Throwable $e) {
    page_('Base de données inaccessible', '<p class="err">Vérifie <code>api/config.php</code> (db_dsn, db_user, db_pass).</p>');
}

$dejaInstalle = false;
try { $dejaInstalle = (bool)sql_("SELECT 1 FROM reg_comptes WHERE Role='admin' LIMIT 1")->fetch(); } catch (Throwable $e) { /* tables pas encore créées */ }
if ($dejaInstalle) {
    $s = supprimer_();
    page_('Déjà installé', '<p>Darsy+ est déjà installé.</p><p>' . ($s ? 'Cette page a été supprimée.' : 'Supprime le fichier <code>api/install.php</code> du serveur.') . '</p><p><a href="../">Ouvrir Darsy+</a></p>');
}

$erreur = '';
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
    $email = trim((string)($_POST['email'] ?? ''));
    $mdp = (string)($_POST['mdp'] ?? '');
    if ($mdp !== (string)($_POST['mdp2'] ?? '')) $erreur = 'Les deux mots de passe sont différents.';
    else {
        try {
            foreach (preg_split('/;\s*\n/', file_get_contents(__DIR__ . '/schema.sql')) as $q) {
                $q = trim(preg_replace('/^--.*$/m', '', $q));
                if ($q !== '') pdo_()->exec($q);
            }
            installer($email, $mdp);
            $s = supprimer_();
            page_('Installation terminée', '<p class="ok">Administrateur créé : ' . htmlspecialchars($email) . '.</p><p>' . ($s ? 'Cette page a été supprimée.' : 'Supprime maintenant le fichier <code>api/install.php</code> du serveur.') . '</p>'
                . '<p>Reste à planifier <code>cron.php</code> (toutes les 15 minutes) pour les rappels.</p><p><a href="../">Ouvrir Darsy+</a></p>');
        } catch (Throwable $e) { $erreur = $e->getMessage(); }
    }
}
page_('Installation de Darsy+',
    ($erreur ? '<p class="err">' . htmlspecialchars($erreur) . '</p>' : '<p>Crée le compte administrateur. Les tables sont créées automatiquement.</p>')
    . '<form method="post" autocomplete="off"><label>E-mail administrateur</label><input name="email" type="email" required value="' . htmlspecialchars((string)($_POST['email'] ?? '')) . '">'
    . '<label>Mot de passe (10 caractères minimum)</label><input name="mdp" type="password" minlength="10" required>'
    . '<label>Confirmer le mot de passe</label><input name="mdp2" type="password" minlength="10" required><button>Installer</button></form>');
