// patch-marker-rating-badge.js
// Adiciona o badge de rating (estrela) ao HTML do marker no LeafletMap.
// O CSS .business-rating-badge ja existe, mas o JS que monta o marker
// nunca criava o elemento. Tambem ajusta o iconSize para caber o badge.
//
// Mudanca minima e segura:
//   1) Antes de "var icon = L.divIcon({" insere a logica do badge e
//      envolve o html no wrapper .business-marker-wrapper
//   2) Troca iconSize [44, 44] por [44, 60] (espaco pro badge embaixo)
//
// Uso: node patch-marker-rating-badge.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/components/map/LeafletMap.tsx');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;

fs.writeFileSync(FILE + '.bak-badge-' + Date.now(), original, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';

if (content.includes('business-marker-wrapper\">\\' ) || content.includes("'<div class=\"business-marker-wrapper\">'")) {
  console.log('Badge ja parece adicionado.');
}

const lines = content.split('\n');

// 1) Inserir logica do badge antes de "var icon = L.divIcon({"
let iconIdx = -1;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('var icon = L.divIcon({')) {
    iconIdx = i;
    break;
  }
}
if (iconIdx === -1) {
  console.error('ERRO: "var icon = L.divIcon({" nao encontrado');
  process.exit(1);
}

// Verificar se ja foi patchado
if (lines.some(l => l.includes('business-marker-wrapper'))) {
  console.log('  (wrapper/badge ja presente, pulando insercao)');
} else {
  const indent = lines[iconIdx].match(/^(\s*)/)[0];
  const badgeLines = [
    indent + "var badge = (m.rating && m.rating > 0) ? '<div class=\"business-rating-badge\">' + Number(m.rating).toFixed(1) + '</div>' : '';" + (eol === '\r\n' ? '\r' : ''),
    indent + "html = '<div class=\"business-marker-wrapper\">' + html + badge + '</div>';" + (eol === '\r\n' ? '\r' : ''),
  ];
  lines.splice(iconIdx, 0, ...badgeLines);
  console.log('+ logica do badge inserida antes de var icon');
}

// 2) Trocar iconSize [44, 44] por [44, 60]
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('iconSize: [44, 44]')) {
    lines[i] = lines[i].replace('iconSize: [44, 44]', 'iconSize: [44, 60]');
    console.log('~ iconSize [44,44] -> [44,60] na linha', i + 1);
    break;
  }
}

const newContent = lines.join('\n');
if (newContent === original) {
  console.log('Nenhuma mudanca.');
  process.exit(1);
}
fs.writeFileSync(FILE, newContent, 'utf8');
console.log('OK salvo.');
