/**
 * Darsy+ — suivi des cours particuliers (v3)
 * Modèle : un COURS = enfant + matière + prof + forfait mensuel + nb de séances/mois.
 * Onglets créés automatiquement : Enfants, Cours, Sessions, Versements, Ecole, Config, CalSync.
 *
 * Version optimisée : le classeur, chaque onglet et chaque lecture sont mis en mémoire
 * pendant UNE exécution (voir "Cache par exécution"), au lieu d'être relus des dizaines
 * de fois à chaque action.
 */
// Version du serveur : à garder identique à APP_VERSION dans index.html (affichée en bas de l'appli).
const VERSION = '2026.10.16.4';
// Identifiants du compte d'origine (la famille du propriétaire) : utilisés UNE fois par installer() pour la migrer en compte client n°1.
const LEGACY_SS_ID = '1l-Em-TfMp8jS5kFfntUfnyPYZghl7BHvcUCUvZ6oM8Y';
// Agenda PARTAGÉ "Famille" : tous les événements (cours + lycée) sont créés directement
// dessus, au lieu du calendrier personnel de celui qui exécute le script. Comme c'est un
// agenda partagé unique (pas des copies individuelles par invité), tout le monde le voit
// sans avoir à accepter d'invitation, et les rappels programmés s'appliquent par défaut
// pour tous les abonnés (sauf si l'un d'eux les a personnellement désactivés).
const LEGACY_CAL_ID = 'family07166730596940913601@group.calendar.google.com';
const DAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
const SHEETS = {
  Enfants:    ['ID', 'Nom', 'Photo', 'Email'],
  Cours:      ['ID', 'EnfantID', 'Matiere', 'Prof', 'PrixMois', 'SeancesMois', 'Jours', 'Heure', 'Rattrapage', 'PrixRattrapage', 'Lieu', 'FraisInscription', 'TarifLibre', 'SessionUnique', 'Chauffeur'],
  Sessions:   ['ID', 'Date', 'CoursID', 'Statut', 'Note', 'Avant', 'Heure', 'Trajet'],
  Versements: ['ID', 'Date', 'CoursID', 'Mois', 'Montant', 'Mode', 'Note'],
  Ecole:      ['ID', 'EnfantID', 'Jour', 'Horaire', 'Matiere'],
  Config:     ['Cle', 'Valeur'],
  CalSync:    ['Cle', 'EventId'],
  ChauffeurPaie: ['ID', 'Date', 'Debut', 'Fin', 'Montant', 'Trajets', 'Cles', 'Note']
};
// Colonnes gardées en texte (évite la conversion automatique des dates)
const TEXT_COLS = {
  Enfants: [1, 2, 3, 4],
  Cours: [1, 2, 3, 4, 7, 8],
  Sessions: [1, 2, 3, 4, 5, 6, 7, 8],
  Versements: [1, 2, 3, 4, 6, 7],
  Ecole: [1, 2, 3, 4, 5],
  Config: [1, 2],
  CalSync: [1, 2],
  ChauffeurPaie: [1, 2, 3, 4, 7, 8]
};

