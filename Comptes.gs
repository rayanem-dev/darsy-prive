/**
 * Darsy+ — COMPTES, CONNEXION, INSCRIPTION, LICENCES ET ADMINISTRATION (serveur unique).
 *
 * Un seul déploiement Apps Script (celui du propriétaire) sert tout le monde :
 *  - le propriétaire se connecte en « admin » et gère les comptes ;
 *  - chaque client se connecte avec son e-mail + mot de passe et ne voit QUE son classeur Google Sheets
 *    (un classeur séparé par client, créé automatiquement) ;
 *  - un nouveau venu s'inscrit : compte créé tout seul si l'inscription est « gratuite »,
 *    ou demande en attente de validation si elle est « payante ».
 *
 * MISE EN SERVICE : remplir le bloc INSTALL ci-dessous, lancer installer() UNE fois, puis EFFACER les mots de passe.
 */

const INSTALL = {
  adminEmail: '',
  adminMotDePasse: '',          // 10 caractères minimum
  famille: { email: '', motDePasse: '' } // facultatif : migre la famille d'origine en compte client n°1 (ses données ne bougent pas)
};

const REG_COLS = ['ID', 'Email', 'Nom', 'Sel', 'Hash', 'Role', 'Statut', 'Plan', 'Expiration', 'Prix', 'SheetID', 'AgendaID', 'EcoleID', 'Legacy', 'Note', 'CreeLe', 'DernierLogin', 'Version', 'Jeton', 'ParentID', 'Invitation'];
const JOURNAL_COLS = ['Date', 'Action', 'CompteID', 'Detail'];
const MODES_INSCRIPTION = ['gratuite', 'payante', 'fermee'];
const SESSION_JOURS = 30;
const MAX_ECHECS = 5, BLOCAGE_S = 15 * 60;
const MAX_INSCRIPTIONS_HEURE = 30;
const APP_LIBRES_ = ['exporterBase']; // toujours permis, même abonnement suspendu : le client récupère ses données

let REG_SS_ = null;

// ---------- Aides générales ----------
function hex_(bytes) { return bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join(''); }
function sha_(s) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)); }
function egal_(a, b) { // comparaison à durée constante
  a = String(a); b = String(b);
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
function props_() { return PropertiesService.getScriptProperties(); }
function cache_() { return CacheService.getScriptCache(); }
function aujourdhui_() { return Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd'); }
function mdpTemporaire_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 12); }
function emailValide_(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e)) && String(e).length <= 120; }
function normEmail_(e) { return String(e || '').trim().toLowerCase(); }
function secret_() {
  let s = props_().getProperty('SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props_().setProperty('SECRET', s); }
  return s;
}
function modeInscription_() { const m = props_().getProperty('INSCRIPTION'); return MODES_INSCRIPTION.indexOf(m) >= 0 ? m : 'payante'; }

// ---------- Registre des comptes (classeur du propriétaire) ----------
function registre_() {
  if (REG_SS_) return REG_SS_;
  let id = props_().getProperty('REGISTRE_ID'), ss;
  if (id) ss = SpreadsheetApp.openById(id);
  else { ss = SpreadsheetApp.create('Darsy+ — comptes (privé)'); props_().setProperty('REGISTRE_ID', ss.getId()); }
  [['Comptes', REG_COLS], ['Journal', JOURNAL_COLS]].forEach(([n, cols]) => {
    if (!ss.getSheetByName(n)) {
      const s = ss.insertSheet(n);
      s.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
      s.setFrozenRows(1);
      s.getRange(1, 1, s.getMaxRows(), cols.length).setNumberFormat('@');
    }
  });
  const sc = ss.getSheetByName('Comptes'), h = sc.getRange(1, 1, 1, REG_COLS.length).getValues()[0];
  REG_COLS.forEach((k, i) => { if (h[i] !== k) sc.getRange(1, i + 1).setValue(k).setFontWeight('bold'); }); // colonnes ajoutées plus tard
  return (REG_SS_ = ss);
}
function lireComptes_() {
  const v = registre_().getSheetByName('Comptes').getDataRange().getValues();
  v.shift();
  return v.filter(r => r[0] !== '').map(r => {
    const o = {};
    REG_COLS.forEach((k, i) => { o[k] = (r[i] instanceof Date) ? Utilities.formatDate(r[i], 'UTC', 'yyyy-MM-dd') : r[i]; });
    return o;
  });
}
function trouverParId_(id) {
  const c = lireComptes_().find(x => String(x.ID) === String(id));
  if (!c) throw new Error('Compte introuvable : ' + id);
  return c;
}
function trouverParEmail_(email) {
  const e = normEmail_(email);
  return lireComptes_().find(x => x.Statut !== 'supprime' && normEmail_(x.Email) === e) || null;
}
function ajouterCompte_(o) { registre_().getSheetByName('Comptes').appendRow(REG_COLS.map(k => o[k] === undefined ? '' : o[k])); }
function majCompte_(id, patch) {
  const s = registre_().getSheetByName('Comptes');
  const v = s.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) {
    if (String(v[i][0]) === String(id)) {
      REG_COLS.forEach((k, j) => { if (k !== 'ID' && patch[k] !== undefined) s.getRange(i + 1, j + 1).setValue(patch[k]); });
      cache_().remove('cpt_' + id);
      return;
    }
  }
  throw new Error('Compte introuvable : ' + id);
}
function journaliser_(action, compteId, detail) {
  try { registre_().getSheetByName('Journal').appendRow([new Date().toISOString(), action, compteId || '', detail || '']); } catch (e) { /* le journal ne bloque jamais */ }
}
function prevenir_(destinataire, sujet, corps) {
  try { if (destinataire) MailApp.sendEmail(destinataire, sujet, corps); } catch (e) { /* e-mail facultatif */ }
}

