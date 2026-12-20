// patch-fix-sort-types.js
// Corrige o "implicit any" nos parametros do sort que adicionamos em
// getTopRatedBusinesses (businesses.ts). Tipa (a, b) como Business.
//
// Uso: node patch-fix-sort-types.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/services/businesses.ts');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;
fs.writeFileSync(FILE + '.bak-sorttypes-' + Date.now(), original, 'utf8');

const anchor = 'businesses.sort((a, b) =>';
const replacement = 'businesses.sort((a: Business, b: Business) =>';

if (content.includes('businesses.sort((a: Business, b: Business)')) {
  console.log('Ja tipado. Nada a fazer.');
  process.exit(0);
}
if (content.includes(anchor)) {
  content = content.replace(anchor, replacement);
  fs.writeFileSync(FILE, content, 'utf8');
  console.log('OK: parametros do sort tipados como Business.');
} else {
  console.error('ERRO: anchor do sort nao encontrado.');
  process.exit(1);
}
