// patch-remove-orphan-maps.js
// Remove o lixo orfao deixado pelo patch anterior em maps.ts.
// Trecho que sobrou do bloco antigo:
//
//       return locationData;
//     }
//     return null;
//   } catch (error) {
//     return null;
//   }
// };
//
// Esse pedaco vinha logo apos o `};` que fecha getCoordinatesFromAddress
// e antes do comentario "// Salvar localização do estabelecimento".
//
// Uso: node patch-remove-orphan-maps.js

const fs = require('fs');
const path = require('path');

const FILE = path.resolve('src/services/maps.ts');
let content = fs.readFileSync(FILE, 'utf8');
const original = content;

fs.writeFileSync(FILE + '.bak-orphan-' + Date.now(), original, 'utf8');

const lines = content.split('\n');

// Estrategia: localizar linha "// Salvar localização do estabelecimento"
// e voltar PRA TRAS removendo linhas ate o primeiro `};` (que fecha
// getCoordinatesFromAddress).

let saveCommentIdx = -1;
for (let i = 0; i < lines.length; i++) {
  if (lines[i].includes('// Salvar localização do estabelecimento') ||
      lines[i].includes('// Salvar localizacao do estabelecimento')) {
    saveCommentIdx = i;
    break;
  }
}

if (saveCommentIdx === -1) {
  console.error('ERRO: nao encontrei o comentario "// Salvar localização"');
  process.exit(1);
}

console.log('Comentario "// Salvar..." na linha:', saveCommentIdx + 1);

// Volta pra tras procurando o ultimo "};" antes do comentario
let prevSemicolonIdx = -1;
for (let i = saveCommentIdx - 1; i >= 0; i--) {
  const t = lines[i].replace(/\r$/, '').trim();
  if (t === '};') {
    prevSemicolonIdx = i;
    break;
  }
}

if (prevSemicolonIdx === -1) {
  console.error('ERRO: nao encontrei `};` antes do comentario');
  process.exit(1);
}

console.log('Ultimo `};` antes do comentario na linha:', prevSemicolonIdx + 1);

// Agora voltar mais pra tras procurando OUTRO `};` (o real fim da
// getCoordinatesFromAddress, que vem antes do lixo orfao).
let realEndIdx = -1;
for (let i = prevSemicolonIdx - 1; i >= 0; i--) {
  const t = lines[i].replace(/\r$/, '').trim();
  if (t === '};') {
    realEndIdx = i;
    break;
  }
}

if (realEndIdx === -1) {
  console.error('ERRO: nao encontrei o `};` real da getCoordinatesFromAddress');
  process.exit(1);
}

console.log('`};` real da funcao na linha:', realEndIdx + 1);

// Remover linhas (realEndIdx + 1) ate prevSemicolonIdx (inclusive)
const removeCount = prevSemicolonIdx - realEndIdx;
console.log('Removendo', removeCount, 'linhas orfas (linhas', realEndIdx + 2, 'a', prevSemicolonIdx + 1, ')');

const removedSnippet = lines.slice(realEndIdx + 1, prevSemicolonIdx + 1).join('\n');
console.log('--- LINHAS REMOVIDAS ---');
console.log(removedSnippet);
console.log('------------------------');

lines.splice(realEndIdx + 1, removeCount);

const newContent = lines.join('\n');

if (newContent === original) {
  console.log('Nenhuma mudanca.');
  process.exit(1);
}

fs.writeFileSync(FILE, newContent, 'utf8');
console.log('\nOK salvo. Rode `npx tsc --noEmit` para confirmar que o erro sumiu.');