// ---------- Mots de passe et sessions ----------
function hashMdp_(sel, mdp) { return sha_(sel + ':' + mdp); }
function verifierMdpFort_(m) {
  m = String(m || '');
  if (m.length < 8) throw new Error('Mot de passe trop court (8 caractères minimum).');
  if (m.length > 100) throw new Error('Mot de passe trop long.');
}
function creerToken_(c, jours, support) {
  const payload = [c.ID, Date.now() + (jours || SESSION_JOURS) * 864e5, c.Jeton || '0'].concat(support ? ['S'] : []).join('.');
  return payload + '~' + Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_()));
}
/** Retourne le compte lié au jeton, ou lève « AUTH: … » (le site renvoie alors à l'écran de connexion). */
function verifierToken_(token) {
  const bad = () => new Error('AUTH: session expirée, reconnecte-toi.');
  if (!token || String(token).indexOf('~') < 0) throw bad();
  const [payload, sig] = String(token).split('~');
  const attendu = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_()));
  if (!egal_(sig, attendu)) throw bad();
  const [id, exp, jeton, mode] = payload.split('.');
  if (!(Number(exp) > Date.now())) throw bad();
  let c = null;
  const enCache = cache_().get('cpt_' + id);
  if (enCache) c = JSON.parse(enCache);
  else {
    c = lireComptes_().find(x => String(x.ID) === String(id));
    if (c) cache_().put('cpt_' + id, JSON.stringify(c), 120);
  }
  if (!c || c.Statut === 'supprime' || String(c.Jeton || '0') !== String(jeton)) throw bad();
  return mode === 'S' ? Object.assign({}, c, { _support: true }) : c; // jeton « support » : ouvert par l'administrateur
}
/** État effectif d'un compte client : actif | attente | suspendu | refuse | expire. */
function etatCompte_(c) {
  if (c.Statut !== 'actif') return c.Statut;
  if (c.Expiration && String(c.Expiration).slice(0, 10) < aujourdhui_()) return 'expire';
  return 'actif';
}
/** Titulaire d'un compte : lui-même, ou (pour un membre invité) le compte qui l'a invité. */
function proprio_(c) { return c.ParentID ? trouverParId_(c.ParentID) : c; }
/** État d'un compte ; un membre invité suit l'abonnement de son titulaire. */
function etatEffectif_(c, proprio) {
  if (!c.ParentID) return etatCompte_(c);
  if (c.Statut !== 'actif') return c.Statut;
  const p = proprio || proprio_(c);
  return p.Statut === 'supprime' ? 'supprime' : etatCompte_(p);
}
function messageEtat_(etat, c) {
  return {
    attente: 'Ta demande de compte est en cours de validation. Tu seras prévenu dès qu\'elle sera acceptée.',
    suspendu: 'Ton abonnement est suspendu. Contacte ton fournisseur Darsy+. Tu peux exporter tes données.',
    expire: 'Ton abonnement a expiré' + (c && c.Expiration ? ' le ' + String(c.Expiration).slice(0, 10) : '') + '. Contacte ton fournisseur Darsy+. Tu peux exporter tes données.',
    refuse: 'Ta demande de compte a été refusée.',
    invite: 'Invitation en attente.',
    supprime: 'Le compte principal est fermé. Contacte ton fournisseur Darsy+.',
    actif: ''
  }[etat] || '';
}
function vue_(c) {
  const o = {};
  REG_COLS.forEach(k => { if (k !== 'Sel' && k !== 'Hash' && k !== 'Jeton') o[k] = c[k]; });
  o.Etat = c.Role === 'admin' ? 'actif' : etatEffectif_(c);
  return o;
}

// ---------- API publique ----------
function modeInscription() { return { mode: modeInscription_() }; }

/** `rester` : « Rester connecté » (30 jours) ; faux = session courte (1 jour). Absent (ancien site) = 30 jours. */
function connexion(email, motDePasse, rester) {
  const cle = 'echecs_' + sha_(normEmail_(email)).slice(0, 16);
  if (Number(cache_().get(cle) || 0) >= MAX_ECHECS) throw new Error('Trop d\'essais : réessaie dans 15 minutes.');
  const c = trouverParEmail_(email);
  const faux = () => {
    cache_().put(cle, String(Number(cache_().get(cle) || 0) + 1), BLOCAGE_S);
    journaliser_('connexion-refusee', c ? c.ID : '', '');
    return new Error('E-mail ou mot de passe incorrect.');
  };
  if (!c || !c.Hash) throw faux();
  if (!egal_(hashMdp_(c.Sel, String(motDePasse || '')), c.Hash)) throw faux();
  cache_().remove(cle);
  majCompte_(c.ID, { DernierLogin: new Date().toISOString() });
  return { token: creerToken_(c, rester === false ? 1 : SESSION_JOURS), compte: vue_(c) };
}

function inscrire(o) {
  o = o || {};
  const mode = modeInscription_();
  if (mode === 'fermee') throw new Error('Les inscriptions sont fermées pour le moment.');
  const nom = String(o.Nom || '').trim();
  const email = normEmail_(o.Email);
  if (nom.length < 2 || nom.length > 80) throw new Error('Nom obligatoire (2 à 80 caractères).');
  if (!emailValide_(email)) throw new Error('E-mail invalide.');
  verifierMdpFort_(o.MotDePasse);
  const n = Number(cache_().get('insc_h') || 0);
  if (n >= MAX_INSCRIPTIONS_HEURE) throw new Error('Trop de demandes en ce moment, réessaie plus tard.');
  cache_().put('insc_h', String(n + 1), 3600);
  if (trouverParEmail_(email)) throw new Error('Un compte existe déjà avec cet e-mail.');
  const sel = Utilities.getUuid();
  const auto = mode === 'gratuite';
  const c = {
    ID: Utilities.getUuid().slice(0, 8), Email: email, Nom: nom, Sel: sel, Hash: hashMdp_(sel, o.MotDePasse), Role: 'client',
    Statut: auto ? 'actif' : 'attente', Plan: auto ? 'gratuit' : 'payant', Expiration: '', Prix: 0,
    SheetID: auto ? creerClasseur_(nom) : '', AgendaID: '', EcoleID: '', Legacy: '', Note: '', CreeLe: new Date().toISOString(), DernierLogin: '', Version: '', Jeton: '0'
  };
  ajouterCompte_(c);
  journaliser_(auto ? 'inscription-auto' : 'demande-compte', c.ID, nom + ' <' + email + '>');
  if (!auto) prevenir_(props_().getProperty('ADMIN_EMAIL'), 'Darsy+ : nouvelle demande de compte', nom + ' (' + email + ') demande un compte. Ouvre ton tableau de bord Darsy+ pour la valider.');
  return { statut: c.Statut, token: auto ? creerToken_(c) : '', compte: vue_(c) };
}

