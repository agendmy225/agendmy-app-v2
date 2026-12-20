// patch-badge-star-color.js
// Ajusta o badge de rating no marker:
//   - Adiciona estrela amarela (&#9733; em #FFC107) antes do numero
//   - Numero na cor padrao escura (#33001b) em vez de vermelho
//
// Uso: node patch-badge-star-color.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/components/map/LeafletMap.tsx');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;
fs.writeFileSync(FILE + '.bak-starcolor-' + Date.now(), original, 'utf8');

let changes = [];

// 1) CSS: trocar a cor do texto do badge de vermelho para escuro
//    (a linha "color: #d31027;" so existe dentro de .business-rating-badge)
if (content.includes('color: #d31027;')) {
  content = content.replace('color: #d31027;', 'color: #33001b;');
  changes.push('CSS: cor do numero do badge -> #33001b (escuro)');
} else {
  console.warn('AVISO: "color: #d31027;" nao encontrado no CSS');
}

// 2) JS: adicionar estrela amarela antes do numero
const oldBadge = `var badge = (m.rating && m.rating > 0) ? '<div class="business-rating-badge">' + Number(m.rating).toFixed(1) + '</div>' : '';`;
const newBadge = `var badge = (m.rating && m.rating > 0) ? '<div class="business-rating-badge"><span style="color:#FFC107;">&#9733;</span> ' + Number(m.rating).toFixed(1) + '</div>' : '';`;

if (content.includes('<span style="color:#FFC107;">&#9733;</span>')) {
  console.log('  (estrela ja presente no badge)');
} else if (content.includes(oldBadge)) {
  content = content.replace(oldBadge, newBadge);
  changes.push('JS: + estrela amarela antes do numero no badge');
} else {
  console.warn('AVISO: linha do badge nao bateu exatamente. Tentando fallback flexivel...');
  // Fallback: regex
  const re = /var badge = \(m\.rating && m\.rating > 0\) \? '<div class="business-rating-badge">' \+ Number\(m\.rating\)\.toFixed\(1\) \+ '<\/div>' : '';/;
  if (re.test(content)) {
    content = content.replace(re, newBadge);
    changes.push('JS: + estrela amarela (via regex)');
  } else {
    console.error('ERRO: nao consegui localizar a linha do badge. Cole a linha 139.');
  }
}

if (content === original) {
  console.log('Nenhuma mudanca aplicada.');
  process.exit(1);
}

fs.writeFileSync(FILE, content, 'utf8');
console.log('=== MUDANCAS ===');
changes.forEach(c => console.log('  ' + c));
console.log('Salvo.');
