// patch-fix-marker-longitude.js
// Corrige bug critico: o objeto LeafletMarker em useBusinessMarkers.ts
// nao incluia o campo `longitude`. Sem ele, o marker nao posiciona
// corretamente no mapa.
//
// Uso: node patch-fix-marker-longitude.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/hooks/useBusinessMarkers.ts');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;

fs.writeFileSync(FILE + '.bak-lng-' + Date.now(), original, 'utf8');

if (content.includes('longitude: b.location!.longitude')) {
  console.log('longitude ja presente. Nada a fazer.');
  process.exit(0);
}

// Inserir longitude logo apos a linha latitude
const search = 'latitude: b.location!.latitude,';
const replace = 'latitude: b.location!.latitude,\n        longitude: b.location!.longitude,';

if (content.includes(search)) {
  content = content.replace(search, replace);
  fs.writeFileSync(FILE, content, 'utf8');
  console.log('OK: longitude adicionado ao objeto do marker.');
} else {
  console.error('ERRO: linha "latitude: b.location!.latitude," nao encontrada.');
  process.exit(1);
}