// ===================== ICÔNES PWA =====================
// Liens directs vers les icônes hébergées sur GitHub Pages (plus besoin de data URI).
const ICON_BASE = 'https://rayanem-dev.github.io/darsy/';
const ICON_192 = ICON_BASE + 'icon-192.png';
const ICON_512 = ICON_BASE + 'icon-512.png';
const ICON_192_MASK = ICON_BASE + 'icon-192-maskable.png';
const ICON_512_MASK = ICON_BASE + 'icon-512-maskable.png';
// =======================================================================================

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.sw === '1') {
    return ContentService.createTextOutput(
      // Service worker minimal — sert uniquement à rendre le site "installable"
      // (condition technique des navigateurs). Aucune mise en cache forcée :
      // chaque page continue d'être chargée normalement depuis le réseau,
      // donc les mises à jour du site restent visibles immédiatement.
      "self.addEventListener('install',function(ev){self.skipWaiting();});" +
      "self.addEventListener('activate',function(ev){ev.waitUntil(self.clients.claim());});" +
      "self.addEventListener('fetch',function(ev){ev.respondWith(fetch(ev.request));});"
    ).setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  if (p.manifest === '1') {
    const manifest = {
      name: 'Darsy+',
      short_name: 'Darsy+',
      description: 'Darsy+ — suivi des cours particuliers',
      start_url: ScriptApp.getService().getUrl(),
      scope: ScriptApp.getService().getUrl(),
      display: 'standalone',
      background_color: '#f5f6fa',
      theme_color: '#3b5bdb',
      orientation: 'any',
      icons: [
        { src: ICON_192, sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: ICON_512, sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: ICON_192_MASK, sizes: '192x192', type: 'image/png', purpose: 'maskable' },
        { src: ICON_512_MASK, sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ].filter(ic => ic.src)
    };
    return ContentService.createTextOutput(JSON.stringify(manifest))
      .setMimeType(ContentService.MimeType.JSON);
  }
  if (p.api) return repondre_(p.api, p.args ? JSON.parse(p.args) : [], p.t, false);
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Darsy+')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * Point d'entrée POST, utilisé uniquement pour l'upload de photo (voir saveEnfantPhoto).
 * En GET, l'image en base64 devrait passer dans l'URL (?args=...), ce qui est trop
 * volumineux et limité en taille. En POST avec Content-Type "text/plain", le navigateur
 * n'envoie pas de requête préliminaire CORS (OPTIONS), que les Web Apps Apps Script ne
 * savent pas gérer — d'où ce choix plutôt qu'un vrai POST JSON classique.
 */
function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    return repondre_(body.api, body.args || [], body.t, true);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String((err && err.message) || err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * API JSON pour un client externe (ex. la version hébergée sur GitHub Pages),
 * qui ne peut pas utiliser google.script.run. Appelée via GET :
 *   .../exec?api=NomDeLaFonction&args=%5B...JSON...%5D
 * En GET simple (pas de POST JSON) pour éviter le préflight CORS, que les
 * Web Apps Apps Script ne savent pas gérer.
 */
const API_FNS = {
  getData, saveEnfant, saveCours, reglerCours, testerChauffeur, saveSeance, deleteSeance, restoreSeance,
  savePaiement, deletePaiement, reporterSeance, deleteCours,
  payerChauffeur, supprimerPaiementChauffeur, apercuChauffeur, listeTrajets, definirTrajets, corrigerInvitesChauffeur,
  deleteEnfant, listDrive, getEcole, saveEcole, deleteEcole,
  importEcoleDepuisLycee, saveConfig, syncCalendrierManuel, resyncCalendrier,
  supprimerToutesAlertes, testAlerte, saveEnfantPhoto, supprimerDoublons,
  exporterBase, importerBase, viderBase
};

/** Réglages du compte (emails parents + préférences de rappel), stockés dans l'onglet Config du classeur du compte.
 *  Pour le compte d'origine (Legacy), les anciens réglages du script servent de valeurs de départ. */
const CONFIG_CLES_ = { emailPere: 'emailPere', emailMere: 'emailMere', emailChauffeur: 'emailChauffeur', tarifTrajet: 'tarifTrajet', heureVeille: 'heureVeille', veille: 'rappelVeille', matin: 'rappelMatin', uneHeure: 'rappel1h', ecoleAgenda: 'ecoleAgenda', ecoleAlerte: 'rappelEcole', rappelFin: 'rappelFin', alertePaiement: 'alertePaiement' };
function configBrute_() {
  const m = {};
  read_('Config').forEach(r => { m[r.Cle] = String(r.Valeur); });
  if (CTX && CTX.legacy) {
    const p = PropertiesService.getScriptProperties();
    Object.keys(CONFIG_CLES_).forEach(k => { const c = CONFIG_CLES_[k]; if (m[c] === undefined && p.getProperty(c) !== null) m[c] = p.getProperty(c); });
  }
  return m;
}
function getConfig() {
  const m = configBrute_();
  return {
    emailPere: m.emailPere || '',
    emailMere: m.emailMere || '',
    emailChauffeur: m.emailChauffeur || '',
    tarifTrajet: Number(m.tarifTrajet) || 0,
    heureVeille: /^([01]\d|2[0-3]):[0-5]\d$/.test(String(m.heureVeille || '')) ? String(m.heureVeille) : '20:00',
    veille: m.rappelVeille === '1',
    matin: m.rappelMatin === '1',
    uneHeure: m.rappel1h === '1',
    // Lycée : deux réglages INDÉPENDANTS, tous les deux désactivés par défaut.
    // - ecoleAgenda : ajoute (ou non) les cours du lycée à l'agenda. Si désactivé (par défaut),
    //   RIEN n'est créé dans Google Agenda pour le lycée — aucun événement du tout.
    // - ecoleAlerte : si (et seulement si) ecoleAgenda est activé, ajoute en plus un rappel
    //   (veille / matin, comme pour les cours particuliers) sur ces événements.
    ecoleAgenda: m.ecoleAgenda === '1',
    ecoleAlerte: m.rappelEcole === '1',
    // Rappel de fin de cours particulier ("récupération des enfants"), 30 min avant la fin. Activé par défaut.
    rappelFin: m.rappelFin !== '0',
    // Alerte de paiement dans l'agenda (tous les cours payants) : activée par défaut.
    alertePaiement: m.alertePaiement !== '0'
  };
}
function ecrireConfig_(cle, valeur) {
  if (read_('Config').some(r => String(r.Cle) === cle)) update_('Config', cle, { Valeur: valeur });
  else append_('Config', { Cle: cle, Valeur: valeur });
}
function saveConfig(o) {
  if (o.emailPere !== undefined) ecrireConfig_('emailPere', String(o.emailPere || '').trim());
  if (o.emailMere !== undefined) ecrireConfig_('emailMere', String(o.emailMere || '').trim());
  if (o.heureVeille !== undefined) {
    const h = String(o.heureVeille || '').trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(h)) throw new Error('Heure invalide (HH:MM).');
    ecrireConfig_('heureVeille', h);
  }
  if (o.tarifTrajet !== undefined) ecrireConfig_('tarifTrajet', String(Math.max(Number(o.tarifTrajet) || 0, 0)));
  if (o.emailChauffeur !== undefined) {
    const e = String(o.emailChauffeur || '').trim().toLowerCase();
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Error('E-mail du chauffeur invalide.');
    const avant = String(configBrute_().emailChauffeur || '').trim().toLowerCase();
    ecrireConfig_('emailChauffeur', e);
    // l'ancienne adresse ne doit plus rester invitée sur les trajets à venir (sinon elle reçoit encore des mises à jour et des annulations)
    if (avant && avant !== e) migrerInviteChauffeur_(avant, e);
  }
  ['veille', 'matin', 'uneHeure', 'ecoleAgenda', 'ecoleAlerte', 'rappelFin', 'alertePaiement'].forEach(k => {
    if (o[k] !== undefined) ecrireConfig_(CONFIG_CLES_[k], o[k] ? '1' : '0');
  });
  return getData();
}

/** Ajoute ou modifie un créneau d'emploi du temps du lycée (modifiable à tout moment, contrairement à la feuille externe). */
function saveEcole(o) {
  if (o.ID) update_('Ecole', o.ID, o);
  else append_('Ecole', Object.assign({ ID: id_() }, o));
  return getData();
}
function deleteEcole(id) { delete_('Ecole', id); return getData(); }

/**
 * Importe les créneaux depuis la feuille officielle du lycée (lecture seule)
 * vers notre propre onglet "Ecole", pour l'enfant donné. Après import, tout redevient
 * librement modifiable dans l'appli (ça ne re-synchronise pas avec la feuille externe).
 * Ré-importable sans risque : les anciens créneaux de cet enfant sont d'abord effacés,
 * donc cliquer plusieurs fois ne crée jamais de doublons.
 */
function importEcoleDepuisLycee(enfantId) {
  deleteWhere_('Ecole', 'EnfantID', enfantId);
  const raw = getEcole();
  const dayMap = { Dimanche: 'Dim', Lundi: 'Lun', Mardi: 'Mar', Mercredi: 'Mer', Jeudi: 'Jeu', Vendredi: 'Ven', Samedi: 'Sam' };
  const p2 = n => (n < 10 ? '0' : '') + n;
  const rows = [];
  raw.forEach(cls => {
    cls.jours.forEach(j => {
      const m = String(j.jour).match(/\(([^)]+)\)/);
      const fr = (m ? m[1] : j.jour).trim();
      const abbr = dayMap[fr] || fr.slice(0, 3);
      j.creneaux.forEach(cr => {
        const t = String(cr.heure).match(/(\d{1,2})\s*[h:]\s*(\d{2})?\s*-\s*(\d{1,2})\s*[h:]\s*(\d{2})?/);
        if (!t) return;
        const debut = p2(+t[1]) + ':' + p2(+(t[2] || 0));
        const fin = p2(+t[3]) + ':' + p2(+(t[4] || 0));
        // Un seul champ texte "HH:MM-HH:MM" (comme Cours.Heure) : un "08:00" tout seul
        // dans sa propre colonne est vu comme une heure par Sheets et se transforme en
        // date-heure (bug déjà rencontré) ; la forme combinée reste du texte fiable.
        rows.push([id_(), enfantId, abbr, debut + '-' + fin, cr.matiere]);
      });
    });
  });
  // Écriture en UNE seule opération (au lieu d'un appendRow par créneau).
  if (rows.length) {
    const s = sh_('Ecole');
    s.getRange(s.getLastRow() + 1, 1, rows.length, SHEETS.Ecole.length).setValues(rows);
    inval_('Ecole');
  }
  return getData();
}

/** Feuille Google Sheets contenant l'emploi du temps du lycée (lecture seule). Propre à chaque compte (champ EcoleID) ; absent pour la plupart des clients. */
const LEGACY_ECOLE_ID = '1d20ktpN59JTpQZ1014cPrkzTeQJyGNbJb5i_AIsn-Lg';

/**
 * Lit et parse l'emploi du temps du lycée (une grille Jour × créneaux horaires,
 * comme généré par l'administration). Cherche automatiquement la ligne d'en-tête
 * (celle qui contient "Jour") pour rester robuste si d'autres onglets/classes sont
 * ajoutés dans le même classeur, un par enfant par exemple.
 */
function getEcole() {
  if (!CTX || !CTX.ecoleId) throw new Error("Aucun emploi du temps de lycée n'est configuré pour ce compte.");
  const ss = SpreadsheetApp.openById(CTX.ecoleId);
  const out = [];
  ss.getSheets().forEach(sheet => {
    const values = sheet.getDataRange().getDisplayValues();
    let headerRow = -1, headerCol = -1;
    for (let r = 0; r < values.length && headerRow < 0; r++) {
      for (let c = 0; c < values[r].length; c++) {
        if (String(values[r][c]).trim().toLowerCase() === 'jour') { headerRow = r; headerCol = c; break; }
      }
    }
    if (headerRow < 0) return; // cet onglet ne suit pas ce format, on l'ignore

    const slots = [];
    for (let c = headerCol + 1; c < values[headerRow].length; c++) {
      const v = String(values[headerRow][c] || '').trim();
      if (!v) break;
      slots.push(v);
    }

    const jours = [];
    for (let r = headerRow + 1; r < values.length; r++) {
      const jourName = String(values[r][headerCol] || '').trim();
      if (!jourName) break;
      const creneaux = slots.map((heure, i) => ({
        heure: heure,
        matiere: String(values[r][headerCol + 1 + i] || '').trim()
      })).filter(x => x.matiere && x.matiere !== '-');
      jours.push({ jour: jourName, creneaux: creneaux });
    }

    let titre = sheet.getName();
    for (let r = 0; r < headerRow; r++) {
      for (let c = 0; c < values[r].length; c++) {
        const v = String(values[r][c] || '');
        if (v.indexOf('Classe') >= 0) titre = v.trim();
      }
    }

    out.push({ nom: sheet.getName(), titre: titre, jours: jours });
  });
  return out;
}

// handleApi_ → repondre_ (voir Comptes.gs : authentification, licence, compte client).

const PHOTO_FOLDER_NAME = 'Photos — Cours particuliers';
/**
 * À exécuter UNE SEULE FOIS manuellement depuis l'éditeur Apps Script (bouton ▶ Exécuter),
 * jamais depuis l'appli. Sert uniquement à déclencher l'écran d'autorisation Google pour
 * le nouvel accès à Drive (création de dossier/fichier, partage) utilisé par la photo
 * des enfants. Sans ça, le Web App renvoie "Vous n'êtes pas autorisé à appeler DriveApp...".
 */
function autoriserDrive() {
  const folder = DriveApp.getRootFolder();
  Logger.log('Accès Drive (lecture) OK : ' + folder.getName());
}

/**
 * Test plus complet que autoriserDrive() : reproduit EXACTEMENT ce que fait
 * saveEnfantPhoto (créer un dossier, créer un fichier dedans, le partager), pour
 * forcer la vraie demande d'autorisation d'ÉCRITURE Drive (autoriserDrive() ne
 * teste que la lecture, ce qui n'est pas suffisant). Le fichier de test est
 * supprimé (mis à la corbeille) à la fin. À exécuter manuellement depuis l'éditeur.
 */
function testUploadPhoto() {
  const folder = getPhotoFolder_();
  Logger.log('Dossier OK : ' + folder.getName() + ' (' + folder.getId() + ')');
  const blob = Utilities.newBlob('test', 'text/plain', 'test_upload.txt');
  const file = folder.createFile(blob);
  Logger.log('Fichier créé OK : ' + file.getId());
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  Logger.log('Partage OK. URL : https://lh3.googleusercontent.com/d/' + file.getId());
  file.setTrashed(true);
  Logger.log('Nettoyage OK — tout fonctionne.');
}

function getPhotoFolder_() {
  const it = DriveApp.getFoldersByName(PHOTO_FOLDER_NAME);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(PHOTO_FOLDER_NAME);
}

/**
 * Enregistre la photo d'un enfant. Contrairement à avant, l'image n'est PAS stockée
 * en base64 dans le tableur (ça alourdirait "getData" — donc CHAQUE chargement de
 * l'appli — d'autant plus qu'une photo). Elle est envoyée dans un dossier Drive dédié,
 * partagée en lecture via lien, et seule cette URL (quelques dizaines de caractères)
 * est gardée dans la colonne "Photo". Le navigateur charge ensuite l'image à part,
 * en parallèle et en "lazy loading", sans bloquer le reste de l'appli.
 * L'ancienne photo de cet enfant (s'il y en avait une) est supprimée du Drive.
 */
function saveEnfantPhoto(enfantId, dataUrl) {
  const m = /^data:(image\/[a-zA-Z0-9+.-]+);base64,([\s\S]+)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('Image invalide');
  const mimeType = m[1];
  const ext = (mimeType.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
  const bytes = Utilities.base64Decode(m[2]);
  const blob = Utilities.newBlob(bytes, mimeType, 'photo_' + enfantId + '.' + ext);

  const folder = getPhotoFolder_();
  // Supprime les anciennes photos de cet enfant (même si l'extension a changé)
  ['jpg', 'jpeg', 'png', 'webp', 'gif'].forEach(function (e2) {
    const it = folder.getFilesByName('photo_' + enfantId + '.' + e2);
    while (it.hasNext()) it.next().setTrashed(true);
  });

  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const url = 'https://lh3.googleusercontent.com/d/' + file.getId();

  update_('Enfants', enfantId, { Photo: url });
  return getData();
}

// Une séance "Ratée" (absence non rattrapable) est consommée dans la session : elle compte parmi les N cours, sans être remplacée.
function compteSession_(s) { return s.Statut === 'Faite' || s.Statut === 'Prévue' || s.Statut === 'Ratée'; }

function id_() { return Utilities.getUuid().slice(0, 8); }

/* ===================== Cache par exécution =====================
 * Les variables globales sont remises à zéro à chaque appel du Web App : ce cache ne
 * peut donc jamais servir des données périmées d'un appel à l'autre. Au sein d'un même
 * appel, il évite de rouvrir le classeur et de relire les mêmes onglets des dizaines de
 * fois (getData -> ensureCycles_ -> cycleStarts_ / planPeriod_ le faisaient par cours).
 * Toute écriture passe par append_/update_/delete_/deleteWhere_ (ou appelle inval_).
 */
let SS_ = null;
let CTX = null; // compte client courant : { ssId, calId, ecoleId, legacy } (fixé par setTenant_ avant toute action)
const SHEET_CACHE_ = {};
const READ_CACHE_ = {};
function setTenant_(c) {
  CTX = c ? { ssId: c.SheetID, calId: c.AgendaID || '', ecoleId: c.EcoleID || '', legacy: String(c.Legacy) === '1' } : null;
  SS_ = null;
  Object.keys(SHEET_CACHE_).forEach(k => delete SHEET_CACHE_[k]);
  Object.keys(READ_CACHE_).forEach(k => delete READ_CACHE_[k]);
}
function ss_() {
  if (!CTX || !CTX.ssId) throw new Error('AUTH: aucun compte actif.');
  return SS_ || (SS_ = SpreadsheetApp.openById(CTX.ssId));
}
function inval_(name) { delete READ_CACHE_[name]; }

function sh_(name) {
  if (SHEET_CACHE_[name]) return SHEET_CACHE_[name];
  const ss = ss_();
  let s = ss.getSheetByName(name);
  const want = SHEETS[name];
  if (!s) {
    s = ss.insertSheet(name);
    s.getRange(1, 1, 1, want.length).setValues([want]).setFontWeight('bold');
    s.setFrozenRows(1);
    TEXT_COLS[name].forEach(c => s.getRange(1, c, s.getMaxRows(), 1).setNumberFormat('@'));
  } else {
    // Migration douce : ajoute les colonnes manquantes (ex. "Photo") à une feuille déjà existante.
    const have = s.getLastColumn() ? s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0] : [];
    want.forEach((h, i) => {
      if (have[i] !== h) {
        s.getRange(1, i + 1).setValue(h).setFontWeight('bold');
        if (TEXT_COLS[name].indexOf(i + 1) >= 0) s.getRange(1, i + 1, s.getMaxRows(), 1).setNumberFormat('@');
      }
    });
    // Si le schéma a rétréci (ex. Debut+Fin fusionnés en Horaire), supprime les colonnes
    // devenues inutiles : sinon leur en-tête reste dupliqué (deux colonnes "Matiere" par
    // exemple) et read_() écrase silencieusement la bonne valeur avec la colonne vide.
    if (s.getLastColumn() > want.length) {
      s.deleteColumns(want.length + 1, s.getLastColumn() - want.length);
    }
  }
  return (SHEET_CACHE_[name] = s);
}

function read_(name) {
  if (READ_CACHE_[name]) return READ_CACHE_[name];
  const v = sh_(name).getDataRange().getValues();
  const h = v.shift();
  const tz = Session.getScriptTimeZone();
  return (READ_CACHE_[name] = v.filter(r => r[0] !== '').map(r => {
    const o = {};
    h.forEach((k, i) => {
      let x = r[i];
      if (x instanceof Date) x = Utilities.formatDate(x, tz, 'yyyy-MM-dd');
      o[k] = x;
    });
    return o;
  }));
}

function append_(name, o) {
  sh_(name).appendRow(SHEETS[name].map(k => o[k] === undefined ? '' : o[k]));
  inval_(name);
}

function update_(name, id, o) {
  const s = sh_(name);
  const v = s.getDataRange().getValues();
  const h = v[0];
  for (let i = 1; i < v.length; i++) {
    if (String(v[i][0]) === String(id)) {
      h.forEach((k, j) => {
        if (k !== 'ID' && o[k] !== undefined) s.getRange(i + 1, j + 1).setValue(o[k]);
      });
      inval_(name);
      return;
    }
  }
}

function delete_(name, id) {
  const s = sh_(name);
  const v = s.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) {
    if (String(v[i][0]) === String(id)) { deleteRowSafe_(s, i + 1, v[0].length); inval_(name); return; }
  }
}

