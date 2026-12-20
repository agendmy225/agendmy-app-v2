// patch-remove-orphan-catch.js
// Remove o bloco orfao que sobrou depois da reescrita de
// getCoordinatesFromAddress. Apos o "};" correto da funcao, sobrou:
//
//   } catch (error) {
//     console.warn('[Nominatim search] erro:', error);
//     return null;
//   }
// };
//
// Esse trecho nao tem dono e quebra o tsc. Vamos remove-lo.
//
// Uso: node patch-remove-orphan-catch.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/services/maps.ts');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;
fs.writeFileSync(FILE + '.bak-orphancatch-' + Date.now(), original, 'utf8');

const eol = content.includes('\r\n') ? '\r\n' : '\n';

// Bloco orfao a remover. A ancora comeca no "return null;\n};" CORRETO
// da nova funcao, seguido do catch orfao. Vamos casar o trecho:
//
//   return null;
// };
//   } catch (error) {
//     console.warn('[Nominatim search] erro:', error);
//     return null;
//   }
// };
//
// e substituir por apenas:
//   return null;
// };

const L = (s) => s; // helper legibilidade

const anchorLines = [
  '  console.warn("[Nominatim search] nenhuma variacao encontrou:", full);',
  '  return null;',
  '};',
  "  } catch (error) {",
  "    console.warn('[Nominatim search] erro:', error);",
  '    return null;',
  '  }',
  '};',
];
const anchor = anchorLines.join(eol);

const replacementLines = [
  '  console.warn("[Nominatim search] nenhuma variacao encontrou:", full);',
  '  return null;',
  '};',
];
const replacement = replacementLines.join(eol);

if (content.includes(anchor)) {
  content = content.replace(anchor, replacement);
  fs.writeFileSync(FILE, content, 'utf8');
  console.log('OK: bloco catch orfao removido (ancora exata).');
  process.exit(0);
}

// Fallback: abordagem linha-a-linha, caso o EOL/espacos divirjam.
// Procura a sequencia do catch orfao e remove as 5 linhas
// (}, catch, console.warn, return, }, };) que vem logo apos o
// primeiro "};" que segue "console.warn(...nenhuma variacao...)".
const lines = content.split(/\r?\n/);
let anchorIdx = -1;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('nenhuma variacao encontrou')) {
    anchorIdx = i;
    break;
  }
}
if (anchorIdx === -1) {
  console.error('ERRO: ancora "nenhuma variacao encontrou" nao encontrada.');
  process.exit(1);
}

// A partir do anchorIdx, esperamos: return null; / }; / } catch... / ...
// Localizar o "};" que fecha a funcao nova (primeiro "};" apos a ancora)
let closeIdx = -1;
for (let i = anchorIdx; i < lines.length; i++) {
  if (lines[i].trim() === '};') { closeIdx = i; break; }
}
if (closeIdx === -1) {
  console.error('ERRO: "};" de fechamento da funcao nova nao encontrado.');
  process.exit(1);
}

// As proximas linhas (closeIdx+1 ...) devem ser o catch orfao.
const next = (lines[closeIdx + 1] || '').trim();
if (next.startsWith('} catch')) {
  // Remover desde closeIdx+1 ate o proximo "};" inclusive
  let orphanEnd = -1;
  for (let i = closeIdx + 1; i < lines.length; i++) {
    if (lines[i].trim() === '};') { orphanEnd = i; break; }
  }
  if (orphanEnd === -1) {
    console.error('ERRO: fim do bloco orfao nao encontrado.');
    process.exit(1);
  }
  const removed = lines.splice(closeIdx + 1, orphanEnd - (closeIdx + 1) + 1);
  fs.writeFileSync(FILE, lines.join(eol), 'utf8');
  console.log('OK: bloco catch orfao removido (fallback linha-a-linha). Linhas removidas:', removed.length);
  process.exit(0);
}

console.log('Nenhum bloco orfao detectado apos o fechamento. Nada alterado.');
console.log('Verifique manualmente as linhas em torno de:', closeIdx + 1);
