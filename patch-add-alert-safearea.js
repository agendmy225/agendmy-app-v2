// patch-add-alert-safearea.js
// Adiciona Alert e SafeAreaView aos imports do react-native no ReviewScreen.
// Usa apenas substituicoes literais de string, sem regex.
//
// Estado esperado antes:
//   import {
//     Image,
//     ScrollView,
//     ...
//   } from 'react-native';
//
// Estado esperado depois:
//   import {
//     Alert,
//     Image,
//     SafeAreaView,
//     ScrollView,
//     ...
//   } from 'react-native';
//
// Uso: node patch-add-alert-safearea.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/reviews/ReviewScreen.tsx');

if (!fs.existsSync(FILE)) {
  console.error('ERRO: arquivo nao encontrado');
  process.exit(1);
}

let content = fs.readFileSync(FILE, 'utf8');
const original = content;

// Backup
fs.writeFileSync(FILE + '.bak-addimports-' + Date.now(), original, 'utf8');

// Detectar EOL (CRLF ou LF)
const eol = content.includes('\r\n') ? '\r\n' : '\n';
console.log('Line ending detectado:', eol === '\r\n' ? 'CRLF' : 'LF');

let changes = [];

// ============================================================
// 1) Adicionar Alert antes de Image
// ============================================================
const alertSearch = `import {${eol}  Image,`;
const alertReplace = `import {${eol}  Alert,${eol}  Image,`;

if (content.includes('  Alert,')) {
  console.log('  (Alert ja presente)');
} else if (content.includes(alertSearch)) {
  content = content.replace(alertSearch, alertReplace);
  changes.push('+ Alert');
} else {
  console.error('  ERRO: nao achei "import {' + (eol === '\r\n' ? '\\r\\n' : '\\n') + '  Image,"');
}

// ============================================================
// 2) Adicionar SafeAreaView depois de Image (antes de ScrollView)
// ============================================================
const safeAreaSearch = `  Image,${eol}  ScrollView,`;
const safeAreaReplace = `  Image,${eol}  SafeAreaView,${eol}  ScrollView,`;

if (content.includes('  SafeAreaView,')) {
  console.log('  (SafeAreaView ja presente)');
} else if (content.includes(safeAreaSearch)) {
  content = content.replace(safeAreaSearch, safeAreaReplace);
  changes.push('+ SafeAreaView');
} else {
  console.error('  ERRO: nao achei "  Image,' + (eol === '\r\n' ? '\\r\\n' : '\\n') + '  ScrollView,"');
}

// ============================================================
// SALVAR
// ============================================================
if (content === original) {
  console.log('\nNENHUMA mudanca aplicada.');
  process.exit(1);
}

fs.writeFileSync(FILE, content, 'utf8');
console.log('\n=== MUDANCAS ===');
changes.forEach(c => console.log('  ' + c));
console.log('\nArquivo salvo em UTF-8.');
