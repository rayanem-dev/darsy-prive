// Tests du serveur multi-comptes Darsy+ :  node tests/test.js
const { creer } = require('./harness');
let ok = 0, ko = 0;
const t = (nom, cond) => { cond ? ok++ : (ko++, console.log('✗', nom)); };
const E2 = creer();
// Le compte d'origine pointe vers un classeur existant : on lui substitue un classeur simulé.
const origine = E2.run('SpreadsheetApp.create("origine")');
E2.ctx.__legacyId = E2.run('LEGACY_SS_ID');
const ouvrir = E2.ctx.SpreadsheetApp.openById;
E2.ctx.SpreadsheetApp.openById = id => id === E2.ctx.__legacyId ? origine : ouvrir(id);
E2.run("INSTALL.adminEmail='admin@x.fr';INSTALL.adminMotDePasse='court'");
try { E2.run('installer()'); ko++; console.log('✗ mot de passe admin court accepté'); } catch (e) { ok++; }
E2.run("INSTALL.adminMotDePasse='admin-mot-de-passe-long';INSTALL.famille.email='famille@x.fr';INSTALL.famille.motDePasse='famille-mdp-1'");
const msg = E2.run('installer()'); t('installation + migration famille', /Administrateur prêt/.test(msg) && /migré/.test(msg));
const A = E2.appel;
function login(email, mdp) { return A('connexion', [email, mdp], '', true); }

// --- Connexion ---
t('connexion refusée en GET (mot de passe jamais dans une URL)', A('connexion', ['admin@x.fr', 'admin-mot-de-passe-long'], '', false).ok === false);
t('mauvais mot de passe', /incorrect/.test(login('admin@x.fr', 'faux').error));
t('e-mail inconnu : même message', /incorrect/.test(login('inconnu@x.fr', 'faux').error));
for (let i = 0; i < 5; i++) login('admin@x.fr', 'faux');
t('blocage après 5 échecs', /Trop d/.test(login('admin@x.fr', 'admin-mot-de-passe-long').error));
E2.cache && Object.keys(E2.cache).filter(k => k.startsWith('echecs_')).forEach(k => delete E2.cache[k]);
const ra = login('Admin@X.fr', 'admin-mot-de-passe-long'); t('connexion admin (e-mail insensible à la casse)', ra.ok && ra.data.compte.Role === 'admin');
const tokA = ra.data.token;
t('hash/sel jamais renvoyés', !JSON.stringify(ra.data).match(/"Hash"|"Sel"/));
t('API sans jeton refusée', /^AUTH/.test(A('getData', []).error));
t('jeton falsifié refusé', /^AUTH/.test(A('getData', [], tokA.slice(0, -3) + 'abc').error));
t('admin : pas d\'accès aux données d\'un client', /^AUTH/.test(A('getData', [], tokA).error));

// --- Compte famille migré : ses données, ses sujets ---
const rf = login('famille@x.fr', 'famille-mdp-1'); t('connexion famille', rf.ok); const tokF = rf.data.token;
t('moi : famille voit les sujets', A('moi', [], tokF).data.sujets === true);
const g = A('getData', [], tokF); t('getData famille (classeur d\'origine)', g.ok && Array.isArray(g.data.enfants) && g.data.enfants.length === 0);
t('aucun enfant par défaut injecté', g.data.enfants.length === 0);
A('saveEnfant', [{ Nom: 'Yanis' }], tokF);
t('famille : enfant enregistré', A('getData', [], tokF).data.enfants.length === 1);
t('famille : réglages dans sa feuille Config', A('saveConfig', [{ emailPere: 'p@x.fr', veille: true }], tokF).data.config.emailPere === 'p@x.fr');

