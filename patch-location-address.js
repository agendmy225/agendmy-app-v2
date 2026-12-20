// patch-location-address.js
// A barra "SUA LOCALIZACAO" ficava presa em "Obtendo localizacao..."
// porque o endereco so era buscado se existisse GOOGLE_MAPS_API_KEY
// (que esta vazia). A busca ja usa o Nominatim, que nao precisa de chave.
//
// Este patch, em HomeScreen.tsx e OwnerHomeScreen.tsx:
//   - troca "if (GOOGLE_MAPS_API_KEY) {"       por "{"
//   - troca "} else if (GOOGLE_MAPS_API_KEY) {" por "} else {"
//   - se a busca nao achar endereco, mostra "Sua localizacao atual"
//
// Uso: node patch-location-address.js

const fs = require('fs');
const path = require('path');

const FILES = ['src/screens/HomeScreen.tsx', 'src/screens/OwnerHomeScreen.tsx'];

for (const rel of FILES) {
  const file = path.resolve(rel);
  if (!fs.existsSync(file)) {
    console.log('[' + rel + '] (arquivo nao existe, pulando)');
    continue;
  }
  const original = fs.readFileSync(file, 'utf8');
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const lines = original.split(/\r?\n/);
  let changes = 0;

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();

    if (t === '} else if (GOOGLE_MAPS_API_KEY) {') {
      lines[i] = lines[i].replace('} else if (GOOGLE_MAPS_API_KEY) {', '} else {');
      changes++;
      continue;
    }

    if (t === 'if (GOOGLE_MAPS_API_KEY) {') {
      lines[i] = lines[i].replace('if (GOOGLE_MAPS_API_KEY) {', '{');
      changes++;
      // procurar o "if (address) {...}" sem else nas proximas linhas
      for (let j = i + 1; j < Math.min(lines.length, i + 6); j++) {
        if (lines[j].trim() === 'if (address) { setUserFriendlyLocation(address); }') {
          lines[j] = lines[j].replace(
            'if (address) { setUserFriendlyLocation(address); }',
            "if (address) { setUserFriendlyLocation(address); } else { setUserFriendlyLocation('Sua localizacao atual'); }"
          );
          changes++;
          break;
        }
      }
    }
  }

  if (changes === 0) {
    console.log('[' + rel + '] (nada a alterar)');
    continue;
  }
  fs.writeFileSync(file + '.bak-locaddr-' + Date.now(), original, 'utf8');
  fs.writeFileSync(file, lines.join(eol), 'utf8');
  console.log('[' + rel + '] OK: ' + changes + ' ajuste(s)');
}

console.log('\nConcluido. Rode npx tsc --noEmit para validar.');
