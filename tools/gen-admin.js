// Génère AdminUi.gs (l'interface admin, servie uniquement à l'administrateur connecté) depuis admin/Admin.html.
//   node tools/gen-admin.js
const fs = require('fs'), path = require('path');
const racine = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(racine, 'admin', 'Admin.html'), 'utf8');
fs.writeFileSync(path.join(racine, 'AdminUi.gs'),
  '// GÉNÉRÉ par tools/gen-admin.js depuis admin/Admin.html : ne pas modifier à la main.\n' +
  'const ADMIN_HTML = ' + JSON.stringify(html) + ';\n');
console.log('AdminUi.gs écrit (' + html.length + ' caractères).');
