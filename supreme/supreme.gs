/**
 * SUPREME — compte administrateur suprême pour la revente de Coursup.
 * Application web Apps Script À PART (compte du propriétaire), jamais livrée aux clients.
 *
 * Rôle : registre des clients (un classeur Google Sheets SÉPARÉ par client), clés de licence,
 * suspension / expiration, journal. Les scripts clients appellent `verifierLicence` (voir licence.gs).
 *
 * MISE EN SERVICE (une seule fois) :
 *  1. Coller ce fichier dans un nouveau projet Apps Script, puis exécuter configurerSupreme('mot de passe long', 'ID du classeur modèle Coursup').
 *  2. Déployer en application web (exécuter en tant que moi, accès : tout le monde — l'API est protégée par mot de passe et jeton).
 *  3. Coller l'URL /exec dans supreme.html (champ « URL Supreme »).
 */
const SUPREME_VERSION = '2026.10.07.1';
const CLIENTS_COLS = ['ID', 'Nom', 'Email', 'Cle', 'SheetID', 'ScriptURL', 'Plan', 'Statut', 'Expiration', 'Prix', 'Note', 'CreeLe', 'DernierPing', 'Version'];
const JOURNAL_COLS = ['Date', 'Action', 'ClientID', 'Detail'];
const TOKEN_TTL_S = 6 * 3600;
const MAX_ECHECS = 5, BLOCAGE_S = 15 * 60;
const STATUTS = ['actif', 'suspendu', 'supprime'];

/** À exécuter UNE fois depuis l'éditeur : fixe le mot de passe admin (haché, jamais stocké en clair) et le classeur modèle. */
function configurerSupreme(motDePasse, modeleSheetId) {
  if (!motDePasse || String(motDePasse).length < 10) throw new Error('Mot de passe trop court (10 caractères minimum).');
  const p = PropertiesService.getScriptProperties();
  const sel = Utilities.getUuid();
  p.setProperty('ADMIN_SEL', sel);
  p.setProperty('ADMIN_HASH', hash_(sel + motDePasse));
  if (modeleSheetId) p.setProperty('MODELE_ID', String(modeleSheetId));
  registre_();
  return 'Supreme configuré.';
}

