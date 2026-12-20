// patch-location-debug-ui.js
// TEMPORARIO: mostra uma linha pequena de diagnostico do GPS embaixo do
// endereco, na tela inicial do cliente (HomeScreen) e do proprietario
// (OwnerHomeScreen). Sera removido depois que a localizacao estiver ok.
//
//   1) pega "debug" do useLocation()
//   2) adiciona <Text> pequeno e cinza logo apos o texto do endereco
//
// Uso: node patch-location-debug-ui.js

const fs = require('fs');
const path = require('path');

const FILES = ['src/screens/HomeScreen.tsx', 'src/screens/OwnerHomeScreen.tsx'];
const indentOf = (l) => l.match(/^(\s*)/)[1];

for (const rel of FILES) {
  const file = path.resolve(rel);
  const original = fs.readFileSync(file, 'utf8');
  if (original.includes('locationDebug')) {
    console.log('[' + rel + '] (ja tem diagnostico)');
    continue;
  }
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const lines = original.split(/\r?\n/);

  // 1) destructure
  const wIdx = lines.findIndex((l, i) =>
    l.trim() === 'isWatching: isLocationWatching,' &&
    (lines[i + 1] || '').trim() === '} = useLocation();'
  );
  if (wIdx === -1) {
    console.error('[' + rel + '] ERRO: destructure do useLocation nao encontrado. Nada alterado.');
    continue;
  }

  // 2) texto do endereco no cabecalho
  const tIdx = lines.findIndex((l) => l.includes("{isLocationLoading ? 'Obtendo sua localizacao...'"));
  if (tIdx === -1 || (lines[tIdx + 1] || '').trim() !== '</Text>') {
    console.error('[' + rel + '] ERRO: texto do endereco nao encontrado. Nada alterado.');
    continue;
  }

  // Na tela do cliente o endereco fica numa linha junto com o spinner;
  // nesse caso a linha de diagnostico vai logo depois dessa linha (</View>).
  const inRow = (lines[tIdx - 2] || '').includes('locationLoadingSpinner') &&
    (lines[tIdx + 2] || '').trim() === '</View>';
  const insertAt = inRow ? tIdx + 3 : tIdx + 2;
  const refLine = inRow ? lines[tIdx + 2] : lines[tIdx + 1];

  // aplicar de baixo para cima
  lines.splice(
    insertAt, 0,
    indentOf(refLine) + "<Text style={{ fontSize: 9, color: '#999999' }} numberOfLines={2}>{locationDebug}</Text>"
  );
  lines.splice(wIdx + 1, 0, indentOf(lines[wIdx]) + 'debug: locationDebug,');

  fs.writeFileSync(file + '.bak-locdebug-' + Date.now(), original, 'utf8');
  fs.writeFileSync(file, lines.join(eol), 'utf8');
  console.log('[' + rel + '] OK: linha de diagnostico adicionada');
}

console.log('\nConcluido. Rode npx tsc --noEmit para validar.');