/**
 * Supprime la ligne `row`, sauf si c'est la toute dernière ligne non figée restante :
 * Google Sheets refuse alors la suppression ("impossible de supprimer toutes les lignes
 * non figées"), car il doit toujours rester au moins une ligne non figée. Dans ce cas on
 * se contente de vider son contenu — read_() ignore de toute façon les lignes dont la
 * 1ère colonne est vide, donc l'effet est le même pour le reste de l'appli.
 */
function deleteRowSafe_(s, row, nbCols) {
  try {
    s.deleteRow(row);
  } catch (e) {
    s.getRange(row, 1, 1, nbCols).clearContent();
  }
}

function fmt_(d) { return Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd'); }

function addMonth_(s, n) {
  const p = s.split('-').map(Number);
  const last = new Date(p[0], p[1] - 1 + n + 1, 0).getDate();
  return fmt_(new Date(p[0], p[1] - 1 + n, Math.min(p[2], last)));
}

function pstart_(x) {
  const m = String(x.Mois || x.Date).slice(0, 10);
  return m.length === 7 ? m + '-01' : m;
}

function addDays_(s, n) {
  const p = s.split('-').map(Number);
  return fmt_(new Date(p[0], p[1] - 1, p[2] + n));
}

/** Dates de début déduites des paiements, sinon de la 1ère séance (sans le cycle de rattrapage). */
function cycleStartsBase_(cId) {
  const pays = read_('Versements').filter(x => String(x.CoursID) === String(cId)).map(pstart_);
  let starts = Array.from(new Set(pays)).sort();
  if (!starts.length) {
    const sess = read_('Sessions')
      .filter(s => String(s.CoursID) === String(cId) && compteSession_(s))
      .map(s => String(s.Date).slice(0, 10)).sort();
    if (!sess.length) return [];
    starts = [sess[0]];
  }
  return starts;
}

/** Fin d'une session : le lendemain de sa N-ième séance (faite, prévue ou ratée) à partir de `start`, sinon null. */
function sessionEnd_(c, start, n) {
  const ds = read_('Sessions')
    .filter(s => String(s.CoursID) === String(c.ID) && compteSession_(s) && String(s.Date).slice(0, 10) >= start)
    .map(s => String(s.Date).slice(0, 10)).sort();
  return ds.length >= n ? addDays_(ds[n - 1], 1) : null;
}

/**
 * Débuts de chaque session d'un cours. Une SESSION = un paquet de N séances : elle se termine le lendemain de
 * sa N-ième séance. Une séance reportée/annulée n'est pas comptée (le remplacement prolonge la session) ;
 * une séance ratée occupe une place sans être remplacée. Au-delà du dernier paiement connu, les sessions
 * suivantes sont déduites tant que leur début ne dépasse pas aujourd'hui + horizonJours. Même règle que le client.
 */
function estUnique_(c) { return ['1', 'true', 'oui'].indexOf(String((c && c.SessionUnique)).toLowerCase()) >= 0; }

function cycleStarts_(c, horizonJours) {
  const starts = cycleStartsBase_(c.ID);
  if (!starts.length || estUnique_(c)) return starts; // session unique : aucune session suivante déduite
  const N = Number(c.SeancesMois) || 8, r1 = Number(c.Rattrapage) || 0;
  const limite = addDays_(fmt_(new Date()), horizonJours || 0);
  let cur = starts[starts.length - 1], k = (starts.length === 1 && r1 > 0) ? r1 : N;
  for (let g = 0; g < 60; g++) {
    const e = sessionEnd_(c, cur, k);
    if (!e || e > limite) break;
    starts.push(e); cur = e; k = N;
  }
  return starts;
}

/** Session en cours à la date `t` : { cur: début, end: fin }. */
function sessionBounds_(c, t) {
  const starts = cycleStarts_(c, 0);
  if (!starts.length) return null;
  let idx = 0;
  starts.forEach((s, i) => { if (s <= t) idx = i; });
  const cur = starts[idx];
  let end;
  if (idx < starts.length - 1) end = starts[idx + 1];
  else {
    const N = Number(c.SeancesMois) || 8, r1 = Number(c.Rattrapage) || 0;
    end = sessionEnd_(c, cur, (idx === 0 && r1 > 0) ? r1 : N) || addMonth_(cur, 1);
  }
  return { cur: cur, end: end };
}

/**
 * Prolonge automatiquement chaque cours : dès qu'une session approche de sa fin (7 jours), la suivante est
 * planifiée toute seule (séances "Prévue" générées selon les jours habituels). Si un cours n'a pas de jours
 * habituels définis, on ne peut rien planifier automatiquement.
 */
function ensureCycles_() {
  read_('Cours').forEach(c => {
    if (!String(c.Jours || '').trim()) return;
    for (let i = 0; i < 8; i++) {
      const starts = cycleStarts_(c, 7);
      if (!starts.length) return;
      if (!planPeriod_(c, starts[starts.length - 1])) break;
    }
  });
}

/**
 * Planifie les cycles sous verrou : sans ça, deux appareils qui ouvrent l'appli en même
 * temps (ex. papa et maman) pouvaient chacun créer les mêmes séances "Prévue" -> séances
 * en double -> événements et notifications en double. Si le verrou est déjà pris, on
 * saute simplement la planification (l'autre appel s'en charge) et on se contente de lire.
 */
function ensureCyclesVerrou_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    ['Cours', 'Sessions', 'Versements'].forEach(inval_); // relire à jour une fois le verrou obtenu
    ensureCycles_();
  } finally {
    lock.releaseLock();
  }
}

function getData() {
  const enfants = read_('Enfants');
  ensureCyclesVerrou_();
  return {
    enfants: enfants,
    cours: read_('Cours'),
    seances: read_('Sessions'),
    paiements: read_('Versements'),
    ecole: read_('Ecole'),
    config: getConfig(),
    chauffeur: resumeChauffeur_(),
    version: VERSION
  };
}

/* ===================== Sauvegarde / restauration =====================
 * exporterBase : lecture seule, renvoie TOUTES les tables (corbeille comprise) + réglages.
 * importerBase : remplace entièrement la base par une sauvegarde (après validation).
 * viderBase    : remet la base à zéro (enfants, cours, séances, paiements, lycée).
 * Le suivi Agenda (CalSync) n'est pas sauvegardé : après une restauration, "Tout resynchroniser"
 * réadopte les événements existants au lieu d'en créer de nouveaux. */
const TABLES_SAUVEGARDE_ = ['Enfants', 'Cours', 'Sessions', 'Versements', 'Ecole', 'ChauffeurPaie'];
const CONFIG_PROPS_ = {
  emailPere: 'emailPere', emailMere: 'emailMere', emailChauffeur: 'emailChauffeur', tarifTrajet: 'tarifTrajet', veille: 'rappelVeille', matin: 'rappelMatin',
  uneHeure: 'rappel1h', ecoleAgenda: 'ecoleAgenda', ecoleAlerte: 'rappelEcole',
  rappelFin: 'rappelFin', alertePaiement: 'alertePaiement'
};

function exporterBase() {
  const tables = {};
  TABLES_SAUVEGARDE_.forEach(n => { inval_(n); tables[n] = read_(n); });
  return { app: 'darsy', format: 1, version: VERSION, date: new Date().toISOString(), tables: tables, config: getConfig() };
}

/** Écrit `rows` (tableau d'objets) dans l'onglet `name` en remplaçant tout son contenu. */
function remplacerTable_(name, rows) {
  const s = sh_(name), cols = SHEETS[name];
  const last = s.getLastRow();
  if (last > 1) s.getRange(2, 1, last - 1, s.getMaxColumns()).clearContent();
  if (rows.length) {
    if (s.getMaxRows() < rows.length + 1) s.insertRowsAfter(s.getMaxRows(), rows.length + 1 - s.getMaxRows());
    TEXT_COLS[name].forEach(c => s.getRange(2, c, rows.length, 1).setNumberFormat('@'));
    s.getRange(2, 1, rows.length, cols.length).setValues(rows.map(o => cols.map(k => (o[k] === undefined || o[k] === null) ? '' : o[k])));
  }
  inval_(name);
}

function validerSauvegarde_(b) {
  if (!b || (b.app !== 'darsy' && b.app !== 'coursup') || !b.tables) throw new Error("Ce fichier n'est pas une sauvegarde Darsy+.");
  TABLES_SAUVEGARDE_.forEach(n => {
    const t = b.tables[n];
    if (!Array.isArray(t)) throw new Error('Sauvegarde incomplète : table « ' + n + ' » absente.');
    t.forEach(o => { if (!o || typeof o !== 'object' || o.ID === undefined || o.ID === '') throw new Error('Sauvegarde invalide : ligne sans identifiant dans « ' + n + ' ».'); });
  });
}

function importerBase(b) {
  validerSauvegarde_(b);
  return avecVerrou_(function () {
    TABLES_SAUVEGARDE_.forEach(n => remplacerTable_(n, b.tables[n]));
    if (b.config) saveConfig(b.config);
    return getData();
  });
}

function viderBase() {
  return avecVerrou_(function () {
    TABLES_SAUVEGARDE_.forEach(n => remplacerTable_(n, []));
    inval_('Enfants');
    return getData();
  });
}

function saveEnfant(o) {
  if (o.ID) update_('Enfants', o.ID, o);
  else append_('Enfants', Object.assign({ ID: id_() }, o));
  return getData();
}

/**
 * Planifie les séances "Prévue" d'un cours sur un mois à partir de `start` (yyyy-MM-dd),
 * selon ses jours habituels, jusqu'à atteindre SeancesMois séances. Sans doublon.
 */
function planPeriod_(c, start, depuis) {
  const days = String(c.Jours || '').split(',').map(x => DAYS.indexOf(x.trim())).filter(i => i >= 0);
  if (!days.length || !start) return 0;
  start = String(start).slice(0, 10);
  // 1re session d'un cours avec rattrapage : seulement N séances ; ensuite SeancesMois par session.
  const base = cycleStartsBase_(c.ID);
  const premier = base.length ? base[0] : start;
  const n = (Number(c.Rattrapage) > 0 && start === premier) ? Number(c.Rattrapage) : (Number(c.SeancesMois) || 8);
  const suivant = base.filter(s => s > start).sort()[0] || null; // début de la session payée suivante, s'il existe
  const all = read_('Sessions').filter(s => String(s.CoursID) === String(c.ID));
  const taken = new Set(all.map(s => String(s.Date).slice(0, 10)));
  let count = all.filter(s => {
    const d = String(s.Date).slice(0, 10);
    return d >= start && (!suivant || d < suivant) && compteSession_(s);
  }).length;
  // `depuis` : ne rien créer avant cette date (ex. reprogrammation : on ne recrée pas de séances dans le passé)
  const debutScan = (depuis && String(depuis).slice(0, 10) > start) ? String(depuis).slice(0, 10) : start;
  const p = debutScan.split('-').map(Number);
  const rows = [];
  for (let i = 0; i < 150 && count < n; i++) {
    const dt = new Date(p[0], p[1] - 1, p[2] + i);
    const ds = fmt_(dt);
    if (suivant && ds >= suivant) break;
    if (days.indexOf(dt.getDay()) < 0 || taken.has(ds)) continue;
    rows.push([id_(), ds, c.ID, 'Prévue', '']);
    count++;
  }
  if (rows.length) {
    const s = sh_('Sessions');
    s.getRange(s.getLastRow() + 1, 1, rows.length, 5).setValues(rows);
    inval_('Sessions');
  }
  return rows.length;
}

