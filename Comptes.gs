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

const REG_COLS = ['ID', 'Email', 'Nom', 'Sel', 'Hash', 'Role', 'Statut', 'Plan', 'Expiration', 'Prix', 'SheetID', 'AgendaID', 'EcoleID', 'Legacy', 'Note', 'CreeLe', 'DernierLogin', 'Version', 'Jeton'];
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
function creerToken_(c) {
  const payload = [c.ID, Date.now() + SESSION_JOURS * 864e5, c.Jeton || '0'].join('.');
  return payload + '~' + Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_()));
}
/** Retourne le compte lié au jeton, ou lève « AUTH: … » (le site renvoie alors à l'écran de connexion). */
function verifierToken_(token) {
  const bad = () => new Error('AUTH: session expirée, reconnecte-toi.');
  if (!token || String(token).indexOf('~') < 0) throw bad();
  const [payload, sig] = String(token).split('~');
  const attendu = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(payload, secret_()));
  if (!egal_(sig, attendu)) throw bad();
  const [id, exp, jeton] = payload.split('.');
  if (!(Number(exp) > Date.now())) throw bad();
  let c = null;
  const enCache = cache_().get('cpt_' + id);
  if (enCache) c = JSON.parse(enCache);
  else {
    c = lireComptes_().find(x => String(x.ID) === String(id));
    if (c) cache_().put('cpt_' + id, JSON.stringify(c), 120);
  }
  if (!c || c.Statut === 'supprime' || String(c.Jeton || '0') !== String(jeton)) throw bad();
  return c;
}
/** État effectif d'un compte client : actif | attente | suspendu | refuse | expire. */
function etatCompte_(c) {
  if (c.Statut !== 'actif') return c.Statut;
  if (c.Expiration && String(c.Expiration).slice(0, 10) < aujourdhui_()) return 'expire';
  return 'actif';
}
function messageEtat_(etat, c) {
  return {
    attente: 'Ta demande de compte est en cours de validation. Tu seras prévenu dès qu\'elle sera acceptée.',
    suspendu: 'Ton abonnement est suspendu. Contacte ton fournisseur Darsy+. Tu peux exporter tes données.',
    expire: 'Ton abonnement a expiré' + (c && c.Expiration ? ' le ' + String(c.Expiration).slice(0, 10) : '') + '. Contacte ton fournisseur Darsy+. Tu peux exporter tes données.',
    refuse: 'Ta demande de compte a été refusée.',
    actif: ''
  }[etat] || '';
}
function vue_(c) {
  const o = {};
  REG_COLS.forEach(k => { if (k !== 'Sel' && k !== 'Hash' && k !== 'Jeton') o[k] = c[k]; });
  o.Etat = c.Role === 'admin' ? 'actif' : etatCompte_(c);
  return o;
}

// ---------- API publique ----------
function modeInscription() { return { mode: modeInscription_() }; }

function connexion(email, motDePasse) {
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
  return { token: creerToken_(c), compte: vue_(c) };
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
  v.sujets = String(compte.Legacy) === '1';
  return v;
}
function changerMotDePasse(compte, ancien, nouveau) {
  verifierMdpFort_(nouveau);
  if (!compte.Hash || !egal_(hashMdp_(compte.Sel, String(ancien || '')), compte.Hash)) throw new Error('Mot de passe actuel incorrect.');
  const sel = Utilities.getUuid(), jeton = String(Number(compte.Jeton || 0) + 1);
  majCompte_(compte.ID, { Sel: sel, Hash: hashMdp_(sel, nouveau), Jeton: jeton });
  journaliser_('mot-de-passe', compte.ID, '');
  return { token: creerToken_(Object.assign({}, compte, { Jeton: jeton })) };
}

// ---------- API administrateur ----------
function listerComptes() { return lireComptes_().filter(c => c.Statut !== 'supprime' && c.Role === 'client').map(vue_); }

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
const PUBLIC_FNS = { modeInscription: modeInscription, connexion: connexion, inscrire: inscrire };
const POST_SEULEMENT = { connexion: 1, inscrire: 1, changerMotDePasse: 1 }; // jamais de mot de passe dans une URL
const COMPTE_FNS = { moi: moi, changerMotDePasse: changerMotDePasse };
const ADMIN_FNS = {
  listerComptes, statistiques, parametres, definirInscription, creerCompte, validerCompte, refuserCompte, suspendreCompte,
  reactiverCompte, prolongerCompte, modifierCompte, reinitialiserMotDePasse, supprimerCompte, journal, interfaceAdmin
};

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function repondre_(api, args, token, viaPost) {
  try {
    args = args || [];
    if (POST_SEULEMENT[api] && !viaPost) throw new Error('Requête refusée.');
    if (PUBLIC_FNS[api]) return json_({ ok: true, data: PUBLIC_FNS[api].apply(null, args) });
    const compte = verifierToken_(token);
    if (COMPTE_FNS[api]) return json_({ ok: true, data: COMPTE_FNS[api].apply(null, [compte].concat(args)) });
    if (ADMIN_FNS[api]) {
      if (compte.Role !== 'admin') throw new Error('AUTH: accès réservé à l\'administrateur.');
      return json_({ ok: true, data: ADMIN_FNS[api].apply(null, args) });
    }
    const fn = API_FNS[api];
    if (!fn) throw new Error('Action API inconnue : ' + api);
    if (compte.Role !== 'client') throw new Error('AUTH: cette action est réservée aux comptes clients.');
    const etat = etatCompte_(compte);
    if (etat !== 'actif' && (APP_LIBRES_.indexOf(api) < 0 || !compte.SheetID)) throw new Error('LICENCE: ' + messageEtat_(etat, compte));
    setTenant_(compte);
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
    creerCompte({ Nom: 'Famille (compte d\'origine)', Email: a.famille.email, MotDePasse: a.famille.motDePasse, Plan: 'gratuit', SheetID: LEGACY_SS_ID, AgendaID: LEGACY_CAL_ID, EcoleID: LEGACY_ECOLE_ID, Legacy: true });
    msg += ' Compte famille migré (données conservées).';
  }
  msg += ' Pense à EFFACER les mots de passe du bloc INSTALL.';
  Logger.log(msg);
  return msg;
}
