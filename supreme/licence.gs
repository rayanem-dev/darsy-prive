/* ===================== LICENCE SUPREME (module client) =====================
 * Ajouté automatiquement au Code.gs de chaque client par supreme-build.js.
 * Vérifie la clé auprès de Supreme (cache 1 h) ; si Supreme est injoignable, la dernière
 * réponse « actif » reste valable 7 jours. Un abonnement suspendu/expiré bloque l'appli
 * sauf l'export de la base : le client peut TOUJOURS récupérer ses données.
 */
const SUPREME_URL = '__SUPREME_URL__';
const LICENCE_CLE = '__LICENCE_CLE__';
const LICENCE_LIBRES_ = ['exporterBase', 'statutLicence'];
const LICENCE_TOLERANCE_MS_ = 7 * 24 * 3600 * 1000;

function licenceStatut_() {
  const cache = CacheService.getScriptCache();
  const enCache = cache.get('licence');
  if (enCache) return JSON.parse(enCache);
  const props = PropertiesService.getScriptProperties();
  let l;
  try {
    const url = SUPREME_URL + (SUPREME_URL.indexOf('?') >= 0 ? '&' : '?') + 'api=verifierLicence&args=' +
      encodeURIComponent(JSON.stringify([LICENCE_CLE, typeof VERSION !== 'undefined' ? VERSION : '']));
    const rep = JSON.parse(UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true }).getContentText());
    if (!rep.ok) throw new Error(rep.error || 'Réponse Supreme invalide');
    l = rep.data;
    props.setProperty('LICENCE_DERNIER', JSON.stringify({ t: Date.now(), l: l }));
  } catch (e) {
    const dernier = JSON.parse(props.getProperty('LICENCE_DERNIER') || 'null');
    if (dernier && dernier.l.statut === 'actif' && Date.now() - dernier.t < LICENCE_TOLERANCE_MS_) return dernier.l;
    return { statut: 'injoignable', message: 'Licence non vérifiée (serveur de licences injoignable). Réessaie plus tard.' };
  }
  cache.put('licence', JSON.stringify(l), l.statut === 'actif' ? 3600 : 300);
  return l;
}
/** Lève une erreur si la licence n'est pas active (sauf pour les actions toujours permises). */
function licenceGarde_(action) {
  if (LICENCE_LIBRES_.indexOf(action) >= 0) return;
  const l = licenceStatut_();
  if (l.statut !== 'actif') throw new Error(l.message || 'Licence inactive.');
}
function statutLicence() { const l = licenceStatut_(); return { statut: l.statut, expiration: l.expiration || '', plan: l.plan || '', message: l.message || '' }; }