/** Crée ou modifie un cours. À la création, génère les séances du 1er mois à partir de `debut`. */
/** Réglage groupé : applique un champ (chauffeur, lieu) à plusieurs cours d'un coup. */
function reglerCours(ids, champs) {
  const permis = { Chauffeur: v => (v ? 1 : 0), Lieu: v => String(v || '').trim() };
  (ids || []).forEach(id => {
    const o = {};
    Object.keys(champs || {}).forEach(k => { if (permis[k]) o[k] = permis[k](champs[k]); });
    if (Object.keys(o).length) update_('Cours', id, o);
  });
  return getData();
}
function saveCours(o, debut) {
  const purger = !!o.Purger; delete o.Purger;
  if (o.ID) {
    const avant = Object.assign({}, read_('Cours').find(x => String(x.ID) === String(o.ID)) || {}); // copie : l'état d'avant la modification
    update_('Cours', o.ID, o);
    const norm = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean).sort().join(',');
    const joursChanges = o.Jours !== undefined && norm(o.Jours) !== norm(avant.Jours);
    if (joursChanges || (o.Heure !== undefined && String(o.Heure || '').trim() !== String(avant.Heure || '').trim())) {
      reprogrammerSeances_(o.ID, joursChanges);
    }
    if (purger) purgerHorsProgramme_(o.ID);
  } else {
    o.ID = id_();
    append_('Cours', o);
    SpreadsheetApp.flush();
    if (debut) planPeriod_(o, debut);
  }
  return getData();
}

/** Retire de l'agenda les événements liés à une séance (individuels ou regroupés "Enfants"). */
function retirerEvenementsSeance_(id) {
  try {
    read_('CalSync').forEach(r => {
      const k = String(r.Cle), m = k.match(/^(cours|coursFin|taxi)(G?)_(.+)$/);
      if (!m) return;
      const ids = m[2] ? m[3].split('+') : [m[3]];
      if (ids.indexOf(String(id)) < 0) return;
      try { const ev = getEvenementParId_(r.EventId); if (ev) ev.deleteEvent(); } catch (e) { /* déjà supprimé */ }
      delete_('CalSync', k);
    });
  } catch (e) { /* agenda inaccessible : sans importance, la synchronisation corrigera */ }
}

/**
 * Jours ou horaire d'un cours modifiés : les séances À VENIR ne suivent plus le bon planning.
 *  - jours changés : les séances "Prévue" futures tombant un jour qui n'est plus habituel sont supprimées ;
 *  - les événements Agenda des séances futures sont retirés (ils sont recréés à la prochaine synchronisation) ;
 *  - la session en cours est complétée selon les nouveaux jours, à partir d'aujourd'hui seulement.
 * Les séances faites, ratées, annulées ou passées ne sont jamais touchées.
 */
/** Retire de l'agenda les alertes de paiement d'un cours (leur date dépend des jours de cours : elles sont recréées à la synchronisation). */
function retirerPaiementsAgenda_(coursId) {
  try {
    read_('CalSync').forEach(r => {
      const m = String(r.Cle).match(/^pay_(.+)_\d{4}-\d{2}-\d{2}$/);
      if (!m || m[1].split('+').indexOf(String(coursId)) < 0) return;
      try { const ev = getEvenementParId_(r.EventId); if (ev) ev.deleteEvent(); } catch (e) { /* déjà supprimé */ }
      delete_('CalSync', r.Cle);
    });
  } catch (e) { /* agenda inaccessible : la synchronisation corrigera */ }
}
/** Supprime les séances « Prévue » à venir qui tombent un jour qui n'est plus au programme du cours
 *  (sauf celles décalées volontairement : note « reportée du … »), et retire leurs événements Agenda. */
function purgerHorsProgramme_(coursId) {
  const c = read_('Cours').find(x => String(x.ID) === String(coursId));
  if (!c) return 0;
  const joursOk = String(c.Jours || '').split(',').map(x => DAYS.indexOf(x.trim())).filter(i => i >= 0);
  if (!joursOk.length) return 0;
  const t = fmt_(new Date());
  let n = 0;
  read_('Sessions').filter(s => String(s.CoursID) === String(coursId) && s.Statut === 'Prévue' && String(s.Date).slice(0, 10) >= t && !/^reportée du/.test(String(s.Note || ''))).forEach(s => {
    const d = String(s.Date).slice(0, 10).split('-').map(Number);
    if (joursOk.indexOf(new Date(d[0], d[1] - 1, d[2]).getDay()) >= 0) return;
    retirerEvenementsSeance_(s.ID);
    delete_('Sessions', s.ID);
    n++;
  });
  return n;
}
function reprogrammerSeances_(coursId, joursChanges) {
  const c = read_('Cours').find(x => String(x.ID) === String(coursId));
  if (!c) return;
  retirerPaiementsAgenda_(coursId);
  const t = fmt_(new Date());
  const joursOk = String(c.Jours || '').split(',').map(x => DAYS.indexOf(x.trim())).filter(i => i >= 0);
  read_('Sessions')
    .filter(s => String(s.CoursID) === String(coursId) && s.Statut === 'Prévue' && String(s.Date).slice(0, 10) >= t)
    .forEach(s => {
      const d = String(s.Date).slice(0, 10).split('-').map(Number);
      const jourOk = joursOk.indexOf(new Date(d[0], d[1] - 1, d[2]).getDay()) >= 0;
      retirerEvenementsSeance_(s.ID);
      if (joursChanges && !jourOk && !/^reportée du/.test(String(s.Note || ''))) delete_('Sessions', s.ID);
    });
  if (joursOk.length) {
    const b = sessionBounds_(c, t);
    if (b) planPeriod_(c, b.cur, t);
  }
}

/** Séance non faite : la marque "Reportée" et crée une nouvelle séance prévue à la nouvelle date. */
function reporterSeance(id, newDate) {
  const s = read_('Sessions').find(x => String(x.ID) === String(id));
  if (!s) throw new Error('Séance introuvable');
  update_('Sessions', id, { Statut: 'Reportée', Note: 'reportée au ' + newDate });
  append_('Sessions', {
    ID: id_(), Date: newDate, CoursID: s.CoursID, Statut: 'Prévue',
    Note: 'reportée du ' + String(s.Date).slice(0, 10)
  });
  return getData();
}

function saveSeance(o) {
  if (o.ID) {
    const avant = Object.assign({}, read_('Sessions').find(x => String(x.ID) === String(o.ID)) || {});
    update_('Sessions', o.ID, o);
    // date ou horaire modifiés : l'ancien événement Agenda est retiré (recréé à la prochaine synchronisation)
    const dateChg = o.Date !== undefined && String(o.Date).slice(0, 10) !== String(avant.Date).slice(0, 10);
    const heureChg = o.Heure !== undefined && String(o.Heure || '').trim() !== String(avant.Heure || '').trim();
    if (dateChg || heureChg) retirerEvenementsSeance_(o.ID);
  }
  else append_('Sessions', Object.assign({ ID: id_() }, o));
  return getData();
}
/**
 * Suppression "douce" : la séance n'est pas effacée, elle passe au statut "Supprimée" (corbeille de
 * l'appli) et peut être restaurée. L'événement Agenda lié est retiré. Les dates supprimées ne sont
 * jamais re-planifiées automatiquement.
 */
function deleteSeance(id) {
  const s = read_('Sessions').find(x => String(x.ID) === String(id));
  if (s && s.Statut !== 'Supprimée') {
    update_('Sessions', id, { Statut: 'Supprimée', Avant: s.Statut });
    retirerEvenementsSeance_(id);
  }
  return getData();
}
function restoreSeance(id) {
  const s = read_('Sessions').find(x => String(x.ID) === String(id));
  if (s && s.Statut === 'Supprimée') update_('Sessions', id, { Statut: s.Avant || 'Prévue', Avant: '' });
  return getData();
}

/** Enregistre un paiement. À la création, planifie les séances de la période payée (début = champ Mois). */
function savePaiement(o) {
  if (o.ID) {
    update_('Versements', o.ID, o);
  } else {
    append_('Versements', Object.assign({ ID: id_() }, o));
    SpreadsheetApp.flush();
    const c = read_('Cours').find(x => String(x.ID) === String(o.CoursID));
    if (c) planPeriod_(c, o.Mois || o.Date);
  }
  return getData();
}
function deletePaiement(id) { delete_('Versements', id); return getData(); }

/** Supprime toutes les lignes d'un onglet dont la colonne `col` vaut `val`. */
function deleteWhere_(name, col, val) {
  const s = sh_(name);
  const v = s.getDataRange().getValues();
  const j = v[0].indexOf(col);
  if (j < 0) return;
  for (let i = v.length - 1; i >= 1; i--) {
    if (String(v[i][j]) === String(val)) deleteRowSafe_(s, i + 1, v[0].length);
  }
  inval_(name);
}

/** Supprime un cours avec ses séances et ses paiements. */
function deleteCours(id) {
  deleteWhere_('Sessions', 'CoursID', id);
  deleteWhere_('Versements', 'CoursID', id);
  delete_('Cours', id);
  return getData();
}

/** Supprime un enfant avec tous ses cours, séances et paiements. */
function deleteEnfant(id) {
  read_('Cours').filter(c => String(c.EnfantID) === String(id)).forEach(c => {
    deleteWhere_('Sessions', 'CoursID', c.ID);
    deleteWhere_('Versements', 'CoursID', c.ID);
  });
  deleteWhere_('Cours', 'EnfantID', id);
  delete_('Enfants', id);
  return getData();
}

/** Dossier Drive racine de l'onglet "Sujets" (parcours de fichiers de cours). */
const SUJET_ROOT_ID = '1pGH1yb-KfAe83wlCUqxJh6Vj8c9RtkWu';

/**
 * Liste le contenu (sous-dossiers + fichiers) d'un dossier Drive.
 * Appelé depuis le client pour naviguer dans l'onglet "Sujets".
 */
