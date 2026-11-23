<?php
/** Rappels par e-mail (utilisés par cron.php). */

/** Envoie les rappels dus à l'instant `$maintenant` (horodatage) ; renvoie le nombre d'e-mails envoyés. */
function rappelsEmail_($maintenant) {
    $n = 0;
    foreach (lireComptes_() as $c) {
        if ($c['Role'] !== 'client' || $c['ParentID'] || etatCompte_($c) !== 'actif' || estDemo_($c)) continue;
        setTenant_($c);
        try {
            $cfg = getConfig(); $auj = fmt_($maintenant); $demain = addDays_($auj, 1); $min = (int)date('G', $maintenant) * 60 + (int)date('i', $maintenant);
            $parents = uniq_([trim($cfg['emailPere']), trim($cfg['emailMere'])]);
            [$hv, $mv] = array_map('intval', explode(':', $cfg['heureVeille'])); $dv = $hv * 60 + $mv;
            if ($cfg['veille'] && $min >= $dv && $min < $dv + 15) {
                $cle = 'veille_' . $c['ID'] . '_' . $auj;
                if (!cache_get_($cle)) {
                    cache_put_($cle, '1', 90000);
                    $l = lignesSeances_($demain);
                    if ($l && $parents) foreach ($parents as $p) { envoyerMail_($p, '📚 Darsy+ — séances de demain', "Séances de demain ($demain) :\n\n" . implode("\n", $l)); $n++; }
                    if ($cfg['emailChauffeur']) { $t = lignesTrajets_($demain); if ($t) { envoyerMail_($cfg['emailChauffeur'], '🚕 Darsy+ — trajets de demain', "Trajets de demain ($demain) :\n\n" . implode("\n", $t)); $n++; } }
                }
            }
            if ($cfg['matin'] && $min >= 7 * 60 && $min < 7 * 60 + 15) {
                $cle = 'matin_' . $c['ID'] . '_' . $auj;
                if (!cache_get_($cle)) {
                    cache_put_($cle, '1', 90000);
                    $l = lignesSeances_($auj);
                    if ($l && $parents) foreach ($parents as $p) { envoyerMail_($p, "📚 Darsy+ — séances d'aujourd'hui", "Séances d'aujourd'hui ($auj) :\n\n" . implode("\n", $l)); $n++; }
                }
            }
        } catch (Throwable $e) { journaliser_('rappel-erreur', $c['ID'], $e->getMessage()); }
        finally { setTenant_(null); }
    }
    return $n;
}
function lignesSeances_($date) {
    $l = [];
    foreach (groupesAVenir_(3) as $g) if ($g['date'] === $date) {
        $enfants = read_('Enfants');
        $noms = uniq_(array_map(fn($x) => (trouver_($enfants, fn($e) => s_($e['ID']) === s_($x['c']['EnfantID'])) ?: ['Nom' => ''])['Nom'], $g['items']));
        $c = $g['items'][0]['c']; $lieu = trim(s_($c['Lieu']));
        $l[] = sprintf('%02d:%02d-%02d:%02d  %s — %s%s%s', $g['m'][1], $g['m'][2], $g['m'][3], $g['m'][4], implode(' & ', $noms), $c['Matiere'], trim(s_($c['Prof'])) ? ' (' . trim($c['Prof']) . ')' : '', $lieu ? ' · ' . $lieu : '');
    }
    return $l;
}
function lignesTrajets_($date) {
    return array_map(fn($t) => $t['heure'] . '  ' . implode(' & ', $t['enfants']) . ($t['lieu'] ? ' · ' . $t['lieu'] : ''),
        array_values(array_filter(trajetsChauffeur_($date, $date), fn($t) => !$t['manque'])));
}
