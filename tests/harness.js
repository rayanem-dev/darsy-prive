// Faux environnement Apps Script (feuilles, cache, propriétés, crypto) pour tester le serveur sans Google.
const fs = require('fs'), vm = require('vm'), path = require('path'), crypto = require('crypto');
class Sheet { constructor() { this.rows = []; this.frozen = 0; }
  getDataRange() { const s = this; return { getValues: () => s.rows.map(r => r.slice()), getDisplayValues: () => s.rows.map(r => r.map(String)) }; }
  getLastRow() { return this.rows.length; } getLastColumn() { return this.rows.reduce((m, r) => Math.max(m, r.length), 0); }
  getMaxRows() { return 1000; } getMaxColumns() { return 26; } insertRowsAfter() {} setFrozenRows() {}
  appendRow(r) { this.rows.push(r.slice()); } deleteRow(i) { this.rows.splice(i - 1, 1); } deleteRows(i, n) { this.rows.splice(i - 1, n); } deleteColumns() {}
  getRange(r, c, nr, nc) { const s = this; nr = nr || 1; nc = nc || 1; return {
    setValue(v) { while (s.rows.length < r) s.rows.push([]); s.rows[r - 1][c - 1] = v; return this; },
    setValues(vals) { vals.forEach((row, i) => { while (s.rows.length < r + i) s.rows.push([]); row.forEach((v, j) => s.rows[r - 1 + i][c - 1 + j] = v); }); return this; },
    getValues() { return s.rows.slice(r - 1, r - 1 + nr).map(x => x.slice(c - 1, c - 1 + nc)); },
    setFontWeight() { return this; }, setNumberFormat() { return this; },
    clearContent() { for (let i = 0; i < nr; i++) if (s.rows[r - 1 + i]) for (let j = 0; j < nc; j++) s.rows[r - 1 + i][c - 1 + j] = ''; return this; } }; } }
function creer() {
  const classeurs = {}; let seq = 0;
  const nouveauSS = () => { const feuilles = {}; const id = 'ss' + (++seq); return classeurs[id] = { getId: () => id, getSheetByName: n => feuilles[n] || null, insertSheet: n => feuilles[n] = new Sheet(), getSheets: () => Object.values(feuilles), feuilles }; };
  const props = {}, cache = {}, mails = [], corbeille = [];
  const ctx = { console, Date, Math, JSON, String, Number, Object, Array, Error, Set,
    Utilities: { getUuid: () => crypto.randomUUID(), formatDate: d => d.toISOString().slice(0, 10),
      computeDigest: (a, s) => Array.from(crypto.createHash('sha256').update(s).digest()).map(b => b > 127 ? b - 256 : b), DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 },
      computeHmacSha256Signature: (v, k) => Array.from(crypto.createHmac('sha256', k).update(v).digest()).map(b => b > 127 ? b - 256 : b),
      base64EncodeWebSafe: bytes => Buffer.from(bytes.map(b => b & 255)).toString('base64url') },
    Session: { getScriptTimeZone: () => 'UTC' },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] === undefined ? null : props[k], setProperty: (k, v) => props[k] = String(v) }) },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] === undefined ? null : cache[k], put: (k, v) => cache[k] = String(v), remove: k => delete cache[k] }) },
    SpreadsheetApp: { create: () => nouveauSS(), openById: id => { if (!classeurs[id]) throw new Error('classeur inconnu ' + id); return classeurs[id]; }, flush() {} },
    DriveApp: { getFileById: id => ({ setTrashed: () => corbeille.push(id) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    MailApp: { sendEmail: (a, s, c) => { if (a && typeof a === 'object') mails.push({ a: a.to, s: a.subject, c: a.body, html: a.htmlBody, replyTo: a.replyTo }); else mails.push({ a, s, c }); } },
    ContentService: { createTextOutput: s => ({ setMimeType() { return s; } }), MimeType: { JSON: 1 } },
    CalendarApp: { getCalendarById: () => null, getDefaultCalendar: () => ({ getEventById: () => null }) },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyDays: () => ({ atHour: () => ({ create() {} }) }) }) }), getService: () => ({ getUrl: () => 'u' }) },
    HtmlService: {}, Logger: { log() {} } };
  vm.createContext(ctx);
  const racine = path.join(__dirname, '..');
  ['Code.gs', 'Comptes.gs'].concat(fs.existsSync(path.join(racine, 'AdminUi.gs')) ? ['AdminUi.gs'] : []).forEach(f => vm.runInContext(fs.readFileSync(path.join(racine, f), 'utf8'), ctx, { filename: f }));
  const appel = (api, args, token, post) => { ctx.__a = [api, args || [], token || '', !!post]; return JSON.parse(vm.runInContext('repondre_(__a[0],__a[1],__a[2],__a[3])', ctx)); };
  return { ctx, appel, classeurs, props, cache, mails, corbeille, run: c => vm.runInContext(c, ctx) };
}
module.exports = { creer, Sheet };
