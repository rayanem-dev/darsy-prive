// Tests Supreme : node tests/test.js   (gabarit minimal dans tests/fixtures, aucun fichier du propriétaire)
const fs = require('fs'), vm = require('vm'), path = require('path'), crypto = require('crypto');
const racine = path.join(__dirname, '..');
let ok = 0, ko = 0;
const t = (nom, cond) => { cond ? ok++ : (ko++, console.log('✗', nom)); };
const rejette = (nom, fn, re) => { try { fn(); ko++; console.log('✗', nom, '(aucune erreur)'); } catch (e) { re.test(e.message) ? ok++ : (ko++, console.log('✗', nom, e.message)); } };

class Sheet { constructor() { this.rows = []; }
  getDataRange() { return { getValues: () => this.rows.map(r => r.slice()) }; }
  appendRow(r) { this.rows.push(r.slice()); } setFrozenRows() {}
  getRange(r, c) { const s = this; return { setValues(v) { v.forEach((row, i) => { while (s.rows.length < r + i) s.rows.push([]); row.forEach((x, j) => s.rows[r - 1 + i][c - 1 + j] = x); }); return this; }, setValue(v) { while (s.rows.length < r) s.rows.push([]); s.rows[r - 1][c - 1] = v; }, setFontWeight() { return this; } }; } }
const classeurs = {}; let seq = 0;
const nouveauSS = () => { const feuilles = {}; const id = 'ss' + (++seq); return classeurs[id] = { getId: () => id, getSheetByName: n => feuilles[n] || null, insertSheet: n => feuilles[n] = new Sheet() }; };
const props = {}, cache = {}, corbeille = [];
const ctx = { console, Date, Math, JSON, String, Number, Object, Array,
  Utilities: { getUuid: () => crypto.randomUUID(), computeDigest: (a, s) => Array.from(crypto.createHash('sha256').update(s).digest()).map(b => b > 127 ? b - 256 : b), DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, formatDate: d => d.toISOString().slice(0, 10) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] === undefined ? null : props[k], setProperty: (k, v) => props[k] = v }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] === undefined ? null : cache[k], put: (k, v) => cache[k] = v, remove: k => delete cache[k] }) },
  SpreadsheetApp: { create: () => nouveauSS(), openById: id => classeurs[id] },
  DriveApp: { getFileById: id => ({ makeCopy: () => nouveauSS(), setTrashed: () => corbeille.push(id) }) },
  ContentService: { createTextOutput: s => ({ setMimeType() { return s; } }), MimeType: { JSON: 1 } } };
vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(racine, 'supreme.gs'), 'utf8'), ctx);
const call = (api, ...args) => JSON.parse(vm.runInContext('repondre_(' + JSON.stringify(api) + ',' + JSON.stringify(args) + ')', ctx));
const admin = (tok, api, ...args) => call(api, tok, ...args);

rejette('mot de passe trop court', () => vm.runInContext("configurerSupreme('court','m')", ctx), /trop court/);
nouveauSS(); const modele = 'ss' + seq;
vm.runInContext("configurerSupreme('un-mot-de-passe-long','" + modele + "')", ctx);
t('mot de passe jamais en clair', !JSON.stringify(props).includes('un-mot-de-passe-long'));
t('API admin sans jeton refusée', call('listerClients').ok === false);
t('faux jeton refusé', admin('faux', 'listerClients').ok === false);
for (let i = 0; i < 5; i++) call('connexion', 'mauvais');
t('blocage après 5 échecs', /Trop d/.test(call('connexion', 'un-mot-de-passe-long').error));
delete cache.echecs;
const r = call('connexion', 'un-mot-de-passe-long'); t('bonne connexion', r.ok && r.data.token.length > 40);
const tok = r.data.token;

const c1 = admin(tok, 'creerClient', { Nom: 'Famille Dupont', Email: 'd@x.fr', Prix: 3000, Expiration: '2999-01-01' });
t('création + clé', c1.ok && /^CSP-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(c1.data.Cle));
const c2 = admin(tok, 'creerClient', { Nom: 'Famille Martin' });
t('classeur séparé par client', c1.data.SheetID !== modele && c2.data.SheetID !== c1.data.SheetID && c2.data.Cle !== c1.data.Cle);
t('doublon de nom refusé', admin(tok, 'creerClient', { Nom: 'famille dupont' }).ok === false);
t('nom obligatoire', admin(tok, 'creerClient', {}).ok === false);
t('liste', admin(tok, 'listerClients').data.length === 2);

let l = call('verifierLicence', c1.data.Cle, '2026.10.07.1').data; t('licence active', l.statut === 'actif');
t('ping enregistré', admin(tok, 'listerClients').data.find(c => c.ID === c1.data.ID).Version === '2026.10.07.1');
t('clé inconnue / vide', call('verifierLicence', 'CSP-FAUX').data.statut === 'inconnue' && call('verifierLicence', '').data.statut === 'inconnue');
admin(tok, 'suspendreClient', c1.data.ID); t('suspendu', call('verifierLicence', c1.data.Cle).data.statut === 'suspendu');
admin(tok, 'reactiverClient', c1.data.ID); t('réactivé', call('verifierLicence', c1.data.Cle).data.statut === 'actif');
admin(tok, 'modifierClient', c1.data.ID, { Expiration: '2020-01-01' }); l = call('verifierLicence', c1.data.Cle).data;
t('expiré', l.statut === 'expire' && /expiré/.test(l.message));
const pr = admin(tok, 'prolongerClient', c1.data.ID, 12); t('prolongation réactive', pr.ok && pr.data.StatutEffectif === 'actif' && pr.data.Expiration > new Date().toISOString().slice(0, 10));
t('durée invalide', admin(tok, 'prolongerClient', c1.data.ID, 0).ok === false);
const ancienne = c1.data.Cle, nv = admin(tok, 'regenererCle', c1.data.ID).data;
t('ancienne clé invalide', call('verifierLicence', ancienne).data.statut === 'inconnue' && call('verifierLicence', nv.Cle).data.statut === 'actif');
const st = admin(tok, 'statistiques').data; t('statistiques', st.total === 2 && st.actifs === 2 && st.revenuMensuel === 3000);
admin(tok, 'modifierClient', c1.data.ID, { Cle: 'PIRATE', Statut: 'actif', SheetID: 'x' });
t('champs sensibles non modifiables', admin(tok, 'listerClients').data.find(c => c.ID === c1.data.ID).Cle === nv.Cle);
admin(tok, 'supprimerClient', c2.data.ID, true);
t('suppression : licence fermée + classeur en corbeille', call('verifierLicence', c2.data.Cle).data.statut === 'supprime' && corbeille.includes(c2.data.SheetID) && admin(tok, 'listerClients').data.length === 1);
t('journal', admin(tok, 'journal', 50).data.some(j => j.Action === 'creation'));

