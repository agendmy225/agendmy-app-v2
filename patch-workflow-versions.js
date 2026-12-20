// patch-workflow-versions.js
// Atualizacao preventiva do build do GitHub Actions:
//   - runs-on: ubuntu-latest  -> ubuntu-24.04 (nao muda sozinho para o Ubuntu 26)
//   - actions/setup-java@v4   -> @v5 (v4 esta obsoleto)
//   - actions/checkout@v4     -> @v5 (Node.js 24)
//   - actions/setup-node@v4   -> @v5 (Node.js 24)
// O resto do arquivo nao e alterado.
//
// Uso: node patch-workflow-versions.js

const fs = require('fs');
const path = require('path');

const DIR = path.resolve('.github/workflows');
if (!fs.existsSync(DIR)) {
  console.error('ERRO: pasta .github/workflows nao encontrada.');
  process.exit(1);
}

const REPLACEMENTS = [
  { from: /runs-on:\s*ubuntu-latest/g, to: 'runs-on: ubuntu-24.04', label: 'Ubuntu travado em 24.04' },
  { from: /uses:\s*actions\/setup-java@v4\b/g, to: 'uses: actions/setup-java@v5', label: 'setup-java v5' },
  { from: /uses:\s*actions\/checkout@v4\b/g, to: 'uses: actions/checkout@v5', label: 'checkout v5' },
  { from: /uses:\s*actions\/setup-node@v4\b/g, to: 'uses: actions/setup-node@v5', label: 'setup-node v5' },
];

const files = fs.readdirSync(DIR).filter((f) => /\.ya?ml$/i.test(f));
let total = 0;

for (const f of files) {
  const file = path.join(DIR, f);
  const original = fs.readFileSync(file, 'utf8');
  let content = original;
  const done = [];
  for (const r of REPLACEMENTS) {
    const count = (content.match(r.from) || []).length;
    if (count > 0) {
      content = content.replace(r.from, r.to);
      done.push(r.label + (count > 1 ? ' (' + count + 'x)' : ''));
    }
  }
  if (done.length === 0) {
    console.log('[' + f + '] (nada a alterar)');
    continue;
  }
  fs.writeFileSync(file + '.bak-versions-' + Date.now(), original, 'utf8');
  fs.writeFileSync(file, content, 'utf8');
  total++;
  console.log('[' + f + '] OK: ' + done.join('; '));

  // mostra as linhas importantes para conferencia
  console.log('--- conferencia ---');
  content.split(/\r?\n/).forEach((line, i) => {
    if (/runs-on:|uses:/.test(line)) {
      console.log(String(i + 1).padStart(4) + ': ' + line.trim());
    }
  });
  console.log('-------------------');
}

console.log(total > 0 ? '\nConcluido.' : '\nNenhum arquivo alterado.');
