<?php
/** E-mails (équivalent MailApp) : mail() de PHP, ou la boîte d'envoi en mémoire quand DARSY_TEST est défini. */
function envoyerMail_($to, $sujet, $texte, $html = null, $replyTo = null) {
    if (tenantDemo_()) return true; // la démonstration n'envoie jamais d'e-mail
    $to = trim((string)$to);
    if ($to === '' || preg_match('/[\r\n]/', $to . $sujet)) erreur_('Adresse e-mail invalide.');
    if (defined('DARSY_TEST')) { $GLOBALS['MAIL_OUTBOX'][] = compact('to', 'sujet', 'texte', 'html', 'replyTo'); return true; }
    $de = cfgApp_('mail_from') ?: 'Darsy+ <no-reply@' . preg_replace('/^www\./', '', $_SERVER['HTTP_HOST'] ?? 'localhost') . '>';
    $h = ['MIME-Version: 1.0', 'From: ' . $de];
    if ($replyTo && !preg_match('/[\r\n]/', $replyTo)) $h[] = 'Reply-To: ' . $replyTo;
    if ($html) {
        $b = 'darsy_' . bin2hex(random_bytes(8));
        $h[] = 'Content-Type: multipart/alternative; boundary="' . $b . '"';
        $corps = "--$b\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($texte))
            . "--$b\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($html)) . "--$b--";
    } else { $h[] = 'Content-Type: text/plain; charset=UTF-8'; $h[] = 'Content-Transfer-Encoding: base64'; $corps = chunk_split(base64_encode($texte)); }
    if (!@mail($to, '=?UTF-8?B?' . base64_encode($sujet) . '?=', $corps, implode("\r\n", $h))) erreur_("L'e-mail n'a pas pu être envoyé.");
    return true;
}
/** Envoi facultatif : n'échoue jamais (notifications). */
function prevenir_($dest, $sujet, $corps) { try { if ($dest) envoyerMail_($dest, $sujet, $corps); } catch (Throwable $e) { /* e-mail facultatif */ } }

function textes_() { static $t = null; return $t ??= require __DIR__ . '/textes.php'; }
function modeleMail_($t, $lien, $langue, $titreCorps, $bouton, $aide, $pied, $lienTexte = null) {
    $al = $t['dir'] === 'rtl' ? 'right' : 'left'; $lg = in_array($langue, ['fr', 'ar', 'en'], true) ? $langue : 'fr';
    $icone = cfgApp_('app_url') . 'icon-192.png';
    return '<!DOCTYPE html><html lang="' . $lg . '" dir="' . $t['dir'] . '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>'
        . '<body style="margin:0;padding:0;background:#f5f6fa;font-family:Arial,Helvetica,sans-serif;color:#1f2430;">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f6fa;"><tr><td align="center" style="padding:18px 8px;">'
        . '<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;">'
        . '<tr><td align="center" style="background:#3b5bdb;background-image:linear-gradient(135deg,#3b5bdb,#7048e8);padding:26px 24px;color:#ffffff;">'
        . '<img src="' . $icone . '" width="64" height="64" alt="Darsy+" style="display:block;margin:0 auto 10px;border-radius:16px;border:0;">'
        . '<div style="font-size:22px;font-weight:bold;">' . $t['titre'] . '</div></td></tr>'
        . '<tr><td style="padding:24px 26px 8px;font-size:15px;line-height:1.6;text-align:' . $al . ';">' . $titreCorps . '</td></tr>'
        . '<tr><td align="center" style="padding:14px 26px 6px;"><a href="' . $lien . '" style="display:inline-block;background:#3b5bdb;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 30px;border-radius:12px;">' . $bouton . '</a>'
        . ($aide ? '<div style="font-size:12.5px;color:#6b7385;margin-top:10px;">' . $aide . '</div>' : '') . '</td></tr>'
        . '<tr><td style="padding:16px 26px 24px;font-size:12px;line-height:1.6;color:#6b7385;text-align:' . $al . ';border-top:1px solid #eceef5;">' . ($lienTexte ? $lienTexte . '<br>' : '')
        . '<a href="' . $lien . '" style="color:#3b5bdb;word-break:break-all;">' . $lien . '</a><br><br>' . $pied . '</td></tr>'
        . '</table></td></tr></table></body></html>';
}
function emailInvitation_($proprio, $lien, $langue, $role) {
    $T = textes_(); $base = $T['TEXTES_INVITATION'][$langue] ?? $T['TEXTES_INVITATION']['fr'];
    $t = $role === 'chauffeur' ? array_merge($base, $T['TEXTES_CHAUFFEUR'][$langue] ?? $T['TEXTES_CHAUFFEUR']['fr']) : $base;
    $nom = echapperHtml_($proprio['Nom']); $r = fn($s) => str_replace('{n}', $nom, $s);
    $html = modeleMail_($t, $lien, $langue, $r($t['p1']) . '<br><br>' . $t['p2'], $t['bouton'], $t['aide'], $r($t['pied']), $t['lien']);
    $texte = strip_tags(str_replace('{n}', $proprio['Nom'], $t['p1'])) . "\n\n" . $t['p2'] . "\n\n" . $t['bouton'] . ' : ' . $lien . "\n\n" . str_replace('{n}', $proprio['Nom'], $t['pied']);
    return ['sujet' => str_replace('{n}', $proprio['Nom'], $t['sujet']), 'html' => $html, 'texte' => $texte];
}
function emailReinit_($lien, $langue) {
    $T = textes_()['TEXTES_REINIT']; $t = $T[$langue] ?? $T['fr'];
    return ['sujet' => $t['sujet'], 'html' => modeleMail_($t, $lien, $langue, $t['p'], $t['bouton'], '', $t['pied']), 'texte' => strip_tags($t['p']) . "\n\n" . $lien . "\n\n" . $t['pied']];
}