function dansDossier_(folder, racineId) {
  let f = folder;
  for (let i = 0; i < 12 && f; i++) {
    if (f.getId() === racineId) return true;
    const it = f.getParents();
    f = it.hasNext() ? it.next() : null;
  }
  return false;
}
function listDrive(folderId) {
  // Réservé au compte d'origine, et uniquement DANS le dossier des sujets : jamais le reste du Drive du propriétaire.
  if (!CTX || !CTX.legacy) throw new Error("Les sujets ne sont pas disponibles pour ce compte.");
  const folder = DriveApp.getFolderById(folderId || SUJET_ROOT_ID);
  if (!dansDossier_(folder, SUJET_ROOT_ID)) throw new Error('Dossier non autorisé.');
  const tz = Session.getScriptTimeZone();
  const out = { id: folder.getId(), name: folder.getName(), folders: [], files: [] };

  const fIt = folder.getFolders();
  while (fIt.hasNext()) {
    const f = fIt.next();
    out.folders.push({ id: f.getId(), name: f.getName() });
  }
  const fileIt = folder.getFiles();
  while (fileIt.hasNext()) {
    const file = fileIt.next();
    out.files.push({
      id: file.getId(),
      name: file.getName(),
      mimeType: file.getMimeType(),
      url: file.getUrl(),
      size: file.getSize(),
      updated: Utilities.formatDate(file.getLastUpdated(), tz, 'yyyy-MM-dd')
    });
  }
  out.folders.sort((a, b) => a.name.localeCompare(b.name));
  out.files.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

/* ===================== Rappels via Google Agenda =====================
 * Au lieu d'un email, on crée de vrais événements dans l'agenda Google PARTAGÉ
 * "Famille" (voir FAMILLE_CAL_ID), avec des rappels natifs (popup + alarme sur
 * le téléphone via l'appli Agenda). Comme c'est un agenda partagé unique, tout
 * abonné le voit directement, sans invitation individuelle à accepter.
 * Trois rappels possibles (indépendants, réglables dans Réglages) :
 *  - la veille au soir (20h00 la veille, popup Agenda)
 *  - le matin même (~7h00, popup Agenda)
 *  - 1h avant : uniquement pour les cours particuliers PAYANTS (pas le lycée,
 *    qui est gratuit)
 * Un tableau "CalSync" retient quel événement Agenda a déjà été créé pour
 * quelle séance/quel créneau, pour ne jamais dupliquer en resynchronisant.
 */

/** L'agenda partagé "Famille" où sont créés tous les événements. Le compte qui exécute
 *  le script doit y avoir un accès "Apporter des modifications et gérer le partage". */
function familleCal_() {
  if (!CTX || !CTX.calId) throw new Error("Les rappels Google Agenda ne sont pas encore activés pour ce compte.");
  const cal = CalendarApp.getCalendarById(CTX.calId);
  if (!cal) throw new Error('Agenda "Famille" introuvable ou inaccessible (vérifie le partage et l\'ID : ' + CTX.calId + ').');
  return cal;
}

/** Retrouve un événement par son ID, que ce soit sur l'agenda "Famille" actuel ou
 *  (pour les anciens événements) sur le calendrier personnel utilisé avant ce changement. */
function getEvenementParId_(id) {
  try { const ev = familleCal_().getEventById(id); if (ev) return ev; } catch (e) { /* ignore */ }
  try { const ev = CalendarApp.getDefaultCalendar().getEventById(id); if (ev) return ev; } catch (e) { /* ignore */ }
  return null;
}

/** Charge TOUTE la table "CalSync" une seule fois en mémoire (au lieu de la relire à
 *  chaque créneau vérifié, ce qui devenait très lent avec beaucoup d'entrées). */
function chargerCalSync_() {
  const map = {};
  read_('CalSync').forEach(r => { map[r.Cle] = r.EventId; });
  return map;
}
/** Enregistre un événement dans "CalSync" (feuille + map en mémoire tenue à jour). */
function calSyncSet_(calSync, key, eventId) {
  if (calSync[key] !== undefined) update_('CalSync', key, { EventId: eventId });
  else append_('CalSync', { Cle: key, EventId: eventId });
  calSync[key] = eventId;
}

/** Exécute `fn` sous verrou : empêche deux synchronisations simultanées (déclencheur
 *  quotidien + bouton, ou deux appareils) de créer chacune le même événement. */
function avecVerrou_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw new Error('Une autre synchronisation est déjà en cours : réessaie dans un instant.');
  try { return fn(); } finally { lock.releaseLock(); }
}

/** Clé d'identification d'un événement (titre + heure de début) pour détecter ceux qui existent déjà. */
function cleEvt_(titre, start) { return titre + '|' + start.getTime(); }

/** Charge UNE fois les événements déjà présents sur l'agenda Famille pour la période à synchroniser :
 *  si le suivi "CalSync" a été perdu, on réutilise l'événement existant au lieu d'en créer un second. */
function chargerEvenementsExistants_(cal, horizonJours) {
  const map = {};
  const debut = new Date(Date.now() - 86400000);
  const fin = new Date(Date.now() + (horizonJours + 2) * 86400000);
  cal.getEvents(debut, fin).forEach(ev => {
    const k = cleEvt_(ev.getTitle(), ev.getStartTime());
    if (!map[k]) map[k] = ev.getId();
  });
  return map;
}

function normMat_(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
}

/** Option `location` d'un événement Agenda à partir de l'emplacement du cours (vide = rien). */
function lieuOpts_(c) {
  const l = String((c && c.Lieu) || '').trim();
  return l ? { location: l } : {};
}

/** Ajoute les rappels demandés à un événement, selon les préférences. allow1h=false pour le lycée (gratuit).
 *  Les minutes identiques ne sont ajoutées qu'une fois (ex. cours à 8h : "le matin" = "1h avant"). */
function addReminders_(event, cfg, allow1h) {
  const minutes = [];
  if (cfg.veille) {
    // la veille AU SOIR (à l'heure choisie, 20h00 par défaut), et non 24 h avant l'heure du cours
    const st = event.getStartTime(), hv = String(cfg.heureVeille || '20:00').split(':'), veilleMin = (Number(hv[0]) || 0) * 60 + (Number(hv[1]) || 0);
    minutes.push(Math.min(st.getHours() * 60 + st.getMinutes() + (24 * 60 - veilleMin), 40320));
  }
  if (cfg.matin) {
    const start = event.getStartTime();
    const minutesDuJour = start.getHours() * 60 + start.getMinutes();
    const avant = minutesDuJour - 7 * 60; // vise ~7h00 le jour même
    if (avant > 0) minutes.push(avant);
  }
  if (allow1h && cfg.uneHeure) minutes.push(60);
  minutes.filter((m, i) => minutes.indexOf(m) === i).forEach(m => event.addPopupReminder(m));
}

/** Projette les créneaux du lycée (récurrents par jour de semaine) sur les prochains jours et crée les événements manquants.
 *  Un même créneau (jour + horaire + matière) partagé par plusieurs enfants = UN SEUL événement
 *  (avant : un événement par enfant, donc des notifications en double). */
function syncEcoleVersAgenda_(cfg, horizonJours, deadline) {
  // Par défaut, le lycée n'est PAS ajouté à l'agenda du tout : c'est un choix explicite
  // (case "Ajouter le lycée à l'agenda" dans les réglages). Tant qu'elle n'est pas cochée,
  // on ne crée strictement aucun événement pour le lycée.
  if (!cfg.ecoleAgenda) return { n: 0, more: false, echecs: [] };
  const ecole = read_('Ecole');
  if (!ecole.length) return { n: 0, more: false, echecs: [] };
  const enfants = read_('Enfants');
  const groupes = {};
  ecole.forEach(x => {
    const k = x.Jour + '|' + x.Horaire + '|' + normMat_(x.Matiere);
    (groupes[k] = groupes[k] || { jour: x.Jour, horaire: x.Horaire, matiere: x.Matiere, membres: [] }).membres.push(x);
  });
  const liste = Object.keys(groupes).map(k => groupes[k]);
  const cal = familleCal_();
  const today = new Date();
  const calSync = chargerCalSync_();
  const existants = chargerEvenementsExistants_(cal, horizonJours);
  let n = 0, more = false;
  for (let i = 0; i <= horizonJours; i++) {
    if (more) break;
    const d = new Date(today);
    d.setDate(d.getDate() + i);
    const dateStr = fmt_(d);
    const abbr = DAYS[d.getDay()];
    for (const g of liste.filter(g => g.jour === abbr)) {
      if (Date.now() > deadline) { more = true; break; }
      const ids = g.membres.map(x => String(x.ID)).sort();
      const key = 'ecoleG_' + ids.join('+') + '_' + dateStr;
      // déjà créé (nouvelle clé, ou ancienne clé par enfant d'avant ce correctif)
      if (calSync[key] || g.membres.some(x => calSync['ecole_' + x.ID + '_' + dateStr])) continue;
      const m = String(g.horaire || '').match(/(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})/);
      if (!m) continue;
      const start = new Date(d); start.setHours(+m[1], +m[2], 0, 0);
      const end = new Date(d); end.setHours(+m[3], +m[4], 0, 0);
      const noms = g.membres.map(x => (enfants.find(e => String(e.ID) === String(x.EnfantID)) || {}).Nom || '')
        .filter((v, k, a) => v && a.indexOf(v) === k);
      const titre = '🏫 ' + (noms.length > 1 ? 'Enfants' : (noms[0] || '')) + ' — ' + g.matiere;
      const deja = existants[cleEvt_(titre, start)];
      if (deja) { calSyncSet_(calSync, key, deja); continue; } // adopte l'événement existant
      // Créé directement sur l'agenda partagé "Famille" : visible chez tout le monde,
      // pas besoin d'invitation individuelle à accepter.
      const event = cal.createEvent(titre, start, end);
      // Rappel seulement si en plus explicitement demandé (case "ecoleAlerte").
      if (cfg.ecoleAlerte) addReminders_(event, cfg, false);
      calSyncSet_(calSync, key, event.getId());
      existants[cleEvt_(titre, start)] = event.getId();
      n++;
    }
  }
  return { n, more, echecs: [] };
}

/** Crée les événements manquants pour les séances de cours particuliers "Prévue" à venir.
 *  Même date + même matière + même horaire pour plusieurs enfants = UN SEUL événement, intitulé "Enfants". */
function syncCoursVersAgenda_(cfg, horizonJours, deadline) {
  const echecsTaxi = [];
  let nTaxi = 0;
  const cours = read_('Cours');
  const enfants = read_('Enfants');
  const cal = familleCal_();
  const todayStr = fmt_(new Date());
  const limiteStr = fmt_(new Date(Date.now() + horizonJours * 86400000));
  const aFaire = read_('Sessions')
    .filter(s => s.Statut === 'Prévue' && String(s.Date).slice(0, 10) >= todayStr && String(s.Date).slice(0, 10) <= limiteStr);
  const calSync = chargerCalSync_();
  const existants = chargerEvenementsExistants_(cal, horizonJours);
  const groupes = {};
  aFaire.forEach(s => {
    const c = cours.find(c => String(c.ID) === String(s.CoursID));
    const heure = String(s.Heure || '').trim() || String((c && c.Heure) || ''); // horaire propre à la séance, sinon celui du cours
    if (!c || !heure) return;
    const m = heure.match(/(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})/);
    if (!m) return;
    const date = String(s.Date).slice(0, 10);
    const k = date + '|' + normMat_(c.Matiere) + '|' + normMat_(c.Prof) + '|' + heure;
    (groupes[k] = groupes[k] || { date: date, m: m, items: [] }).items.push({ s: s, c: c });
  });
  const uniq = a => a.filter((v, i) => v && a.indexOf(v) === i);
  let n = 0, more = false;
  for (const k of Object.keys(groupes).sort()) {
    if (Date.now() > deadline) { more = true; break; }
    const gr = groupes[k];
    nTaxi += syncTaxi_(gr, cfg, cal, calSync, enfants, echecsTaxi);
    const ids = gr.items.map(x => String(x.s.ID)).sort();
    const key = ids.length === 1 ? 'cours_' + ids[0] : 'coursG_' + ids.join('+');
    if (calSync[key] || gr.items.some(x => calSync['cours_' + x.s.ID])) continue;
    const m = gr.m;
    const dateBase = new Date(gr.date + 'T00:00');
    const start = new Date(dateBase); start.setHours(+m[1], +m[2], 0, 0);
    const end = new Date(dateBase); end.setHours(+m[3], +m[4], 0, 0);
    const noms = uniq(gr.items.map(x => (enfants.find(e => String(e.ID) === String(x.c.EnfantID)) || {}).Nom || ''));
    const qui = noms.length > 1 ? 'Enfants' : (noms[0] || '');
    const profs = uniq(gr.items.map(x => String(x.c.Prof || '').trim()));
    const c0 = gr.items[0].c;
    const lieux = uniq(gr.items.map(x => String(x.c.Lieu || '').trim()));
    const opts = lieux.length === 1 ? { location: lieux[0] } : {};
    const titre = '📚 ' + qui + ' — ' + c0.Matiere + (profs.length === 1 ? ' (' + profs[0] + ')' : '');
    const deja = existants[cleEvt_(titre, start)];
    if (deja) { calSyncSet_(calSync, key, deja); continue; } // adopte l'événement existant (pas de doublon)
    // Créé directement sur l'agenda partagé "Famille" : visible chez tout le monde,
    // pas besoin d'invitation individuelle à accepter.
    const event = cal.createEvent(titre, start, end, opts);
    addReminders_(event, cfg, true);
    calSyncSet_(calSync, key, event.getId());
    existants[cleEvt_(titre, start)] = event.getId();
    n++;

    // Rappel "récupération" 30 min avant la FIN du cours : un petit événement à part
    // (pas juste un rappel sur l'événement principal), car son titre porte le message
    // et une alarme Google ne peut se caler que par rapport au DÉBUT d'un événement.
    if (cfg.rappelFin) {
      const dureeMin = (end.getTime() - start.getTime()) / 60000;
      if (dureeMin > 30) {
        const keyFin = ids.length === 1 ? 'coursFin_' + ids[0] : 'coursFinG_' + ids.join('+');
        if (!calSync[keyFin]) {
          const finStart = new Date(end.getTime() - 30 * 60000);
          const finEnd = new Date(finStart.getTime() + 60000); // 1 min, juste pour exister
          const titreFin = '🚗 Récupération ' + qui + ' — le cours se termine dans 30 min';
          const dejaFin = existants[cleEvt_(titreFin, finStart)];
          if (dejaFin) {
            calSyncSet_(calSync, keyFin, dejaFin);
          } else {
            const eventFin = cal.createEvent(titreFin, finStart, finEnd, opts);
            eventFin.addPopupReminder(0); // notifie immédiatement à l'heure de cet événement
            calSyncSet_(calSync, keyFin, eventFin.getId());
            existants[cleEvt_(titreFin, finStart)] = eventFin.getId();
          }
        }
      }
    }
  }
  return { n: n + nTaxi, more, echecs: echecsTaxi };
}

