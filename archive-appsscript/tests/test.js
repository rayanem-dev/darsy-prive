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

// --- « Rester connecté » : durée de la session ---
const dur=tok=>{const e=Number(tok.split('~')[0].split('.')[1]);return Math.round((e-Date.now())/864e5);};
t('rester connecté : session de 30 jours', dur(A('connexion',['admin@x.fr','admin-mot-de-passe-long',true],'',true).data.token)===30);
t('sans « rester connecté » : session de 1 jour', dur(A('connexion',['admin@x.fr','admin-mot-de-passe-long',false],'',true).data.token)===1);
t('ancien site (sans option) : 30 jours', dur(A('connexion',['admin@x.fr','admin-mot-de-passe-long'],'',true).data.token)===30);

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

// --- Invitations de la famille ---
const nbMails=()=>E2.mails.length;
const inv1=A('inviter',['maman@x.fr','fr'],tk);
t('invitation créée (en attente)', inv1.ok && inv1.data.membres.length===1 && inv1.data.membres[0].Statut==='invite' && inv1.data.max===5);
const mail=E2.mails[E2.mails.length-1];
t('e-mail HTML envoyé au bon destinataire', mail.a==='maman@x.fr' && /<table/.test(mail.html) && /Darsy\+/.test(mail.html) && /Accepter l'invitation/.test(mail.html) && mail.replyTo==='karim@x.fr');
const code=(mail.html.match(/invitation=([a-f0-9]{40})/)||[])[1];
t('lien d\'invitation avec code secret de 40 caractères', !!code && mail.c.includes('invitation='+code));
t('invitation : e-mail invalide / son propre e-mail / compte existant refusés', A('inviter',['pas-un-mail'],tk).ok===false && A('inviter',['karim@x.fr'],tk).ok===false && A('inviter',['famille@x.fr'],tk).ok===false);
t('invitation en arabe', (A('inviter',['papa@x.fr','ar'],tk), /dir="rtl"/.test(E2.mails[E2.mails.length-1].html)));
const invE=A('inviter',['enfant@x.fr','fr','Yanis'],tk);
t('invitation d\'un enfant : prénom mémorisé et repris sur la page d\'invitation', invE.ok && invE.data.membres.some(m=>m.Email==='enfant@x.fr'&&m.Nom==='Yanis') && A('invitationInfo',[E2.mails.filter(m=>m.a==='enfant@x.fr').pop().html.match(/invitation=([a-f0-9]{40})/)[1]]).data.nom==='Yanis');
A('retirerMembre',[invE.data.membres.find(m=>m.Email==='enfant@x.fr').ID],tk);
t('invitation sans jeton refusée', /^AUTH/.test(A('inviter',['z@x.fr']).error));
t('infos publiques de l\'invitation', A('invitationInfo',[code]).data.email==='maman@x.fr' && A('invitationInfo',[code]).data.de==='Karim');
t('code faux refusé', /invalide/.test(A('invitationInfo',['x'.repeat(40)]).error) && /invalide/.test(A('invitationInfo',['court']).error));
t('invité non encore inscrit : connexion impossible', login('maman@x.fr','motdepasse9').ok===false);
t('acceptation refusée en GET (mot de passe)', A('accepterInvitation',[code,'Maman','motdepasse9'],'',false).ok===false);
t('acceptation : mot de passe trop court refusé', A('accepterInvitation',[code,'Maman','123'],'',true).ok===false);
const acc=A('accepterInvitation',[code,'Maman','motdepasse9',true],'',true);
t('invitation acceptée : compte actif et jeton', acc.ok && acc.data.token && acc.data.compte.Etat==='actif');
t('invitation à usage unique', A('invitationInfo',[code]).ok===false);
const tm=acc.data.token;
const mm=A('moi',[],tm).data;
t('membre : moi indique l\'invitation', mm.membre===true && mm.de==='Karim' && mm.Plan==='gratuit');
t('membre : voit les données du titulaire', A('getData',[],tm).data.enfants.some(e=>e.Nom==='Ali'));
A('saveEnfant',[{Nom:'Nour'}],tm);
t('membre : ses changements arrivent chez le titulaire', A('getData',[],tk).data.enfants.some(e=>e.Nom==='Nour'));
t('membre : ne peut pas inviter', /titulaire/.test(A('inviter',['autre@x.fr'],tm).error));
t('membre : se reconnecte avec son propre mot de passe', login('maman@x.fr','motdepasse9').ok);
for (const e of ['a1@x.fr','a2@x.fr','a3@x.fr']) A('inviter',[e,'fr'],tk);
t('maximum de 5 invitations', A('inviter',['a4@x.fr'],tk).ok===false && A('invitations',[],tk).data.membres.length===5);
const ren=A('invitations',[],tk).data.membres.find(m=>m.Email==='a1@x.fr');
const avant=nbMails(); t('renvoyer une invitation', A('renvoyerInvitation',[ren.ID,'en'],tk).ok && nbMails()===avant+1);
t('renvoyer à quelqu\'un qui a déjà accepté refusé', A('renvoyerInvitation',[A('invitations',[],tk).data.membres.find(m=>m.Email==='maman@x.fr').ID],tk).ok===false);
t('un autre titulaire ne peut pas retirer ce membre', A('retirerMembre',[ren.ID],tokF).ok===false);
A('retirerMembre',[ren.ID],tk); t('retirer une invitation libère une place', A('invitations',[],tk).data.membres.length===4 && A('inviter',['a4@x.fr'],tk).ok);
const idMaman=A('invitations',[],tk).data.membres.find(m=>m.Email==='maman@x.fr').ID;
A('retirerMembre',[idMaman],tk); t('membre retiré : accès révoqué', /^AUTH/.test(A('getData',[],tm).error) && login('maman@x.fr','motdepasse9').ok===false);
// abonnement du titulaire suspendu => les membres aussi
const acc2=A('accepterInvitation',[(E2.mails.filter(m=>m.a==='a2@x.fr').pop().html.match(/invitation=([a-f0-9]{40})/)[1]),'Papa','motdepasse8',true],'',true);
const tp=acc2.data.token; t('second membre actif', A('getData',[],tp).ok);
const idK=A('listerComptes',[],tokA).data.find(c=>c.Email==='karim@x.fr');
t('admin : les membres ne sont pas listés comme comptes, mais comptés', idK && idK.Membres>=1 && !A('listerComptes',[],tokA).data.some(c=>c.Email==='a2@x.fr'));
A('suspendreCompte',[idK.ID],tokA); t('titulaire suspendu : le membre est bloqué aussi', /^LICENCE/.test(A('getData',[],tp).error));
t('titulaire suspendu : le membre peut exporter', A('exporterBase',[],tp).ok);
A('reactiverCompte',[idK.ID],tokA);

// --- Mot de passe oublié ---
const nm0 = E2.mails.length;
t('oubli : e-mail inconnu, même réponse sans envoi', A('demanderReinit',['inconnu@x.fr','fr'],'',false).ok && E2.mails.length === nm0);
t('oubli : e-mail invalide refusé', A('demanderReinit',['pas-un-mail','fr'],'',false).ok === false);
t('oubli : demande admin', A('demanderReinit',['admin@x.fr','fr'],'',false).ok && E2.mails.length === nm0 + 1);
const mr = E2.mails[E2.mails.length - 1], cr = (mr.html.match(/reinit=([a-f0-9]{40})/) || [])[1];
t('oubli : e-mail HTML avec lien', mr.a === 'admin@x.fr' && !!cr);
t('oubli : application refusée en GET', A('appliquerReinit',[cr,'nouveau-mdp-9'],'',false).ok === false);
t('oubli : mot de passe trop court refusé', A('appliquerReinit',[cr,'123'],'',true).ok === false);
t('oubli : faux code refusé', A('appliquerReinit',['x'.repeat(40),'nouveau-mdp-9'],'',true).ok === false);
const rr = A('appliquerReinit',[cr,'nouveau-mdp-9',true],'',true);
t('oubli : nouveau mot de passe → connecté', rr.ok && rr.data.compte.Role === 'admin' && A('getAdminStats',[],rr.data.token).error !== 'x');
t('oubli : ancien jeton admin révoqué', /AUTH/.test(A('listerComptes',[],tokA).error || ''));
t('oubli : ancien mot de passe refusé, nouveau accepté', login('admin@x.fr','admin-mot-de-passe-long').ok === false && login('admin@x.fr','nouveau-mdp-9').ok);
t('oubli : lien à usage unique', A('appliquerReinit',[cr,'autre-mdp-99',true],'',true).ok === false);
A('demanderReinit',['famille@x.fr','ar'],'',false); A('demanderReinit',['famille@x.fr','en'],'',false); A('demanderReinit',['famille@x.fr','fr'],'',false);
t('oubli : limité à 3 demandes par heure', A('demanderReinit',['famille@x.fr','fr'],'',false).ok === false);

// --- Chauffeur de taxi (invité sur un petit événement : prénom + heure + lieu) ---
E2.ctx.__evts = [];
E2.run("var __cal = { createEvent: function (t, d, f, o) { var ev = { t: t, o: o, g: [], getId: function () { return 'ev' + __evts.length; } }; ['setGuestsCanSeeGuests','setGuestsCanInviteOthers','setGuestsCanModify'].forEach(function (k) { ev[k] = function (v) { ev.g.push(k + '=' + v); }; }); __evts.push(ev); return ev; } }");
E2.run("var __cs = {}; var __gr = { date: '2026-10-12', m: '16:00-17:30'.match(/(\\d{1,2}):(\\d{2})-(\\d{1,2}):(\\d{2})/), items: [{ s: { ID: 's1' }, c: { EnfantID: 'e1', Chauffeur: '1', Lieu: 'Centre X', Matiere: 'Maths', Prof: 'M. Secret', PrixMois: 9999 } }, { s: { ID: 's2' }, c: { EnfantID: 'e1', Chauffeur: '', Lieu: 'Ailleurs' } }] };");
E2.run("var __ech = []; var __calKO = { createEvent: function () { throw new Error('Pas de droit sur cet agenda'); } };");
E2.run("syncTaxi_(__gr, { emailChauffeur: 'taxi@x.fr' }, __calKO, {}, [{ ID: 'e1', Nom: 'Yanis' }], __ech)");
t('taxi : une erreur Google est remontée (pas silencieuse)', E2.ctx.__ech.length === 1 && /Pas de droit/.test(E2.ctx.__ech[0]));
E2.run("calSyncSet_ = function (m, k, id) { m[k] = id; };");
E2.run("syncTaxi_(__gr, {}, __cal, __cs, [{ ID: 'e1', Nom: 'Yanis' }])");
t('taxi : sans e-mail du chauffeur, rien n\'est créé', E2.ctx.__evts.length === 0);
E2.run("syncTaxi_(__gr, { emailChauffeur: 'taxi@x.fr' }, __cal, __cs, [{ ID: 'e1', Nom: 'Yanis' }])");
const ev0 = E2.ctx.__evts[0];
t('taxi : un seul événement (seulement le cours marqué chauffeur)', E2.ctx.__evts.length === 1);
t('taxi : titre = prénom + heures, lieu, invité', ev0 && ev0.t === '🚕 Yanis — 16:00–17:30' && ev0.o.location === 'Centre X' && ev0.o.guests === 'taxi@x.fr' && ev0.o.sendInvites === true);
t('taxi : aucun détail (matière, prof, prix) dans l\'événement', ev0 && !/Maths|Secret|9999/.test(JSON.stringify([ev0.t, ev0.o])));
t('taxi : le chauffeur ne voit pas les autres invités et ne peut rien modifier', ev0 && ev0.g.join() === 'setGuestsCanSeeGuests=false,setGuestsCanInviteOthers=false,setGuestsCanModify=false');
E2.run("syncTaxi_(__gr, { emailChauffeur: 'taxi@x.fr' }, __cal, __cs, [{ ID: 'e1', Nom: 'Yanis' }])");
t('taxi : pas de doublon à la resynchronisation', E2.ctx.__evts.length === 1);
E2.run("var __gr2 = { date: '2026-10-13', m: __gr.m, items: [{ s: { ID: 's3' }, c: { EnfantID: 'e1', Chauffeur: '1', Lieu: 'Centre X' } }, { s: { ID: 's4' }, c: { EnfantID: 'e2', Chauffeur: '1', Lieu: 'Centre X' } }] }; syncTaxi_(__gr2, { emailChauffeur: 'taxi@x.fr' }, __cal, __cs, [{ ID: 'e1', Nom: 'Yanis' }, { ID: 'e2', Nom: 'Sara' }])");
t('taxi : deux enfants, même cours = UNE seule invitation', E2.ctx.__evts.length === 2 && E2.ctx.__evts[1].t === '🚕 Yanis & Sara — 16:00–17:30');

// --- Support : l'administrateur ouvre le compte d'un client ---
const adm2 = login('admin@x.fr', 'nouveau-mdp-9').data.token;
const cl1 = A('listerComptes', [], adm2).data.find(c => c.Email === 'famille@x.fr');
t('support : un client ne peut pas ouvrir le support', A('ouvrirSupport', [cl1.ID], g1.data.token).ok === false);
const sp = A('ouvrirSupport', [cl1.ID], adm2);
t('support : jeton + compte du client marqué support', sp.ok && sp.data.compte.Email === 'famille@x.fr' && sp.data.compte.support === true);
const mo = A('moi', [], sp.data.token);
t('support : moi() signale le mode support, rôle client', mo.ok && mo.data.support === true && mo.data.Role === 'client');
t('support : les données du client sont accessibles', A('getData', [], sp.data.token).ok);
t('support : changement de mot de passe permis', A('changerMotDePasse', ['famille-mdp-1', 'famille-mdp-2'], sp.data.token, true).ok);
t('support : invitation permise', A('inviter', ['support-inv@x.fr'], A('ouvrirSupport', [cl1.ID], adm2).data.token).ok);
A('suspendreCompte', [cl1.ID], adm2);
const sp2 = A('ouvrirSupport', [cl1.ID], adm2);
t('support : compte suspendu quand même accessible', A('getData', [], sp2.data.token).ok);
A('reactiverCompte', [cl1.ID], adm2);
t('support : ne donne pas accès à l\'administration', A('listerComptes', [], sp.data.token).ok === false);
t('support : ouvrir l\'admin lui-même refusé', A('ouvrirSupport', [A('listerComptes', [], adm2).data[0].ID.replace(/.*/, 'inconnu')], adm2).ok === false);
t('support : l\'ouverture est journalisée', A('journal', [50], adm2).data.some(j => j.Action === 'support-ouvert'));

// --- Chauffeur : trajets, rémunération, paiements, espace réservé ---
A('definirInscription', ['gratuite'], adm2);
const fc = A('inscrire', [{ Nom: 'Famille Taxi', Email: 'taxi-fam@x.fr', MotDePasse: 'motdepasse3' }], '', true), tf = fc.data.token;
A('saveEnfant', [{ Nom: 'Leila' }], tf); A('saveEnfant', [{ Nom: 'Jawad' }], tf);
const enf2 = A('getData', [], tf).data.enfants;
const iso = d => d.toISOString().slice(0, 10), auj = new Date(), depuis = iso(new Date(auj.getTime() - 21 * 864e5));
const jourAbbr = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'][auj.getDay()];
enf2.forEach(e => A('saveCours', [{ EnfantID: e.ID, Matiere: 'Musique', Prof: 'M. Lamri', PrixMois: 2000, SeancesMois: 8, Jours: jourAbbr, Heure: '17:00-18:30', Lieu: 'Centre X', Chauffeur: 1 }, depuis], tf));
const dc = A('getData', [], tf).data;
t('chauffeur : sans tarif, résumé présent car des cours sont cochés', dc.chauffeur && dc.chauffeur.tarif === 0);
const passees = dc.seances.filter(s => String(s.Date).slice(0, 10) < iso(auj));
passees.forEach(s => A('saveSeance', [{ ID: s.ID, Statut: 'Faite' }], tf)); // validées SANS confirmation du trajet

t('chauffeur : paiement refusé sans tarif', A('payerChauffeur', [depuis, iso(auj)], tf).ok === false);
A('saveConfig', [{ tarifTrajet: 300 }], tf);
t('trajets : séances faites mais non confirmées → rien à payer, « à confirmer »', A('getData', [], tf).data.chauffeur.aPayer.n === 0 && A('getData', [], tf).data.chauffeur.aConfirmer >= 1);
const lt = A('listeTrajets', [], tf).data;
t('trajets : la page famille liste l\'historique avec l\'état « à confirmer »', lt.trajets.some(x => x.aConfirmer && x.ids.length) && lt.trajets.every(x => typeof x.cle === 'string'));
t('trajets : « Payer » refusé tant que rien n\'est confirmé', A('payerChauffeur', [depuis, iso(auj)], tf).ok === false);
A('definirTrajets', [passees.map(s => s.ID), 'oui'], tf);
const d2 = A('getData', [], tf).data.chauffeur;
const nbTrajets = new Set(passees.map(s => String(s.Date).slice(0, 10))).size;
t('chauffeur : deux enfants au même cours = UN trajet par jour', d2.aPayer.n === nbTrajets && d2.aPayer.montant === nbTrajets * 300);
t('chauffeur : rien de payé au départ', d2.payeMois === 0);
// invitation du chauffeur
const nm = E2.mails.length;
const inv = A('inviter', ['chauffeur@x.fr', 'fr', 'Chauffeur', 'chauffeur'], tf);
t('chauffeur : invitation envoyée (rôle chauffeur, hors des 5 invitations famille)', inv.ok && inv.data.chauffeurs.length === 1 && inv.data.membres.length === 0 && E2.mails.length === nm + 1 && /chauffeur/i.test(E2.mails[E2.mails.length - 1].html));
const codeC = E2.mails[E2.mails.length - 1].html.match(/invitation=([a-f0-9]{40})/)[1];
t('chauffeur : la page d\'invitation indique le rôle', A('invitationInfo', [codeC], '', false).data.role === 'chauffeur');
const accC = A('accepterInvitation', [codeC, 'Karim le chauffeur', 'chauffeur-mdp-1', true], '', true);
t('chauffeur : compte créé avec le rôle chauffeur', accC.ok && accC.data.compte.Role === 'chauffeur' && accC.data.compte.Plan === 'chauffeur');
const tc = accC.data.token;
t('chauffeur : moi() signale le chauffeur', A('moi', [], tc).data.chauffeur === true);
t('chauffeur : AUCUN accès aux données de la famille', A('getData', [], tc).ok === false && A('exporterBase', [], tc).ok === false && A('savePaiement', [{}], tc).ok === false && A('listerComptes', [], tc).ok === false);
const esp = A('espaceChauffeur', [], tc);
t('chauffeur : son espace (trajets, gains, à recevoir)', esp.ok && esp.data.tarif === 300 && esp.data.totaux.aRecevoir === nbTrajets * 300 && esp.data.de === 'Famille Taxi');
t('chauffeur : il voit prénom, heure, lieu', JSON.stringify(esp.data.recents.concat(esp.data.cetteSemaine)).includes('Leila') && JSON.stringify(esp.data).includes('Centre X'));
t('chauffeur : il ne voit ni prix de cours ni matière ni prof', !/2000|Musique|Lamri/.test(JSON.stringify(esp.data)));
// paiement du chauffeur
const avantPaie = A('espaceChauffeur', [], tc).data;
t('chauffeur : bilan du mois (effectués, payés, reste, à venir, prévu)', avantPaie.mois && avantPaie.mois.reste.n === nbTrajets && avantPaie.mois.reste.montant === nbTrajets * 300 && avantPaie.mois.payes.n === 0 && typeof avantPaie.mois.aVenir.n === 'number' && avantPaie.mois.prevu.n >= avantPaie.mois.effectues.n);
t('chauffeur : prévisions pour la famille (reste + à venir)', A('getData', [], tf).data.chauffeur.aPrevoir.montant === A('getData', [], tf).data.chauffeur.aPrevoir.dus.montant + A('getData', [], tf).data.chauffeur.aPrevoir.aVenir.montant);
const pay = A('payerChauffeur', [depuis, iso(auj)], tf);
t('trajets : un trajet payé ne se modifie plus', A('definirTrajets', [passees.map(s => s.ID), 'non'], tf).ok === false);
t('trajets : la liste affiche la date de paiement', A('listeTrajets', [], tf).data.trajets.some(x => x.paye && x.payeLe === iso(auj)));
t('chauffeur : « Payer le chauffeur » enregistre le paiement', pay.ok && pay.data.chauffeur.aPayer.n === 0 && pay.data.chauffeur.payeMois === nbTrajets * 300);
t('chauffeur : le chauffeur voit « payé »', A('espaceChauffeur', [], tc).data.totaux.aRecevoir === 0 && A('espaceChauffeur', [], tc).data.totaux.recuTotal === nbTrajets * 300);
const apres = A('espaceChauffeur', [], tc).data, tousTrajets = apres.recents.concat(apres.cetteSemaine);
t('chauffeur : chaque trajet payé affiche sa date de paiement', tousTrajets.filter(x => x.faite).every(x => x.paye && x.payeLe === iso(auj)) && apres.mois.reste.n === 0);
t('chauffeur : pas de double paiement', A('payerChauffeur', [depuis, iso(auj)], tf).ok === false);
t('chauffeur : le chauffeur ne peut pas payer ni inviter', A('payerChauffeur', [depuis, iso(auj)], tc).ok === false && A('inviter', ['x@y.fr'], tc).ok === false);
A('supprimerPaiementChauffeur', [pay.data.chauffeur.paiements[0].ID], tf);
t('chauffeur : annuler un paiement remet les trajets à payer', A('getData', [], tf).data.chauffeur.aPayer.n === nbTrajets);
const rm = A('retirerMembre', [inv.data.chauffeurs[0].ID], tf);
t('chauffeur : accès retiré', rm.ok && A('espaceChauffeur', [], tc).ok === false);
// confirmation du trajet : « non, ce n'est pas le chauffeur qui a ramené les enfants »
const faites = A('getData', [], tf).data.seances.filter(s => s.Statut === 'Faite').sort((a, b) => (String(a.Date) < String(b.Date) ? 1 : -1)), dateX = String(faites[0].Date).slice(0, 10);
const avantTrajets = A('getData', [], tf).data.chauffeur.aPayer.n;
faites.filter(s => String(s.Date).slice(0, 10) === dateX).slice(0, 1).forEach(s => A('saveSeance', [{ ID: s.ID, Trajet: 'non' }], tf));
t('trajet : un enfant ramené par un autre, l\'autre par le chauffeur → le trajet compte encore', A('getData', [], tf).data.chauffeur.aPayer.n === avantTrajets);
faites.filter(s => String(s.Date).slice(0, 10) === dateX).forEach(s => A('saveSeance', [{ ID: s.ID, Trajet: 'non' }], tf));
t('trajet : « pas le chauffeur » pour tous → trajet non compté ni payable', A('getData', [], tf).data.chauffeur.aPayer.n === avantTrajets - 1);
const esp2 = A('getData', [], tf).data.chauffeur;
t('trajet : le trajet « pas le chauffeur » apparaît en pastille « manque » (visible, jamais payé)', esp2.pastilles.some(p => p.etat === 'manque') && esp2.pastilles.every(p => ['paye', 'fait', 'manque', 'prevu'].indexOf(p.etat) >= 0));
t('trajet : pastilles = un point par trajet du mois', esp2.pastilles.length >= 1 && esp2.mois.nonEffectues.n === esp2.pastilles.filter(p => p.etat === 'manque').length);
t('trajet : le choix est mémorisé sur la séance', A('getData', [], tf).data.seances.some(s => s.Trajet === 'non'));

// --- Alerte « la veille » : à 20h00 la veille (et non 24 h avant le cours) ---
E2.run("var __mn = []; var __evV = function (h, m) { return { getStartTime: function () { return new Date(2026, 9, 9, h, m); }, addPopupReminder: function (x) { __mn.push(x); } }; };");
E2.run("addReminders_(__evV(16, 30), { veille: true, heureVeille: '20:00' }, true)");
t('veille : cours à 16h30 → alerte 20h00 la veille (1230 min avant)', E2.ctx.__mn.join() === '1230');
E2.run("__mn.length = 0; addReminders_(__evV(8, 0), { veille: true, heureVeille: '20:00' }, true)");
t('veille : cours à 8h00 → alerte 20h00 la veille (720 min avant)', E2.ctx.__mn.join() === '720');
E2.run("__mn.length = 0; addReminders_(__evV(16, 30), { veille: true, matin: true, uneHeure: true }, true)");
E2.run("__mn.length = 0; addReminders_(__evV(16, 30), { veille: true, heureVeille: '20:30' }, true)");
t('veille : heure réglable (20h30 → 1200 min avant un cours à 16h30)', E2.ctx.__mn.join() === '1200');
E2.run("__mn.length = 0; addReminders_(__evV(16, 30), { veille: true, heureVeille: '18:00' }, true)");
t('veille : 18h00 → 1350 min avant', E2.ctx.__mn.join() === '1350');
E2.run("__mn.length = 0; addReminders_(__evV(16, 30), { veille: true, matin: true, uneHeure: true }, true)");
t('veille : les autres alertes (matin 7h, 1 h avant) ne changent pas', E2.ctx.__mn.slice().sort((a, b) => a - b).join() === '60,570,1230');

// --- Nom de la famille modifiable ---
const rn = A('renommer', ['Famille Benali'], fc.data.token);
t('renommer : le nom du compte change', rn.ok && rn.data.Nom === 'Famille Benali' && A('moi', [], fc.data.token).data.Nom === 'Famille Benali');
t('renommer : nom trop court refusé', A('renommer', ['x'], fc.data.token).ok === false);

// --- Ménage de l'agenda : les événements passés (alertes mortes) sont retirés, jamais les futurs ---
E2.run(`var __del = [], __ev = [], __sv = { r: read_, d: delete_, g: getEvenementParId_ };
read_ = function (n) { return n === 'Sessions' ? [{ ID: 'a', Date: '2020-01-01' }, { ID: 'b', Date: '2999-01-01' }] : [{ Cle: 'cours_a', EventId: 'e1' }, { Cle: 'cours_b', EventId: 'e2' }, { Cle: 'pay_x_2020-01-01', EventId: 'e3' }, { Cle: 'pay_x_2999-01-01', EventId: 'e4' }, { Cle: 'taxi_a', EventId: 'e5' }, { Cle: 'coursFinG_a+b', EventId: 'e6' }, { Cle: 'inconnue_z', EventId: 'e7' }]; };
delete_ = function (n, k) { __del.push(k); };
getEvenementParId_ = function (id) { return { deleteEvent: function () { __ev.push(id); } }; };`);
const nett = E2.run('nettoyerAgendaPasse_(Date.now() + 60000)');
t('ménage agenda : événements passés retirés, SAUF ceux du chauffeur (pas d\'e-mail d\'annulation)', nett.n === 2 && E2.ctx.__del.slice().sort().join() === 'cours_a,pay_x_2020-01-01,taxi_a' && E2.ctx.__ev.slice().sort().join() === 'e1,e3');
E2.run('read_ = __sv.r; delete_ = __sv.d; getEvenementParId_ = __sv.g;');

// --- Séances prévues : elles suivent le programme du cours ---
const fpg = A('inscrire', [{ Nom: 'Famille Prog', Email: 'prog@x.fr', MotDePasse: 'motdepasse4' }], '', true), tpg = fpg.data.token;
A('saveEnfant', [{ Nom: 'Leila' }], tpg);
const epg = A('getData', [], tpg).data.enfants[0];
const isoP = d => d.toISOString().slice(0, 10);
const demain = new Date(Date.now() + 864e5);
A('saveCours', [{ EnfantID: epg.ID, Matiere: 'Musique', Prof: 'X', PrixMois: 2000, SeancesMois: 8, Jours: 'Dim,Lun,Mar,Mer,Jeu,Ven,Sam', Heure: '17:00-18:30' }, isoP(new Date())], tpg);
const cpg = A('getData', [], tpg).data.cours[0];
// un jour hors programme : une séance « fantôme » (restée d'un ancien programme) et une séance décalée volontairement
const lointain = d => isoP(new Date(Date.now() + d * 864e5));
const jourSem = d => new Date(lointain(d) + 'T12:00').getDay();
const dHors = [20, 21, 22, 23, 24, 25, 26].find(d => jourSem(d) === 4), dRep = dHors + 7;
A('saveSeance', [{ Date: lointain(dHors), CoursID: cpg.ID, Statut: 'Prévue', Note: '' }], tpg);
A('saveSeance', [{ Date: lointain(dRep), CoursID: cpg.ID, Statut: 'Prévue', Note: 'reportée du ' + lointain(1) }], tpg);
// le programme devient « mardi seul », mais sans changement de jours détecté (cas d'un ancien changement mal pris en compte)
A('saveCours', [{ ID: cpg.ID, Jours: 'Mar' }], tpg);
const futuresApres = () => A('getData', [], tpg).data.seances.filter(s => s.CoursID === cpg.ID && s.Statut === 'Prévue' && String(s.Date).slice(0, 10) >= isoP(new Date()));
t('programme : changer les jours retire les séances prévues hors programme (sauf la séance décalée volontairement)', futuresApres().every(s => new Date(String(s.Date).slice(0, 10) + 'T12:00').getDay() === 2 || /^reportée du/.test(s.Note)) && futuresApres().some(s => /^reportée du/.test(s.Note)));
A('saveSeance', [{ Date: lointain(dHors + 14), CoursID: cpg.ID, Statut: 'Prévue', Note: '' }], tpg);
const avantPurge = futuresApres().length;
A('saveCours', [{ ID: cpg.ID, Jours: 'Mar' }], tpg);
t('programme : sans demande explicite, une séance hors programme reste (pas de suppression surprise)', futuresApres().length === avantPurge);
A('saveCours', [{ ID: cpg.ID, Jours: 'Mar', Purger: 1 }], tpg);
t('programme : « Purger » retire les séances prévues hors programme', futuresApres().length === avantPurge - 1 && futuresApres().some(s => /^reportée du/.test(s.Note)));

// --- Changement d'e-mail du chauffeur : l'ancien invité est remplacé sur les trajets à venir ---
E2.run(`var __ge = [], __sv2 = { r: read_, g: getEvenementParId_ };
read_ = function (n) { return n === 'Sessions' ? [{ ID: 'p', Date: '2020-01-01' }, { ID: 'f', Date: '2999-01-01' }, { ID: 'g', Date: '2999-02-01' }] : [{ Cle: 'taxi_p', EventId: 'ep' }, { Cle: 'taxi_f', EventId: 'ef' }, { Cle: 'taxiG_f+g', EventId: 'eg' }, { Cle: 'cours_f', EventId: 'ec' }]; };
getEvenementParId_ = function (id) { return { removeGuest: function (e) { __ge.push(id + ' -' + e); }, addGuest: function (e) { __ge.push(id + ' +' + e); } }; };`);
const nm2 = E2.run("migrerInviteChauffeur_('Ancien@x.fr', 'nouveau@x.fr')");
t('chauffeur : changer l\'e-mail remplace l\'invité des trajets à venir (pas des trajets passés ni des cours)', nm2 === 2 && E2.ctx.__ge.slice().sort().join() === 'ef +nouveau@x.fr,ef -ancien@x.fr,eg +nouveau@x.fr,eg -ancien@x.fr');
E2.run("__ge.length = 0");
t('chauffeur : sans nouvelle adresse, l\'ancien invité est seulement retiré', E2.run("migrerInviteChauffeur_('ancien@x.fr', '')") === 2 && E2.ctx.__ge.every(x => / -ancien@x.fr$/.test(x)));
t('chauffeur : même adresse = rien à faire', E2.run("migrerInviteChauffeur_('a@x.fr', 'A@x.fr')") === 0);
E2.run('read_ = __sv2.r; getEvenementParId_ = __sv2.g;');

// --- Sécurité des sujets (Drive) ---
t('listDrive refusé hors compte d\'origine', /pas disponibles/.test(A('listDrive', ['abc'], g1.data.token).error));
console.log(ko ? '\n' + ko + ' ÉCHEC(S), ' + ok + ' ok' : '\nTous les tests passent (' + ok + ')');
process.exit(ko ? 1 : 0);
