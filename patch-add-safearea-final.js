// patch-add-safearea-final.js
// Versao final: insere SafeAreaView IMEDIATAMENTE ANTES de ScrollView,
// independente de linhas em branco entre Image, e ScrollView,.
//
// Uso: node patch-add-safearea-final.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/features/reviews/ReviewScreen.tsx');

let content = fs.readFileSync(FILE, 'utf8');

if (content.includes('SafeAreaView,')) {
  console.log('SafeAreaView ja presente.');
  process.exit(0);
}

// Backup
fs.writeFileSync(FILE + '.bak-final-' + Date.now(), content, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';
console.log('EOL:', eol === '\r\n' ? 'CRLF' : 'LF');

const lines = content.split('\n');

// Procurar a linha de "ScrollView," DENTRO do bloco import react-native
// Heuristica simples: procurar a primeira ocorrencia depois de "Image,"
let imageIdx = -1, scrollIdx = -1;
for (let i = 0; i < lines.length; i++) {
  const trimmed = lines[i].replace(/\r$/, '').trim();
  if (imageIdx === -1 && trimmed === 'Image,') {
    imageIdx = i;
  } else if (imageIdx !== -1 && trimmed === 'ScrollView,') {
    scrollIdx = i;
    break;
  }
}

if (imageIdx === -1) {
  console.error('ERRO: linha "Image," nao encontrada');
  process.exit(1);
}
if (scrollIdx === -1) {
  console.error('ERRO: linha "ScrollView," nao encontrada apos Image,');
  process.exit(1);
}

console.log('Image, na linha', imageIdx + 1);
console.log('ScrollView, na linha', scrollIdx + 1);
console.log('Linhas entre (em branco?):', scrollIdx - imageIdx - 1);

// Inserir SafeAreaView, IMEDIATAMENTE antes de ScrollView,
const safeAreaLine = '  SafeAreaView,' + (eol === '\r\n' ? '\r' : '');
lines.splice(scrollIdx, 0, safeAreaLine);

fs.writeFileSync(FILE, lines.join('\n'), 'utf8');
console.log('OK: SafeAreaView, inserido na linha', scrollIdx + 1);
