// patch-workflow-setup-android.js
// Corrige o build do GitHub Actions que quebrou com:
//   "Warning: Failed to find package 'tools'"
// O android-actions/setup-android@v3 instala por padrao "tools platform-tools",
// mas o pacote "tools" foi removido do repositorio do Google.
// Solucao: informar packages: 'platform-tools' na etapa.
//
// O script procura em .github/workflows/ todos os .yml/.yaml que usam
// android-actions/setup-android e adiciona/ajusta o "with: packages".
//
// Uso: node patch-workflow-setup-android.js

const fs = require('fs');
const path = require('path');

const DIR = path.resolve('.github/workflows');
if (!fs.existsSync(DIR)) {
  console.error('ERRO: pasta .github/workflows nao encontrada.');
  process.exit(1);
}

const files = fs.readdirSync(DIR).filter((f) => /\.ya?ml$/i.test(f));
let totalChanged = 0;

for (const f of files) {
  const file = path.join(DIR, f);
  const original = fs.readFileSync(file, 'utf8');
  if (!original.includes('android-actions/setup-android')) {
    continue;
  }
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const lines = original.split(/\r?\n/);
  let changed = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.includes('uses: android-actions/setup-android')) {
      continue;
    }

    // indentacao das chaves irmas de "uses:"
    const lead = line.match(/^(\s*)/)[1].length;
    const trimmed = line.trim();
    const siblingIndent = trimmed.startsWith('- ') ? lead + 2 : lead;
    const sib = ' '.repeat(siblingIndent);
    const child = ' '.repeat(siblingIndent + 2);

    // procurar "with:" entre as proximas linhas irmas do mesmo step
    let withIdx = -1;
    let j = i + 1;
    while (j < lines.length) {
      const l = lines[j];
      if (l.trim() === '') { j++; continue; }
      const ind = l.match(/^(\s*)/)[1].length;
      if (ind < siblingIndent) { break; }              // saiu do step
      if (ind === siblingIndent && l.trim().startsWith('- ')) { break; } // proximo step
      if (ind === siblingIndent && l.trim().startsWith('with:')) { withIdx = j; break; }
      j++;
    }

    if (withIdx === -1) {
      // nao tem "with:" -> inserir logo apos o "uses:"
      lines.splice(i + 1, 0, sib + 'with:', child + "packages: 'platform-tools'");
      changed = true;
      console.log('[' + f + '] + with: packages: platform-tools (linha ' + (i + 2) + ')');
    } else {
      // ja tem "with:" -> ajustar ou inserir "packages:"
      let pkgIdx = -1;
      let k = withIdx + 1;
      while (k < lines.length) {
        const l = lines[k];
        if (l.trim() === '') { k++; continue; }
        const ind = l.match(/^(\s*)/)[1].length;
        if (ind <= siblingIndent) { break; }
        if (l.trim().startsWith('packages:')) { pkgIdx = k; break; }
        k++;
      }
      if (pkgIdx !== -1) {
        const ind = lines[pkgIdx].match(/^(\s*)/)[1];
        if (lines[pkgIdx].trim() !== "packages: 'platform-tools'") {
          console.log('[' + f + '] packages alterado: "' + lines[pkgIdx].trim() + '" -> platform-tools');
          lines[pkgIdx] = ind + "packages: 'platform-tools'";
          changed = true;
        } else {
          console.log('[' + f + '] (packages ja esta como platform-tools)');
        }
      } else {
        lines.splice(withIdx + 1, 0, child + "packages: 'platform-tools'");
        changed = true;
        console.log('[' + f + "] + packages: 'platform-tools' dentro do with: existente");
      }
    }

    // mostrar o bloco final para conferencia
    console.log('--- bloco resultante em ' + f + ' ---');
    for (let p = Math.max(0, i - 1); p < Math.min(lines.length, i + 6); p++) {
      console.log(lines[p]);
    }
    console.log('-----------------------------------');
  }

  if (changed) {
    fs.writeFileSync(file + '.bak-setupandroid-' + Date.now(), original, 'utf8');
    fs.writeFileSync(file, lines.join(eol), 'utf8');
    totalChanged++;
  }
}

if (totalChanged === 0) {
  console.log('\nNenhum arquivo alterado.');
} else {
  console.log('\nOK: ' + totalChanged + ' workflow(s) corrigido(s).');
}