function hash_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
}
function egal_(a, b) { // comparaison à durée constante
  a = String(a); b = String(b);
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

// ---------- API ----------
const API_PUBLIC = { verifierLicence: 1, connexion: 1 };
const API_ADMIN = {
  listerClients, statistiques, creerClient, modifierClient, suspendreClient, reactiverClient,
  prolongerClient, regenererCle, supprimerClient, journal
};

function doGet(e) { const p = (e && e.parameter) || {}; return repondre_(p.api, p.args ? JSON.parse(p.args) : []); }
function doPost(e) {
  try { const b = JSON.parse((e && e.postData && e.postData.contents) || '{}'); return repondre_(b.api, b.args || []); }
  catch (err) { return json_({ ok: false, error: String((err && err.message) || err) }); }
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function repondre_(api, args) {
  try {
    if (api === 'verifierLicence') return json_({ ok: true, data: verifierLicence.apply(null, args) });
    if (api === 'connexion') return json_({ ok: true, data: connexion.apply(null, args) });
    const fn = API_ADMIN[api];
    if (!fn) throw new Error('Action inconnue : ' + api);
    const token = args[0];
    exigerAdmin_(token);
    return json_({ ok: true, data: fn.apply(null, args.slice(1)) });
  } catch (err) { return json_({ ok: false, error: String((err && err.message) || err) }); }
}

// ---------- Authentification admin ----------
function connexion(motDePasse) {
  const cache = CacheService.getScriptCache();
  if (Number(cache.get('echecs') || 0) >= MAX_ECHECS) throw new Error('Trop d\'essais : réessaie dans 15 minutes.');
  const p = PropertiesService.getScriptProperties();
  const attendu = p.getProperty('ADMIN_HASH');
  if (!attendu) throw new Error('Supreme n\'est pas configuré (voir configurerSupreme).');
  if (!egal_(hash_(p.getProperty('ADMIN_SEL') + String(motDePasse || '')), attendu)) {
    cache.put('echecs', String(Number(cache.get('echecs') || 0) + 1), BLOCAGE_S);
    journaliser_('connexion-refusee', '', '');
    throw new Error('Mot de passe incorrect.');
  }
  cache.remove('echecs');
  const token = Utilities.getUuid() + Utilities.getUuid();
  cache.put('tok_' + token, '1', TOKEN_TTL_S);
  journaliser_('connexion', '', '');
  return { token: token, version: SUPREME_VERSION };
}
function exigerAdmin_(token) {
  if (!token || CacheService.getScriptCache().get('tok_' + token) !== '1') throw new Error('Session expirée : reconnecte-toi.');
}

// ---------- Registre (classeur Sheets du propriétaire) ----------
function registre_() {
  const p = PropertiesService.getScriptProperties();
  let id = p.getProperty('REGISTRE_ID'), ss;
  if (id) ss = SpreadsheetApp.openById(id);
  else { ss = SpreadsheetApp.create('Supreme — clients Coursup'); p.setProperty('REGISTRE_ID', ss.getId()); }
  [['Clients', CLIENTS_COLS], ['Journal', JOURNAL_COLS]].forEach(([n, cols]) => {
    if (!ss.getSheetByName(n)) { const s = ss.insertSheet(n); s.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold'); s.setFrozenRows(1); }
  });
  return ss;
}
function lire_() {
  const v = registre_().getSheetByName('Clients').getDataRange().getValues();
  v.shift();
  return v.filter(r => r[0] !== '').map(r => { const o = {}; CLIENTS_COLS.forEach((k, i) => { o[k] = r[i] instanceof Date ? Utilities.formatDate(r[i], 'UTC', 'yyyy-MM-dd') : r[i]; }); return o; });
}
function ajouter_(o) { registre_().getSheetByName('Clients').appendRow(CLIENTS_COLS.map(k => o[k] === undefined ? '' : o[k])); }
function maj_(id, patch) {
  const s = registre_().getSheetByName('Clients');
  const v = s.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) {
    if (String(v[i][0]) === String(id)) {
      CLIENTS_COLS.forEach((k, j) => { if (k !== 'ID' && patch[k] !== undefined) s.getRange(i + 1, j + 1).setValue(patch[k]); });
      return;
    }
  }
  throw new Error('Client introuvable : ' + id);
}
function trouver_(id) { const c = lire_().find(x => String(x.ID) === String(id)); if (!c) throw new Error('Client introuvable : ' + id); return c; }
function journaliser_(action, clientId, detail) {
  try { registre_().getSheetByName('Journal').appendRow([new Date().toISOString(), action, clientId || '', detail || '']); } catch (e) { /* le journal ne doit jamais bloquer */ }
}
function aujourdhui_() { return Utilities.formatDate(new Date(), 'UTC', 'yyyy-MM-dd'); }
function nouvelleCle_() { const h = Utilities.getUuid().replace(/-/g, '').toUpperCase(); return 'CSP-' + h.slice(0, 4) + '-' + h.slice(4, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16); }
function statutEffectif_(c) {
  if (c.Statut === 'supprime') return 'supprime';
  if (c.Statut === 'suspendu') return 'suspendu';
  if (c.Expiration && String(c.Expiration).slice(0, 10) < aujourdhui_()) return 'expire';
  return 'actif';
}
function vue_(c) { return Object.assign({}, c, { StatutEffectif: statutEffectif_(c) }); }

// ---------- Licence (appelée par les scripts clients, SANS jeton) ----------
function verifierLicence(cle, version) {
  const c = lire_().find(x => x.Cle && egal_(x.Cle, String(cle || '')));
  if (!c) return { statut: 'inconnue', message: 'Licence inconnue : contacte ton fournisseur Coursup.' };
  maj_(c.ID, { DernierPing: new Date().toISOString(), Version: String(version || '') });
  const st = statutEffectif_(c);
  const msg = { actif: '', suspendu: 'Abonnement suspendu : contacte ton fournisseur Coursup.', expire: 'Abonnement expiré le ' + String(c.Expiration).slice(0, 10) + ' : contacte ton fournisseur Coursup.', supprime: 'Compte fermé.' };
  return { statut: st, expiration: String(c.Expiration || '').slice(0, 10), plan: c.Plan, message: msg[st] };
}

// ---------- Gestion des clients (admin) ----------
function listerClients() { return lire_().filter(c => c.Statut !== 'supprime').map(vue_); }

function statistiques() {
  const cl = lire_().filter(c => c.Statut !== 'supprime').map(vue_);
  const dans30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  return {
    total: cl.length,
    actifs: cl.filter(c => c.StatutEffectif === 'actif').length,
    suspendus: cl.filter(c => c.StatutEffectif === 'suspendu').length,
    expires: cl.filter(c => c.StatutEffectif === 'expire').length,
    expirentBientot: cl.filter(c => c.StatutEffectif === 'actif' && c.Expiration && String(c.Expiration).slice(0, 10) <= dans30).length,
    revenuMensuel: cl.filter(c => c.StatutEffectif === 'actif').reduce((t, c) => t + (Number(c.Prix) || 0), 0)
  };
}

/** Crée un client : copie le classeur modèle (données 100 % séparées), génère sa clé de licence. */
function creerClient(o) {
  o = o || {};
  const nom = String(o.Nom || '').trim();
  if (!nom) throw new Error('Nom du client obligatoire.');
  if (lire_().some(c => c.Statut !== 'supprime' && String(c.Nom).toLowerCase() === nom.toLowerCase())) throw new Error('Un client porte déjà ce nom.');
  const modele = PropertiesService.getScriptProperties().getProperty('MODELE_ID');
  if (!modele) throw new Error('Classeur modèle non défini (configurerSupreme).');
  const copie = DriveApp.getFileById(modele).makeCopy('Coursup — ' + nom);
  const c = {
    ID: Utilities.getUuid().slice(0, 8), Nom: nom, Email: String(o.Email || '').trim(), Cle: nouvelleCle_(), SheetID: copie.getId(),
    ScriptURL: String(o.ScriptURL || '').trim(), Plan: o.Plan || 'standard', Statut: 'actif', Expiration: String(o.Expiration || '').slice(0, 10),
    Prix: Number(o.Prix) || 0, Note: String(o.Note || ''), CreeLe: new Date().toISOString(), DernierPing: '', Version: ''
  };
  ajouter_(c);
  journaliser_('creation', c.ID, nom);
  return vue_(c);
}
function modifierClient(id, patch) {
  const ok = ['Nom', 'Email', 'ScriptURL', 'Plan', 'Expiration', 'Prix', 'Note'];
  const p = {}; ok.forEach(k => { if (patch && patch[k] !== undefined) p[k] = k === 'Expiration' ? String(patch[k]).slice(0, 10) : patch[k]; });
  maj_(id, p); journaliser_('modification', id, Object.keys(p).join(','));
  return vue_(trouver_(id));
}
function suspendreClient(id) { maj_(id, { Statut: 'suspendu' }); journaliser_('suspension', id, ''); return vue_(trouver_(id)); }
function reactiverClient(id) { maj_(id, { Statut: 'actif' }); journaliser_('reactivation', id, ''); return vue_(trouver_(id)); }
function prolongerClient(id, mois) {
  const n = Math.round(Number(mois));
  if (!(n >= 1 && n <= 60)) throw new Error('Durée invalide (1 à 60 mois).');
  const c = trouver_(id), auj = aujourdhui_();
  const base = (c.Expiration && String(c.Expiration).slice(0, 10) > auj) ? String(c.Expiration).slice(0, 10) : auj;
  const p = base.split('-').map(Number), d = new Date(Date.UTC(p[0], p[1] - 1 + n, p[2]));
  maj_(id, { Expiration: d.toISOString().slice(0, 10), Statut: 'actif' });
  journaliser_('prolongation', id, n + ' mois');
  return vue_(trouver_(id));
}
/** Nouvelle clé : l'ancienne cesse immédiatement de fonctionner (ex. clé divulguée). */
function regenererCle(id) { maj_(id, { Cle: nouvelleCle_() }); journaliser_('nouvelle-cle', id, ''); return vue_(trouver_(id)); }
/** Suppression douce : licence fermée, classeur du client mis à la corbeille Drive (récupérable 30 jours). */
function supprimerClient(id, corbeilleClasseur) {
  const c = trouver_(id);
  maj_(id, { Statut: 'supprime' });
  if (corbeilleClasseur && c.SheetID) { try { DriveApp.getFileById(c.SheetID).setTrashed(true); } catch (e) { /* déjà supprimé */ } }
  journaliser_('suppression', id, corbeilleClasseur ? 'classeur en corbeille' : 'classeur conservé');
  return true;
}
function journal(limite) {
  const v = registre_().getSheetByName('Journal').getDataRange().getValues(); v.shift();
  return v.slice(-(Number(limite) || 100)).reverse().map(r => ({ Date: r[0], Action: r[1], ClientID: r[2], Detail: r[3] }));
}
