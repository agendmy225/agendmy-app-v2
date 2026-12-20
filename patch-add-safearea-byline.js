// patch-add-safearea-byline.js
// Adiciona SafeAreaView ao import do react-native usando abordagem por linha.
// Robusto contra qualquer whitespace estranho.
//
// Uso: node patch-add-safearea-byline.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/reviews/ReviewScreen.tsx');

let content = fs.readFileSync(FILE, 'utf8');

if (content.includes('SafeAreaView,')) {
  console.log('SafeAreaView ja presente.');
  process.exit(0);
}

// Backup
fs.writeFileSync(FILE + '.bak-byline-' + Date.now(), content, 'utf8');

// Detectar EOL principal
const eol = content.includes('\r\n') ? '\r\n' : '\n';
console.log('EOL:', eol === '\r\n' ? 'CRLF' : 'LF');

// Quebrar por \n (mantem \r no fim das linhas se for CRLF)
const lines = content.split('\n');

// Procurar a linha de "Image,"
let imageIdx = -1;
for (let i = 0; i < lines.length; i++) {
  const trimmed = lines[i].replace(/\r$/, '').trim();
  if (trimmed === 'Image,') {
    imageIdx = i;
    break;
  }
}

if (imageIdx === -1) {
  console.error('ERRO: nao achei linha contendo apenas "Image,"');
  process.exit(1);
}

console.log('Linha Image, encontrada em:', imageIdx + 1);

// Confirmar que a proxima linha eh "ScrollView,"
const nextTrimmed = (lines[imageIdx + 1] || '').replace(/\r$/, '').trim();
if (nextTrimmed !== 'ScrollView,') {
  console.error('ERRO: linha apos Image, nao eh ScrollView, eh: "' + nextTrimmed + '"');
  process.exit(1);
}

// Inserir SafeAreaView,  na posicao imageIdx + 1
// Manter o mesmo formato (com \r se CRLF)
const safeAreaLine = '  SafeAreaView,' + (eol === '\r\n' ? '\r' : '');
lines.splice(imageIdx + 1, 0, safeAreaLine);

const newContent = lines.join('\n');
fs.writeFileSync(FILE, newContent, 'utf8');
console.log('OK: SafeAreaView, inserido na linha', imageIdx + 2);