function creerClasseur_(nom) {
  const ss = SpreadsheetApp.create('Darsy+ — ' + nom);
  const id = ss.getId();
  setTenant_({ SheetID: id });
  Object.keys(SHEETS).forEach(sh_); // crée les onglets avec leurs en-têtes
  setTenant_(null);
  return id;
}

// ---------- API d'un compte connecté ----------
function moi(compte) {
  const v = vue_(compte);
  v.message = messageEtat_(v.Etat, compte);
  const p = proprio_(compte);
  v.sujets = String(p.Legacy) === '1';
  if (compte.ParentID) { v.membre = true; v.de = p.Nom; v.Plan = p.Plan; v.Expiration = p.Expiration; v.SheetID = p.SheetID; }
  v.invitationsMax = MAX_INVITES;
  if (compte.Role === 'chauffeur') v.chauffeur = true;
  if (compte._support) v.support = true;
  return v;
}
/** Le titulaire (ou un membre, ou le chauffeur) change le nom affiché de son compte (ex. le nom de la famille). */
function renommer(compte, nom) {
  nom = String(nom || '').trim().replace(/\s+/g, ' ');
  if (nom.length < 2 || nom.length > 80) throw new Error('Nom obligatoire (2 à 80 caractères).');
  majCompte_(compte.ID, { Nom: nom });
  journaliser_('renommer', compte.ID, nom);
  return moi(Object.assign({}, trouverParId_(compte.ID), compte._support ? { _support: true } : {}));
}
function changerMotDePasse(compte, ancien, nouveau) {
  verifierMdpFort_(nouveau);
  if (!compte.Hash || !egal_(hashMdp_(compte.Sel, String(ancien || '')), compte.Hash)) throw new Error('Mot de passe actuel incorrect.');
  const sel = Utilities.getUuid(), jeton = String(Number(compte.Jeton || 0) + 1);
  majCompte_(compte.ID, { Sel: sel, Hash: hashMdp_(sel, nouveau), Jeton: jeton });
  journaliser_('mot-de-passe', compte.ID, '');
  return { token: creerToken_(Object.assign({}, compte, { Jeton: jeton })) };
}


