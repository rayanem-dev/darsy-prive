<?php
/**
 * Darsy+ (PHP / MySQL) — point d'entrée unique, même protocole que le Web App Apps Script :
 *   GET  index.php?api=NomDeLaFonction&args=[...JSON...]&t=JETON
 *   POST index.php  (corps JSON {api, args, t}, Content-Type text/plain : pas de préflight CORS)
 * Réponse : {"ok":true,"data":...} ou {"ok":false,"error":"..."}.
 * Autres : index.php?ics=ID.JETON (flux agenda d'une famille), index.php?health=1.
 */
require __DIR__ . '/src/boot.php';

$origins = cfgApp_('cors_origins');
$origine = $_SERVER['HTTP_ORIGIN'] ?? '';
if (in_array('*', $origins, true)) header('Access-Control-Allow-Origin: *');
elseif ($origine !== '' && in_array($origine, $origins, true)) { header('Access-Control-Allow-Origin: ' . $origine); header('Vary: Origin'); }
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('X-Content-Type-Options: nosniff');
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { http_response_code(204); exit; }

function json_out_($o) {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($o, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE | JSON_PARTIAL_OUTPUT_ON_ERROR);
    exit;
}

try {
    if (isset($_GET['health'])) json_out_(['ok' => true, 'app' => 'darsy-php', 'version' => VERSION]);

    if (isset($_GET['ics'])) {
        [$id, $jeton] = array_pad(explode('.', (string)$_GET['ics'], 2), 2, '');
        $c = sql_("SELECT * FROM reg_comptes WHERE ID=? AND Role='client' AND ParentID=''", [$id])->fetch();
        if (!$c || !egal_(icsJeton_($id), $jeton) || etatCompte_(compteDepuisLigne_($c)) !== 'actif') { http_response_code(404); echo 'Flux introuvable.'; exit; }
        setTenant_(compteDepuisLigne_($c));
        header('Content-Type: text/calendar; charset=utf-8');
        header('Content-Disposition: inline; filename="darsy.ics"');
        echo genererIcs_(); exit;
    }

    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        $corps = file_get_contents('php://input', false, null, 0, 12 * 1024 * 1024);
        $b = json_decode((string)$corps, true);
        if (!is_array($b)) json_out_(['ok' => false, 'error' => 'Requête invalide.']);
        json_out_(repondre_($b['api'] ?? '', $b['args'] ?? [], $b['t'] ?? '', true));
    }
    if (isset($_GET['api'])) {
        $args = isset($_GET['args']) ? json_decode((string)$_GET['args'], true) : [];
        json_out_(repondre_($_GET['api'], is_array($args) ? $args : [], $_GET['t'] ?? '', false));
    }
    json_out_(['ok' => true, 'app' => 'Darsy+', 'version' => VERSION]);
} catch (Throwable $e) {
    error_log('Darsy+ : ' . $e);
    http_response_code(500);
    json_out_(['ok' => false, 'error' => 'Erreur du serveur.']);
}