/** Remplace l'ancien invité du chauffeur par le nouveau sur tous les trajets À VENIR déjà dans l'agenda
 *  (les trajets passés ne sont pas touchés). Sans nouvelle adresse, l'ancien invité est simplement retiré. */
function migrerInviteChauffeur_(ancien, nouveau) {
  ancien = String(ancien || '').trim().toLowerCase(); nouveau = String(nouveau || '').trim().toLowerCase();
  if (!ancien || ancien === nouveau) return 0;
  const today = fmt_(new Date()), dates = {};
  read_('Sessions').forEach(x => { dates[String(x.ID)] = String(x.Date).slice(0, 10); });
  let n = 0;
  read_('CalSync').forEach(r => {
    const m = String(r.Cle).match(/^taxiG?_(.+)$/);
    if (!m || n >= 80) return; // 80 par passage au plus : on reste rapide
    const ds = m[1].split('+').map(id => dates[id]).filter(Boolean).sort();
    if (!ds.length || ds[ds.length - 1] < today) return;
    try {
      const ev = getEvenementParId_(r.EventId); if (!ev) return;
      ev.removeGuest(ancien);
      if (nouveau) ev.addGuest(nouveau);
      n++;
    } catch (e) { /* événement supprimé à la main ou agenda inaccessible : sans importance */ }
  });
  return n;
}
/** Bouton « Remplacer l'ancien invité » : à utiliser quand l'e-mail du chauffeur a DÉJÀ été changé (l'ancienne adresse est donnée ici). */
function corrigerInvitesChauffeur(ancien) {
  const nouveau = String(getConfig().emailChauffeur || '').trim().toLowerCase();
  const n = migrerInviteChauffeur_(ancien, nouveau);
  return { n: n, email: nouveau };
}
/** Chauffeur de taxi : pour chaque séance d'un cours marqué « 🚕 chauffeur », crée un petit événement à part
 *  (prénom + heure + lieu, RIEN d'autre) où le chauffeur est INVITÉ. Il le reçoit dans son Google Agenda
 *  sans aucun accès à l'agenda Famille ni à l'appli. Aucun effet sans e-mail du chauffeur. */
function syncTaxi_(gr, cfg, cal, calSync, enfants, echecs) {
  const email = String(cfg.emailChauffeur || '').trim();
  if (!email) return 0;
  const oui = x => ['1', 'true', 'oui'].indexOf(String(x.c.Chauffeur).toLowerCase()) >= 0;
  const items = gr.items.filter(oui);
  if (!items.length) return 0;
  const ids = items.map(x => String(x.s.ID)).sort();
  const key = ids.length === 1 ? 'taxi_' + ids[0] : 'taxiG_' + ids.join('+');
  if (calSync[key] || ids.some(i => calSync['taxi_' + i])) return 0;
  const m = gr.m, dateBase = new Date(gr.date + 'T00:00');
  const start = new Date(dateBase); start.setHours(+m[1], +m[2], 0, 0);
  const end = new Date(dateBase); end.setHours(+m[3], +m[4], 0, 0);
  const noms = items.map(x => (enfants.find(e => String(e.ID) === String(x.c.EnfantID)) || {}).Nom || '').filter((v, i, a) => v && a.indexOf(v) === i);
  const hh = d => ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  const lieux = items.map(x => String(x.c.Lieu || '').trim()).filter((v, i, a) => v && a.indexOf(v) === i);
  const opts = Object.assign({ guests: email, sendInvites: true }, lieux.length === 1 ? { location: lieux[0] } : {});
  let event;
  try { event = cal.createEvent('🚕 ' + noms.join(' & ') + ' — ' + hh(start) + '–' + hh(end), start, end, opts); }
  catch (e) { if (echecs) echecs.push('🚕 ' + gr.date + ' ' + noms.join(' & ') + ' : ' + ((e && e.message) || e)); return 0; }
  ['setGuestsCanSeeGuests', 'setGuestsCanInviteOthers', 'setGuestsCanModify'].forEach(f => { try { event[f](false); } catch (e) { /* facultatif */ } });
  calSyncSet_(calSync, key, event.getId());
  return 1;
}

/** Diagnostic du chauffeur (bouton « Tester l'envoi » des Réglages) : dit ce qui est configuré et envoie tout de suite
 *  une invitation de test, pour voir si Google l'envoie vraiment (et sinon pourquoi). */
function testerChauffeur() {
  const email = String(getConfig().emailChauffeur || '').trim();
  const coches = read_('Cours').filter(c => ['1', 'true', 'oui'].indexOf(String(c.Chauffeur).toLowerCase()) >= 0);
  const todayStr = fmt_(new Date()), limiteStr = fmt_(new Date(Date.now() + 30 * 86400000));
  const ids = coches.map(c => String(c.ID));
  const avenir = read_('Sessions').filter(s => s.Statut === 'Prévue' && ids.indexOf(String(s.CoursID)) >= 0 && String(s.Date).slice(0, 10) >= todayStr && String(s.Date).slice(0, 10) <= limiteStr).length;
  const calSync = chargerCalSync_();
  const envoyees = Object.keys(calSync).filter(k => /^taxiG?_/.test(k)).length;
  const r = { email: email, coursCoches: coches.length, seancesAVenir: avenir, invitationsDejaCreees: envoyees, test: null };
  if (!email) { r.test = 'Aucun e-mail du chauffeur enregistré.'; return r; }
  const start = new Date(Date.now() + 10 * 60 * 1000), end = new Date(Date.now() + 25 * 60 * 1000);
  try {
    const ev = familleCal_().createEvent('🚕 Test Darsy+ — invitation chauffeur', start, end, { guests: email, sendInvites: true });
    ['setGuestsCanSeeGuests', 'setGuestsCanInviteOthers', 'setGuestsCanModify'].forEach(f => { try { ev[f](false); } catch (e) { /* facultatif */ } });
    r.test = 'ok';
    r.heure = Utilities.formatDate(start, Session.getScriptTimeZone(), 'HH:mm');
  } catch (e) { r.test = 'Échec : ' + ((e && e.message) || e); }
  return r;
}


/* ===================== Chauffeur de taxi : trajets, rémunération, paiements =====================
 * Un trajet = une séance (ou un groupe de séances à la même date, même matière, même prof, même horaire)
 * d'un cours marqué « Prévenir le chauffeur ». Un seul montant par trajet pour tous (réglage « tarifTrajet »).
 * Un trajet est « fait » dès que la séance est faite ; il est « payé » quand un paiement au chauffeur le contient. */
