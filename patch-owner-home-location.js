// patch-owner-home-location.js
// Corrige a tela inicial do PROPRIETARIO (OwnerHomeScreen.tsx):
//
//  1) Tela em branco "Carregando...": o useFocusEffect que recarrega todos
//     os dados tinha realTimeLocation (e outros) nas dependencias, entao
//     CADA atualizacao do GPS recarregava a tela inteira. Agora ele so roda
//     quando a tela ganha foco (usa refs para pegar os valores atuais).
//
//  2) Mapa nao centraliza: o LeafletMap so usa a posicao inicial. Agora ele
//     recebe uma "key" baseada na posicao (arredondada ~100m), entao e
//     recriado na posicao nova quando o usuario e localizado.
//
// Tambem IMPRIME (sem alterar) o useFocusEffect da tela do CLIENTE
// (HomeScreen.tsx) para conferencia.
//
// Uso: node patch-owner-home-location.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/screens/OwnerHomeScreen.tsx');
const original = fs.readFileSync(FILE, 'utf8');
const eol = original.includes('\r\n') ? '\r\n' : '\n';
let lines = original.split(/\r?\n/);
const indentOf = (l) => l.match(/^(\s*)/)[1];
const fail = (msg) => {
  console.error('ERRO: ' + msg + ' -- nada foi alterado.');
  process.exit(1);
};

if (original.includes('loadInitialDataRef')) {
  console.log('OwnerHomeScreen ja corrigido. Nada a fazer no proprietario.');
} else {
  // ---- A) refs logo apos o fim do loadInitialData ----
  const aIdx = lines.findIndex(
    (l) => l.trim() === '}, [hasLocationPermission, requestLocationPermission, mostRecent.length]);'
  );
  if (aIdx === -1) { fail('fim do loadInitialData nao encontrado'); }
  const ind = indentOf(lines[aIdx]);
  lines.splice(
    aIdx + 1, 0,
    ind + '// Refs para o useFocusEffect usar valores atuais sem re-executar a cada mudanca',
    ind + 'const loadInitialDataRef = useRef(loadInitialData);',
    ind + 'loadInitialDataRef.current = loadInitialData;',
    ind + 'const realTimeLocationRef = useRef(realTimeLocation);',
    ind + 'realTimeLocationRef.current = realTimeLocation;'
  );
  console.log('  + refs loadInitialDataRef / realTimeLocationRef');

  // ---- B) dependencias do useFocusEffect ----
  const bIdx = lines.findIndex(
    (l) => l.trim() === '}, [loadInitialData, topRated.length, promotions.length, realTimeLocation]),'
  );
  if (bIdx === -1) { fail('dependencias do useFocusEffect nao encontradas'); }

  // ---- C) corpo do useFocusEffect (entre o comentario e as deps) ----
  const cStart = lines.findIndex((l) => l.includes('CORRIGIDO: sempre recarrega ao ganhar foco'));
  if (cStart === -1 || cStart > bIdx) { fail('inicio do useFocusEffect nao encontrado'); }

  let loadIdx = -1;
  let ifIdx = -1;
  for (let i = cStart; i < bIdx; i++) {
    if (loadIdx === -1 && lines[i].trim() === 'loadInitialData();') { loadIdx = i; }
    if (ifIdx === -1 && lines[i].trim() === 'if (realTimeLocation) {') { ifIdx = i; }
  }
  if (loadIdx === -1) { fail('chamada loadInitialData() no foco nao encontrada'); }
  if (ifIdx === -1) { fail('if (realTimeLocation) no foco nao encontrado'); }

  lines[bIdx] = indentOf(lines[bIdx]) + '}, []),';
  lines[loadIdx] = indentOf(lines[loadIdx]) + 'loadInitialDataRef.current();';
  const ifInd = indentOf(lines[ifIdx]);
  lines.splice(ifIdx, 0, ifInd + 'const realTimeLocation = realTimeLocationRef.current;');
  console.log('  + useFocusEffect so recarrega ao ganhar foco');

  // ---- D) key no LeafletMap ----
  const mIdx = lines.findIndex((l) => l.trim() === '<LeafletMap');
  if (mIdx === -1) { fail('<LeafletMap nao encontrado'); }
  const propInd = indentOf(lines[mIdx + 1] || lines[mIdx] + '  ');
  lines.splice(
    mIdx + 1, 0,
    propInd + 'key={`${mapRegion.latitude.toFixed(3)}_${mapRegion.longitude.toFixed(3)}`}'
  );
  console.log('  + key no LeafletMap (recria o mapa na posicao nova)');

  fs.writeFileSync(FILE + '.bak-ownerloc-' + Date.now(), original, 'utf8');
  fs.writeFileSync(FILE, lines.join(eol), 'utf8');
  console.log('OK: OwnerHomeScreen corrigido.');
}

// ---- Conferencia da tela do CLIENTE (somente leitura) ----
const HOME = path.resolve('src/screens/HomeScreen.tsx');
if (fs.existsSync(HOME)) {
  const hl = fs.readFileSync(HOME, 'utf8').split(/\r?\n/);
  console.log('\n===== HomeScreen.tsx: useFocusEffect (somente leitura) =====');
  hl.forEach((l, i) => {
    if (l.includes('useFocusEffect(')) {
      for (let j = i; j < Math.min(hl.length, i + 25); j++) {
        console.log(String(j + 1).padStart(4) + ': ' + hl[j]);
        if (j > i && hl[j].trim() === ');') { break; }
      }
      console.log('-----');
    }
  });
}
