// patch-restore-imports.js
// Restaura imports Alert e SafeAreaView que foram comidos por um patch anterior.
// Uso regex super flexivel (qualquer whitespace) para evitar problemas de tab/espaco.
//
// Uso: node patch-restore-imports.js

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
fs.writeFileSync(FILE + '.bak-restore-' + Date.now(), original, 'utf8');

// Verificacao do estado atual
const hasAlert = /\bAlert,/.test(content.split("from 'react-native'")[0] || '');
const hasSafeAreaView = /\bSafeAreaView,/.test(content.split("from 'react-native'")[0] || '');
const hasImage = /\bImage,/.test(content.split("from 'react-native'")[0] || '');

console.log('Estado atual dos imports:');
console.log('  Alert:        ' + (hasAlert ? 'PRESENTE' : 'FALTANDO'));
console.log('  Image:        ' + (hasImage ? 'PRESENTE' : 'FALTANDO'));
console.log('  SafeAreaView: ' + (hasSafeAreaView ? 'PRESENTE' : 'FALTANDO'));

if (hasAlert && hasSafeAreaView && hasImage) {
  console.log('\nTudo presente, nada a fazer.');
  process.exit(0);
}

// Strategia: localizar o bloco de import do react-native completo e reconstruir
// preservando os outros imports que estiverem la.
const blockMatch = content.match(/import \{([\s\S]*?)\} from 'react-native';/);
if (!blockMatch) {
  console.error('ERRO: nao encontrei o bloco "import { ... } from react-native"');
  process.exit(1);
}

const innerBlock = blockMatch[1];
// Extrai os nomes ja presentes (cada item separado por virgula ou newline)
const presentNames = innerBlock
  .split(/[,\s]+/)
  .map(s => s.trim())
  .filter(Boolean);

console.log('\nNomes encontrados no bloco import:', presentNames);

// Conjunto final: os ja presentes + Alert + Image + SafeAreaView
const desiredOrder = ['Alert', 'Image', 'SafeAreaView', 'ScrollView', 'StyleSheet', 'Text', 'TextInput', 'TouchableOpacity', 'View'];
const finalSet = new Set([...presentNames, 'Alert', 'Image', 'SafeAreaView']);

// Ordena segundo desiredOrder; quaisquer outros que estiverem em finalSet
// mas nao em desiredOrder vao ao final em ordem alfabetica.
const orderedKnown = desiredOrder.filter(n => finalSet.has(n));
const orderedExtra = [...finalSet]
  .filter(n => !desiredOrder.includes(n))
  .sort();
const finalList = [...orderedKnown, ...orderedExtra];

console.log('Lista final:', finalList);

// Reconstroi o bloco com 2 espacos de indentacao, virgula no fim, newline padrao do SO
const eol = content.includes('\r\n') ? '\r\n' : '\n';
const newInner = eol + finalList.map(n => '  ' + n + ',').join(eol) + eol;
const newBlock = `import {${newInner}} from 'react-native';`;

content = content.replace(blockMatch[0], newBlock);

if (content === original) {
  console.log('\nNenhuma mudanca aplicada.');
  process.exit(1);
}

fs.writeFileSync(FILE, content, 'utf8');
console.log('\nOK: bloco de import reconstruido com Alert, Image, SafeAreaView');
console.log('Arquivo salvo em UTF-8.');