function debutSemaine_(dateStr) {
  const p = dateStr.split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2]);
  return addDays_(dateStr, -d.getDay()); // la semaine commence le dimanche
}
function trajetsChauffeur_(du, au) {
  const cours = read_('Cours').filter(c => ['1', 'true', 'oui'].indexOf(String(c.Chauffeur).toLowerCase()) >= 0);
  if (!cours.length) return [];
  const parId = {}; cours.forEach(c => { parId[String(c.ID)] = c; });
  const enfants = read_('Enfants'), groupes = {};
  read_('Sessions').forEach(s => {
    const c = parId[String(s.CoursID)], d = String(s.Date).slice(0, 10);
    if (!c || d < du || d > au || (s.Statut !== 'Prévue' && s.Statut !== 'Faite')) return;
    const heure = String(s.Heure || '').trim() || String(c.Heure || '');
    const k = d + '|' + normMat_(c.Matiere) + '|' + normMat_(c.Prof) + '|' + heure;
    const g = groupes[k] = groupes[k] || { cle: k, date: d, heure: heure, enfants: [], lieu: '', matiere: c.Matiere, faite: false, nbOui: 0, nbNon: 0, nbVide: 0, prevues: 0, ids: [] };
    const nom = (enfants.find(e => String(e.ID) === String(c.EnfantID)) || {}).Nom || '';
    if (nom && g.enfants.indexOf(nom) < 0) g.enfants.push(nom);
    if (!g.lieu && c.Lieu) g.lieu = String(c.Lieu).trim();
    if (s.Statut === 'Faite') {
      // « oui » = confirmé par la famille : le chauffeur a ramené les enfants ; « non » = ce n'est pas lui (jamais payé) ;
      // vide = pas encore confirmé (jamais payé tant que la famille n'a pas confirmé)
      const tr = String(s.Trajet || '').toLowerCase();
      g.ids.push(String(s.ID));
      if (tr === 'oui') { g.nbOui++; g.faite = true; } else if (tr === 'non') g.nbNon++; else g.nbVide++;
    } else g.prevues++;
  });
  return Object.keys(groupes).map(k => { const g = groupes[k]; g.manque = !g.faite && g.nbNon > 0 && g.nbVide === 0 && g.prevues === 0; g.aConfirmer = !g.faite && g.nbVide > 0; return g; }).sort((a, b) => (a.date + a.heure < b.date + b.heure ? -1 : 1));
}
function paiementsChauffeur_() {
  return read_('ChauffeurPaie').map(p => {
    let cles = []; try { cles = JSON.parse(String(p.Cles || '[]')); } catch (e) { /* ligne ancienne */ }
    return { ID: p.ID, Date: String(p.Date).slice(0, 10), Debut: String(p.Debut).slice(0, 10), Fin: String(p.Fin).slice(0, 10), Montant: Number(p.Montant) || 0, Trajets: Number(p.Trajets) || 0, Cles: cles, Note: p.Note || '' };
  }).sort((a, b) => (a.Date < b.Date ? 1 : -1));
}
/** Trajets enrichis de leur état (fait ou prévu, payé ou non) sur une période, avec les totaux pour un tarif donné. */
function etatChauffeur_(du, au) {
  const paies = paiementsChauffeur_(), payes = {};
  paies.forEach(p => p.Cles.forEach(k => { payes[k] = p.Date; }));
  const tarif = Number(configBrute_().tarifTrajet) || 0;
  const trajets = trajetsChauffeur_(du, au).map(t => Object.assign({}, t, { paye: !!payes[t.cle] && t.faite, payeLe: t.faite && payes[t.cle] ? payes[t.cle] : '' }));
  return { tarif: tarif, trajets: trajets, paiements: paies };
}
/** Bilan d'un mois : trajets effectués, payés, reste à payer (tout ce qui est fait et pas payé), à venir et total prévu. */
function bilanChauffeur_(e, mois, auj) {
  const m = (l) => ({ n: l.length, montant: l.length * e.tarif });
  const duMois = e.trajets.filter(x => x.date.slice(0, 7) === mois);
  return {
    effectues: m(duMois.filter(x => x.faite)),
    payes: m(duMois.filter(x => x.paye)),
    reste: m(e.trajets.filter(x => x.faite && !x.paye)),
    aVenir: m(duMois.filter(x => !x.faite && !x.manque && !x.aConfirmer && x.date >= auj)),
    nonEffectues: m(duMois.filter(x => x.manque)),
    aConfirmer: m(duMois.filter(x => x.aConfirmer)),
    prevu: m(duMois.filter(x => !x.manque))
  };
}
/** Une pastille par trajet du mois : « faite » (payée ou non), « manque » (pas fait par le chauffeur) ou « prevu ». */
function pastillesMois_(e, mois) {
  return e.trajets.filter(x => x.date.slice(0, 7) === mois).map(x => ({ date: x.date, heure: x.heure, etat: x.faite ? (x.paye ? 'paye' : 'fait') : (x.manque ? 'manque' : (x.aConfirmer ? 'confirmer' : 'prevu')) }));
}
/** Résumé pour le tableau de bord de la famille (null si aucun cours n'utilise le chauffeur et aucun tarif n'est réglé). */
function resumeChauffeur_() {
  const t = fmt_(new Date()), deb = debutSemaine_(t), finSem = addDays_(deb, 6), mois = t.slice(0, 7);
  const e = etatChauffeur_(addDays_(t, -90), addDays_(t, 62));
  if (!e.trajets.length && !e.paiements.length && !e.tarif) return null;
  const dus = e.trajets.filter(x => x.faite && !x.paye);
  const sem = e.trajets.filter(x => x.date >= deb && x.date <= finSem && !x.manque);
  const reste = e.trajets.filter(x => !x.faite && !x.manque && !x.aConfirmer && x.date >= t && x.date.slice(0, 7) === mois);
  const bilan = bilanChauffeur_(e, mois, t);
  return {
    tarif: e.tarif,
    aConfirmer: e.trajets.filter(x => x.aConfirmer).length,
    mois: bilan,
    pastilles: pastillesMois_(e, mois),
    aPrevoir: { n: bilan.reste.n + bilan.aVenir.n, montant: bilan.reste.montant + bilan.aVenir.montant, dus: bilan.reste, aVenir: bilan.aVenir },
    aPayer: { n: dus.length, montant: dus.length * e.tarif },
    semaine: { n: sem.length, faits: sem.filter(x => x.faite).length, montant: sem.length * e.tarif },
    aVenirMois: { n: reste.length, montant: reste.length * e.tarif },
    payeMois: e.paiements.filter(p => p.Date.slice(0, 7) === mois).reduce((a, p) => a + p.Montant, 0),
    paiements: e.paiements.slice(0, 12).map(p => ({ ID: p.ID, Date: p.Date, Debut: p.Debut, Fin: p.Fin, Montant: p.Montant, Trajets: p.Trajets }))
  };
}
/** « Payer le chauffeur » : règle d'un coup les trajets faits et pas encore payés entre deux dates. */
function payerChauffeur(debut, fin) {
  debut = String(debut || '').slice(0, 10); fin = String(fin || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(debut) || !/^\d{4}-\d{2}-\d{2}$/.test(fin) || debut > fin) throw new Error('Période invalide.');
  const e = etatChauffeur_(debut, fin);
  if (!e.tarif) throw new Error('Indique d\'abord le tarif par trajet (Réglages).');
  const dus = e.trajets.filter(x => x.faite && !x.paye);
  if (!dus.length) throw new Error('Aucun trajet à payer sur cette période.');
  append_('ChauffeurPaie', { ID: id_(), Date: fmt_(new Date()), Debut: debut, Fin: fin, Montant: dus.length * e.tarif, Trajets: dus.length, Cles: JSON.stringify(dus.map(x => x.cle)), Note: '' });
  return getData();
}
/** Page « Chauffeur » de la famille : l'historique des trajets (et ceux à venir) avec leur état, pour les relire et les corriger. */
function listeTrajets(du, au) {
  const t = fmt_(new Date());
  du = du ? String(du).slice(0, 10) : addDays_(t, -120); au = au ? String(au).slice(0, 10) : addDays_(t, 45);
  const e = etatChauffeur_(du, au);
  return {
    tarif: e.tarif,
    trajets: e.trajets.slice().reverse().map(x => ({ cle: x.cle, date: x.date, heure: x.heure, enfants: x.enfants, lieu: x.lieu, ids: x.ids, faite: x.faite, manque: !!x.manque, aConfirmer: !!x.aConfirmer, prevu: !x.ids.length, paye: x.paye, payeLe: x.payeLe || '' })),
    paiements: e.paiements.slice(0, 24).map(p => ({ ID: p.ID, Date: p.Date, Debut: p.Debut, Fin: p.Fin, Montant: p.Montant, Trajets: p.Trajets }))
  };
}
/** Confirme (« oui » : le chauffeur a ramené les enfants), infirme (« non ») ou remet « à confirmer » (vide) des trajets. Un trajet déjà payé ne se modifie pas. */
function definirTrajets(ids, valeur) {
  valeur = String(valeur || '').toLowerCase();
  if (['oui', 'non', ''].indexOf(valeur) < 0) throw new Error('Valeur invalide.');
  const liste = (ids || []).map(String);
  if (!liste.length) return getData();
  const sess = read_('Sessions').filter(s => liste.indexOf(String(s.ID)) >= 0 && s.Statut === 'Faite');
  if (sess.length) {
    const ds = sess.map(s => String(s.Date).slice(0, 10)).sort();
    const e = etatChauffeur_(ds[0], ds[ds.length - 1]);
    if (e.trajets.some(x => x.paye && x.ids.some(i => liste.indexOf(i) >= 0))) throw new Error('Trajet déjà payé : annule d\'abord le paiement au chauffeur.');
  }
  sess.forEach(s => update_('Sessions', s.ID, { Trajet: valeur }));
  return getData();
}
/** Aperçu avant paiement : combien de trajets faits et pas encore payés sur la période, et pour combien. */
function apercuChauffeur(debut, fin) {
  const e = etatChauffeur_(String(debut).slice(0, 10), String(fin).slice(0, 10));
  const dus = e.trajets.filter(x => x.faite && !x.paye);
  return { n: dus.length, tarif: e.tarif, montant: dus.length * e.tarif };
}
function supprimerPaiementChauffeur(id) { delete_('ChauffeurPaie', id); return getData(); }
/** Espace du chauffeur (compte de rôle « chauffeur ») : ses trajets, ses gains, ce qu'il a reçu. Rien d'autre de la famille. */
function espaceChauffeur(compte) {
  const t = fmt_(new Date()), deb = debutSemaine_(t), finSem = addDays_(deb, 6), mois = t.slice(0, 7);
  const e = etatChauffeur_(addDays_(t, -60), addDays_(t, 62));
  const sem = e.trajets.filter(x => x.date >= deb && x.date <= finSem && !x.manque);
  const dus = e.trajets.filter(x => x.faite && !x.paye);
  const proprio = trouverParId_(compte.ParentID) || {};
  const vue = x => ({ date: x.date, heure: x.heure, enfants: x.enfants, lieu: x.lieu, faite: x.faite, manque: !!x.manque, confirmer: !!x.aConfirmer, paye: x.paye, payeLe: x.payeLe || '' });
  return {
    de: proprio.Nom || '', tarif: e.tarif, aujourdhui: t, semaine: { debut: deb, fin: finSem },
    totaux: {
      trajetsSemaine: sem.length, gainSemaine: sem.length * e.tarif,
      aRecevoir: dus.length * e.tarif, trajetsARecevoir: dus.length,
      recuMois: e.paiements.filter(p => p.Date.slice(0, 7) === mois).reduce((a, p) => a + p.Montant, 0),
      recuTotal: e.paiements.reduce((a, p) => a + p.Montant, 0)
    },
    mois: bilanChauffeur_(e, mois, t),
    pastilles: pastillesMois_(e, mois),
    cetteSemaine: sem.map(vue),
    aVenir: e.trajets.filter(x => x.date > finSem).slice(0, 30).map(vue),
    recents: e.trajets.filter(x => x.date < deb).slice(-30).reverse().map(vue),
    paiements: e.paiements.slice(0, 12).map(p => ({ Date: p.Date, Debut: p.Debut, Fin: p.Fin, Montant: p.Montant, Trajets: p.Trajets }))
  };
}

/** Premier jour de cours (jours habituels du cours) à partir de `from` (yyyy-MM-dd, inclus). */
function premierJourCours_(c, from) {
  const days = String(c.Jours || '').split(',').map(x => DAYS.indexOf(x.trim())).filter(i => i >= 0);
  if (!days.length) return from;
  for (let i = 0; i < 14; i++) {
    const d = addDays_(from, i), p = d.split('-').map(Number);
    if (days.indexOf(new Date(p[0], p[1] - 1, p[2]).getDay()) >= 0) return d;
  }
  return from;
}

/**
 * Règle pour TOUS les cours payants : le paiement d'un cycle est dû le premier jour de cours du
 * cycle suivant. On crée un événement "💳 Paiement" ce jour-là (à l'heure du cours), avec :
 *  - une alerte 1 semaine avant,
 *  - une alerte à l'avant-dernière séance du cycle en cours,
 *  - une alerte à l'heure de l'événement.
 * Même date + même matière + même horaire pour plusieurs enfants = UN SEUL événement ("Enfants",
 * montant cumulé). L'événement est retiré dès que le prochain cycle est payé ou si l'échéance change.
 */
function syncPaiementsVersAgenda_(cfg, deadline) {
  if (!cfg.alertePaiement) return { n: 0, more: false, echecs: [] };
  const cours = read_('Cours'), enfants = read_('Enfants'), sessions = read_('Sessions'), paiements = read_('Versements');
  if (!cours.length) return { n: 0, more: false, echecs: [] };
  const cal = familleCal_();
  const calSync = chargerCalSync_();
  const existants = chargerEvenementsExistants_(cal, 45);
  const t = fmt_(new Date());
  const uniq = a => a.filter((v, i) => v && a.indexOf(v) === i);

  const groupes = {};
  cours.forEach(c => {
    const prix = Number(c.PrixMois) || 0;
    const libre = ['1', 'true', 'oui'].indexOf(String(c.TarifLibre).toLowerCase()) >= 0;
    if (prix <= 0 || libre || estUnique_(c)) return; // session unique : pas de paiement suivant à rappeler // cours gratuit ou à tarif libre (gestes) : pas de rappel de paiement
    const b = sessionBounds_(c, t);
    if (!b) return;
    const cur = b.cur, end = b.end;
    const due = premierJourCours_(c, end);
    const payeProchain = paiements.some(p => String(p.CoursID) === String(c.ID) && pstart_(p) >= addDays_(end, -7));
    if (payeProchain || due > addDays_(t, 45)) return;
    const k = due + '|' + normMat_(c.Matiere) + '|' + normMat_(c.Prof) + '|' + String(c.Heure || '');
    (groupes[k] = groupes[k] || { due: due, items: [] }).items.push({ c: c, prix: prix, cur: cur, end: end });
  });

  // retire les événements de paiement qui ne sont plus d'actualité (échéance changée, cycle payé, regroupement)
  const keyDe = g => 'pay_' + g.items.map(x => String(x.c.ID)).sort().join('+') + '_' + g.due;
  const valides = {};
  Object.keys(groupes).forEach(k => { valides[keyDe(groupes[k])] = true; });
  Object.keys(calSync).filter(k => k.indexOf('pay_') === 0 && !valides[k]).forEach(k => {
    try { const ev = getEvenementParId_(calSync[k]); if (ev) ev.deleteEvent(); } catch (e) { /* déjà supprimé */ }
    delete_('CalSync', k);
    delete calSync[k];
  });

  let n = 0, more = false;
  for (const k of Object.keys(groupes).sort()) {
    if (Date.now() > deadline) { more = true; break; }
    const gr = groupes[k], key = keyDe(gr);
    if (calSync[key]) continue;
    const c0 = gr.items[0].c;
    const m = String(c0.Heure || '').match(/(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})/) || [null, 9, 0, 9, 30];
    const dp = gr.due.split('-').map(Number);
    const start = new Date(dp[0], dp[1] - 1, dp[2], +m[1], +m[2], 0, 0);
    const fin = new Date(dp[0], dp[1] - 1, dp[2], +m[3], +m[4], 0, 0);
    const noms = uniq(gr.items.map(x => (enfants.find(e => String(e.ID) === String(x.c.EnfantID)) || {}).Nom || ''));
    const qui = noms.length > 1 ? 'Enfants' : (noms[0] || '');
    const profs = uniq(gr.items.map(x => String(x.c.Prof || '').trim()));
    const total = gr.items.reduce((a, x) => a + x.prix, 0);
    const lieux = uniq(gr.items.map(x => String(x.c.Lieu || '').trim()));
    const titre = '💳 Paiement — ' + qui + ' — ' + c0.Matiere + (profs.length === 1 ? ' (' + profs[0] + ')' : '') + ' : ' + total + ' DA';
    const deja = existants[cleEvt_(titre, start)];
    if (deja) { calSyncSet_(calSync, key, deja); continue; }
    const event = cal.createEvent(titre, start, fin, Object.assign(
      { description: 'Premier jour de la nouvelle session : paiement à régler (' + total + ' DA).' },
      lieux.length === 1 ? { location: lieux[0] } : {}));
    const minutes = [7 * 24 * 60, 0];
    // alerte à l'avant-dernière séance du cycle en cours (une par cours du groupe)
    gr.items.forEach(x => {
      const ds = sessions.filter(s => String(s.CoursID) === String(x.c.ID) && compteSession_(s))
        .map(s => String(s.Date).slice(0, 10)).filter(d => d >= x.cur && d < x.end).sort();
      if (ds.length >= 2) {
        const pp = ds[ds.length - 2].split('-').map(Number);
        const pen = new Date(pp[0], pp[1] - 1, pp[2], +m[1], +m[2], 0, 0);
        const diff = Math.round((start.getTime() - pen.getTime()) / 60000);
        if (diff > 0 && diff <= 40320) minutes.push(diff);
      }
    });
    minutes.filter((v, i) => minutes.indexOf(v) === i).forEach(v => event.addPopupReminder(v));
    calSyncSet_(calSync, key, event.getId());
    existants[cleEvt_(titre, start)] = event.getId();
    n++;
  }
  return { n, more, echecs: [] };
}

