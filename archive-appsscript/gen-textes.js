// Génère php/src/textes.php à partir des textes d'e-mails de Comptes.gs (invitation, chauffeur, réinitialisation).
// À relancer quand ces textes changent côté Apps Script :  node archive-appsscript/gen-textes.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, 'Comptes.gs'), 'utf8');
const bloc = n => { const m = src.match(new RegExp('const ' + n + ' = \\{[\\s\\S]*?\\n\\};')); if (!m) throw new Error(n + ' introuvable'); return m[0]; };
const ctx = {}; vm.createContext(ctx);
vm.runInContext(['TEXTES_INVITATION', 'TEXTES_CHAUFFEUR', 'TEXTES_REINIT'].map(bloc).join('\n') + '\nthis.R={TEXTES_INVITATION,TEXTES_CHAUFFEUR,TEXTES_REINIT};', ctx);
const php = v => {
  if (typeof v === 'function') return php(v('{n}'));
  if (typeof v === 'string') return "'" + v.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
  return '[' + Object.keys(v).map(k => php(k) + ' => ' + php(v[k])).join(', ') + ']';
};
let out = "<?php\n// GÉNÉRÉ par archive-appsscript/gen-textes.js depuis Comptes.gs : ne pas modifier à la main. {n} = nom à insérer.\nreturn [\n";
Object.keys(ctx.R).forEach(k => { out += "    '" + k + "' => " + php(ctx.R[k]) + ",\n"; });
fs.writeFileSync(path.join(__dirname, '../src/textes.php'), out + "];\n");
console.log('textes.php généré');
