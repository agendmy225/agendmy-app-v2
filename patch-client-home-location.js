// patch-client-home-location.js
// Corrige a tela inicial do CLIENTE (HomeScreen.tsx), mesmo problema do
// proprietario:
//
//  1) O useFocusEffect que recarrega todos os dados tinha realTimeLocation
//     nas dependencias -> cada atualizacao do GPS recarregava a tela.
//     Agora so roda quando a tela ganha foco (usa refs).
//
//  2) applyLocationAndFilter recriava o mapa (setMapKey) a CADA atualizacao
//     do GPS. Agora so recria quando a posicao muda ~100m.
//
// Uso: node patch-client-home-location.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/screens/HomeScreen.tsx');
const original = fs.readFileSync(FILE, 'utf8');
const eol = original.includes('\r\n') ? '\r\n' : '\n';
const lines = original.split(/\r?\n/);
const indentOf = (l) => l.match(/^(\s*)/)[1];
const fail = (msg) => {
  console.error('ERRO: ' + msg + ' -- nada foi alterado.');
  process.exit(1);
};

if (original.includes('loadInitialDataRef')) {
  console.log('HomeScreen ja corrigido. Nada a fazer.');
  process.exit(0);
}

// ---------- 2) applyLocationAndFilter: so recria o mapa se moveu ~100m ----------
const regionIdx = lines.findIndex((l) =>
  l.trim() === 'const newRegion = { latitude: lat, longitude: lon, latitudeDelta: 0.05, longitudeDelta: 0.05 };'
);
if (regionIdx === -1) { fail('newRegion do applyLocationAndFilter nao encontrado'); }
let keyIdx = -1;
for (let i = regionIdx; i < Math.min(lines.length, regionIdx + 10); i++) {
  if (lines[i].trim() === 'setMapKey(k => k + 1);') { keyIdx = i; break; }
}
if (keyIdx === -1) { fail('setMapKey no applyLocationAndFilter nao encontrado'); }

const rInd = indentOf(lines[regionIdx]);
lines[keyIdx] = indentOf(lines[keyIdx]) + 'if (movedFar) { setMapKey(k => k + 1); }';
lines.splice(
  regionIdx + 1, 0,
  rInd + '// So recria o mapa se a posicao mudou ~100m (evita piscar com o GPS)',
  rInd + 'const prevCoords = userCoordsRef.current;',
  rInd + 'const movedFar = !prevCoords || Math.abs(prevCoords.lat - lat) > 0.001 || Math.abs(prevCoords.lon - lon) > 0.001;'
);
console.log('  + mapa so e recriado quando a posicao muda ~100m');

// ---------- 1) useFocusEffect que recarrega os dados ----------
const loadIdx = lines.findIndex((l) =>
  l.trim().startsWith('loadInitialData(); // CORRIGIDO: recarrega businesses ao ganhar foco')
);
if (loadIdx === -1) { fail('loadInitialData() do useFocusEffect nao encontrado'); }

let focusStart = -1;
for (let i = loadIdx; i >= 0; i--) {
  if (lines[i].trim() === 'useFocusEffect(') { focusStart = i; break; }
}
if (focusStart === -1) { fail('inicio do useFocusEffect nao encontrado'); }

let depsIdx = -1;
let ifIdx = -1;
for (let i = loadIdx; i < Math.min(lines.length, loadIdx + 12); i++) {
  if (ifIdx === -1 && lines[i].trim() === 'if (realTimeLocation) {') { ifIdx = i; }
  if (lines[i].trim() === '}, [realTimeLocation, applyLocationAndFilter, loadInitialData]),') { depsIdx = i; break; }
}
if (depsIdx === -1) { fail('dependencias do useFocusEffect nao encontradas'); }
if (ifIdx === -1) { fail('if (realTimeLocation) no useFocusEffect nao encontrado'); }

// aplicar de baixo para cima para nao deslocar indices
lines[depsIdx] = indentOf(lines[depsIdx]) + '}, [applyLocationAndFilter]),';
lines.splice(ifIdx, 0, indentOf(lines[ifIdx]) + 'const realTimeLocation = realTimeLocationRef.current;');
lines[loadIdx] = lines[loadIdx].replace('loadInitialData();', 'loadInitialDataRef.current();');

const fInd = indentOf(lines[focusStart]);
lines.splice(
  focusStart, 0,
  fInd + '// Refs para o useFocusEffect usar valores atuais sem re-executar a cada mudanca',
  fInd + 'const loadInitialDataRef = useRef(loadInitialData);',
  fInd + 'loadInitialDataRef.current = loadInitialData;',
  fInd + 'const realTimeLocationRef = useRef(realTimeLocation);',
  fInd + 'realTimeLocationRef.current = realTimeLocation;'
);
console.log('  + useFocusEffect so recarrega ao ganhar foco');

fs.writeFileSync(FILE + '.bak-clientloc-' + Date.now(), original, 'utf8');
fs.writeFileSync(FILE, lines.join(eol), 'utf8');
console.log('OK: HomeScreen corrigido.');