// ---------- Invitations de la famille (jusqu'à 5 personnes, même classeur) ----------
const MAX_INVITES = 5;
const MAX_ENVOIS_HEURE = 20;
function appUrl_() { return props_().getProperty('APP_URL') || 'https://rayanem-dev.github.io/darsy/'; }
function echapperHtml_(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function exigerTitulaire_(c) { if (c.Role !== 'client' || c.ParentID) throw new Error('Seul le titulaire du compte peut inviter.'); }
function membresDe_(id) { return lireComptes_().filter(c => String(c.ParentID) === String(id) && c.Statut !== 'supprime'); }
function vueMembre_(c) { return { ID: c.ID, Email: c.Email, Nom: c.Nom || '', Statut: c.Statut === 'invite' ? 'invite' : 'actif', CreeLe: c.CreeLe, Role: c.Role }; }
function invitations(compte) {
  exigerTitulaire_(compte);
  const tous = membresDe_(compte.ID);
  return { max: MAX_INVITES, membres: tous.filter(c => c.Role !== 'chauffeur').map(vueMembre_), chauffeurs: tous.filter(c => c.Role === 'chauffeur').map(vueMembre_) };
}
const TEXTES_INVITATION = {
  fr: { dir: 'ltr', sujet: n => n + ' t\'invite à rejoindre sa famille sur Darsy+', titre: 'Tu es invité(e) 🎉',
    p1: n => '<b>' + n + '</b> t\'invite à rejoindre sa famille sur <b>Darsy+</b>, l\'appli qui suit les cours particuliers des enfants : séances, paiements et rappels.',
    p2: 'Avec ton accès, tu vois les mêmes séances et les mêmes paiements, et tu peux cocher les séances faites.',
    bouton: 'Accepter l\'invitation', aide: 'Le lien ouvre une page où tu choisis ton mot de passe.', lien: 'Si le bouton ne marche pas, copie ce lien dans ton navigateur :', pied: n => 'Si tu ne connais pas ' + n + ', ignore simplement ce message.' },
  ar: { dir: 'rtl', sujet: n => n + ' يدعوك للانضمام إلى عائلته على Darsy+', titre: '🎉 أنت مدعو',
    p1: n => '<b>' + n + '</b> يدعوك للانضمام إلى عائلته على <b>Darsy+</b>، التطبيق الذي يتابع الدروس الخصوصية للأطفال: الحصص والمدفوعات والتذكيرات.',
    p2: 'بحسابك سترى نفس الحصص ونفس المدفوعات ويمكنك تأشير الحصص المنجزة.',
    bouton: 'قبول الدعوة', aide: 'يفتح الرابط صفحة تختار فيها كلمة المرور.', lien: 'إذا لم يعمل الزر انسخ هذا الرابط في متصفحك:', pied: n => 'إذا كنت لا تعرف ' + n + ' فتجاهل هذه الرسالة.' },
  en: { dir: 'ltr', sujet: n => n + ' invites you to join their family on Darsy+', titre: 'You are invited 🎉',
    p1: n => '<b>' + n + '</b> invites you to join their family on <b>Darsy+</b>, the app that tracks the children\'s private lessons: lessons, payments and reminders.',
    p2: 'With your access you see the same lessons and payments, and you can tick off completed lessons.',
    bouton: 'Accept the invitation', aide: 'The link opens a page where you choose your password.', lien: 'If the button does not work, copy this link into your browser:', pied: n => 'If you do not know ' + n + ', simply ignore this message.' }
};
const TEXTES_CHAUFFEUR = {
  fr: { sujet: n => n + ' te donne accès à tes trajets sur Darsy+', titre: 'Ton espace chauffeur 🚕',
    p1: n => '<b>' + n + '</b> te donne accès à ton espace <b>chauffeur</b> sur <b>Darsy+</b>.',
    p2: 'Tu y vois les trajets à faire (heure, prénom, lieu), ce que tu vas gagner cette semaine et si tu as été payé. Tu ne vois rien d\'autre.' },
  ar: { sujet: n => n + ' يمنحك الوصول إلى رحلاتك على Darsy+', titre: '🚕 فضاء السائق الخاص بك',
    p1: n => '<b>' + n + '</b> يمنحك الوصول إلى فضاء <b>السائق</b> على <b>Darsy+</b>.',
    p2: 'سترى فيه الرحلات المطلوبة (الوقت والاسم والمكان) وما ستكسبه هذا الأسبوع وهل تم دفع مستحقاتك. لن ترى أي شيء آخر.' },
  en: { sujet: n => n + ' gives you access to your trips on Darsy+', titre: 'Your driver space 🚕',
    p1: n => '<b>' + n + '</b> gives you access to your <b>driver</b> space on <b>Darsy+</b>.',
    p2: 'You see the trips to do (time, first name, place), what you will earn this week and whether you have been paid. Nothing else.' }
};
/** E-mail d'invitation en HTML (mise en page par tableaux, couleurs de Darsy+). */
function emailInvitation_(proprio, lien, langue, role) {
  const base = TEXTES_INVITATION[langue] || TEXTES_INVITATION.fr,
    t = role === 'chauffeur' ? Object.assign({}, base, TEXTES_CHAUFFEUR[langue] || TEXTES_CHAUFFEUR.fr) : base, nom = echapperHtml_(proprio.Nom), al = t.dir === 'rtl' ? 'right' : 'left';
  const html = '<!DOCTYPE html><html lang="' + (TEXTES_INVITATION[langue] ? langue : 'fr') + '" dir="' + t.dir + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>'
    + '<body style="margin:0;padding:0;background:#f5f6fa;font-family:Arial,Helvetica,sans-serif;color:#1f2430;">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f6fa;"><tr><td align="center" style="padding:18px 8px;">'
    + '<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;">'
    + '<tr><td align="center" style="background:#3b5bdb;background-image:linear-gradient(135deg,#3b5bdb,#7048e8);padding:26px 24px;color:#ffffff;">'
    + '<img src="' + appUrl_() + 'icon-192.png" width="64" height="64" alt="Darsy+" style="display:block;margin:0 auto 10px;border-radius:16px;border:0;">'
    + '<div style="font-size:22px;font-weight:bold;">' + t.titre + '</div></td></tr>'
    + '<tr><td style="padding:24px 26px 8px;font-size:15px;line-height:1.6;text-align:' + al + ';">' + t.p1(nom) + '<br><br>' + t.p2 + '</td></tr>'
    + '<tr><td align="center" style="padding:14px 26px 6px;"><a href="' + lien + '" style="display:inline-block;background:#3b5bdb;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 30px;border-radius:12px;">' + t.bouton + '</a>'
    + '<div style="font-size:12.5px;color:#6b7385;margin-top:10px;">' + t.aide + '</div></td></tr>'
    + '<tr><td style="padding:16px 26px 24px;font-size:12px;line-height:1.6;color:#6b7385;text-align:' + al + ';border-top:1px solid #eceef5;">' + t.lien + '<br><a href="' + lien + '" style="color:#3b5bdb;word-break:break-all;">' + lien + '</a><br><br>' + t.pied(nom) + '</td></tr>'
    + '</table></td></tr></table></body></html>';
  const texte = t.p1(proprio.Nom).replace(/<[^>]+>/g, '') + '\n\n' + t.p2 + '\n\n' + t.bouton + ' : ' + lien + '\n\n' + t.pied(proprio.Nom);
  return { sujet: t.sujet(proprio.Nom), html: html, texte: texte };
}
/** À lancer UNE fois depuis l'éditeur Apps Script (▶ Exécuter) : déclenche l'écran d'autorisation Google pour l'envoi d'e-mails
 *  (invitations, notifications de demande de compte) et envoie un e-mail de test à l'administrateur. */
function autoriserMail() {
  const e = props_().getProperty('ADMIN_EMAIL');
  if (!e) throw new Error('Lance d\'abord installer().');
  MailApp.sendEmail(e, 'Darsy+ : envoi d\'e-mails autorisé', 'Les invitations de famille et les notifications peuvent maintenant partir. Quota restant aujourd\'hui : ' + MailApp.getRemainingDailyQuota());
  return 'E-mail de test envoyé à ' + e;
}
function envoyerInvitation_(proprio, membre, langue) {
  const lien = appUrl_() + '?invitation=' + membre.Invitation;
  const m = emailInvitation_(proprio, lien, langue, membre.Role);
  try {
    MailApp.sendEmail({ to: membre.Email, subject: m.sujet, htmlBody: m.html, body: m.texte, name: 'Darsy+', replyTo: proprio.Email });
  } catch (e) {
    majCompte_(membre.ID, { Statut: 'supprime', Invitation: '' });
    throw new Error('L\'e-mail n\'a pas pu être envoyé : ' + String((e && e.message) || e));
  }
}
function inviter(compte, email, langue, nom, role) {
  role = role === 'chauffeur' ? 'chauffeur' : 'client';
  exigerTitulaire_(compte);
  if (etatCompte_(compte) !== 'actif') throw new Error('Ton abonnement doit être actif pour inviter.');
  email = normEmail_(email);
  if (!emailValide_(email)) throw new Error('E-mail invalide.');
  if (email === normEmail_(compte.Email)) throw new Error('C\'est déjà ton adresse.');
  if (trouverParEmail_(email)) throw new Error('Un compte existe déjà avec cet e-mail.');
  const deja = membresDe_(compte.ID);
  if (role === 'chauffeur' ? deja.filter(c => c.Role === 'chauffeur').length >= 2 : deja.filter(c => c.Role !== 'chauffeur').length >= MAX_INVITES) throw new Error(role === 'chauffeur' ? 'Deux chauffeurs au maximum.' : 'Tu as atteint le maximum de ' + MAX_INVITES + ' invitations.');
  const cle = 'env_' + compte.ID, n = Number(cache_().get(cle) || 0);
  if (n >= MAX_ENVOIS_HEURE) throw new Error('Trop d\'invitations envoyées : réessaie plus tard.');
  cache_().put(cle, String(n + 1), 3600);
  const m = { ID: Utilities.getUuid().slice(0, 8), Email: email, Nom: String(nom || '').trim().slice(0, 80), Sel: '', Hash: '', Role: role, Statut: 'invite', Plan: role === 'chauffeur' ? 'chauffeur' : 'invité', ParentID: compte.ID,
    Invitation: (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 40), CreeLe: new Date().toISOString(), Jeton: '0' };
  ajouterCompte_(m);
  envoyerInvitation_(compte, m, langue);
  journaliser_('invitation', compte.ID, email);
  return invitations(compte);
}
function membreDe_(compte, id) {
  exigerTitulaire_(compte);
  const m = lireComptes_().find(x => String(x.ID) === String(id) && String(x.ParentID) === String(compte.ID) && x.Statut !== 'supprime');
  if (!m) throw new Error('Invitation introuvable.');
  return m;
}
function renvoyerInvitation(compte, id, langue) {
  const m = membreDe_(compte, id);
  if (m.Statut !== 'invite') throw new Error('Cette personne a déjà accepté.');
  envoyerInvitation_(compte, m, langue);
  journaliser_('invitation-renvoyee', compte.ID, m.Email);
  return invitations(compte);
}
function retirerMembre(compte, id) {
  const m = membreDe_(compte, id);
  majCompte_(m.ID, { Statut: 'supprime', Invitation: '', Jeton: String(Number(m.Jeton || 0) + 1) });
  journaliser_('membre-retire', compte.ID, m.Email);
  return invitations(compte);
}
function trouverInvitation_(code) {
  const mauvais = () => new Error('Invitation invalide ou expirée.');
  code = String(code || '');
  if (code.length < 20) throw mauvais();
  const tous = lireComptes_();
  const m = tous.find(x => x.Statut === 'invite' && x.Invitation && egal_(x.Invitation, code));
  if (!m) throw mauvais();
  const p = tous.find(x => String(x.ID) === String(m.ParentID));
  if (!p || p.Statut === 'supprime') throw mauvais();
  return { membre: m, proprio: p };
}
function invitationInfo(code) { const r = trouverInvitation_(code); return { email: r.membre.Email, de: r.proprio.Nom, nom: r.membre.Nom || '', role: r.membre.Role }; }
function accepterInvitation(code, nom, motDePasse, rester) {
  const r = trouverInvitation_(code);
  nom = String(nom || '').trim();
  if (nom.length < 2 || nom.length > 80) throw new Error('Nom obligatoire (2 à 80 caractères).');
  verifierMdpFort_(motDePasse);
  const sel = Utilities.getUuid();
  majCompte_(r.membre.ID, { Nom: nom, Sel: sel, Hash: hashMdp_(sel, motDePasse), Statut: 'actif', Plan: r.membre.Role === 'chauffeur' ? 'chauffeur' : 'famille', Invitation: '', DernierLogin: new Date().toISOString() });
  const c = trouverParId_(r.membre.ID);
  journaliser_('invitation-acceptee', r.proprio.ID, c.Email);
  return { token: creerToken_(c, rester === false ? 1 : SESSION_JOURS), compte: vue_(c) };
}

// ---------- Mot de passe oublié ----------
const REINIT_S = 3600; // le lien est valable 1 heure (CacheService, jamais écrit dans le classeur)
const TEXTES_REINIT = {
  fr: { dir: 'ltr', sujet: 'Darsy+ : réinitialiser ton mot de passe', titre: 'Mot de passe oublié ?', p: 'Tu as demandé à choisir un nouveau mot de passe pour <b>Darsy+</b>. Ce lien est valable <b>1 heure</b>.', bouton: 'Choisir un nouveau mot de passe', pied: 'Si tu n\'es pas à l\'origine de cette demande, ignore simplement ce message : ton mot de passe actuel reste valable.' },
  ar: { dir: 'rtl', sujet: 'Darsy+ : إعادة تعيين كلمة المرور', titre: 'نسيت كلمة المرور؟', p: 'لقد طلبتَ اختيار كلمة مرور جديدة لتطبيق <b>Darsy+</b>. هذا الرابط صالح لمدة <b>ساعة واحدة</b>.', bouton: 'اختيار كلمة مرور جديدة', pied: 'إذا لم تكن أنت صاحب الطلب فتجاهل هذه الرسالة: كلمة مرورك الحالية تبقى صالحة.' },
  en: { dir: 'ltr', sujet: 'Darsy+: reset your password', titre: 'Forgot your password?', p: 'You asked to choose a new password for <b>Darsy+</b>. This link is valid for <b>1 hour</b>.', bouton: 'Choose a new password', pied: 'If you did not make this request, just ignore this message: your current password still works.' }
};
function emailReinit_(lien, langue) {
  const t = TEXTES_REINIT[langue] || TEXTES_REINIT.fr, al = t.dir === 'rtl' ? 'right' : 'left';
  const html = '<!DOCTYPE html><html lang="' + (TEXTES_REINIT[langue] ? langue : 'fr') + '" dir="' + t.dir + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>'
    + '<body style="margin:0;padding:0;background:#f5f6fa;font-family:Arial,Helvetica,sans-serif;color:#1f2430;">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f5f6fa;"><tr><td align="center" style="padding:18px 8px;">'
    + '<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;">'
    + '<tr><td align="center" style="background:#3b5bdb;background-image:linear-gradient(135deg,#3b5bdb,#7048e8);padding:26px 24px;color:#ffffff;">'
    + '<img src="' + appUrl_() + 'icon-192.png" width="64" height="64" alt="Darsy+" style="display:block;margin:0 auto 10px;border-radius:16px;border:0;">'
    + '<div style="font-size:22px;font-weight:bold;">' + t.titre + '</div></td></tr>'
    + '<tr><td style="padding:24px 26px 8px;font-size:15px;line-height:1.6;text-align:' + al + ';">' + t.p + '</td></tr>'
    + '<tr><td align="center" style="padding:14px 26px 18px;"><a href="' + lien + '" style="display:inline-block;background:#3b5bdb;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 30px;border-radius:12px;">' + t.bouton + '</a></td></tr>'
    + '<tr><td style="padding:16px 26px 24px;font-size:12px;line-height:1.6;color:#6b7385;text-align:' + al + ';border-top:1px solid #eceef5;"><a href="' + lien + '" style="color:#3b5bdb;word-break:break-all;">' + lien + '</a><br><br>' + t.pied + '</td></tr>'
    + '</table></td></tr></table></body></html>';
  return { sujet: t.sujet, html: html, texte: t.p.replace(/<[^>]+>/g, '') + '\n\n' + lien + '\n\n' + t.pied };
}
/** Public. Répond toujours pareil (ne révèle pas si l'e-mail existe) ; 3 demandes par heure et par e-mail. */
function demanderReinit(email, langue) {
  const e = normEmail_(email);
  if (!emailValide_(e)) throw new Error('E-mail invalide.');
  const cle = 'reinitn_' + sha_(e).slice(0, 16), n = Number(cache_().get(cle) || 0);
  if (n >= 3) throw new Error('Trop de demandes : réessaie dans une heure.');
  cache_().put(cle, String(n + 1), REINIT_S);
  const c = trouverParEmail_(e);
  if (c && c.Hash) {
    const code = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 40);
    cache_().put('reinit_' + sha_(code), String(c.ID), REINIT_S);
    const m = emailReinit_(appUrl_() + '?reinit=' + code, langue);
    try { MailApp.sendEmail({ to: c.Email, subject: m.sujet, htmlBody: m.html, body: m.texte, name: 'Darsy+' }); } catch (x) { /* l'envoi échoue : on ne le révèle pas */ }
    journaliser_('mdp-oublie', c.ID, '');
  }
  return { envoye: true };
}
/** Public, POST seulement : choisit un nouveau mot de passe avec le lien reçu par e-mail ; ferme les anciennes sessions. */
function appliquerReinit(code, motDePasse, rester) {
  const mauvais = () => new Error('Lien invalide ou expiré : refais une demande.');
  code = String(code || '');
  if (code.length < 20) throw mauvais();
  const cle = 'reinit_' + sha_(code), id = cache_().get(cle);
  if (!id) throw mauvais();
  const c0 = trouverParId_(id);
  if (!c0 || c0.Statut === 'supprime') throw mauvais();
  verifierMdpFort_(motDePasse);
  const sel = Utilities.getUuid();
  majCompte_(c0.ID, { Sel: sel, Hash: hashMdp_(sel, motDePasse), Jeton: String(Number(c0.Jeton || 0) + 1), DernierLogin: new Date().toISOString() });
  cache_().remove(cle);
  cache_().remove('echecs_' + sha_(normEmail_(c0.Email)).slice(0, 16));
  journaliser_('mdp-reinitialise-lien', c0.ID, '');
  const c = trouverParId_(c0.ID);
  return { token: creerToken_(c, rester === false ? 1 : SESSION_JOURS), compte: vue_(c) };
}

