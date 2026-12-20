// scan-collections.js
// Lista todas as colecoes/subcolecoes do Firestore usadas no codigo do app
// (collection(), doc(), collectionGroup()) e em quais arquivos aparecem.
// Somente leitura: nao altera nada.
//
// Uso: node scan-collections.js > colecoes.txt

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve('src');
const files = [];
(function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.isDirectory()) {
      if (name === 'node_modules' || name.startsWith('.')) { continue; }
      walk(full);
    } else if (/\.(ts|tsx|js|jsx)$/.test(name) && !/\.bak|\.backup/.test(name)) {
      files.push(full);
    }
  }
})(ROOT);

// pega chamadas collection(...), doc(...), collectionGroup(...) e
// .collection('x') / .doc('x') do estilo antigo
const callRe = /\b(collectionGroup|collection|doc)\s*\(([^)]*)\)/g;
const chainRe = /\.(collection|collectionGroup)\(\s*['"`]([A-Za-z0-9_-]+)['"`]/g;
const strRe = /['"`]([A-Za-z][A-Za-z0-9_-]*)['"`]/g;
// constantes tipo: const COLLECTION_NAME = 'businesses';
const constRe = /const\s+([A-Za-z_]*(?:COLLECTION|Collection|collection)[A-Za-z_]*)\s*=\s*['"`]([A-Za-z0-9_-]+)['"`]/g;

const found = new Map(); // nome -> { kinds:Set, files:Set }
const add = (name, kind, file) => {
  if (!found.has(name)) { found.set(name, { kinds: new Set(), files: new Set() }); }
  found.get(name).kinds.add(kind);
  found.get(name).files.add(path.relative(process.cwd(), file));
};

for (const f of files) {
  const txt = fs.readFileSync(f, 'utf8');
  let m;
  callRe.lastIndex = 0;
  while ((m = callRe.exec(txt)) !== null) {
    const kind = m[1];
    const args = m[2];
    const strings = [];
    let s;
    strRe.lastIndex = 0;
    while ((s = strRe.exec(args)) !== null) { strings.push(s[1]); }
    if (strings.length === 0) { continue; }
    // literais nas posicoes de colecao (doc(db,'a',id,'b',id2) -> a, b)
    strings.forEach((name, i) => {
      add(name, kind === 'collectionGroup' ? 'collectionGroup' : (i === 0 ? 'raiz' : 'sub'), f);
    });
  }
  constRe.lastIndex = 0;
  while ((m = constRe.exec(txt)) !== null) {
    add(m[2], 'constante ' + m[1], f);
  }
  chainRe.lastIndex = 0;
  while ((m = chainRe.exec(txt)) !== null) {
    add(m[2], m[1] === 'collectionGroup' ? 'collectionGroup' : 'antigo', f);
  }
}

const names = [...found.keys()].sort();
console.log('=== COLECOES USADAS NO APP (' + names.length + ') ===\n');
for (const n of names) {
  const info = found.get(n);
  console.log(n + '  [' + [...info.kinds].join(', ') + ']');
  [...info.files].sort().forEach((file) => console.log('    ' + file));
}
