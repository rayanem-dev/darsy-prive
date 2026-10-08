const {chromium}=require('playwright');
const {creer}=require('../tests/harness.js');
const DARSY=process.env.DARSY_DIR||'/home/user/darsy'; const L=process.env.L||'fr'; const OUT=DARSY+'/aide/'+(L==='fr'?'':L+'/'); require('fs').mkdirSync(OUT,{recursive:true}); // usage : DARSY_DIR=../darsy S=/tmp node tools/captures-aide.js
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const DOW=['Dim','Lun','Mar','Mer','Jeu','Ven','Sam'];
const hoy=new Date();const today=iso(hoy);
function donnees(){
  const enfants=[{ID:'e1',Nom:'Yanis',Photo:'',Email:''},{ID:'e2',Nom:'Lina',Photo:'',Email:''}];
  const cours=[
   {ID:'c1',EnfantID:'e1',Matiere:'Maths',Prof:'M. Karim',PrixMois:4800,SeancesMois:8,Jours:'Dim,Mar',Heure:'16:00-17:30',Lieu:'Chez le prof'},
   {ID:'c2',EnfantID:'e1',Matiere:'Physique',Prof:'Mme Sara',PrixMois:6000,SeancesMois:8,Jours:'Lun,Mer',Heure:'17:30-19:00',Lieu:''},
   {ID:'c3',EnfantID:'e2',Matiere:'Anglais',Prof:'Mr Adam',PrixMois:4000,SeancesMois:8,Jours:'Mar,Jeu',Heure:'15:00-16:00',Lieu:''},
   {ID:'c4',EnfantID:'e2',Matiere:'Musique',Prof:'Mme Nour',PrixMois:3200,SeancesMois:4,Jours:'Ven',Heure:'10:00-11:00',Lieu:'Conservatoire'}];
  const seances=[],paiements=[];let n=0;
  cours.forEach((c,ci)=>{
    const js=c.Jours.split(',');let d=new Date(hoy.getFullYear(),hoy.getMonth(),hoy.getDate()-(ci===3?22:19));let k=0;
    const start=[];
    while(k<Number(c.SeancesMois)){if(js.includes(DOW[d.getDay()])){const ds=iso(d);if(!start.length)start.push(ds);
      seances.push({ID:'s'+(++n),Date:ds,CoursID:c.ID,Statut:ds<today?'Faite':'Prévue',Note:'',Avant:'',Heure:''});k++;}
      d=new Date(d.getFullYear(),d.getMonth(),d.getDate()+1);}
    if(ci!==3)paiements.push({ID:'p'+ci,Date:start[0],CoursID:c.ID,Mois:start[0],Montant:c.PrixMois,Mode:'Espèces',Note:''});
  });
  return {enfants,cours,seances,paiements,ecole:[],config:{emailPere:'',emailMere:'',veille:true,matin:false,uneHeure:false,ecoleAgenda:false,ecoleAlerte:false,rappelFin:true,alertePaiement:true},version:'2026.10.09.1'};
}
(async()=>{
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',args:['--no-sandbox']});
const shot=async(pg,name,opts)=>pg.screenshot(Object.assign({path:OUT+name+'.jpg',type:'jpeg',quality:72},opts||{}));
// --- Appli (ancien serveur = mode sans connexion, données simulées) ---
const ctx=await b.newContext({viewport:{width:390,height:780},deviceScaleFactor:1.5});await ctx.route('**/version.json*',r=>r.fulfill({status:200,contentType:'application/json',body:require('fs').readFileSync(DARSY+'/version.json','utf8')}));const pg=await ctx.newPage();
const errs=[];pg.on('pageerror',e=>errs.push(e.message));
await pg.route('**/exec**',async r=>{const q=r.request();const u=new URL(q.url());const api=u.searchParams.get('api')||JSON.parse(q.postData()||'{}').api;
 const res=['modeInscription','moi'].includes(api)?{ok:false,error:'Action API inconnue : '+api}:{ok:true,data:donnees()};
 await r.fulfill({status:200,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify(res)});});
await pg.addInitScript(l=>{try{localStorage.setItem('cours_install_dismissed_at',String(Date.now()));localStorage.setItem('darsy-lang',l);}catch(e){}},L);
await pg.goto('file://'+DARSY+'/index.html');await pg.waitForSelector('#tabs button');await pg.waitForTimeout(500);
await pg.evaluate(()=>{tab='home';render();});await pg.waitForTimeout(400);await shot(pg,'03-accueil');
await pg.evaluate(()=>{tab='seances';render();});await pg.waitForTimeout(300);await shot(pg,'04-seances');
await pg.evaluate(()=>{tab='sessions';render();});await pg.waitForTimeout(300);await shot(pg,'06-sessions');
await pg.evaluate(()=>{tab='set';render();});await pg.waitForTimeout(300);await shot(pg,'02-reglages');
await pg.evaluate(()=>{var e=[].slice.call(document.querySelectorAll('h2')).filter(x=>/Sauvegarde/.test(x.textContent))[0];if(e)e.scrollIntoView();});await pg.waitForTimeout(300);await shot(pg,'07-sauvegarde');
await pg.evaluate(()=>{tab='home';render();openPaie(null,'c4');});await pg.waitForTimeout(400);await shot(pg,'05-paiement');
await pg.evaluate(()=>{closeM();tab='home';render();});
// thème sombre (contrôle visuel, non publié)
await pg.evaluate(()=>BasDePage.theme('dark'));await pg.waitForTimeout(300);await pg.screenshot({path:(process.env.S||'/tmp')+'/dark-home.png'});
await pg.evaluate(()=>{tab='set';render();});await pg.screenshot({path:(process.env.S||'/tmp')+'/dark-set.png',fullPage:false});
await pg.evaluate(()=>{BasDePage.theme('light');openAide();});await pg.waitForTimeout(300);await pg.screenshot({path:(process.env.S||'/tmp')+'/aide.png'});
await pg.close();
// --- Connexion + administration (vrai code serveur simulé) ---
const E=creer();E.run("INSTALL.adminEmail='admin@exemple.fr';INSTALL.adminMotDePasse='admin-mot-de-passe-long'");E.run('installer()');
const t0=(e,n)=>E.appel('inscrire',[{Nom:n,Email:e,MotDePasse:'motdepasse1'}],'',true);
const adm=E.appel('connexion',['admin@exemple.fr','admin-mot-de-passe-long'],'',true).data.token;
E.appel('definirInscription',['payante'],adm);
['Famille Benali|benali@exemple.fr|3000','Famille Haddad|haddad@exemple.fr|2500','Famille Meziane|meziane@exemple.fr|4000'].forEach(x=>{const [n,e,p]=x.split('|');t0(e,n);const id=E.appel('listerComptes',[],adm).data.find(c=>c.Email===e).ID;E.appel('validerCompte',[id,12,Number(p)],adm);});
t0('amine@exemple.fr','Famille Amine');t0('khelifi@exemple.fr','Famille Khelifi');
const c2=await b.newContext({viewport:{width:390,height:780},deviceScaleFactor:1.5});await c2.addInitScript(l=>{try{localStorage.setItem('darsy-lang',l);}catch(e){}},L);await c2.route('**/version.json*',r=>r.fulfill({status:200,contentType:'application/json',body:require('fs').readFileSync(DARSY+'/version.json','utf8')}));const p2=await c2.newPage();
await p2.route('**/exec**',async r=>{const q=r.request();let api,args,tok,post=false;if(q.method()==='POST'){const j=JSON.parse(q.postData());api=j.api;args=j.args;tok=j.t;post=true;}else{const u=new URL(q.url());api=u.searchParams.get('api');args=JSON.parse(u.searchParams.get('args')||'[]');tok=u.searchParams.get('t');}
 await r.fulfill({status:200,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify(E.appel(api,args,tok,post))});});
await p2.goto('file://'+DARSY+'/index.html');await p2.waitForSelector('#l-email');await p2.waitForTimeout(300);await shot(p2,'01-connexion');
await p2.close();
if(L==='fr'){
const c3=await b.newContext({viewport:{width:760,height:900},deviceScaleFactor:1});const p3=await c3.newPage();
await p3.route('**/exec**',async r=>{const q=r.request();let api,args,tok,post=false;if(q.method()==='POST'){const j=JSON.parse(q.postData());api=j.api;args=j.args;tok=j.t;post=true;}else{const u=new URL(q.url());api=u.searchParams.get('api');args=JSON.parse(u.searchParams.get('args')||'[]');tok=u.searchParams.get('t');}
 await r.fulfill({status:200,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify(E.appel(api,args,tok,post))});});
await p3.goto('file://'+DARSY+'/index.html');await p3.waitForSelector('#l-email');
await p3.fill('#l-email','admin@exemple.fr');await p3.fill('#l-mdp','admin-mot-de-passe-long');await p3.click('#l-ok');
await p3.waitForSelector('text=Demandes à valider');await p3.waitForFunction(()=>{var k=document.querySelector('#adm-kpis .akpi b');return k&&k.textContent.trim()!=='';});await p3.waitForTimeout(400);
await p3.screenshot({path:OUT+'10-admin.jpg',type:'jpeg',quality:72,clip:{x:0,y:60,width:760,height:700}});
const req=await p3.$('.req');await req.scrollIntoViewIfNeeded();const bb=await req.boundingBox();
await p3.screenshot({path:OUT+'11-demande.jpg',type:'jpeg',quality:72,clip:{x:Math.max(bb.x-10,0),y:bb.y-50,width:Math.min(760,bb.width+20),height:bb.height*2+90}});
}
console.log('erreurs JS:',errs);await b.close();})();