// ---------- API administrateur ----------
function listerComptes() {
  const tous = lireComptes_();
  return tous.filter(c => c.Statut !== 'supprime' && c.Role === 'client' && !c.ParentID)
    .map(c => Object.assign(vue_(c), { Membres: tous.filter(m => String(m.ParentID) === String(c.ID) && m.Statut !== 'supprime').length }));
}

function statistiques() {
  const cl = listerComptes();
  const dans30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  return {
    total: cl.length,
    actifs: cl.filter(c => c.Etat === 'actif').length,
    attente: cl.filter(c => c.Etat === 'attente').length,
    suspendus: cl.filter(c => c.Etat === 'suspendu').length,
    expires: cl.filter(c => c.Etat === 'expire').length,
    expirentBientot: cl.filter(c => c.Etat === 'actif' && c.Expiration && String(c.Expiration).slice(0, 10) <= dans30).length,
    revenuMensuel: cl.filter(c => c.Etat === 'actif').reduce((t, c) => t + (Number(c.Prix) || 0), 0)
  };
}
function parametres() { return { inscription: modeInscription_(), version: VERSION }; }
function definirInscription(mode) {
  if (MODES_INSCRIPTION.indexOf(mode) < 0) throw new Error('Mode invalide.');
  props_().setProperty('INSCRIPTION', mode);
  journaliser_('inscription-mode', '', mode);
  return parametres();
}
function clientParId_(id) {
  const c = trouverParId_(id);
  if (c.Role !== 'client') throw new Error('Opération réservée aux comptes clients.');
  return c;
}
function creerCompte(o) {
  o = o || {};
  const nom = String(o.Nom || '').trim(), email = normEmail_(o.Email);
  if (!nom) throw new Error('Nom obligatoire.');
  if (!emailValide_(email)) throw new Error('E-mail invalide.');
  if (trouverParEmail_(email)) throw new Error('Un compte existe déjà avec cet e-mail.');
  const mdp = o.MotDePasse ? String(o.MotDePasse) : mdpTemporaire_();
  verifierMdpFort_(mdp);
  const sel = Utilities.getUuid();
  const c = {
    ID: Utilities.getUuid().slice(0, 8), Email: email, Nom: nom, Sel: sel, Hash: hashMdp_(sel, mdp), Role: 'client', Statut: 'actif',
    Plan: o.Plan || 'payant', Expiration: String(o.Expiration || '').slice(0, 10), Prix: Number(o.Prix) || 0,
    SheetID: String(o.SheetID || '').trim() || creerClasseur_(nom), AgendaID: String(o.AgendaID || '').trim(), EcoleID: String(o.EcoleID || '').trim(),
    Legacy: o.Legacy ? '1' : '', Note: String(o.Note || ''), CreeLe: new Date().toISOString(), DernierLogin: '', Version: '', Jeton: '0'
  };
  ajouterCompte_(c);
  journaliser_('creation', c.ID, nom);
  return { compte: vue_(c), motDePasse: o.MotDePasse ? '' : mdp };
}
function validerCompte(id, mois, prix) {
  const c = clientParId_(id);
  if (c.Statut !== 'attente') throw new Error('Ce compte n\'est pas en attente.');
  const n = Math.round(Number(mois) || 0);
  if (n < 0 || n > 60) throw new Error('Durée invalide (0 à 60 mois ; 0 = sans expiration).');
  const patch = { Statut: 'actif', Plan: 'payant', Prix: Number(prix) || 0, Expiration: '' };
  if (!c.SheetID) patch.SheetID = creerClasseur_(c.Nom);
  if (n > 0) patch.Expiration = ajouterMois_(aujourdhui_(), n);
  majCompte_(id, patch);
  journaliser_('validation', id, n + ' mois');
  prevenir_(c.Email, 'Darsy+ : ton compte est activé', 'Bonne nouvelle ' + c.Nom + ', ton compte Darsy+ est activé. Tu peux te connecter avec ton e-mail et ton mot de passe.');
  return vue_(trouverParId_(id));
}
function refuserCompte(id) {
  const c = clientParId_(id);
  majCompte_(id, { Statut: 'refuse', Jeton: String(Number(c.Jeton || 0) + 1) });
  journaliser_('refus', id, '');
  return vue_(trouverParId_(id));
}
function suspendreCompte(id) {
  const c = clientParId_(id);
  majCompte_(id, { Statut: 'suspendu' });
  journaliser_('suspension', id, '');
  return vue_(trouverParId_(id));
}
function reactiverCompte(id) {
  const c = clientParId_(id);
  if (!c.SheetID) throw new Error('Ce compte n\'a pas de classeur : utilise « Valider ».');
  majCompte_(id, { Statut: 'actif' });
  journaliser_('reactivation', id, '');
  return vue_(trouverParId_(id));
}
function ajouterMois_(jour, n) {
  const p = jour.split('-').map(Number);
  return new Date(Date.UTC(p[0], p[1] - 1 + n, p[2])).toISOString().slice(0, 10);
}
function prolongerCompte(id, mois) {
  const n = Math.round(Number(mois));
  if (!(n >= 1 && n <= 60)) throw new Error('Durée invalide (1 à 60 mois).');
  const c = clientParId_(id), auj = aujourdhui_();
  if (!c.SheetID) throw new Error('Ce compte n\'a pas de classeur : utilise « Valider ».');
  const base = (c.Expiration && String(c.Expiration).slice(0, 10) > auj) ? String(c.Expiration).slice(0, 10) : auj;
  majCompte_(id, { Expiration: ajouterMois_(base, n), Statut: 'actif' });
  journaliser_('prolongation', id, n + ' mois');
  return vue_(trouverParId_(id));
}
function modifierCompte(id, patch) {
  const c = clientParId_(id);
  const ok = ['Nom', 'Email', 'Plan', 'Prix', 'Expiration', 'AgendaID', 'EcoleID', 'Note'], p = {};
  ok.forEach(k => { if (patch && patch[k] !== undefined) p[k] = patch[k]; });
  if (p.Email !== undefined) {
    p.Email = normEmail_(p.Email);
    if (!emailValide_(p.Email)) throw new Error('E-mail invalide.');
    const autre = trouverParEmail_(p.Email);
    if (autre && String(autre.ID) !== String(id)) throw new Error('Un compte existe déjà avec cet e-mail.');
  }
  if (p.Expiration !== undefined) p.Expiration = String(p.Expiration).slice(0, 10);
  majCompte_(id, p);
  journaliser_('modification', id, Object.keys(p).join(','));
  return vue_(trouverParId_(id));
}
function reinitialiserMotDePasse(id) {
  const c = clientParId_(id), mdp = mdpTemporaire_(), sel = Utilities.getUuid();
  majCompte_(id, { Sel: sel, Hash: hashMdp_(sel, mdp), Jeton: String(Number(c.Jeton || 0) + 1) });
  journaliser_('mdp-reinitialise', id, '');
  return { motDePasse: mdp };
}
/** Support : l'administrateur (superutilisateur) ouvre n'importe quel compte client, sans connaître son mot de passe et sans restriction
 *  (même suspendu ou expiré). Seul un journal d'audit est conservé. */
