// patch-leaflet-marker.js
// Conserta dois bugs no LeafletMap.tsx:
//   1) L.divIcon nao estava recebendo o html do marker (icone vazio)
//   2) onerror da img referenciava m.name fora do escopo do forEach
//
// Uso: node patch-leaflet-marker.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/components/map/LeafletMap.tsx');

if (!fs.existsSync(FILE)) {
  console.error('ERRO: arquivo nao encontrado:', FILE);
  process.exit(1);
}

let content = fs.readFileSync(FILE, 'utf8');
const original = content;

// Backup
const backupPath = FILE + '.backup-' + Date.now();
fs.writeFileSync(backupPath, original, 'utf8');
console.log('Backup criado:', path.basename(backupPath));

const changes = [];

// ====================================================
// BUG 1+2: Substituir todo o bloco de criacao do marker
// ====================================================
//
// Procura pelo bloco original (do "markers.forEach" ate o "marker.bindPopup")
// e substitui por uma versao corrigida.
//
const oldBlock = `markers.forEach(function(m) {
    var html;
    if (m.logoUrl) {
      html = '<div class="business-marker"><img src="' + m.logoUrl + '" onerror="this.parentElement.innerHTML=\\\\'<div class=business-marker-fallback>\\\\' + (m.name ? m.name.charAt(0).toUpperCase() : \\\\'?\\\\') + \\\\'</div>\\\\'" /></div>';
    } else {
      html = '<div class="business-marker"><div class="business-marker-fallback">' + (m.name ? m.name.charAt(0).toUpperCase() : '?') + '</div></div>';
    }
    var icon = L.divIcon({
      iconSize: [44, 44],
      iconAnchor: [22, 22]
    });`;

const newBlock = `markers.forEach(function(m) {
    var initial = (m.name ? m.name.charAt(0).toUpperCase() : '?');
    var fallbackHtml = '<div class="business-marker-fallback">' + initial + '</div>';
    var html;
    if (m.logoUrl) {
      // Escapa aspas duplas da URL para nao quebrar o atributo src=""
      var safeUrl = String(m.logoUrl).replace(/"/g, '&quot;');
      html = '<div class="business-marker">'
        + '<img src="' + safeUrl + '" '
        +     'onerror="this.parentElement.innerHTML=\\\\'' + fallbackHtml.replace(/'/g, "\\\\\\\\'") + '\\\\'" '
        +     '/>'
        + '</div>';
    } else {
      html = '<div class="business-marker">' + fallbackHtml + '</div>';
    }
    var icon = L.divIcon({
      html: html,
      className: '',
      iconSize: [44, 44],
      iconAnchor: [22, 22]
    });`;

if (content.includes(oldBlock)) {
  content = content.replace(oldBlock, newBlock);
  changes.push('~ markers.forEach: html ausente no divIcon + escape do onerror');
} else {
  console.error('AVISO: bloco original nao encontrado. Tentando estrategia mais conservadora...');
  // Fallback: ao menos consertar o L.divIcon adicionando html: html
  const minimalOld = `var icon = L.divIcon({
      iconSize: [44, 44],
      iconAnchor: [22, 22]
    });`;
  const minimalNew = `var icon = L.divIcon({
      html: html,
      className: '',
      iconSize: [44, 44],
      iconAnchor: [22, 22]
    });`;
  if (content.includes(minimalOld)) {
    content = content.replace(minimalOld, minimalNew);
    changes.push('~ L.divIcon: adicionado html + className (modo conservador)');
  } else {
    console.error('ERRO: nao consegui localizar o bloco do divIcon.');
    fs.unlinkSync(backupPath);
    process.exit(1);
  }
}

// ====================================================
// Salvar
// ====================================================
if (content === original) {
  console.log('\nNENHUMA MUDANCA aplicada.');
  fs.unlinkSync(backupPath);
  process.exit(1);
}

fs.writeFileSync(FILE, content, 'utf8');

console.log('\n=== MUDANCAS APLICADAS ===');
changes.forEach(c => console.log('  ' + c));
console.log('\nArquivo salvo em UTF-8.');
console.log('Linhas antes:', original.split('\n').length);
console.log('Linhas depois:', content.split('\n').length);