// --- Inscription : mode payant (défaut) ---
t('mode par défaut : payante', A('modeInscription').data.mode === 'payante');
t('mot de passe faible refusé', /court/.test(A('inscrire', [{ Nom: 'Sara', Email: 'sara@x.fr', MotDePasse: '123' }], '', true).error));
t('e-mail invalide refusé', /invalide/.test(A('inscrire', [{ Nom: 'Sara', Email: 'pas-un-email', MotDePasse: 'motdepasse1' }], '', true).error));
t('inscription refusée en GET', A('inscrire', [{ Nom: 'Sara', Email: 'sara@x.fr', MotDePasse: 'motdepasse1' }], '', false).ok === false);
const ins = A('inscrire', [{ Nom: 'Sara', Email: 'sara@x.fr', MotDePasse: 'motdepasse1' }], '', true);
t('demande en attente, pas de jeton, pas de classeur', ins.ok && ins.data.statut === 'attente' && ins.data.token === '' && !ins.data.compte.SheetID);
t('admin prévenu par e-mail', E2.mails.some(m => m.a === 'admin@x.fr'));
t('doublon refusé', /existe déjà/.test(A('inscrire', [{ Nom: 'Sara 2', Email: 'SARA@x.fr', MotDePasse: 'motdepasse1' }], '', true).error));
const rs = login('sara@x.fr', 'motdepasse1'); const tokS = rs.data.token;
t('compte en attente : voit son état', A('moi', [], tokS).data.Etat === 'attente');
t('compte en attente : API bloquée', /^LICENCE/.test(A('getData', [], tokS).error));
t('compte en attente : export impossible (pas de classeur)', /^LICENCE/.test(A('exporterBase', [], tokS).error));
t('client ne peut pas appeler l\'admin', /^AUTH/.test(A('listerComptes', [], tokS).error));
t('client ne peut pas se valider lui-même', /^AUTH/.test(A('validerCompte', [ins.data.compte.ID, 12, 0], tokS).error));

// --- Admin : valider la demande ---
t('liste admin', A('listerComptes', [], tokA).data.length === 2);
t('stats : 1 en attente', A('statistiques', [], tokA).data.attente === 1);
const val = A('validerCompte', [ins.data.compte.ID, 12, 3000], tokA); t('validation : actif, classeur créé, expiration', val.ok && val.data.Etat === 'actif' && !!val.data.SheetID && val.data.Expiration > new Date().toISOString().slice(0, 10) && val.data.Prix === 3000);
t('client prévenu par e-mail', E2.mails.some(m => m.a === 'sara@x.fr'));
t('Sara : accès aux données (jeton existant, cache invalidé)', A('getData', [], tokS).ok);
t('Sara ne voit pas les sujets', A('moi', [], tokS).data.sujets === false && /pas disponibles/.test(A('listDrive', [], tokS).error));

// --- Isolation entre clients ---
A('saveEnfant', [{ Nom: 'Yasmine' }], tokS);
const dS = A('getData', [], tokS).data, dF = A('getData', [], tokF).data;
t('isolation : Sara ne voit que son enfant', dS.enfants.length === 1 && dS.enfants[0].Nom === 'Yasmine');
t('isolation : la famille ne voit pas Yasmine', dF.enfants.length === 1 && dF.enfants[0].Nom === 'Yanis');
t('isolation : réglages séparés', dS.config.emailPere === '' && dF.config.emailPere === 'p@x.fr');
const exp = A('exporterBase', [], tokS).data; t('export Sara = ses données seulement', exp.tables.Enfants.length === 1 && exp.tables.Enfants[0].Nom === 'Yasmine');

// --- Suspension, expiration, réactivation ---
A('suspendreCompte', [val.data.ID], tokA);
t('suspendu : API bloquée', /^LICENCE/.test(A('getData', [], tokS).error));
t('suspendu : export toujours permis', A('exporterBase', [], tokS).ok);
A('reactiverCompte', [val.data.ID], tokA); t('réactivé', A('getData', [], tokS).ok);
A('modifierCompte', [val.data.ID, { Expiration: '2020-01-01' }], tokA); t('expiré : bloqué', /expiré/.test(A('getData', [], tokS).error));
A('prolongerCompte', [val.data.ID, 6], tokA); t('prolongé : réactivé', A('getData', [], tokS).ok);
t('durée de prolongation invalide', A('prolongerCompte', [val.data.ID, 0], tokA).ok === false);

