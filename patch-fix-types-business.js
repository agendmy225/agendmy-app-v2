// patch-fix-types-business.js
// Conserta o src/types/types.ts onde, apos o OwnerTabParamList, sobrou
// um ";" orfao seguido de campos de uma interface SEM a linha de abertura
// ("export interface Business {" sumiu num patch antigo).
//
// O script:
//   1) Varre todo o src procurando quem importa "Business" de types/types.
//   2) Se NINGUEM importa -> o bloco e lixo orfao -> remove o ";" + o bloco
//      de campos solto (ate o "}" que o fecha).
//   3) Se ALGUEM importa -> recria a abertura "export interface Business {"
//      no lugar do ";" orfao (mantendo os campos).
//
// Uso: node patch-fix-types-business.js

const fs = require('fs');
const path = require('path');

const SRC = path.resolve('src');
const TYPES = path.resolve('src/types/types.ts');

// ---------- 1) procurar imports de Business vindos de types ----------
function walk(dir, acc) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      if (name === 'node_modules' || name.startsWith('.')) { continue; }
      walk(full, acc);
    } else if (/\.(ts|tsx)$/.test(name)) {
      acc.push(full);
    }
  }
  return acc;
}

const files = walk(SRC, []);
const importers = [];
const importRegex = /import\s*(type\s*)?\{([^}]*)\}\s*from\s*['"][^'"]*types\/types['"]/g;

for (const f of files) {
  if (path.resolve(f) === TYPES) { continue; }
  const txt = fs.readFileSync(f, 'utf8');
  let m;
  importRegex.lastIndex = 0;
  while ((m = importRegex.exec(txt)) !== null) {
    const names = m[2].split(',').map(s => s.trim().split(/\s+as\s+/)[0].trim());
    if (names.includes('Business')) {
      importers.push(path.relative(process.cwd(), f));
    }
  }
}

console.log('=== Diagnostico ===');
if (importers.length === 0) {
  console.log('Ninguem importa "Business" de types/types. -> bloco e LIXO ORFAO.');
} else {
  console.log('Arquivos que importam "Business" de types/types:');
  importers.forEach(i => console.log('  - ' + i));
}

// ---------- 2) carregar types.ts e localizar o bloco orfao ----------
let content = fs.readFileSync(TYPES, 'utf8');
const original = content;
const eol = content.includes('\r\n') ? '\r\n' : '\n';
fs.writeFileSync(TYPES + '.bak-fixtypes-' + Date.now(), original, 'utf8');

const lines = content.split(/\r?\n/);

// achar a linha com apenas ";" que vem logo apos um "};"
let orphanIdx = -1;
for (let i = 1; i < lines.length; i++) {
  if (lines[i].trim() === ';' && lines[i - 1].trim() === '};') {
    // confirmar que a proxima linha nao-vazia e um campo (algo: tipo)
    let j = i + 1;
    while (j < lines.length && lines[j].trim() === '') { j++; }
    if (j < lines.length && /^[A-Za-z_].*:/.test(lines[j].trim())) {
      orphanIdx = i;
      break;
    }
  }
}

if (orphanIdx === -1) {
  console.log('\nNao encontrei o ";" orfao no padrao esperado. Nada alterado.');
  console.log('Verifique manualmente em torno da linha 120.');
  process.exit(1);
}

console.log('\n";" orfao na linha', orphanIdx + 1);

if (importers.length === 0) {
  // ----- LIXO: remover ";" orfao + bloco de campos ate o "}" que fecha -----
  // achar o "}" (sozinho) que fecha o bloco de campos
  let closeIdx = -1;
  for (let i = orphanIdx + 1; i < lines.length; i++) {
    if (lines[i].trim() === '}') { closeIdx = i; break; }
  }
  if (closeIdx === -1) {
    console.error('ERRO: nao achei o "}" que fecha o bloco orfao. Abortando.');
    process.exit(1);
  }
  // remover de orphanIdx ate closeIdx inclusive
  const removed = lines.splice(orphanIdx, closeIdx - orphanIdx + 1);
  fs.writeFileSync(TYPES, lines.join(eol), 'utf8');
  console.log('Bloco orfao REMOVIDO (', removed.length, 'linhas ). Linhas', orphanIdx + 1, 'a', closeIdx + 1);
  console.log('A interface Business real continua em src/services/businesses.ts.');
} else {
  // ----- USADO: recriar abertura da interface no lugar do ";" orfao -----
  lines[orphanIdx] = 'export interface Business {';
  fs.writeFileSync(TYPES, lines.join(eol), 'utf8');
  console.log('Abertura "export interface Business {" RECRIADA na linha', orphanIdx + 1, '.');
}

console.log('\nConcluido. Rode: npx tsc --noEmit');