const SUPPORT_JOURS = 30; // le support n'est pas limité à une heure : il dure tant que l'administrateur ne le quitte pas (ou 30 jours au plus)
function ouvrirSupport(id) {
  const c = clientParId_(id);
  if (c.Role !== 'client') throw new Error('Seuls les comptes clients peuvent être ouverts en support.');
  journaliser_('support-ouvert', c.ID, 'par l\'administrateur');
  return { token: creerToken_(c, SUPPORT_JOURS, true), compte: Object.assign(vue_(c), { support: true }) };
}
/** Suppression douce : compte fermé (l'e-mail redevient libre) ; classeur mis à la corbeille Drive si demandé. */
function supprimerCompte(id, corbeilleClasseur) {
  const c = clientParId_(id);
  majCompte_(id, { Statut: 'supprime', Jeton: String(Number(c.Jeton || 0) + 1) });
  if (corbeilleClasseur && c.SheetID) { try { DriveApp.getFileById(c.SheetID).setTrashed(true); } catch (e) { /* déjà supprimé */ } }
  journaliser_('suppression', id, corbeilleClasseur ? 'classeur en corbeille' : 'classeur conservé');
  return true;
}
function journal(limite) {
  const v = registre_().getSheetByName('Journal').getDataRange().getValues();
  v.shift();
  return v.slice(-(Number(limite) || 100)).reverse().map(r => ({ Date: r[0], Action: r[1], CompteID: r[2], Detail: r[3] }));
}
/** L'interface d'administration n'est envoyée QU'À l'administrateur connecté (elle n'est pas dans le site public). */
function interfaceAdmin() {
  if (typeof ADMIN_HTML === 'undefined') throw new Error('AdminUi.gs manquant : colle aussi ce fichier dans Apps Script.');
  return { html: ADMIN_HTML };
}