/** Ménage de l'agenda : retire les événements créés par Darsy+ dont la date est passée (alertes mortes). L'historique des séances
 *  reste dans l'appli ; seuls les événements suivis dans « CalSync » sont touchés, jamais les autres événements de l'agenda. */
const MENAGE_MAX_PAR_PASSAGE = 60;
function nettoyerAgendaPasse_(deadline) {
  const today = fmt_(new Date()), dates = {};
  read_('Sessions').forEach(x => { dates[String(x.ID)] = String(x.Date).slice(0, 10); });
  let n = 0, reste = false;
  const lignes = read_('CalSync');
  for (let i = 0; i < lignes.length; i++) {
    const r = lignes[i], k = String(r.Cle);
    let date = '';
    let m = k.match(/^(?:ecoleG|pay)_.+_(\d{4}-\d{2}-\d{2})$/);
    if (m) date = m[1];
    else if ((m = k.match(/^(?:cours|coursFin|taxi)G?_(.+)$/))) {
      const ds = m[1].split('+').map(id => dates[id]).filter(Boolean).sort();
      if (ds.length) date = ds[ds.length - 1];
    }
    if (!date || date >= today) continue;
    if (n >= MENAGE_MAX_PAR_PASSAGE || Date.now() > deadline) { reste = true; break; }
    // Événements du chauffeur : on n'y touche pas (supprimer un événement avec invité envoie un e-mail « événement annulé » au chauffeur) ;
    // on oublie seulement leur suivi.
    if (!/^taxiG?_/.test(k)) { try { const ev = getEvenementParId_(r.EventId); if (ev) ev.deleteEvent(); } catch (e) { /* déjà supprimé à la main */ } }
    delete_('CalSync', k);
    if (!/^taxiG?_/.test(k)) n++;
  }
  return { n: n, more: reste };
}

/** Lycée + séances + paiements, dans la limite de temps `deadline`. */
function syncToutVersAgenda_(cfg, deadline) {
  const r1 = syncEcoleVersAgenda_(cfg, 10, deadline);
  if (r1.more) return { n: r1.n, more: true, echecs: r1.echecs };
  const r2 = syncCoursVersAgenda_(cfg, 30, deadline);
  if (r2.more) return { n: r1.n + r2.n, more: true, echecs: r1.echecs.concat(r2.echecs) };
  const r3 = syncPaiementsVersAgenda_(cfg, deadline);
  if (r3.more) return { n: r1.n + r2.n + r3.n, more: true, echecs: r1.echecs.concat(r2.echecs, r3.echecs) };
  let nettoyes = 0, encore = false;
  try { const r4 = nettoyerAgendaPasse_(deadline); nettoyes = r4.n; encore = r4.more; } catch (e) { /* le ménage ne bloque jamais la synchronisation */ }
  return { n: r1.n + r2.n + r3.n, nettoyes: nettoyes, more: encore, echecs: r1.echecs.concat(r2.echecs, r3.echecs) };
}

/**
 * À programmer une fois par jour (voir installerDeclencheurs). Étend la fenêtre d'événements
 * à venir. S'arrête d'elle-même bien avant la limite d'exécution d'Apps Script (6 min) :
 * si tout n'a pas pu être fait, "more" indique qu'il faut relancer (l'appli le fait
 * automatiquement en boucle depuis le bouton "Synchroniser").
 */
function syncCalendrier() {
  if (!CTX) return syncQuotidien(); // ancien déclencheur sans compte : on synchronise tous les comptes
  return avecVerrou_(syncCalendrierInterne_);
}
function syncCalendrierInterne_() {
  const cfg = getConfig();
  if (!cfg.veille && !cfg.matin && !cfg.uneHeure && !cfg.ecoleAgenda && !cfg.alertePaiement && !cfg.emailChauffeur) return { n: 0, more: false };
  const deadline = Date.now() + 4.5 * 60 * 1000; // marge de sécurité sous la limite de 6 min
  return syncToutVersAgenda_(cfg, deadline);
}
/** Appelable depuis l'appli (bouton "Synchroniser maintenant"). Un seul passage borné dans le temps. */
function syncCalendrierManuel() { return syncCalendrier(); }

/**
 * Supprime tous les événements déjà créés (utile après avoir changé les
 * préférences de rappel, qui ne s'appliquent pas rétroactivement) puis
 * resynchronise (un seul passage borné, comme syncCalendrierManuel).
 * La suppression elle-même est aussi bornée dans le temps pour rester fiable
 * même avec beaucoup d'événements déjà créés.
 */
function resyncCalendrier() { return avecVerrou_(resyncCalendrierInterne_); }
function resyncCalendrierInterne_() {
  const deadline = Date.now() + 4.5 * 60 * 1000; // budget unique partagé suppression + recréation
  const rows = read_('CalSync');
  let i = 0;
  for (; i < rows.length; i++) {
    if (Date.now() > deadline) break;
    try { const ev = getEvenementParId_(rows[i].EventId); if (ev) ev.deleteEvent(); } catch (e) { /* déjà supprimé à la main, tant pis */ }
    delete_('CalSync', rows[i].Cle);
  }
  if (i < rows.length) return { n: 0, more: true }; // pas fini de nettoyer, relance "Tout resynchroniser"

  const cfg = getConfig();
  if (!cfg.veille && !cfg.matin && !cfg.uneHeure && !cfg.ecoleAgenda && !cfg.alertePaiement && !cfg.emailChauffeur) return { n: 0, more: false };
  return syncToutVersAgenda_(cfg, deadline);
}

/**
 * Supprime tous les événements déjà créés dans Google Agenda (sans les recréer),
 * et vide le suivi "CalSync". Borné dans le temps comme les autres : si tout n'a
 * pas pu être supprimé, "more" indique qu'il faut relancer.
 */
function supprimerToutesAlertes() { return avecVerrou_(supprimerToutesAlertesInterne_); }
function supprimerToutesAlertesInterne_() {
  const deadline = Date.now() + 4.5 * 60 * 1000;
  const rows = read_('CalSync');
  let i = 0;
  for (; i < rows.length; i++) {
    if (Date.now() > deadline) break;
    try { const ev = getEvenementParId_(rows[i].EventId); if (ev) ev.deleteEvent(); } catch (e) { /* déjà supprimé à la main, tant pis */ }
    delete_('CalSync', rows[i].Cle);
  }
  return { n: i, more: i < rows.length };
}

/**
 * Crée un événement de test dans quelques minutes avec un rappel presque immédiat,
 * directement sur l'agenda partagé "Famille", pour vérifier que tout le monde le voit
 * et reçoit bien l'alerte, sans attendre un vrai cours. N'est pas suivi dans "CalSync" :
 * c'est un one-shot, à supprimer soi-même dans l'agenda une fois le test fait.
 */
function testAlerte() {
  const cal = familleCal_();
  const start = new Date(Date.now() + 2 * 60 * 1000);
  const end = new Date(Date.now() + 17 * 60 * 1000);
  const event = cal.createEvent('🔔 Test — visible par toute la famille ?', start, end, {
    description: "Ceci est un événement de test sur l'agenda partagé Famille, pour vérifier qu'il apparaît bien chez tout le monde et que l'alerte se déclenche. Tu peux le supprimer une fois vérifié."
  });
  event.addPopupReminder(1); // déclenche ~1 min après la création
  return { heure: Utilities.formatDate(start, Session.getScriptTimeZone(), 'HH:mm'), echecs: [] };
}

/**
 * À lancer UNE SEULE FOIS manuellement depuis l'éditeur Apps Script (menu Exécuter),
 * pas depuis l'appli. Installe le déclencheur quotidien. Redemande l'autorisation
 * (Agenda + déclencheurs) la première fois : c'est normal, il faut l'accepter.
 * Supprime d'abord tous les anciens déclencheurs de CE script pour éviter les doublons.
 */
function installerDeclencheurs() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('syncQuotidien').timeBased().everyDays(1).atHour(6).create();
}

/**
 * Supprime les événements EN DOUBLE (même titre, même début, même fin) de l'agenda partagé
 * "Famille" sur les 60 prochains jours : en garde un seul. Appelable depuis Réglages.
 */
function supprimerDoublons() { return avecVerrou_(supprimerDoublonsInterne_); }
function supprimerDoublonsInterne_() {
  const cal = familleCal_();
  const vus = {};
  let n = 0;
  cal.getEvents(new Date(Date.now() - 86400000), new Date(Date.now() + 60 * 86400000)).forEach(ev => {
    const k = ev.getTitle() + '|' + ev.getStartTime().getTime() + '|' + ev.getEndTime().getTime();
    if (vus[k]) { ev.deleteEvent(); n++; } else vus[k] = true;
  });
  return { n: n, more: false };
}

/**
 * À lancer UNE FOIS à la main depuis l'éditeur Apps Script (▶ Exécuter), pas depuis l'appli.
 * Avant le passage à l'agenda partagé "Famille", les événements étaient créés sur le calendrier
 * PERSONNEL du compte qui exécute le script (avec invitation des parents). S'il en reste, ils
 * s'ajoutent à ceux de l'agenda Famille -> notifications en double. Cette fonction supprime,
 * dans le calendrier personnel, les événements FUTURS dont le titre commence par 📚, 🏫 ou
 * 🚗 Récupération (ceux créés par l'appli). Le résultat s'affiche dans Affichage > Journaux.
 */
function nettoyerAnciensEvenementsPerso() {
  const perso = CalendarApp.getDefaultCalendar();
  let n = 0;
  perso.getEvents(new Date(), new Date(Date.now() + 365 * 86400000)).forEach(ev => {
    const t = ev.getTitle();
    if (t.indexOf('📚 ') === 0 || t.indexOf('🏫 ') === 0 || t.indexOf('🚗 Récupération') === 0) { ev.deleteEvent(); n++; }
  });
  Logger.log(n + ' ancien(s) événement(s) supprimé(s) du calendrier personnel.');
}