// --- Mot de passe ---
const cp = A('changerMotDePasse', ['faux', 'nouveaumotdepasse'], tokS, true); t('ancien mot de passe vérifié', cp.ok === false);
const cp2 = A('changerMotDePasse', ['motdepasse1', 'nouveaumotdepasse'], tokS, true);
t('changement de mot de passe : nouveau jeton', cp2.ok && cp2.data.token);
t('ancien jeton révoqué', /^AUTH/.test(A('getData', [], tokS).error));
t('nouveau jeton valable', A('getData', [], cp2.data.token).ok);
t('ancien mot de passe refusé / nouveau accepté', login('sara@x.fr', 'motdepasse1').ok === false && login('sara@x.fr', 'nouveaumotdepasse').ok);
const rz = A('reinitialiserMotDePasse', [val.data.ID], tokA).data.motDePasse; t('réinitialisation par l\'admin', rz.length >= 10 && login('sara@x.fr', rz).ok && /^AUTH/.test(A('getData', [], cp2.data.token).error));

// --- Inscription gratuite : création automatique ---
A('definirInscription', ['gratuite'], tokA);
const g1 = A('inscrire', [{ Nom: 'Karim', Email: 'karim@x.fr', MotDePasse: 'motdepasse2' }], '', true);
t('gratuite : compte actif + classeur + jeton immédiats', g1.ok && g1.data.statut === 'actif' && !!g1.data.compte.SheetID && !!g1.data.token && g1.data.compte.Plan === 'gratuit');
t('gratuite : utilisable tout de suite', A('saveEnfant', [{ Nom: 'Ali' }], g1.data.token).data.enfants.length === 1);
t('gratuite : onglets créés', Object.keys(E2.classeurs[g1.data.compte.SheetID].feuilles).includes('Cours'));
A('definirInscription', ['fermee'], tokA);
t('fermée : inscription refusée', /fermées/.test(A('inscrire', [{ Nom: 'Zed', Email: 'zed@x.fr', MotDePasse: 'motdepasse3' }], '', true).error));
t('mode invalide refusé', A('definirInscription', ['gratis'], tokA).ok === false);

// --- Création manuelle et suppression ---
const cc = A('creerCompte', [{ Nom: 'Nadia', Email: 'nadia@x.fr', Prix: 2000, Plan: 'payant' }], tokA); t('création manuelle + mot de passe temporaire', cc.ok && cc.data.motDePasse.length >= 10 && login('nadia@x.fr', cc.data.motDePasse).ok);
A('supprimerCompte', [cc.data.compte.ID, true], tokA);
t('suppression : classeur en corbeille, e-mail libéré, connexion impossible', E2.corbeille.includes(cc.data.compte.SheetID) && login('nadia@x.fr', cc.data.motDePasse).ok === false && A('creerCompte', [{ Nom: 'Nadia 2', Email: 'nadia@x.fr' }], tokA).ok);
t('journal', A('journal', [20], tokA).data.some(j => j.Action === 'validation'));


// --- Sauvegarde / restauration par compte ---
const tk = g1.data.token;
A('saveConfig', [{ emailMere: 'm@x.fr', matin: true }], tk);
const sauv = A('exporterBase', [], tk).data;
t('export : tables + réglages du compte', sauv.app === 'darsy' && sauv.tables.Enfants.length === 1 && sauv.config.emailMere === 'm@x.fr');
A('viderBase', [], tk); t('vidage : base vide', A('getData', [], tk).data.enfants.length === 0);
const imp = A('importerBase', [sauv], tk, true); t('import : données restaurées', imp.ok && imp.data.enfants.length === 1 && imp.data.config.emailMere === 'm@x.fr' && imp.data.config.matin === true);
t('import invalide refusé', A('importerBase', [{ app: 'autre' }], tk, true).ok === false);
t('vidage de Karim n\'a pas touché la famille', A('getData', [], tokF).data.enfants.length === 1);


// --- Interface d'administration : servie seulement à l'admin ---
const ui = A('interfaceAdmin', [], tokA); t('interface admin servie à l\'admin', ui.ok && /ADM\.refresh/.test(ui.data.html));
t('interface admin refusée aux clients', /^AUTH/.test(A('interfaceAdmin', [], tk).error));
t('interface admin refusée sans session', /^AUTH/.test(A('interfaceAdmin', []).error));

// --- Sécurité des sujets (Drive) ---
t('listDrive refusé hors compte d\'origine', /pas disponibles/.test(A('listDrive', ['abc'], g1.data.token).error));
console.log(ko ? '\n' + ko + ' ÉCHEC(S), ' + ok + ' ok' : '\nTous les tests passent (' + ok + ')');
process.exit(ko ? 1 : 0);
