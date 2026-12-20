// patch-cleanup-debug.js
// Limpeza antes de publicar:
//   1) BusinessSettingsScreen.tsx: remove o bloco "DEBUG Nominatim"
//      (fetch de teste + Alert) que aparecia ao salvar o endereco.
//   2) HomeScreen.tsx e OwnerHomeScreen.tsx: remove a linha cinza de
//      diagnostico do GPS (locationDebug).
//
// Uso: node patch-cleanup-debug.js

const fs = require('fs');
const path = require('path');

function edit(rel, fn) {
  const file = path.resolve(rel);
  const original = fs.readFileSync(file, 'utf8');
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const lines = original.split(/\r?\n/);
  const result = fn(lines);
  if (!result.changed) {
    console.log('[' + rel + '] ' + result.msg);
    return;
  }
  fs.writeFileSync(file + '.bak-cleanup-' + Date.now(), original, 'utf8');
  fs.writeFileSync(file, result.lines.join(eol), 'utf8');
  console.log('[' + rel + '] OK: ' + result.msg);
}

// ---------- 1) BusinessSettingsScreen ----------
edit('src/features/business/BusinessSettingsScreen.tsx', (lines) => {
  const start = lines.findIndex((l) => l.includes('// DEBUG: testar Nominatim diretamente'));
  if (start === -1) {
    return { changed: false, msg: '(bloco DEBUG Nominatim nao encontrado, talvez ja removido)' };
  }
  let errIdx = -1;
  for (let i = start; i < Math.min(lines.length, start + 15); i++) {
    if (lines[i].includes("Alert.alert('DEBUG Nominatim ERRO'")) { errIdx = i; break; }
  }
  if (errIdx === -1) {
    return { changed: false, msg: 'ERRO: fim do bloco DEBUG nao encontrado. Nada alterado.' };
  }
  let end = -1;
  for (let i = errIdx + 1; i < Math.min(lines.length, errIdx + 4); i++) {
    if (lines[i].trim() === '}') { end = i; break; }
  }
  if (end === -1) {
    return { changed: false, msg: 'ERRO: fechamento do bloco DEBUG nao encontrado. Nada alterado.' };
  }
  // remove tambem uma linha em branco logo depois, se houver
  if ((lines[end + 1] || '').trim() === '') { end++; }
  const removed = lines.splice(start, end - start + 1);
  return { changed: true, lines, msg: 'bloco DEBUG Nominatim removido (' + removed.length + ' linhas)' };
});

// ---------- 2) telas iniciais ----------
for (const rel of ['src/screens/HomeScreen.tsx', 'src/screens/OwnerHomeScreen.tsx']) {
  edit(rel, (lines) => {
    const before = lines.length;
    const kept = lines.filter((l) =>
      l.trim() !== 'debug: locationDebug,' && !l.includes('{locationDebug}</Text>')
    );
    const n = before - kept.length;
    if (n === 0) {
      return { changed: false, msg: '(linha de diagnostico nao encontrada, talvez ja removida)' };
    }
    return { changed: true, lines: kept, msg: 'linha de diagnostico removida (' + n + ' linhas)' };
  });
}

console.log('\nConcluido. Rode npx tsc --noEmit para validar.');
