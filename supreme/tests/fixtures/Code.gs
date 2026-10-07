const VERSION = '1.0.0';
const SS_ID = 'ID_PROPRIETAIRE';
const FAMILLE_CAL_ID = 'agenda-proprietaire@group.calendar.google.com';
const ECOLE_SS_ID = 'ecole-proprietaire';
const API_FNS = {
  getData, supprimerToutesAlertes, testAlerte, saveEnfantPhoto, supprimerDoublons
};
function handleApi_(fnName, args) {
  var out;
  try {
    const fn = API_FNS[fnName];
    out = { ok: true, data: fn.apply(null, args || []) };
  } catch (err) { out = { ok: false, error: String(err.message) }; }
  return out;
}
function syncCalendrier() { return 1; }