const B = require(path.join(racine, 'supreme-build.js'));
const src = { code: fs.readFileSync(path.join(__dirname, 'fixtures/Code.gs'), 'utf8'), index: fs.readFileSync(path.join(__dirname, 'fixtures/index.html'), 'utf8'), licence: fs.readFileSync(path.join(racine, 'licence.gs'), 'utf8') };
const opt = { nom: "Famille D'Arc", sheet: 'SHEET_CLIENT', cle: nv.Cle, supremeUrl: 'https://script.google.com/macros/s/AAA/exec', agenda: 'agenda@group.calendar.google.com', scriptUrl: 'https://script.google.com/macros/s/BBB/exec' };
const f = B.construire(src, opt), code = f.fichiers['Code.gs'];
t('dossier client', f.dossier === 'clients/famille-d-arc');
t('identifiants du propriétaire remplacés', !/ID_PROPRIETAIRE|agenda-proprietaire|ecole-proprietaire/.test(code) && code.includes("SS_ID = 'SHEET_CLIENT'"));
t('index pointe vers le script du client', f.fichiers['index.html'].includes('/BBB/exec') && !f.fichiers['index.html'].includes('PROPRIETAIRE'));
t('code client sans secret admin', !/ADMIN_HASH|configurerSupreme|exigerAdmin_/.test(code));
t('garde sur API, déclencheur et liste', code.includes("licenceGarde_(fnName);") && code.includes("licenceGarde_('syncCalendrier')") && /supprimerDoublons, statutLicence/.test(code));
const tmp = path.join(__dirname, '_client.tmp.js'); fs.writeFileSync(tmp, code);
try { require('child_process').execFileSync(process.execPath, ['--check', tmp]); ok++; } catch (e) { ko++; console.log('✗ syntaxe Code.gs client'); }
fs.unlinkSync(tmp);
rejette('gabarit modifié', () => B.construireCode(src.code.replace('const SS_ID', 'const XX_ID'), src.licence, opt), /SS_ID/);
t('apostrophe échappée', B.construireCode(src.code, src.licence, Object.assign({}, opt, { sheet: "a'b" })).includes("const SS_ID = 'a\\'b';"));

function client(reponse) {
  const p = {}, ca = {}; let appels = 0;
  const cx = { console, Date, JSON, encodeURIComponent, Error, VERSION: '9',
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => p[k] === undefined ? null : p[k], setProperty: (k, v) => p[k] = v }) },
    CacheService: { getScriptCache: () => ({ get: k => ca[k] === undefined ? null : ca[k], put: (k, v) => ca[k] = v }) },
    UrlFetchApp: { fetch: () => { appels++; if (reponse instanceof Error) throw reponse; return { getContentText: () => JSON.stringify(reponse) }; } } };
  vm.createContext(cx); vm.runInContext(src.licence.replace('__SUPREME_URL__', 'https://s/exec').replace('__LICENCE_CLE__', 'K'), cx);
  cx.appels = () => appels; cx.props = p; return cx;
}
let cx = client({ ok: true, data: { statut: 'actif' } });
vm.runInContext("licenceGarde_('getData')", cx); vm.runInContext("licenceGarde_('getData')", cx); t('licence active : vérifiée une seule fois (cache)', cx.appels() === 1);
cx = client({ ok: true, data: { statut: 'suspendu', message: 'Abonnement suspendu' } });
rejette('suspendu : API bloquée', () => vm.runInContext("licenceGarde_('getData')", cx), /suspendu/);
t('suspendu : export toujours permis', (vm.runInContext("licenceGarde_('exporterBase')", cx), true));
cx = client(new Error('réseau')); rejette('injoignable, jamais vérifié : bloqué', () => vm.runInContext("licenceGarde_('getData')", cx), /non vérifiée/);
cx = client(new Error('réseau')); cx.props.LICENCE_DERNIER = JSON.stringify({ t: Date.now() - 2 * 864e5, l: { statut: 'actif' } });
t('injoignable, vérifié il y a 2 j : toléré', (vm.runInContext("licenceGarde_('getData')", cx), true));
cx = client(new Error('réseau')); cx.props.LICENCE_DERNIER = JSON.stringify({ t: Date.now() - 9 * 864e5, l: { statut: 'actif' } });
rejette('tolérance dépassée (9 j) : bloqué', () => vm.runInContext("licenceGarde_('getData')", cx), /non vérifiée/);
console.log(ko ? '\n' + ko + ' ÉCHEC(S), ' + ok + ' ok' : '\nTous les tests passent (' + ok + ')');
process.exit(ko ? 1 : 0);