// ---------- Aiguillage des appels ----------
const PUBLIC_FNS = { modeInscription: modeInscription, connexion: connexion, inscrire: inscrire, invitationInfo: invitationInfo, accepterInvitation: accepterInvitation, demanderReinit: demanderReinit, appliquerReinit: appliquerReinit };
const POST_SEULEMENT = { connexion: 1, inscrire: 1, changerMotDePasse: 1, accepterInvitation: 1, appliquerReinit: 1 }; // jamais de mot de passe dans une URL
// Un compte « chauffeur » n'accède qu'à son espace (jamais aux données de la famille).
const CHAUFFEUR_FNS = { espaceChauffeur: (...a) => espaceChauffeur(...a) };
const COMPTE_FNS = { moi: moi, renommer: renommer, changerMotDePasse: changerMotDePasse, invitations: invitations, inviter: inviter, renvoyerInvitation: renvoyerInvitation, retirerMembre: retirerMembre };
const ADMIN_FNS = {
  listerComptes, statistiques, parametres, definirInscription, creerCompte, validerCompte, refuserCompte, suspendreCompte,
  reactiverCompte, prolongerCompte, modifierCompte, reinitialiserMotDePasse, ouvrirSupport, supprimerCompte, journal, interfaceAdmin
};

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function repondre_(api, args, token, viaPost) {
  try {
    args = args || [];
    if (POST_SEULEMENT[api] && !viaPost) throw new Error('Requête refusée.');
    if (PUBLIC_FNS[api]) return json_({ ok: true, data: PUBLIC_FNS[api].apply(null, args) });
    const compte = verifierToken_(token);
    if (COMPTE_FNS[api]) return json_({ ok: true, data: COMPTE_FNS[api].apply(null, [compte].concat(args)) });
    if (compte.Role === 'chauffeur') {
      if (!CHAUFFEUR_FNS[api]) throw new Error('AUTH: accès réservé à la famille.');
      const proprioC = proprio_(compte);
      if (!proprioC || etatEffectif_(compte, proprioC) !== 'actif') throw new Error('LICENCE: ' + messageEtat_(etatEffectif_(compte, proprioC || compte), compte));
      setTenant_(proprioC);
      try { return json_({ ok: true, data: CHAUFFEUR_FNS[api].apply(null, [compte].concat(args)) }); } finally { setTenant_(null); }
    }
    if (ADMIN_FNS[api]) {
      if (compte.Role !== 'admin') throw new Error('AUTH: accès réservé à l\'administrateur.');
      return json_({ ok: true, data: ADMIN_FNS[api].apply(null, args) });
    }
    const fn = API_FNS[api];
    if (!fn) throw new Error('Action API inconnue : ' + api);
    if (compte.Role !== 'client') throw new Error('AUTH: cette action est réservée aux comptes clients.');
    const proprio = proprio_(compte); // un membre invité travaille dans le classeur de son titulaire
    const etat = etatEffectif_(compte, proprio);
    if (etat !== 'actif' && !compte._support && (APP_LIBRES_.indexOf(api) < 0 || !proprio.SheetID)) throw new Error('LICENCE: ' + messageEtat_(etat, compte));
    if (compte._support && /^(save|delete|restore|regler|reporter|supprimer|sync|resync)/.test(api)) journaliser_('support-action', compte.ID, api); // seules les modifications sont journalisées
    setTenant_(proprio);
    try { return json_({ ok: true, data: fn.apply(null, args) }); } finally { setTenant_(null); }
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

// ---------- Synchronisation quotidienne de l'agenda (déclencheur) ----------
function syncQuotidien() {
  const fin = Date.now() + 5 * 60 * 1000;
  lireComptes_().filter(c => c.Role === 'client' && c.AgendaID && etatCompte_(c) === 'actif').forEach(c => {
    if (Date.now() > fin) return;
    try { setTenant_(c); avecVerrou_(syncCalendrierInterne_); }
    catch (e) { journaliser_('sync-erreur', c.ID, String((e && e.message) || e)); }
    finally { setTenant_(null); }
  });
}

// ---------- Installation (à lancer UNE fois depuis l'éditeur) ----------
function installer() {
  const a = INSTALL;
  if (!emailValide_(a.adminEmail)) throw new Error('INSTALL.adminEmail invalide.');
  if (String(a.adminMotDePasse || '').length < 10) throw new Error('INSTALL.adminMotDePasse : 10 caractères minimum.');
  secret_();
  props_().setProperty('ADMIN_EMAIL', normEmail_(a.adminEmail));
  if (!props_().getProperty('INSCRIPTION')) props_().setProperty('INSCRIPTION', 'payante');
  const sel = Utilities.getUuid(), hash = hashMdp_(sel, a.adminMotDePasse);
  const adm = lireComptes_().find(c => c.Role === 'admin');
  if (adm) majCompte_(adm.ID, { Email: normEmail_(a.adminEmail), Sel: sel, Hash: hash, Jeton: String(Number(adm.Jeton || 0) + 1) });
  else ajouterCompte_({ ID: Utilities.getUuid().slice(0, 8), Email: normEmail_(a.adminEmail), Nom: 'Administrateur', Sel: sel, Hash: hash, Role: 'admin', Statut: 'actif', Plan: 'admin', CreeLe: new Date().toISOString(), Jeton: '0' });
  let msg = 'Administrateur prêt : ' + a.adminEmail + '.';
  if (a.famille && a.famille.email && !trouverParEmail_(a.famille.email)) {
    creerCompte({ Nom: 'Ma famille', Email: a.famille.email, MotDePasse: a.famille.motDePasse, Plan: 'gratuit', SheetID: LEGACY_SS_ID, AgendaID: LEGACY_CAL_ID, EcoleID: LEGACY_ECOLE_ID, Legacy: true });
    msg += ' Compte famille migré (données conservées).';
  }
  msg += ' Pense à EFFACER les mots de passe du bloc INSTALL.';
  Logger.log(msg);
  return msg;
}
